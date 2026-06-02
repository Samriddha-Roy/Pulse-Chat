import express from 'express';
import { getCallHistory, getIceServers } from '../controllers/callController.js';
import { protect } from '../middlewares/authMiddleware.js';

const router = express.Router();

// Fetch authenticated user's call logs
router.get('/history', protect, getCallHistory);

// Retrieve ICE (STUN/TURN) servers for WebRTC initialization
router.get('/ice-servers', protect, getIceServers);

export default router;
