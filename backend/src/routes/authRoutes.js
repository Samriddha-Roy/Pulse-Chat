import express from 'express';
import {
  registerUser,
  loginUser,
  refreshSession,
  logoutUser,
  getUserProfile,
  searchUsers,
  googleLogin,
  sendOTP,
  verifyOTP,
} from '../controllers/authController.js';
import { protect } from '../middlewares/authMiddleware.js';

const router = express.Router();

router.post('/register', registerUser);
router.post('/login', loginUser);
router.post('/refresh', refreshSession);
router.post('/logout', protect, logoutUser);
router.get('/me', protect, getUserProfile);
router.get('/profile', protect, getUserProfile);
router.get('/search', protect, searchUsers);

// Google Identity & Twilio Phone OTP routes
router.post('/google', googleLogin);
router.post('/phone/send-otp', sendOTP);
router.post('/phone/verify-otp', verifyOTP);

export default router;
