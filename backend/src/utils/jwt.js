import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'supersecretchatkey1234!@#';

/**
 * Generates a short-lived access token (expires in 15 minutes)
 * @param {string} userId - The unique identifier of the user
 * @returns {string} - The signed JWT access token
 */
export const generateAccessToken = (userId) => {
  return jwt.sign({ id: userId }, JWT_SECRET, {
    expiresIn: '15m',
  });
};

/**
 * Generates a long-lived refresh token (expires in 7 days)
 * @param {string} userId - The unique identifier of the user
 * @returns {string} - The signed JWT refresh token
 */
export const generateRefreshToken = (userId) => {
  return jwt.sign({ id: userId }, JWT_SECRET, {
    expiresIn: '7d',
  });
};

/**
 * Verifies and decodes a given JWT token
 * @param {string} token - The JWT token to verify
 * @returns {object} - The decoded JWT payload
 * @throws {Error} - If token is expired or signature is invalid
 */
export const verifyToken = (token) => {
  return jwt.verify(token, JWT_SECRET);
};
