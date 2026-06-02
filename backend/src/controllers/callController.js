import prisma from '../config/db.js';

/**
 * Retrieves the call log history for the authenticated user.
 * Fetches all calls where the user was a participant, ordered by creation date.
 */
export const getCallHistory = async (req, res) => {
  const userId = req.user.id;

  try {
    const calls = await prisma.call.findMany({
      where: {
        OR: [
          { callerId: userId },
          { receiverId: userId },
          {
            participants: {
              some: { userId: userId },
            },
          },
        ],
      },
      include: {
        participants: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 50, // Limit to recent 50 calls
    });

    // Format the response for cleaner consumption by the client
    const formattedHistory = calls.map((call) => {
      const isCaller = call.callerId === userId;
      // Find the opposite participant
      const peerParticipant = call.participants.find(p => p.userId !== userId);
      const peer = peerParticipant ? peerParticipant.user : null;

      return {
        id: call.id,
        type: call.type,
        status: call.status,
        startTime: call.startTime,
        endTime: call.endTime,
        duration: call.duration,
        createdAt: call.createdAt,
        isOutgoing: isCaller,
        peer: peer || { id: isCaller ? call.receiverId : call.callerId, username: 'Unknown User' },
      };
    });

    res.json(formattedHistory);
  } catch (error) {
    console.error('Error fetching call history:', error.message);
    res.status(500).json({ message: 'Internal server error while retrieving call logs' });
  }
};

/**
 * Provides WebRTC ICE (STUN/TURN) Server Configurations.
 * Uses environment variables for premium deployments (Coturn/Xirsys) and falls back to Google's public STUN.
 */
export const getIceServers = async (req, res) => {
  try {
    // If production TURN configuration is defined in environment variables, prioritize it
    if (process.env.TURN_URL && process.env.TURN_USERNAME && process.env.TURN_PASSWORD) {
      return res.json({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          {
            urls: process.env.TURN_URL,
            username: process.env.TURN_USERNAME,
            credential: process.env.TURN_PASSWORD,
          },
        ],
      });
    }

    // Default static public STUN servers for local development and direct P2P connections
    res.json({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        { urls: 'stun:stun3.l.google.com:19302' },
        { urls: 'stun:stun4.l.google.com:19302' },
      ],
    });
  } catch (error) {
    console.error('Error serving ICE config:', error.message);
    res.status(500).json({ message: 'Failed to retrieve ICE server configuration' });
  }
};
