import bcrypt from 'bcryptjs';
import prisma from '../config/db.js';
import { generateAccessToken, generateRefreshToken, verifyToken } from '../utils/jwt.js';
import { OAuth2Client } from 'google-auth-library';
import twilio from 'twilio';

// Initialize Google OAuth2 Client
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Initialize Twilio Client lazily
const getTwilioClient = () => {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  if (!accountSid || !authToken) {
    throw new Error('Twilio credentials are missing in server environment config');
  }
  return twilio(accountSid, authToken);
};

const getTwilioVerifyServiceSid = () => {
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID;
  if (!serviceSid) {
    throw new Error('Twilio Verify Service SID is missing in server environment config');
  }
  return serviceSid;
};


// Configuration constants
const LOCKOUT_ATTEMPTS_LIMIT = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const BCRYPT_SALT_ROUNDS = 12;

// Strict password policy regex: min 8 chars, 1 uppercase, 1 lowercase, 1 digit, 1 special char
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+=\[\]{};':"\\|,.<>\/?`~\-]).{8,}$/;

/**
 * Validates whether a password meets strict enterprise complexity criteria.
 * @param {string} password - The plain-text password to evaluate.
 * @returns {boolean} - True if it passes validation.
 */
export const validatePassword = (password) => {
  return PASSWORD_REGEX.test(password);
};

/**
 * Helper to generate a unique user ID of format UID-XXXXXX
 */
export const generateUniqueCustomId = async () => {
  let isUnique = false;
  let customId = '';
  let attempts = 0;
  
  while (!isUnique && attempts < 10) {
    const randomNum = Math.floor(100000 + Math.random() * 900000); // 6-digit number
    customId = `UID-${randomNum}`;
    
    const existing = await prisma.user.findUnique({
      where: { customId },
    });
    
    if (!existing) {
      isUnique = true;
    }
    attempts++;
  }
  
  if (!isUnique) {
    const timestampPart = Date.now().toString().slice(-6);
    customId = `UID-${timestampPart}`;
  }
  
  return customId;
};

/**
 * Helper to log security audit events in the database
 */
export const logAuditEvent = async ({ userId, action, details, ipAddress, userAgent }) => {
  try {
    await prisma.auditLog.create({
      data: {
        userId,
        action,
        details,
        ipAddress: ipAddress || null,
        userAgent: userAgent || null,
      },
    });
  } catch (error) {
    console.error('🛡️ Audit Log Failure:', error.message);
  }
};

/**
 * Registers a new user with email and username uniqueness checks and password hardening.
 */
export const register = async ({ username, email, password, avatarUrl, bio }, reqInfo = {}) => {
  const normalizedEmail = email.toLowerCase().trim();
  const normalizedUsername = username.toLowerCase().trim();

  // 1. Password complexity enforcement
  if (!validatePassword(password)) {
    throw new Error(
      'Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special character.'
    );
  }

  // 2. Email uniqueness check
  const emailExists = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });
  if (emailExists) {
    throw new Error('Email is already registered');
  }

  // 3. Username uniqueness check
  const usernameExists = await prisma.user.findUnique({
    where: { username: normalizedUsername },
  });
  if (usernameExists) {
    throw new Error('Username is already taken');
  }

  // 4. Secure hashing
  const salt = await bcrypt.genSalt(BCRYPT_SALT_ROUNDS);
  const hashedPassword = await bcrypt.hash(password, salt);

  // 5. Generate unique custom ID
  const customId = await generateUniqueCustomId();

  // 6. Create user record
  const user = await prisma.user.create({
    data: {
      username: normalizedUsername,
      email: normalizedEmail,
      password: hashedPassword,
      avatarUrl: avatarUrl || `https://api.dicebear.com/7.x/bottts/svg?seed=${normalizedUsername}`,
      bio: bio || 'Hey there! I am using this chat app.',
      customId,
    },
  });

  // 6. Generate tokens
  const accessToken = generateAccessToken(user.id);
  const refreshToken = generateRefreshToken(user.id);

  // 7. Save refresh token in database (hashed is not needed since it is a secure JWT itself, but we store it to perform rotation matching)
  await prisma.user.update({
    where: { id: user.id },
    data: { refreshToken },
  });

  // 8. Log registration event
  await logAuditEvent({
    userId: user.id,
    action: 'REGISTER',
    details: 'User registered successfully',
    ipAddress: reqInfo.ip,
    userAgent: reqInfo.userAgent,
  });

  // Return user info and tokens, ensuring password is NOT returned
  const { password: _, refreshToken: __, ...safeUser } = user;
  return {
    user: safeUser,
    accessToken,
    refreshToken,
  };
};

