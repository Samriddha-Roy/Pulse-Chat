import express from 'express';
import { 
  getActiveMeeting, 
  getMeetingNotes, 
  generateNotes, 
  exportMarkdown, 
  exportPDF, 
  shareNotesToChat 
} from '../controllers/meetingController.js';
import { protect } from '../middlewares/authMiddleware.js';

const router = express.Router();

// Fetch/create active meeting session
router.get('/active/:roomId', protect, getActiveMeeting);

// Fetch meeting notes
router.get('/:meetingId/notes', protect, getMeetingNotes);

// Trigger manual notes compilation
router.post('/:meetingId/notes/generate', protect, generateNotes);

// Exporters
router.get('/:meetingId/export/markdown', protect, exportMarkdown);
router.get('/:meetingId/export/pdf', protect, exportPDF);

// Share notes to chat conversation feed
router.post('/:meetingId/share', protect, shareNotesToChat);

export default router;
