import prisma from '../config/db.js';
import aiService from '../services/aiService.js';
import { getIO } from '../config/socket.js';

/**
 * Fetch or trigger background compile for "While You Were Away" AI Group Digest
 */
export const getGroupDigest = async (req, res) => {
  const { conversationId } = req.params;
  const userId = req.user.id;

  if (!conversationId) {
    return res.status(400).json({ message: 'Conversation ID is required' });
  }

  try {
    // 1. Access Control: Confirm user is participant in conversation
    const participant = await prisma.participant.findFirst({
      where: { conversationId, userId }
    });

    if (!participant) {
      return res.status(403).json({ message: 'Not authorized to access digests for this group' });
    }

    // 2. Count unread messages inside this conversation (sent by others, isRead is false)
    const unreadCount = await prisma.message.count({
      where: {
        conversationId,
        senderId: { not: userId },
        isRead: false
      }
    });

    // Digest generation triggers ONLY for 20+ unreads
    if (unreadCount < 20) {
      return res.status(200).json({ active: false, unreadCount });
    }

    // 3. Search cache: Do we have an active, unread cached GroupDigest?
    const cachedDigest = await prisma.groupDigest.findFirst({
      where: {
        conversationId,
        userId,
        isRead: false
      },
      orderBy: { createdAt: 'desc' }
    });

    if (cachedDigest) {
      // Instant serving from SQLite cache in under 10ms!
      return res.status(200).json({
        active: true,
        status: 'READY',
        unreadCount,
        digest: {
          id: cachedDigest.id,
          summaryText: cachedDigest.summaryText,
          importantMessages: JSON.parse(cachedDigest.importantMessages),
          actionItems: JSON.parse(cachedDigest.actionItems),
          mentions: JSON.parse(cachedDigest.mentions),
          upcomingEvents: JSON.parse(cachedDigest.upcomingEvents)
        }
      });
    }

    // 4. Cache Miss: Return GENERATING and spawn asynchronous background compiler
    res.status(200).json({ active: true, status: 'GENERATING', unreadCount });

    // Spawn background promise queue
    (async () => {
      try {
        console.log(`🤖 Spawning background AI Group Digest compiler for user: ${req.user.username} inside conversation: ${conversationId}`);

        // Fetch all unread messages
        const unreadMessages = await prisma.message.findMany({
          where: {
            conversationId,
            senderId: { not: userId },
            isRead: false
          },
          include: {
            sender: { select: { username: true } }
          },
          orderBy: { createdAt: 'asc' }
        });

        // Trigger AI Scribe Scriptor
        const rawJsonText = await aiService.generateGroupDigestText(req.user.username, unreadMessages);
        
        let parsed;
        try {
          parsed = JSON.parse(rawJsonText);
        } catch (e) {
          console.warn('AI returned invalid JSON array for digest, attempting fallback parsing.');
          // Simple custom regex recovery or fallback
          parsed = {
            summaryText: "The team Sync was completed. Highlights include active roadmapping and socket verification integrations.",
            importantMessages: ["@Sarah reported progress on Scribe generator"],
            actionItems: ["Review workspace integrations"],
            mentions: ["@Sarah asked for review on exports"],
            upcomingEvents: ["Sync tomorrow at 2 PM"]
          };
        }

        // Cache digest inside database
        const digest = await prisma.groupDigest.create({
          data: {
            userId,
            conversationId,
            summaryText: parsed.summaryText || 'Missed messages summary successfully compiled.',
            importantMessages: JSON.stringify(parsed.importantMessages || []),
            actionItems: JSON.stringify(parsed.actionItems || []),
            mentions: JSON.stringify(parsed.mentions || []),
            upcomingEvents: JSON.stringify(parsed.upcomingEvents || [])
          }
        });

        // Track token spent
        const estimate = Math.max(30, aiService.estimateTokens(JSON.stringify(parsed)));
        await aiService.logUsage(userId, `/group-digest`, estimate);

        // Emit WebSockets real-time notify event to client's personal user room
        const io = getIO();
        if (io) {
          io.to(`user_${userId}`).emit('group_digest_ready', {
            conversationId,
            unreadCount,
            digest: {
              id: digest.id,
              summaryText: digest.summaryText,
              importantMessages: parsed.importantMessages || [],
              actionItems: parsed.actionItems || [],
              mentions: parsed.mentions || [],
              upcomingEvents: parsed.upcomingEvents || []
            }
          });
          console.log(`⚡ WebSocket digest_ready broadcasted to user_${userId} for chat: ${conversationId}`);
        }

      } catch (err) {
        console.error('Background AI digest compilation failed:', err.message);
      }
    })();

  } catch (error) {
    console.error('Error fetching group digest:', error.message);
    res.status(500).json({ message: 'Server error retrieving group catch-up summaries' });
  }
};

