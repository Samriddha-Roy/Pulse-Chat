import prisma from '../config/db.js';
import aiService from '../services/aiService.js';
import messageService from '../services/messageService.js';
import { getIO } from '../config/socket.js';

/**
 * Fetch or automatically create an active meeting session for a given call room ID
 */
export const getActiveMeeting = async (req, res) => {
  const { roomId } = req.params;
  const userId = req.user.id;

  if (!roomId) {
    return res.status(400).json({ message: 'Room ID is required' });
  }

  try {
    // 1. Verify caller/receiver or participant membership in this call/room securely
    let hasAccess = false;
    let call = await prisma.call.findUnique({
      where: { id: roomId }
    });

    if (call) {
      if (call.callerId === userId || call.receiverId === userId) {
        hasAccess = true;
      }
    } else {
      // Fallback: Check if it is a general chat conversation roomId
      const participant = await prisma.participant.findFirst({
        where: {
          conversationId: roomId,
          userId
        }
      });
      if (participant) {
        hasAccess = true;
      }
    }

    if (!hasAccess) {
      return res.status(403).json({ message: 'Not authorized to access meeting logs for this call' });
    }

    // 2. Fetch or create the active meeting
    let meeting = await prisma.meeting.findFirst({
      where: { roomId },
      include: {
        notes: {
          orderBy: { generatedAt: 'desc' },
          take: 1
        }
      }
    });

    if (!meeting) {
      // Establish default title based on call peers
      let title = 'PulseChat Voice/Video Meeting';
      if (call) {
        const otherUser = await prisma.user.findFirst({
          where: {
            id: call.callerId === userId ? call.receiverId : call.callerId
          },
          select: { username: true }
        });
        if (otherUser) {
          title = `Sync: ${req.user.username} & ${otherUser.username}`;
        }
      }

      meeting = await prisma.meeting.create({
        data: {
          roomId,
          title,
          startedAt: new Date()
        },
        include: {
          notes: true
        }
      });
    }

    res.status(200).json(meeting);
  } catch (error) {
    console.error('Error fetching active meeting:', error.message);
    res.status(500).json({ message: 'Server error retrieving meeting details' });
  }
};

/**
 * Retrieve the latest generated notes for a meeting
 */
export const getMeetingNotes = async (req, res) => {
  const { meetingId } = req.params;

  try {
    const notes = await prisma.meetingNotes.findFirst({
      where: { meetingId },
      orderBy: { generatedAt: 'desc' }
    });

    res.status(200).json(notes || null);
  } catch (error) {
    console.error('Error retrieving meeting notes:', error.message);
    res.status(500).json({ message: 'Server error retrieving meeting notes' });
  }
};

/**
 * Manually trigger AI notes compilation from transcripts
 */
export const generateNotes = async (req, res) => {
  const { meetingId } = req.params;
  const userId = req.user.id;

  try {
    // 1. Quota Check
    await aiService.checkDailyQuota(userId);

    // 2. Fetch transcripts
    const transcripts = await prisma.meetingTranscript.findMany({
      where: { meetingId },
      orderBy: { createdAt: 'asc' }
    });

    if (transcripts.length === 0) {
      return res.status(400).json({ message: 'No speech transcripts captured yet to generate notes.' });
    }

    // 3. Invoke Scribe service
    const content = await aiService.generateMeetingNotesText(transcripts);

    // Extract action items (simple checkboxes extraction)
    const actionItemsArray = [];
    const checkboxRegex = /- \[([ xX])] (.*)/g;
    let match;
    while ((match = checkboxRegex.exec(content)) !== null) {
      actionItemsArray.push({
        text: match[2].trim(),
        completed: match[1].toLowerCase() === 'x'
      });
    }

    // 4. Save and cache the generated notes
    const newNotes = await prisma.meetingNotes.create({
      data: {
        meetingId,
        content,
        actionItems: JSON.stringify(actionItemsArray),
        generatedAt: new Date()
      }
    });

    // 5. Track tokens spent
    const tokens = Math.max(50, aiService.estimateTokens(content));
    await aiService.logUsage(userId, `/meeting-notes`, tokens);

    res.status(200).json(newNotes);
  } catch (error) {
    console.error('Manual meeting notes generation failed:', error.message);
    if (error.message.includes('quota exceeded')) {
      return res.status(429).json({ message: error.message });
    }
    res.status(500).json({ message: 'Failed to compile notes' });
  }
};

