import { verifyToken } from '../utils/jwt.js';
import prisma from '../config/db.js';

export const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    try {
      // Get token from header
      token = req.headers.authorization.split(' ')[1];

      // Verify token using our central JWT utility
      const decoded = verifyToken(token);

      // Get user from the token, exclude password
      const user = await prisma.user.findUnique({
        where: { id: decoded.id },
        select: {
          id: true,
          email: true,
          username: true,
          avatarUrl: true,
          statusMessage: true,
          bio: true,
          isOnline: true,
          lastSeen: true,
          lockoutUntil: true,
          refreshToken: true, // We include refreshToken to check session validity
        },
      });

      if (!user) {
        return res.status(401).json({ message: 'Not authorized, user not found' });
      }

      // Check if session has been invalidated (e.g. user logged out)
      if (!user.refreshToken) {
        return res.status(401).json({ message: 'Not authorized, session expired or logged out' });
      }

      // Check if user is locked out (e.g. session invalidated or account locked)
      if (user.lockoutUntil && user.lockoutUntil > new Date()) {
        return res.status(403).json({ message: 'Account is temporarily locked.' });
      }

      // Strip sensitive fields before attaching to request
      const { lockoutUntil, refreshToken, ...safeUser } = user;
      req.user = safeUser;
      return next();
    } catch (error) {
      console.error('Auth middleware error:', error.message);
      
      // Send a clear token-failed indicator for client interceptors to handle (like a 401)
      return res.status(401).json({ message: 'Not authorized, token failed' });
    }
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }
};

