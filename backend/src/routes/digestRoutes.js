import express from 'express';
import { 
  getGroupDigest, 
  markDigestAsRead, 
  regenerateGroupDigest 
} from '../controllers/digestController.js';
import { protect } from '../middlewares/authMiddleware.js';

const router = express.Router();

// Fetch or trigger unread digest summary
router.get('/:conversationId', protect, getGroupDigest);

// Mark digest as read
router.post('/:digestId/read', protect, markDigestAsRead);

// Regenerate summary card fresh
router.post('/:conversationId/regenerate', protect, regenerateGroupDigest);

export default router;
