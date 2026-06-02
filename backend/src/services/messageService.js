import prisma from '../config/db.js';

class MessageService {
  /**
   * Save a new message in the database
   * @param {string} senderId - ID of the message sender
   * @param {string} conversationId - ID of the conversation
   * @param {string} content - Message content text
   * @returns {Promise<object>} The created message with sender information
   */
  async createMessage(senderId, conversationId, content, fileData = {}) {
    // 1. Verify participant membership in conversation
    const participant = await prisma.participant.findFirst({
      where: {
        userId: senderId,
        conversationId: conversationId,
      },
    });

    if (!participant) {
      throw new Error('Not authorized to send messages to this conversation');
    }

    // 2. Save message
    const message = await prisma.message.create({
      data: {
        content: content || null,
        conversationId,
        senderId,
        fileUrl: fileData.fileUrl || null,
        fileName: fileData.fileName || null,
        fileType: fileData.fileType || null,
        fileSize: fileData.fileSize ? parseInt(fileData.fileSize) : null,
      },
      include: {
        sender: {
          select: {
            id: true,
            username: true,
            email: true,
            avatarUrl: true,
          },
        },
      },
    });

    // 3. Touch conversation's updatedAt to bubble it to the top of chat lists
    await prisma.conversation.update({
      where: { id: conversationId },
      data: { updatedAt: new Date() },
    });

    return message;
  }

  /**
   * Retrieve messages for a conversation using efficient cursor-based pagination
   * @param {string} userId - ID of the requesting user
   * @param {string} conversationId - ID of the conversation
   * @param {number} limit - Maximum number of messages to retrieve
   * @param {string} cursor - ID of the message to act as page anchor
   * @param {number} skip - Fallback offset
   * @returns {Promise<object>} Object containing messages, nextCursor, and hasMore fields
   */
  async getConversationMessages(userId, conversationId, limit = 40, cursor = null, skip = 0) {
    // 1. Confirm the user is a participant of the conversation
    const isParticipant = await prisma.participant.findFirst({
      where: {
        userId,
        conversationId,
      },
    });

    if (!isParticipant) {
      throw new Error('Not authorized to access these message archives');
    }

    // 2. Fetch limit + 1 messages to determine if there is a next page
    const messages = await prisma.message.findMany({
      where: { conversationId },
      include: {
        sender: {
          select: {
            id: true,
            username: true,
            email: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : { skip }),
    });

    const hasMore = messages.length > limit;
    const paginatedMessages = hasMore ? messages.slice(0, limit) : messages;

    // Return chronological order, next cursor (id of the oldest message in current page), and hasMore flag
    return {
      messages: paginatedMessages.reverse(),
      nextCursor: hasMore ? paginatedMessages[paginatedMessages.length - 1].id : null,
      hasMore,
    };
  }

  /**
   * Mark all unread messages in a conversation as read by the user (except those sent by self)
   * @param {string} userId - ID of the user reading the messages
   * @param {string} conversationId - ID of the conversation
   * @returns {Promise<object>} The update count result
   */
  async markConversationAsRead(userId, conversationId) {
    // 1. Confirm the user is a participant of the conversation
    const isParticipant = await prisma.participant.findFirst({
      where: {
        userId,
        conversationId,
      },
    });

    if (!isParticipant) {
      throw new Error('Not authorized to update read status');
    }

    // 2. Update status of messages sent by other participants
    return await prisma.message.updateMany({
      where: {
        conversationId,
        senderId: { not: userId },
        isRead: false,
      },
      data: {
        isRead: true,
      },
    });
  }
}

export default new MessageService();
