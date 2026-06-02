import express from 'express';
import { getVoiceRooms, createVoiceRoom, deleteVoiceRoom } from '../controllers/voiceRoomController.js';
import { protect } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.get('/', protect, getVoiceRooms);
router.post('/', protect, createVoiceRoom);
router.delete('/:id', protect, deleteVoiceRoom);

export default router;