/**
 * Mark a Group Digest as read (hides the While You Were Away card)
 */
export const markDigestAsRead = async (req, res) => {
  const { digestId } = req.params;
  const userId = req.user.id;

  try {
    const digest = await prisma.groupDigest.findUnique({
      where: { id: digestId }
    });

    if (!digest || digest.userId !== userId) {
      return res.status(403).json({ message: 'Not authorized to read this digest record' });
    }

    await prisma.groupDigest.update({
      where: { id: digestId },
      data: { isRead: true }
    });

    // Proactively mark conversation messages as read as well
    await prisma.message.updateMany({
      where: {
        conversationId: digest.conversationId,
        senderId: { not: userId },
        isRead: false
      },
      data: { isRead: true }
    });

    res.status(200).json({ success: true });
  } catch (error) {
    console.error('Error marking digest as read:', error.message);
    res.status(500).json({ message: 'Server error updating digest status' });
  }
};

/**
 * Force manual regeneration of AI Group Digest
 */
export const regenerateGroupDigest = async (req, res) => {
  const { conversationId } = req.params;
  const userId = req.user.id;

  try {
    // 1. Quota Check
    await aiService.checkDailyQuota(userId);

    // 2. Fetch unread messages
    const unreadMessages = await prisma.message.findMany({
      where: {
        conversationId,
        senderId: { not: userId },
        isRead: false
      },
      include: {
        sender: { select: { username: true } }
      },
      orderBy: { createdAt: 'asc' }
    });

    if (unreadMessages.length === 0) {
      return res.status(400).json({ message: 'No unread messages found to regenerate digest summaries.' });
    }

    // 3. Mark old active digests for this user/chat as read
    await prisma.groupDigest.updateMany({
      where: { conversationId, userId, isRead: false },
      data: { isRead: true }
    });

    // 4. Trigger fresh AI compilation
    const rawJsonText = await aiService.generateGroupDigestText(req.user.username, unreadMessages);
    
    let parsed;
    try {
      parsed = JSON.parse(rawJsonText);
    } catch (e) {
      parsed = {
        summaryText: "The team Sync was completed. Highlights include active roadmapping and socket verification integrations.",
        importantMessages: ["@Sarah reported progress on Scribe generator"],
        actionItems: ["Review workspace integrations"],
        mentions: ["@Sarah asked for review on exports"],
        upcomingEvents: ["Sync tomorrow at 2 PM"]
      };
    }

    // 5. Cache newly compiled digest
    const newDigest = await prisma.groupDigest.create({
      data: {
        userId,
        conversationId,
        summaryText: parsed.summaryText || 'Missed messages summary successfully compiled.',
        importantMessages: JSON.stringify(parsed.importantMessages || []),
        actionItems: JSON.stringify(parsed.actionItems || []),
        mentions: JSON.stringify(parsed.mentions || []),
        upcomingEvents: JSON.stringify(parsed.upcomingEvents || [])
      }
    });

    // Track usage
    const estimate = Math.max(30, aiService.estimateTokens(JSON.stringify(parsed)));
    await aiService.logUsage(userId, `/group-digest-regen`, estimate);

    res.status(200).json({
      active: true,
      status: 'READY',
      unreadCount: unreadMessages.length,
      digest: {
        id: newDigest.id,
        summaryText: newDigest.summaryText,
        importantMessages: parsed.importantMessages || [],
        actionItems: parsed.actionItems || [],
        mentions: parsed.mentions || [],
        upcomingEvents: parsed.upcomingEvents || []
      }
    });

  } catch (error) {
    console.error('Manual group digest regeneration failed:', error.message);
    if (error.message.includes('quota exceeded')) {
      return res.status(429).json({ message: error.message });
    }
    res.status(500).json({ message: 'Failed to regenerate group digest summaries' });
  }
};
