import prisma from '../config/db.js';
import * as authService from '../services/authService.js';

const COOKIE_NAME = 'refreshToken';

/**
 * Helper to build production-grade secure cookie options
 */
const getCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
});

// @desc    Register a new user
// @route   POST /api/auth/register
// @access  Public
export const registerUser = async (req, res) => {
  const { username, email, password, avatarUrl, bio } = req.body;

  if (!username || !email || !password) {
    return res.status(400).json({ message: 'Please provide all required fields' });
  }

  try {
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    // Invoke auth service
    const result = await authService.register(
      { username, email, password, avatarUrl, bio },
      { ip, userAgent }
    );

    // Set refresh token in HTTP-only cookie
    res.cookie(COOKIE_NAME, result.refreshToken, getCookieOptions());

    // Respond to client (omit password and refresh token fields)
    res.status(201).json({
      id: result.user.id,
      username: result.user.username,
      email: result.user.email,
      customId: result.user.customId,
      avatarUrl: result.user.avatarUrl,
      bio: result.user.bio,
      statusMessage: result.user.statusMessage,
      token: result.accessToken, // legacy support for state managers
      accessToken: result.accessToken,
    });
  } catch (error) {
    console.error('Register controller error:', error.message);
    res.status(400).json({ message: error.message || 'Server error during registration' });
  }
};

// @desc    Authenticate user & get tokens
// @route   POST /api/auth/login
// @access  Public
export const loginUser = async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: 'Please provide email and password' });
  }

  try {
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    // Invoke login logic in service
    const result = await authService.login(
      { emailOrUsername: email, password },
      { ip, userAgent }
    );

    // Set refresh token in secure HTTP-only cookie
    res.cookie(COOKIE_NAME, result.refreshToken, getCookieOptions());

    res.json({
      id: result.user.id,
      username: result.user.username,
      email: result.user.email,
      customId: result.user.customId,
      avatarUrl: result.user.avatarUrl,
      bio: result.user.bio,
      statusMessage: result.user.statusMessage,
      token: result.accessToken, // legacy support for state managers
      accessToken: result.accessToken,
    });
  } catch (error) {
    console.error('Login controller error:', error.message);
    
    // Distinguish between lockout (403 Forbidden) and invalid credentials (401 Unauthorized)
    const status = error.message.includes('locked') ? 403 : 401;
    res.status(status).json({ message: error.message || 'Invalid email/username or password' });
  }
};

// @desc    Refresh session tokens
// @route   POST /api/auth/refresh
// @access  Public
export const refreshSession = async (req, res) => {
  // Extract refresh token from cookie, fall back to body for legacy clients
  const token = req.cookies?.refreshToken || req.body?.refreshToken;

  if (!token) {
    return res.status(401).json({ message: 'Refresh token is required' });
  }

  try {
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    // Invoke refresh rotation logic
    const result = await authService.refresh(token, { ip, userAgent });

    // Rotate/set updated refresh token in cookie
    res.cookie(COOKIE_NAME, result.refreshToken, getCookieOptions());

    res.json({
      accessToken: result.accessToken,
      token: result.accessToken, // legacy support for state managers
    });
  } catch (error) {
    console.error('Token refresh execution failed:', error.message);
    
    // Clear cookies upon invalid/stale attempts
    res.clearCookie(COOKIE_NAME);
    res.status(401).json({ message: error.message || 'Invalid or expired refresh token' });
  }
};

// @desc    Log out user & invalidate session
// @route   POST /api/auth/logout
// @access  Public/Private
export const logoutUser = async (req, res) => {
  try {
    let userId = req.user?.id;
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    // Fallback: manually parse bearer token if request bypasses middleware or req.user is missing
    if (!userId && req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      try {
        const token = req.headers.authorization.split(' ')[1];
        const decoded = authService.verifyToken(token);
        userId = decoded.id;
      } catch (e) {
        // Silent catch
      }
    }

    if (userId) {
      await authService.logout(userId, { ip, userAgent });
    } else {
      // Fallback: decode refresh token if user calls logout with only cookies
      const token = req.cookies?.refreshToken;
      if (token) {
        try {
          const decoded = authService.verifyToken(token);
          await authService.logout(decoded.id, { ip, userAgent });
        } catch (e) {
          // Silent catch if token verification fails on logout
        }
      }
    }

    // Invalidate secure cookie
    res.clearCookie(COOKIE_NAME);
    res.json({ message: 'Session logged out and cleared successfully' });
  } catch (error) {
    console.error('Logout controller error:', error.message);
    res.status(500).json({ message: 'Server error during logout' });
  }
};

