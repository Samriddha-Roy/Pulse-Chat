import prisma from '../config/db.js';

// @desc    Create or retrieve a direct 1-to-1 chat
// @route   POST /api/chats
// @access  Private
export const accessChat = async (req, res) => {
  const { userId } = req.body; // The user we want to chat with
  const currentUserId = req.user.id;

  if (!userId) {
    return res.status(400).json({ message: 'User ID is required' });
  }

  try {
    // Check if a direct chat between these two users already exists
    const existingChat = await prisma.conversation.findFirst({
      where: {
        isGroup: false,
        AND: [
          { participants: { some: { userId: currentUserId } } },
          { participants: { some: { userId: userId } } },
        ],
      },
      include: {
        participants: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
                email: true,
                avatarUrl: true,
                statusMessage: true,
                isOnline: true,
                lastSeen: true,
              },
            },
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (existingChat) {
      return res.json(existingChat);
    }

    // Otherwise, create a new direct conversation
    const newConversation = await prisma.conversation.create({
      data: {
        isGroup: false,
        participants: {
          create: [
            { userId: currentUserId },
            { userId: userId },
          ],
        },
      },
      include: {
        participants: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
                email: true,
                avatarUrl: true,
                statusMessage: true,
                isOnline: true,
                lastSeen: true,
              },
            },
          },
        },
        messages: {
          take: 1,
        },
      },
    });

    res.status(201).json(newConversation);
  } catch (error) {
    console.error('Access chat error:', error);
    res.status(500).json({ message: 'Server error during conversation creation' });
  }
};

// @desc    Get all conversations for the logged-in user
// @route   GET /api/chats
// @access  Private
export const getChats = async (req, res) => {
  const currentUserId = req.user.id;

  try {
    const chats = await prisma.conversation.findMany({
      where: {
        participants: {
          some: { userId: currentUserId },
        },
      },
      include: {
        participants: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
                email: true,
                avatarUrl: true,
                statusMessage: true,
                isOnline: true,
                lastSeen: true,
              },
            },
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1, // Get the latest message for preview
        },
      },
      orderBy: {
        updatedAt: 'desc', // Sort conversations by recent activity
      },
    });

    // Map chats to add unread message count for current user
    const formattedChats = await Promise.all(
      chats.map(async (chat) => {
        const unreadCount = await prisma.message.count({
          where: {
            conversationId: chat.id,
            senderId: { not: currentUserId },
            isRead: false,
          },
        });
        return {
          ...chat,
          unreadCount,
        };
      })
    );

    res.json(formattedChats);
  } catch (error) {
    console.error('Get chats error:', error);
    res.status(500).json({ message: 'Server error retrieving conversation list' });
  }
};

// @desc    Create a new group chat
// @route   POST /api/chats/group
// @access  Private
export const createGroupChat = async (req, res) => {
  const { name, userIds, description } = req.body; // Array of user IDs to include
  const currentUserId = req.user.id;

  if (!name || !userIds || !Array.isArray(userIds) || userIds.length < 1) {
    return res.status(400).json({ message: 'Group name and at least one other participant are required' });
  }

  // Ensure current user is included in participants
  const uniqueUserIds = Array.from(new Set([...userIds, currentUserId]));

  try {
    const groupChat = await prisma.conversation.create({
      data: {
        name,
        isGroup: true,
        description: description || "Welcome to the group!",
        avatarUrl: `https://api.dicebear.com/7.x/identicon/svg?seed=${name}`,
        participants: {
          create: uniqueUserIds.map((id) => ({
            userId: id,
          })),
        },
      },
      include: {
        participants: {
          include: {
            user: {
              select: {
                id: true,
                username: true,
                email: true,
                avatarUrl: true,
                statusMessage: true,
                isOnline: true,
                lastSeen: true,
              },
            },
          },
        },
        messages: {
          take: 1,
        },
      },
    });

    res.status(201).json(groupChat);
  } catch (error) {
    console.error('Create group error:', error);
    res.status(500).json({ message: 'Server error during group creation' });
  }
};