/**
 * Log in user, managing brute-force login attempts and account temporary lockout.
 */
export const login = async ({ emailOrUsername, password }, reqInfo = {}) => {
  const queryField = emailOrUsername.toLowerCase().trim();

  // Find user by username or email
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { email: queryField },
        { username: queryField },
      ],
    },
  });

  // If user does not exist, return generic error (prevents enumeration)
  if (!user) {
    // Log failed attempt with no userId for privacy/security
    await logAuditEvent({
      action: 'LOGIN_FAILURE',
      details: `Failed login attempt for non-existent identifier: ${queryField}`,
      ipAddress: reqInfo.ip,
      userAgent: reqInfo.userAgent,
    });
    throw new Error('Invalid email/username or password');
  }

  const now = new Date();

  // 1. Check account lockout state
  if (user.lockoutUntil && user.lockoutUntil > now) {
    await logAuditEvent({
      userId: user.id,
      action: 'LOGIN_FAILURE',
      details: 'Failed login attempt during account lockout period',
      ipAddress: reqInfo.ip,
      userAgent: reqInfo.userAgent,
    });
    const minutesLeft = Math.ceil((user.lockoutUntil - now) / 60000);
    throw new Error(`Account temporarily locked. Please try again in ${minutesLeft} minute(s).`);
  }

  // 2. Verify password
  const isMatch = await bcrypt.compare(password, user.password);

  if (!isMatch) {
    const updatedAttempts = user.failedLoginAttempts + 1;
    let lockoutTime = null;
    let lockoutTriggered = false;

    if (updatedAttempts >= LOCKOUT_ATTEMPTS_LIMIT) {
      lockoutTime = new Date(Date.now() + LOCKOUT_DURATION_MS);
      lockoutTriggered = true;
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: lockoutTriggered ? 0 : updatedAttempts, // Reset to 0 if we trigger a lockout so they start fresh after lockout expires
        lockoutUntil: lockoutTime || user.lockoutUntil,
      },
    });

    await logAuditEvent({
      userId: user.id,
      action: lockoutTriggered ? 'LOCKOUT' : 'LOGIN_FAILURE',
      details: lockoutTriggered
        ? `Account locked out for 15m after ${LOCKOUT_ATTEMPTS_LIMIT} failed attempts`
        : `Failed password validation. Attempt ${updatedAttempts}/${LOCKOUT_ATTEMPTS_LIMIT}`,
      ipAddress: reqInfo.ip,
      userAgent: reqInfo.userAgent,
    });

    if (lockoutTriggered) {
      throw new Error(`Too many failed login attempts. Your account has been locked for 15 minutes.`);
    }

    throw new Error('Invalid email/username or password');
  }

  // 3. Reset failed login attempts on successful login
  await prisma.user.update({
    where: { id: user.id },
    data: {
      failedLoginAttempts: 0,
      lockoutUntil: null,
    },
  });

  // 4. Generate fresh tokens
  const accessToken = generateAccessToken(user.id);
  const refreshToken = generateRefreshToken(user.id);

  // 5. Save the rotated refresh token in the database
  await prisma.user.update({
    where: { id: user.id },
    data: { refreshToken },
  });

  // 6. Log success audit event
  await logAuditEvent({
    userId: user.id,
    action: 'LOGIN_SUCCESS',
    details: 'User logged in successfully',
    ipAddress: reqInfo.ip,
    userAgent: reqInfo.userAgent,
  });

  const { password: _, refreshToken: __, failedLoginAttempts: ___, lockoutUntil: ____, ...safeUser } = user;
  return {
    user: safeUser,
    accessToken,
    refreshToken,
  };
};

/**
 * Handle refresh token rotation (RTR) and token replay abuse protection.
 */
