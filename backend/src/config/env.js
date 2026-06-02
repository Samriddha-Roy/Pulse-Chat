import dotenv from 'dotenv';
dotenv.config();

/**
 * Asserts that required environment variables are set and cryptographically secure in production mode.
 */
export const validateEnvironment = () => {
  const isProd = process.env.NODE_ENV === 'production';

  // 1. Assert DATABASE_URL is set
  if (!process.env.DATABASE_URL) {
    console.error('❌ CRITICAL ERROR: DATABASE_URL environment variable is missing.');
    process.exit(1);
  }

  // 2. Validate JWT_SECRET
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret) {
    if (isProd) {
      console.error('❌ CRITICAL ERROR: JWT_SECRET environment variable is missing in production.');
      process.exit(1);
    } else {
      console.warn('⚠️ WARNING: JWT_SECRET environment variable is missing. Utilizing insecure fallback.');
    }
  } else {
    // Check for insecure defaults in production
    const insecureDefaults = ['supersecretchatkey1234!@#', 'secret', 'default', '123456'];
    if (isProd) {
      if (insecureDefaults.includes(jwtSecret)) {
        console.error('❌ SECURE HEADS UP: Using insecure default JWT_SECRET in production is prohibited.');
        process.exit(1);
      }
      if (jwtSecret.length < 32) {
        console.error('❌ SECURE HEADS UP: JWT_SECRET is too weak (must be at least 32 characters in production).');
        process.exit(1);
      }
    }
  }

  // 3. Optional AI Assistant Warning Logs
  if (!process.env.AI_API_KEY || process.env.AI_API_KEY === 'mock-key-for-development') {
    console.warn('⚠️ WARNING: AI_API_KEY is not configured or using default mock value. AI assistant will run in mock demo mode.');
  }

  console.log(`🛡️  Environment Validation: Passed (${isProd ? 'Production' : 'Development'} mode)`);
};
