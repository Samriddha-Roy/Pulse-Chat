import messageService from '../services/messageService.js';
import prisma from '../config/db.js';

// @desc    Send a new message
// @route   POST /api/messages
// @access  Private
export const sendMessage = async (req, res) => {
  const { content, conversationId, fileUrl, fileName, fileType, fileSize } = req.body;
  const senderId = req.user.id;

  if (!conversationId) {
    return res.status(400).json({ message: 'Conversation ID is required' });
  }

  if (!content && !fileUrl) {
    return res.status(400).json({ message: 'Content or File is required' });
  }

  try {
    const message = await messageService.createMessage(senderId, conversationId, content, {
      fileUrl,
      fileName,
      fileType,
      fileSize,
    });

    // Broadcast real-time message via Socket.IO to personal rooms of all participants
    if (req.io) {
      try {
        const participants = await prisma.participant.findMany({
          where: { conversationId },
          select: { userId: true }
        });
        
        participants.forEach(p => {
          req.io.to(`user_${p.userId}`).emit('receive_message', message);
          req.io.to(`user_${p.userId}`).emit('message_received', message);
        });
      } catch (err) {
        console.error('Failed to broadcast REST message via socket:', err);
      }
    }

    res.status(201).json(message);
  } catch (error) {
    console.error('Send message error:', error.message);
    
    if (error.message.includes('Not authorized')) {
      return res.status(403).json({ message: error.message });
    }
    
    res.status(500).json({ message: 'Server error during message creation' });
  }
};

// @desc    Get messages for a specific conversation (supports cursor pagination)
// @route   GET /api/messages/:conversationId
// @access  Private
export const getMessages = async (req, res) => {
  const { conversationId } = req.params;
  const currentUserId = req.user.id;
  const limit = parseInt(req.query.limit) || 40;
  const skip = parseInt(req.query.skip) || 0;
  const cursor = req.query.cursor || null;
  const wantsPagination = req.query.paginated === 'true' || !!cursor;

  try {
    const result = await messageService.getConversationMessages(
      currentUserId,
      conversationId,
      limit,
      cursor,
      skip
    );

    if (wantsPagination) {
      res.json(result);
    } else {
      res.json(result.messages);
    }
  } catch (error) {
    console.error('Get messages error:', error.message);
    
    if (error.message.includes('Not authorized')) {
      return res.status(403).json({ message: error.message });
    }
    
    res.status(500).json({ message: 'Server error during history query' });
  }
};

// @desc    Mark all messages in a conversation as read (except those sent by self)
// @route   PUT /api/messages/:conversationId/read
// @access  Private
export const markMessagesAsRead = async (req, res) => {
  const { conversationId } = req.params;
  const currentUserId = req.user.id;

  try {
    await messageService.markConversationAsRead(currentUserId, conversationId);

    // Broadcast real-time read receipt via Socket.IO to the room
    if (req.io) {
      req.io.to(conversationId).emit('messages_read', {
        conversationId,
        readerId: currentUserId,
      });
    }

    res.json({ message: 'Messages marked as read successfully' });
  } catch (error) {
    console.error('Mark read error:', error.message);
    
    if (error.message.includes('Not authorized')) {
      return res.status(403).json({ message: error.message });
    }
    
    res.status(500).json({ message: 'Server error during read-receipt update' });
  }
};
