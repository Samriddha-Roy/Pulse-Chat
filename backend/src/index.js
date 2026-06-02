import http from 'http';
import dotenv from 'dotenv';
import { validateEnvironment } from './config/env.js';
import app from './app.js';
import { initSocket } from './config/socket.js';

// Load environment variables and validate
dotenv.config();
validateEnvironment();

const PORT = process.env.PORT || 5000;

// Create HTTP server
const server = http.createServer(app);

// Initialize Socket.IO
const io = initSocket(server);

// Share the Socket.IO instance with the Express app request pipeline
app.set('io', io);

// Start server
server.listen(PORT, () => {
  console.log(`=============================================`);
  console.log(`🚀 Server running in ${process.env.NODE_ENV || 'development'} mode`);
  console.log(`🔊 Listening on http://localhost:${PORT}`);
  console.log(`💬 WebSockets ready on ws://localhost:${PORT}`);
  console.log(`=============================================`);
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err, promise) => {
  console.error(`Error: ${err.message}`);
  // Close server & exit process if critical
  // server.close(() => process.exit(1));
});