// @desc    Get current user profile
// @route   GET /api/auth/profile or /api/auth/me
// @access  Private
export const getUserProfile = async (req, res) => {
  try {
    const user = await authService.getCurrentUser(req.user.id);
    res.json(user);
  } catch (error) {
    console.error('Profile controller error:', error.message);
    res.status(404).json({ message: error.message || 'User not found' });
  }
};

// @desc    Search for users to start chat
// @route   GET /api/auth/search
// @access  Private
export const searchUsers = async (req, res) => {
  const { query } = req.query;
  const currentUserId = req.user.id;

  if (!query) {
    return res.status(400).json({ message: 'Search query is required' });
  }

  try {
    const users = await prisma.user.findMany({
      where: {
        AND: [
          {
            OR: [
              { username: { contains: query } },
              { email: { contains: query } },
              { customId: { contains: query } },
            ],
          },
          {
            id: { not: currentUserId }, // Exclude self from search
          },
        ],
      },
      select: {
        id: true,
        username: true,
        email: true,
        customId: true,
        avatarUrl: true,
        bio: true,
        statusMessage: true,
        isOnline: true,
        lastSeen: true,
      },
      take: 10,
    });

    res.json(users);
  } catch (error) {
    console.error('Search users error:', error);
    res.status(500).json({ message: 'Server error during user search' });
  }
};

// @desc    Authenticate user using Google OIDC token
// @route   POST /api/auth/google
// @access  Public
export const googleLogin = async (req, res) => {
  const { idToken } = req.body;

  if (!idToken) {
    return res.status(400).json({ message: 'Google ID token is required' });
  }

  try {
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    const result = await authService.loginWithGoogle(idToken, { ip, userAgent });

    // Set secure cookie
    res.cookie(COOKIE_NAME, result.refreshToken, getCookieOptions());

    res.status(200).json({
      id: result.user.id,
      username: result.user.username,
      email: result.user.email,
      customId: result.user.customId,
      avatarUrl: result.user.avatarUrl,
      bio: result.user.bio,
      statusMessage: result.user.statusMessage,
      token: result.accessToken, // legacy support
      accessToken: result.accessToken,
    });
  } catch (error) {
    console.error('Google OAuth Login controller error:', error.message);
    res.status(400).json({ message: error.message || 'Google Authentication failed' });
  }
};

// @desc    Dispatch SMS OTP code via Twilio Verify
// @route   POST /api/auth/phone/send-otp
// @access  Public
export const sendOTP = async (req, res) => {
  const { phoneNumber } = req.body;

  if (!phoneNumber) {
    return res.status(400).json({ message: 'Phone number is required' });
  }

  try {
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    await authService.sendPhoneOTP(phoneNumber, { ip, userAgent });
    res.status(200).json({ message: 'Verification code sent successfully' });
  } catch (error) {
    console.error('Send Phone OTP controller error:', error.message);
    res.status(400).json({ message: error.message || 'Failed to dispatch verification code' });
  }
};

// @desc    Verify SMS OTP and authenticate user
// @route   POST /api/auth/phone/verify-otp
// @access  Public
export const verifyOTP = async (req, res) => {
  const { phoneNumber, code } = req.body;

  if (!phoneNumber || !code) {
    return res.status(400).json({ message: 'Phone number and verification code are required' });
  }

  try {
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;
    const userAgent = req.headers['user-agent'];

    const result = await authService.verifyPhoneOTP(phoneNumber, code, { ip, userAgent });

    // Set secure cookie
    res.cookie(COOKIE_NAME, result.refreshToken, getCookieOptions());

    res.status(200).json({
      id: result.user.id,
      username: result.user.username,
      email: result.user.email,
      customId: result.user.customId,
      phoneNumber: result.user.phoneNumber,
      avatarUrl: result.user.avatarUrl,
      bio: result.user.bio,
      statusMessage: result.user.statusMessage,
      token: result.accessToken, // legacy support
      accessToken: result.accessToken,
    });
  } catch (error) {
    console.error('Verify Phone OTP controller error:', error.message);
    res.status(400).json({ message: error.message || 'Verification check failed' });
  }
};

