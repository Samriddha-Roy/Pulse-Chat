import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import authRoutes from './routes/authRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import messageRoutes from './routes/messageRoutes.js';
import uploadRoutes from './routes/uploadRoutes.js';
import callRoutes from './routes/callRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import meetingRoutes from './routes/meetingRoutes.js';
import digestRoutes from './routes/digestRoutes.js';
import voiceRoomRoutes from './routes/voiceRoomRoutes.js';
import { notFound, errorHandler } from './middlewares/errorMiddleware.js';
import { onlineUsers } from './config/socket.js';
import { apiLimiter, authLimiter } from './middlewares/rateLimiter.js';
import { sanitizeInput } from './middlewares/sanitizeMiddleware.js';
import path from 'path';
import { cookieParser } from './middlewares/cookieParser.js';

const app = express();

// Enable Helmet for production-level HTTP response header protection
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:", "blob:", "*"], // allow images from cloud buckets/Dicebear
        connectSrc: ["'self'", "ws:", "wss:", "*"], // allow websockets/API connections
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
  })
);

// Configure Secure CORS Options
const corsOptions = {
  origin: (origin, callback) => {
    const allowedOrigins = [
      process.env.CORS_ORIGIN || 'http://localhost:5173',
      'http://localhost:5173',
      'http://127.0.0.1:5173'
    ];
    // Allow server-to-server or postman requests (null origin) during development, but restrict in production
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS security policy'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};
app.use(cors(corsOptions));

// Standard middleware
app.use(express.json());
app.use(cookieParser);

// Apply global rate limiting and XSS input sanitization to all APIs
app.use('/api', apiLimiter);
app.use('/api', sanitizeInput);

// Apply strict rate limiting to auth endpoints
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);

// Socket.IO injection middleware (to be defined in index.js)
app.use((req, res, next) => {
  req.io = app.get('io');
  next();
});

// HTTP Routes
app.use('/api/auth', authRoutes);
app.use('/api/chats', chatRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/calls', callRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/meetings', meetingRoutes);
app.use('/api/ai/digest', digestRoutes);
app.use('/api/voice-rooms', voiceRoomRoutes);

// Static serving for local uploads fallback
app.use('/uploads', express.static(path.join(process.cwd(), 'public/uploads')));

// Diagnostics Endpoint
app.get('/api/diagnostics', (req, res) => {
  const memoryUsage = process.memoryUsage();
  let totalSockets = 0;
  onlineUsers.forEach((sockets) => {
    totalSockets += sockets.size;
  });

  res.json({
    status: 'Operational',
    uptime: `${process.uptime().toFixed(2)}s`,
    concurrentUsers: onlineUsers.size,
    totalActiveSockets: totalSockets,
    memory: {
      rss: `${(memoryUsage.rss / 1024 / 1024).toFixed(2)} MB`,
      heapTotal: `${(memoryUsage.heapTotal / 1024 / 1024).toFixed(2)} MB`,
      heapUsed: `${(memoryUsage.heapUsed / 1024 / 1024).toFixed(2)} MB`,
      external: `${(memoryUsage.external / 1024 / 1024).toFixed(2)} MB`,
    },
  });
});

// Base Route
app.get('/', (req, res) => {
  res.json({ message: 'Scalable Chat API is up and running!' });
});

// Error handling
app.use(notFound);
app.use(errorHandler);

export default app;