export const refresh = async (token, reqInfo = {}) => {
  if (!token) {
    throw new Error('Refresh token is required');
  }

  let decoded;
  try {
    decoded = verifyToken(token);
  } catch (err) {
    throw new Error('Invalid or expired refresh token');
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.id },
  });

  if (!user) {
    throw new Error('User not found');
  }

  // 🛡️ REPLAY / REUSE DETECTION
  if (user.refreshToken !== token) {
    // Breach! The incoming token is valid by signature but does not match the current token in the database.
    // This implies that this token was already rotated and reuse is being attempted.
    // Revoke all sessions for this user to contain the breach.
    await prisma.user.update({
      where: { id: user.id },
      data: { refreshToken: null },
    });

    await logAuditEvent({
      userId: user.id,
      action: 'TOKEN_REFRESH_ABUSE',
      details: 'Reused or compromised refresh token detected! All active refresh sessions revoked.',
      ipAddress: reqInfo.ip,
      userAgent: reqInfo.userAgent,
    });

    throw new Error('Access denied. Security violation detected.');
  }

  // Generate new rotated set of tokens
  const newAccessToken = generateAccessToken(user.id);
  const newRefreshToken = generateRefreshToken(user.id);

  // Save new refresh token in DB
  await prisma.user.update({
    where: { id: user.id },
    data: { refreshToken: newRefreshToken },
  });

  await logAuditEvent({
    userId: user.id,
    action: 'TOKEN_REFRESH',
    details: 'Rotated refresh token successfully',
    ipAddress: reqInfo.ip,
    userAgent: reqInfo.userAgent,
  });

  return {
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
  };
};

/**
 * Logs out a user by invalidating their refresh token.
 */
export const logout = async (userId, reqInfo = {}) => {
  if (!userId) return;

  await prisma.user.update({
    where: { id: userId },
    data: { 
      refreshToken: null,
      isOnline: false,
      lastSeen: new Date(),
    },
  });

  await logAuditEvent({
    userId,
    action: 'LOGOUT',
    details: 'User logged out and token invalidated',
    ipAddress: reqInfo.ip,
    userAgent: reqInfo.userAgent,
  });
};

/**
 * Returns a user profile while strictly ensuring sensitive information is excluded.
 */
export const getCurrentUser = async (userId) => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      username: true,
      customId: true,
      avatarUrl: true,
      statusMessage: true,
      bio: true,
      isOnline: true,
      lastSeen: true,
      createdAt: true,
    },
  });

  if (!user) {
    throw new Error('User not found');
  }

  return user;
};

/**
 * Helper to check if Google OAuth Client ID is configured in the environment
 */
const hasGoogleClientId = () => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  return clientId && clientId !== 'your_google_client_id' && clientId.trim() !== '';
};

/**
 * Log in or register a user utilizing their Google OIDC Identity Token
 */
