import prisma from '../config/db.js';

export const getVoiceRooms = async (req, res) => {
  const { includePrivate } = req.query;
  try {
    const rooms = await prisma.voiceRoom.findMany({
      where: includePrivate === 'true' ? {} : { isPublic: true },
      include: {
        _count: {
          select: { members: true }
        },
        members: {
          include: {
            user: {
              select: { id: true, username: true, avatarUrl: true }
            }
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });
    res.json(rooms);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching voice rooms', error: error.message });
  }
};

export const createVoiceRoom = async (req, res) => {
  const { name, description, icon, maxParticipants, isPublic } = req.body;
  const userId = req.user.id;

  try {
    const room = await prisma.voiceRoom.create({
      data: {
        name,
        description,
        icon,
        ownerId: userId,
        maxParticipants: maxParticipants || 50,
        isPublic: isPublic !== undefined ? isPublic : true
      }
    });
    res.status(201).json(room);
  } catch (error) {
    res.status(500).json({ message: 'Error creating voice room', error: error.message });
  }
};

export const deleteVoiceRoom = async (req, res) => {
  const { id } = req.params;
  const userId = req.user.id;

  try {
    const room = await prisma.voiceRoom.findUnique({ where: { id } });
    if (!room) return res.status(404).json({ message: 'Room not found' });
    if (room.ownerId !== userId) return res.status(403).json({ message: 'Not authorized to delete this room' });

    await prisma.voiceRoom.delete({ where: { id } });
    res.json({ message: 'Room deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting voice room', error: error.message });
  }
};