/**
 * Export meeting notes as clean Markdown download
 */
export const exportMarkdown = async (req, res) => {
  const { meetingId } = req.params;

  try {
    const meeting = await prisma.meeting.findUnique({
      where: { id: meetingId }
    });

    const notes = await prisma.meetingNotes.findFirst({
      where: { meetingId },
      orderBy: { generatedAt: 'desc' }
    });

    if (!notes) {
      return res.status(404).json({ message: 'No meeting notes found to export' });
    }

    const filename = `${meeting?.title?.replace(/[^a-z0-9]/gi, '_') || 'meeting'}_notes.md`;

    res.setHeader('Content-disposition', `attachment; filename=${filename}`);
    res.setHeader('Content-type', 'text/markdown; charset=utf-8');
    res.write(notes.content);
    res.end();
  } catch (error) {
    console.error('Error exporting markdown notes:', error.message);
    res.status(500).json({ message: 'Failed to export markdown file' });
  }
};

/**
 * Export meeting notes as beautiful clean PDF stream
 */
export const exportPDF = async (req, res) => {
  const { meetingId } = req.params;

  try {
    const meeting = await prisma.meeting.findUnique({
      where: { id: meetingId }
    });

    const notes = await prisma.meetingNotes.findFirst({
      where: { meetingId },
      orderBy: { generatedAt: 'desc' }
    });

    if (!notes) {
      return res.status(404).json({ message: 'No meeting notes found to export' });
    }

    const title = meeting?.title || 'PulseChat Meeting Notes';
    const filename = `${title.replace(/[^a-z0-9]/gi, '_')}_notes.pdf`;

    // To prevent heavy binary platform compilers, we build a perfectly clean, standardized HTML print page.
    // The browser opens print selector out-of-the-box or saves as PDF.
    const htmlPrintLayout = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>${title}</title>
        <meta charset="utf-8">
        <style>
          body {
            font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
            color: #0b0f19;
            line-height: 1.6;
            margin: 40px;
            background: #ffffff;
          }
          .header {
            border-bottom: 2px solid #00b4d8;
            padding-bottom: 20px;
            margin-bottom: 30px;
          }
          .title {
            font-size: 28px;
            font-weight: bold;
            color: #0b0f19;
            margin: 0 0 10px 0;
          }
          .meta {
            font-size: 13px;
            color: #64748b;
          }
          h1 {
            font-size: 20px;
            color: #00b4d8;
            margin-top: 30px;
            border-bottom: 1px solid #e2e8f0;
            padding-bottom: 5px;
          }
          h2 {
            font-size: 16px;
            color: #1e293b;
            margin-top: 20px;
          }
          ul, ol {
            padding-left: 20px;
          }
          li {
            margin-bottom: 6px;
          }
          .footer {
            margin-top: 50px;
            border-top: 1px solid #e2e8f0;
            padding-top: 15px;
            font-size: 11px;
            color: #94a3b8;
            text-align: center;
          }
          @media print {
            body { margin: 20px; }
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="no-print" style="background:#0f172a; color:#fff; padding:15px; border-radius:8px; margin-bottom:20px; display:flex; justify-content:space-between; align-items:center;">
          <span style="font-size:14px; font-weight:600;">📄 Premium HTML-PDF Exporter Ready</span>
          <button onclick="window.print()" style="background:#00b4d8; border:none; color:white; padding:8px 16px; border-radius:6px; font-weight:600; cursor:pointer; font-size:12px;">Save / Print PDF</button>
        </div>
        <div class="header">
          <div class="title">${title}</div>
          <div class="meta">
            Meeting ID: ${meetingId} | Generated At: ${new Date(notes.generatedAt).toLocaleString()}
          </div>
        </div>
        
        <div class="content">
          ${formatMarkdownToHTML(notes.content)}
        </div>

        <div class="footer">
          PulseChat AI Scribe - Secure Real-Time Meeting Summaries
        </div>

        <script>
          window.onload = () => {
            // Auto trigger print dialog
            setTimeout(() => {
              window.print();
            }, 500);
          }
        </script>
      </body>
      </html>
    `;

    res.setHeader('Content-disposition', `inline; filename=${filename}`);
    res.setHeader('Content-type', 'text/html');
    res.send(htmlPrintLayout);
  } catch (error) {
    console.error('Error exporting PDF notes:', error.message);
    res.status(500).json({ message: 'Failed to export PDF file' });
  }
};

/**
 * Share meeting notes directly into the active chat room feed
 */
export const shareNotesToChat = async (req, res) => {
  const { meetingId } = req.params;
  const userId = req.user.id;

  try {
    const meeting = await prisma.meeting.findUnique({
      where: { id: meetingId }
    });

    const notes = await prisma.meetingNotes.findFirst({
      where: { meetingId },
      orderBy: { generatedAt: 'desc' }
    });

    if (!notes) {
      return res.status(400).json({ message: 'No notes generated yet to share.' });
    }

    // Extract summary section
    let summaryText = 'Meeting notes successfully compiled.';
    const summaryMatch = notes.content.match(/# Executive Summary\s+([\s\S]*?)(?=\n#|$)/);
    if (summaryMatch && summaryMatch[1]) {
      summaryText = summaryMatch[1].trim();
    }

    const shareContent = `📌 **AI MEETING SCRIBE NOTE SHARE** 📌\n\n` +
      `**Title:** ${meeting?.title || 'Voice Call Sync'}\n` +
      `**Duration:** Started at ${new Date(meeting.startedAt).toLocaleTimeString()}\n\n` +
      `💡 **Summary:**\n${summaryText}\n\n` +
      `*Click the floating sparkles call notes widget to view complete topics, checklist action items, and download exports!*`;

    // 1. Post to chat room as active user
    let targetConversationId = meeting.roomId;

    // Resolve direct call conversation if roomId is Call.id
    const call = await prisma.call.findUnique({
      where: { id: meeting.roomId }
    });

    if (call) {
      const directChat = await prisma.conversation.findFirst({
        where: {
          isGroup: false,
          AND: [
            { participants: { some: { userId: call.callerId } } },
            { participants: { some: { userId: call.receiverId } } }
          ]
        }
      });
      if (directChat) {
        targetConversationId = directChat.id;
      }
    }

    const message = await messageService.createMessage(userId, targetConversationId, shareContent);

    // 2. Broadcast via sockets
    const io = getIO();
    if (io) {
      const participants = await prisma.participant.findMany({
        where: { conversationId: targetConversationId },
        select: { userId: true }
      });
      participants.forEach(p => {
        io.to(`user_${p.userId}`).emit('receive_message', message);
      });
    }

    res.status(200).json({ success: true, message });
  } catch (error) {
    console.error('Error sharing notes to chat:', error.message);
    res.status(500).json({ message: 'Failed to share notes to chat room' });
  }
};

/**
 * Helper to convert Markdown structure to basic HTML elements for printing layout
 */
function formatMarkdownToHTML(mdText = '') {
  return mdText
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    // Headers
    .replace(/^# (.*$)/gim, '<h1>$1</h1>')
    .replace(/^## (.*$)/gim, '<h2>$1</h2>')
    .replace(/^### (.*$)/gim, '<h3>$1</h3>')
    // Checklist checkmarked
    .replace(/^- \[x\] (.*$)/gim, '<div style="margin-bottom:6px;"><input type="checkbox" checked disabled> <span style="text-decoration:line-through; color:#64748b;">$1</span></div>')
    // Checklist unchecked
    .replace(/^- \[ \] (.*$)/gim, '<div style="margin-bottom:6px;"><input type="checkbox" disabled> <span>$1</span></div>')
    // Bullet lists
    .replace(/^\* (.*$)/gim, '<li>$1</li>')
    .replace(/^- (.*$)/gim, '<li>$1</li>')
    // Bold / Mentions highlight
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/@([a-zA-Z0-9_]+)/g, '<span style="background:rgba(0,180,216,0.1); color:#0077b6; padding:2px 6px; border-radius:4px; font-weight:600;">@$1</span>')
    // Word wrap lists nicely
    .replace(/(<li>.*<\/li>)/g, '<ul>$1</ul>')
    .replace(/<\/ul>\s*<ul>/g, '\n');
}