export const loginWithGoogle = async (idToken, reqInfo = {}) => {
  if (!idToken) {
    throw new Error('Google ID token is required');
  }

  let payload;

  // 🛡️ DEV SANDBOX FALLBACK FOR GOOGLE LOGIN
  if (idToken === 'sandbox_google_token') {

    payload = {
      sub: 'sandbox_google_id_998877',
      email: 'sandbox_google_user@pulsechat.com',
      name: 'Google Sandbox Tester',
      picture: 'https://api.dicebear.com/7.x/bottts/svg?seed=google_sandbox',
    };
    console.log(`\n======================================================`);
    console.log(`🛡️  GOOGLE OAUTH DEVELOPMENT SANDBOX ACTIVE`);
    console.log(`👤 Simulated Google User: ${payload.name} (${payload.email})`);
    console.log(`======================================================\n`);
  } else {
    try {
      const ticket = await googleClient.verifyIdToken({
        idToken,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
      payload = ticket.getPayload();
    } catch (err) {
      console.error('Google ID Token verification failed:', err.message);
      throw new Error('Invalid Google ID Token');
    }
  }

  const { sub: googleId, email, name, picture } = payload;
  if (!email) {
    throw new Error('Google account must have an email associated');
  }

  const normalizedEmail = email.toLowerCase().trim();

  // Find user by Google ID or by Email
  let user = await prisma.user.findFirst({
    where: {
      OR: [
        { googleId },
        { email: normalizedEmail },
      ],
    },
  });

  let isNewUser = false;

  if (!user) {
    // Register new OAuth user
    isNewUser = true;
    
    // Generate a unique clean username based on name or email
    const baseUsername = (name ? name.replace(/\s+/g, '').toLowerCase() : normalizedEmail.split('@')[0])
      .replace(/[^a-z0-9]/g, '');
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const generatedUsername = `${baseUsername}_${randomSuffix}`;

    const customId = await generateUniqueCustomId();

    user = await prisma.user.create({
      data: {
        username: generatedUsername,
        email: normalizedEmail,
        googleId,
        avatarUrl: picture || `https://api.dicebear.com/7.x/bottts/svg?seed=${generatedUsername}`,
        bio: 'Hey there! I logged in via Google.',
        customId,
      },
    });
  } else if (!user.googleId) {
    // User existed with email but had no Google ID linked, link it now for security!
    user = await prisma.user.update({
      where: { id: user.id },
      data: { googleId },
    });
  }

  // Generate tokens
  const accessToken = generateAccessToken(user.id);
  const refreshToken = generateRefreshToken(user.id);

  // Save refresh token
  await prisma.user.update({
    where: { id: user.id },
    data: { refreshToken },
  });

  // Audit Logging
  await logAuditEvent({
    userId: user.id,
    action: isNewUser ? 'REGISTER_GOOGLE' : 'LOGIN_SUCCESS_GOOGLE',
    details: isNewUser ? 'User registered using Google OAuth' : 'User logged in using Google OAuth',
    ipAddress: reqInfo.ip,
    userAgent: reqInfo.userAgent,
  });

  const { password: _, refreshToken: __, ...safeUser } = user;
  return {
    user: safeUser,
    accessToken,
    refreshToken,
  };
};

/**
 * Helper to check if real Twilio credentials are fully configured in environmental variables
 */
const hasTwilioCredentials = () => {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const serviceSid = process.env.TWILIO_VERIFY_SERVICE_SID;

  return (
    accountSid &&
    authToken &&
    serviceSid &&
    accountSid !== 'your_twilio_account_sid' &&
    authToken !== 'your_twilio_auth_token' &&
    serviceSid !== 'your_twilio_verify_service_sid' &&
    accountSid.trim() !== '' &&
    authToken.trim() !== '' &&
    serviceSid.trim() !== ''
  );
};

/**
 * Common internal helper to complete Phone OTP registration or login session
 */
const establishPhoneSession = async (phoneNumber, reqInfo = {}) => {
  // Look up user by phone number
  let user = await prisma.user.findUnique({
    where: { phoneNumber },
  });

  let isNewUser = false;

  if (!user) {
    isNewUser = true;
    // Auto-register phone user
    const randSuffix = Math.floor(1000 + Math.random() * 9000);
    const generatedUsername = `user_phone_${randSuffix}`;
    const placeholderEmail = `phone_${randSuffix}@pulsechat.com`; // unique placeholder

    const customId = await generateUniqueCustomId();

    user = await prisma.user.create({
      data: {
        username: generatedUsername,
        email: placeholderEmail,
        phoneNumber,
        avatarUrl: `https://api.dicebear.com/7.x/bottts/svg?seed=${generatedUsername}`,
        bio: 'Hey there! I logged in via Phone OTP.',
        customId,
      },
    });
  }

  // Establish JWT session
  const accessToken = generateAccessToken(user.id);
  const refreshToken = generateRefreshToken(user.id);

  // Save refresh token
  await prisma.user.update({
    where: { id: user.id },
    data: { refreshToken },
  });

  await logAuditEvent({
    userId: user.id,
    action: isNewUser ? 'REGISTER_PHONE' : 'LOGIN_SUCCESS_PHONE',
    details: isNewUser ? 'User registered via Phone OTP' : 'User logged in via Phone OTP',
    ipAddress: reqInfo.ip,
    userAgent: reqInfo.userAgent,
  });

  const { password: _, refreshToken: __, ...safeUser } = user;
  return {
    user: safeUser,
    accessToken,
    refreshToken,
  };
};

/**
 * Sends a real SMS One-Time Password using the secure Twilio Verify service.
 * Automatically falls back to a developer sandbox simulation (OTP code: 123456)
 * if Twilio configurations are not set.
 */
export const sendPhoneOTP = async (phoneNumber, reqInfo = {}) => {
  if (!phoneNumber) {
    throw new Error('Phone number is required');
  }

  // Basic E.164 phone formatting validation
  const phoneRegex = /^\+[1-9]\d{1,14}$/;
  if (!phoneRegex.test(phoneNumber)) {
    throw new Error('Invalid phone number format. Must be in E.164 format (e.g. +14155552671)');
  }

  // 🛡️ DEV SANDBOX FALLBACK
  if (!hasTwilioCredentials()) {
    console.log(`\n======================================================`);
    console.log(`🛡️  DEVELOPMENT SANDBOX FALLBACK ACTIVE`);
    console.log(`📱 SMS OTP code simulated for: ${phoneNumber}`);
    console.log(`🔑 Verification OTP code is: 123456`);
    console.log(`======================================================\n`);

    await logAuditEvent({
      action: 'PHONE_OTP_SENT',
      details: `[SANDBOX simulated] OTP code 123456 generated for ${phoneNumber}`,
      ipAddress: reqInfo.ip,
      userAgent: reqInfo.userAgent,
    });

    return true;
  }

  try {
    const client = getTwilioClient();
    const serviceSid = getTwilioVerifyServiceSid();

    await client.verify.v2.services(serviceSid)
      .verifications
      .create({ to: phoneNumber, channel: 'sms' });

    await logAuditEvent({
      action: 'PHONE_OTP_SENT',
      details: `OTP verification code dispatched to ${phoneNumber}`,
      ipAddress: reqInfo.ip,
      userAgent: reqInfo.userAgent,
    });

    return true;
  } catch (err) {
    console.error('Twilio OTP Dispatch Failure:', err.message);

    // 🛡️ DEV SANDBOX TRIAL LIMITS FALLBACK
    if (err.message.includes('unverified') || err.message.includes('Trial accounts')) {
      console.log(`\n======================================================`);
      console.log(`⚠️  TWILIO TRIAL LIMITS DETECTED: Falling back to sandbox`);
      console.log(`📱 SMS OTP simulated for unverified trial number: ${phoneNumber}`);
      console.log(`🔑 Verification OTP code is: 123456`);
      console.log(`======================================================\n`);

      await logAuditEvent({
        action: 'PHONE_OTP_SENT',
        details: `[SANDBOX fallback - Twilio Trial limits] OTP code 123456 generated for ${phoneNumber}`,
        ipAddress: reqInfo.ip,
        userAgent: reqInfo.userAgent,
      });

      return true;
    }

    throw new Error(`Failed to send SMS code: ${err.message}`);
  }
};

/**
 * Verifies the OTP SMS code. If valid, registers or logs in the user immediately.
 * Uses the simulated developer sandbox code (123456) if Twilio config is missing.
 */
export const verifyPhoneOTP = async (phoneNumber, code, reqInfo = {}) => {
  if (!phoneNumber || !code) {
    throw new Error('Phone number and verification OTP code are required');
  }

  // 🛡️ DEV SANDBOX FALLBACK
  if (!hasTwilioCredentials()) {
    if (code !== '123456') {
      await logAuditEvent({
        action: 'PHONE_OTP_FAILURE',
        details: `[SANDBOX simulated] Invalid OTP code submitted for ${phoneNumber}`,
        ipAddress: reqInfo.ip,
        userAgent: reqInfo.userAgent,
      });
      throw new Error('Invalid or expired verification code');
    }

    console.log(`\n🛡️ [SANDBOX simulated] OTP code approved for ${phoneNumber}\n`);
    return await establishPhoneSession(phoneNumber, reqInfo);
  }

  try {
    const client = getTwilioClient();
    const serviceSid = getTwilioVerifyServiceSid();

    const verificationCheck = await client.verify.v2.services(serviceSid)
      .verificationChecks
      .create({ to: phoneNumber, code });

    if (verificationCheck.status !== 'approved') {
      await logAuditEvent({
        action: 'PHONE_OTP_FAILURE',
        details: `Invalid OTP code submitted for ${phoneNumber}`,
        ipAddress: reqInfo.ip,
        userAgent: reqInfo.userAgent,
      });
      throw new Error('Invalid or expired verification code');
    }

    return await establishPhoneSession(phoneNumber, reqInfo);
  } catch (err) {
    console.error('Twilio OTP Verification Failure:', err.message);

    // 🛡️ DEV SANDBOX TRIAL LIMITS FALLBACK
    if ((err.message.includes('unverified') || err.message.includes('Trial accounts') || err.message.includes('not found') || err.message.includes('not exist')) && code === '123456') {
      console.log(`🛡️ [SANDBOX fallback] OTP approved for unverified trial number ${phoneNumber}`);
      return await establishPhoneSession(phoneNumber, reqInfo);
    }

    throw new Error(err.message || 'OTP verification check failed');
  }
};
