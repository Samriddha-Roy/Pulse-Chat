import { io } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

const SOCKET_URL = process.env.SOCKET_URL || 'http://localhost:5000';
const DIAGNOSTICS_URL = process.env.DIAGNOSTICS_URL || 'http://localhost:5000/api/diagnostics';
const JWT_SECRET = process.env.JWT_SECRET || 'supersecretchatkey1234!@#';
const CONCURRENT_USERS = 3000;
const BATCH_SIZE = 100;
const BATCH_DELAY_MS = 150;

console.log('========================================================');
console.log(`🔥 Starting Concurrency Stress Test Simulation`);
console.log(`🎯 Targeting: 3000 Concurrent User WebSocket Connections`);
console.log(`🔗 WS Server: ${SOCKET_URL}`);
console.log('========================================================\n');

const clients = [];

const generateToken = (userId, username) => {
  return jwt.sign({ id: userId, username }, JWT_SECRET, { expiresIn: '1d' });
};

const connectUser = (index) => {
  return new Promise((resolve) => {
    const userId = `mock-user-id-${index}`;
    const username = `mock_user_${index}`;
    const token = generateToken(userId, username);

    const socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket'], // Bypass HTTP fallback polling to optimize throughput
      autoConnect: false,
      reconnection: false,
    });

    socket.on('connect', () => {
      resolve({ status: 'success', socket });
    });

    socket.on('connect_error', (err) => {
      resolve({ status: 'error', error: err.message });
    });

    socket.connect();
    clients.push(socket);
  });
};

const runSimulation = async () => {
  let connectedCount = 0;
  let errorCount = 0;
  const startTime = Date.now();

  for (let i = 1; i <= CONCURRENT_USERS; i += BATCH_SIZE) {
    const batchPromises = [];
    const limit = Math.min(i + BATCH_SIZE - 1, CONCURRENT_USERS);
    
    for (let j = i; j <= limit; j++) {
      batchPromises.push(connectUser(j));
    }

    const results = await Promise.all(batchPromises);
    results.forEach(res => {
      if (res.status === 'success') connectedCount++;
      else errorCount++;
    });

    console.log(`⏳ Batch [${i}-${limit}] processed. Active Sockets: ${connectedCount} | Failed: ${errorCount}`);

    // Poll live server metrics to print RAM impact
    try {
      const diagRes = await axios.get(DIAGNOSTICS_URL);
      const mem = diagRes.data.memory;
      console.log(`   📊 [Server RAM]: RSS: ${mem.rss} | Heap Used: ${mem.heapUsed} | CPU Sockets: ${diagRes.data.totalActiveSockets}`);
    } catch (e) {
      console.warn(`   ⚠️  [Server Diagnostics]: Server diagnostics endpoint unreachable. Ensure server is running.`);
    }

    await new Promise(r => setTimeout(r, BATCH_DELAY_MS));
  }

  const duration = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log('\n========================================================');
  console.log(`✅ Concurrency Simulation Completed in ${duration}s!`);
  console.log(`📈 Connections Established: ${connectedCount}`);
  console.log(`📉 Failed Sockets: ${errorCount}`);
  console.log('========================================================');
  console.log('💡 Press Ctrl+C to terminate the test and disconnect mock sockets cleanly.\n');
};

process.on('SIGINT', () => {
  console.log('\n🛑 Terminating stress test. Closing all mock WebSocket connections...');
  clients.forEach(c => c.disconnect());
  console.log(`🔌 Closed ${clients.length} mock sockets. Exiting...`);
  process.exit(0);
});

runSimulation();
