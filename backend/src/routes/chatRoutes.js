import express from 'express';
import {
  accessChat,
  getChats,
  createGroupChat,
} from '../controllers/chatController.js';
import { protect } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.route('/')
  .post(protect, accessChat)
  .get(protect, getChats);

router.post('/group', protect, createGroupChat);

export default router;
