import express from 'express';
import { 
  processAICommand, 
  getAIUsageStats, 
  requestSummary, 
  getJobStatus, 
  getLatestSummaries,
  getSmartReplies,
  translateMessage,
  translateConversationBatch
} from '../controllers/aiController.js';
import { protect } from '../middlewares/authMiddleware.js';

const router = express.Router();

// SSE Stream execution route
router.post('/command', protect, processAICommand);

// Retrieve daily usage stats
router.get('/usage', protect, getAIUsageStats);

// Conversation background summary routes
router.post('/summary', protect, requestSummary);
router.get('/summary/job/:jobId', protect, getJobStatus);
router.get('/summary/latest/:conversationId', protect, getLatestSummaries);

// Smart Reply route
router.post('/smart-replies', protect, getSmartReplies);

// Translation routes
router.post('/translate', protect, translateMessage);
router.post('/translate/batch', protect, translateConversationBatch);

export default router;
