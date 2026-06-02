import { Server } from 'socket.io';
import { verifyToken } from '../utils/jwt.js';
import prisma from './db.js';
import messageService from '../services/messageService.js';
import aiService from '../services/aiService.js';

// Map to track active online users: userId -> Set of socket.ids (handles multi-tab support)
export const onlineUsers = new Map();

// In-memory maps for active call sessions
export const activeCalls = new Map();      // roomId -> { callId, callerId, receiverId, type, status, startTime, ringTimeoutId }
export const activeUserCalls = new Map();  // userId -> roomId

// In-memory cache for handshake user authentication to avoid DB spikes during reconnection
const handshakeUserCache = new Map(); // userId -> { user, cachedAt }
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes TTL

let ioInstance = null;

export const getIO = () => ioInstance;

const handleVoiceRoomMemberLeave = async (roomId) => {
  try {
    const remainingMembers = await prisma.voiceRoomMember.findMany({
      where: { roomId },
      include: { user: { select: { id: true, username: true, avatarUrl: true } } }
    });

    if (remainingMembers.length === 0) {
      console.log(`🧹 Voice Room ${roomId} has no active members. Dissolving room...`);
      try {
        await prisma.voiceRoom.delete({ where: { id: roomId } });
      } catch (dbErr) {
        // Silent catch if already deleted
      }
      if (ioInstance) {
        ioInstance.emit('VOICE_ROOM_DISSOLVED', { roomId });
      }
    } else {
      if (ioInstance) {
        ioInstance.to(`voice_room_${roomId}`).emit('VOICE_ROOM_PARTICIPANTS_UPDATE', { 
          roomId, 
          members: remainingMembers 
        });
      }
    }
  } catch (err) {
    console.error(`Error during Voice Room ${roomId} leave/dissolve cleanup:`, err.message);
  }
};

export const initSocket = (server) => {
  const io = new Server(server, {
    cors: {
      origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
      methods: ['GET', 'POST'],
      credentials: true,
    },
    pingTimeout: 60000, // Highly resilient heartbeat timings
    pingInterval: 25000,
  });

  ioInstance = io;

  // Clear all database voice room members on startup as they are no longer connected
  Promise.all([
    prisma.voiceRoomMember.deleteMany({}),
    prisma.user.updateMany({ data: { isOnline: false } })
  ])
    .then(async () => {
      console.log('🧹 Startup: Wiped all stale Voice Room memberships and reset online presence.');
      // Also delete any private voice rooms (group calls) that were left over
      const deletedPrivateCount = await prisma.voiceRoom.deleteMany({
        where: { isPublic: false }
      });
      console.log(`🧹 Startup: Wiped ${deletedPrivateCount.count} leftover private group call rooms.`);
    })
    .catch(err => console.error('Failed to run startup database cleanup:', err));

  // Handshake Token Authentication Middleware
  io.use(async (socket, next) => {
    let decoded;
    try {
      const token = socket.handshake.auth?.token || socket.handshake.query?.token;
      
      if (!token) {
        return next(new Error('Authentication error: No token provided'));
      }

      // Verify token using our central JWT utility
      decoded = verifyToken(token);
    } catch (error) {
      console.error('Socket token verification failed:', error.message);
      if (error.name === 'TokenExpiredError' || error.message === 'jwt expired') {
        return next(new Error('Authentication error: Token expired'));
      }
      return next(new Error('Authentication error: Invalid token'));
    }

    try {
      const cached = handshakeUserCache.get(decoded.id);
      const now = Date.now();

      if (cached && now - cached.cachedAt < CACHE_TTL_MS) {
        socket.userId = cached.user.id;
        socket.username = cached.user.username;
        return next();
      }

      const user = await prisma.user.findUnique({
        where: { id: decoded.id },
        select: { id: true, username: true, email: true },
      });

      if (!user) {
        return next(new Error('Authentication error: User not found'));
      }

      // Cache the lookup results
      handshakeUserCache.set(decoded.id, { user, cachedAt: now });

      socket.userId = user.id;
      socket.username = user.username;
      next();
    } catch (error) {
      console.error('Socket DB user lookup failed during handshake:', error.message);
      return next(new Error('Authentication error: Internal server error'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.userId;
    console.log(`User connected: ${socket.username} (${socket.id})`);

    // ==========================================
    // SYNCHRONOUS EVENT BINDINGS (Race-Condition Free)
    // ==========================================

    // Join Conversation Chat Rooms
    socket.on('join_chat', (conversationId) => {
      socket.join(conversationId);
      console.log(`Socket ${socket.id} joined conversation room: ${conversationId}`);
    });

    // Leave Conversation Chat Rooms
    socket.on('leave_chat', (conversationId) => {
      socket.leave(conversationId);
      console.log(`Socket ${socket.id} left conversation room: ${conversationId}`);
    });

    // Real-Time send_message event handler with database persistence
    socket.on('send_message', async ({ conversationId, content, fileUrl, fileName, fileType, fileSize }) => {
      if (!conversationId) {
        return socket.emit('error', { message: 'Conversation ID is required' });
      }

      if (!content && !fileUrl) {
        return socket.emit('error', { message: 'Content or File is required' });
      }

      try {
        // Save to database & update conversation modified time via the service layer
        const message = await messageService.createMessage(userId, conversationId, content, {
          fileUrl,
          fileName,
          fileType,
          fileSize,
        });

        // Fetch all participants of the conversation
        const participants = await prisma.participant.findMany({
          where: { conversationId },
          select: { userId: true }
        });

        // Broadcast to each participant's personal room (including the sender)
        participants.forEach(p => {
          io.to(`user_${p.userId}`).compress(true).emit('receive_message', message);
          io.to(`user_${p.userId}`).compress(true).emit('message_received', message);
        });
      } catch (err) {
        console.error('Socket send_message failure:', err.message);
        socket.emit('error', { message: err.message || 'Failed to deliver message over WebSockets' });
      }
    });

    // Real-Time mark_as_read and message_seen event handler for instant double-ticks synchronization
    const handleMessageSeen = async ({ conversationId }) => {
      if (!conversationId) return;

      try {
        await messageService.markConversationAsRead(userId, conversationId);

        // Broadcast real-time read receipt to everyone in the room (including sender)
        const payload = {
          conversationId,
          readerId: userId,
        };
        io.to(conversationId).emit('messages_read', payload);
        io.to(conversationId).emit('message_seen', payload);
      } catch (err) {
        console.error('Socket mark_as_read/message_seen failure:', err.message);
      }
    };

    socket.on('mark_as_read', handleMessageSeen);
    socket.on('message_seen', handleMessageSeen);

    // Typing activity events (support typing, typing_start, stop_typing, typing_stop)
    socket.on('typing', ({ conversationId }) => {
      const payload = { conversationId, userId, username: socket.username };
      socket.to(conversationId).emit('typing', payload);
      socket.to(conversationId).emit('typing_start', payload);
    });

    socket.on('typing_start', ({ conversationId }) => {
      const payload = { conversationId, userId, username: socket.username };
      socket.to(conversationId).emit('typing', payload);
      socket.to(conversationId).emit('typing_start', payload);
    });

    socket.on('stop_typing', ({ conversationId }) => {
      const payload = { conversationId, userId };
      socket.to(conversationId).emit('stop_typing', payload);
      socket.to(conversationId).emit('typing_stop', payload);
    });

    socket.on('typing_stop', ({ conversationId }) => {
      const payload = { conversationId, userId };
      socket.to(conversationId).emit('stop_typing', payload);
      socket.to(conversationId).emit('typing_stop', payload);
    });

    // ==========================================
    // AUDIO/VIDEO CALL SIGNALING HANDLERS
    // ==========================================

    // 1. Dial/Call user (CALL_INITIATE)
    socket.on('CALL_INITIATE', async ({ receiverId, type, roomId }) => {
      if (!receiverId || !type || !roomId) {
        return socket.emit('call_error', { message: 'Receiver, call type, and room ID are required' });
      }

      console.log(`📞 Socket Call: User ${socket.username} (${userId}) calling ${receiverId} in room ${roomId}`);

      // Check if target receiver has any online socket connection
      const receiverSockets = onlineUsers.get(receiverId);
      if (!receiverSockets || receiverSockets.size === 0) {
        // Receiver is offline: immediately log a MISSED call in DB and notify caller
        try {
          const call = await prisma.call.create({
            data: {
              callerId: userId,
              receiverId,
              type,
              status: 'MISSED',
              duration: 0,
              participants: {
                create: [
                  { userId: userId, role: 'CALLER' },
                  { userId: receiverId, role: 'RECEIVER' }
                ]
              },
              events: {
                create: [
                  { type: 'INITIATED', userId: userId },
                  { type: 'TIMEOUT', userId: receiverId }
                ]
              }
            }
          });
          return socket.emit('CALL_REJECTED', { roomId, status: 'OFFLINE', callId: call.id });
        } catch (err) {
          console.error('Failed to log missed offline call:', err);
          return socket.emit('CALL_REJECTED', { roomId, status: 'OFFLINE' });
        }
      }

      // Check if target receiver is already in another call
      if (activeUserCalls.has(receiverId)) {
        return socket.emit('CALL_REJECTED', { roomId, status: 'BUSY' });
      }

      // Check if caller is already in another call (clean up just in case)
      if (activeUserCalls.has(userId)) {
        socket.emit('call_error', { message: 'You are already in an active call session.' });
        return;
      }

      try {
        // Create standard RINGING call in database
        const call = await prisma.call.create({
          data: {
            callerId: userId,
            receiverId,
            type,
            status: 'RINGING',
            participants: {
              create: [
                { userId: userId, role: 'CALLER' },
                { userId: receiverId, role: 'RECEIVER' }
              ]
            },
            events: {
              create: { type: 'INITIATED', userId: userId }
            }
          }
        });

        // Set up in-memory session tracking
        const ringTimeoutId = setTimeout(async () => {
          console.log(`⏰ Call Ringing Timeout in room ${roomId}`);
          const callSession = activeCalls.get(roomId);
          if (callSession && callSession.status === 'RINGING') {
            try {
              // Update call in DB as MISSED/TIMEOUT
              await prisma.call.update({
                where: { id: callSession.callId },
                data: { status: 'TIMEOUT' }
              });

              await prisma.callEvent.create({
                data: { callId: callSession.callId, type: 'TIMEOUT', userId: receiverId }
              });

              // Clean up in-memory active mapping
              activeCalls.delete(roomId);
              activeUserCalls.delete(userId);
              activeUserCalls.delete(receiverId);

              // Broadcast timeout event to all active sockets of caller & receiver
              io.to(`user_${userId}`).emit('CALL_MISSED', { roomId });
              io.to(`user_${receiverId}`).emit('CALL_MISSED', { roomId });
            } catch (err) {
              console.error('Error handling ring timeout update:', err);
            }
          }
        }, 30000); // 30 seconds ringing timeout

        activeCalls.set(roomId, {
          callId: call.id,
          callerId: userId,
          receiverId,
          type,
          status: 'RINGING',
          startTime: null,
          ringTimeoutId
        });

        activeUserCalls.set(userId, roomId);
        activeUserCalls.set(receiverId, roomId);

        // Auto-join caller sockets to signaling room
        const callerSockets = onlineUsers.get(userId) || new Set();
        callerSockets.forEach(sid => {
          const s = io.sockets.sockets.get(sid);
          if (s) s.join(roomId);
        });

        // Emit incoming_call to target receiver's active tabs
        const callerDetails = {
          id: userId,
          username: socket.username,
          avatarUrl: socket.avatarUrl || null
        };

        io.to(`user_${receiverId}`).emit('CALL_INITIATE', {
          roomId,
          caller: callerDetails,
          type,
          callId: call.id
        });

        // Send confirmation back to caller's active tabs
        io.to(`user_${userId}`).emit('CALL_RINGING', { roomId, callId: call.id });

      } catch (error) {
        console.error('Failed to initiate call handshake:', error);
        socket.emit('call_error', { message: 'Database initialization failed for call' });
      }
    });

    // 2. Accept incoming call (CALL_ACCEPTED)
    socket.on('CALL_ACCEPTED', async ({ roomId }) => {
      const callSession = activeCalls.get(roomId);
      if (!callSession) {
        return socket.emit('call_error', { message: 'Call session not found or expired.' });
      }

      console.log(`📞 Socket Call Accepted in room ${roomId}`);
      clearTimeout(callSession.ringTimeoutId);

      try {
        const startTime = new Date();
        
        // Update database call record status to ONGOING
        await prisma.call.update({
          where: { id: callSession.callId },
          data: { status: 'ONGOING', startTime }
        });

        await prisma.callEvent.create({
          data: { callId: callSession.callId, type: 'ACCEPTED', userId }
        });

        // Update in-memory session status
        callSession.status = 'ONGOING';
        callSession.startTime = startTime;
        activeCalls.set(roomId, callSession);

        // Auto-join receiver sockets to signaling room
        const receiverSockets = onlineUsers.get(callSession.receiverId) || new Set();
        receiverSockets.forEach(sid => {
          const s = io.sockets.sockets.get(sid);
          if (s) s.join(roomId);
        });

        // Broadcast acceptance to everyone in the room (which contains caller) and receiver's other tabs
        io.to(roomId).emit('CALL_ACCEPTED', { roomId, startTime });
        io.to(`user_${callSession.receiverId}`).emit('CALL_ACCEPTED', { roomId, startTime });

      } catch (error) {
        console.error('Error accepting call:', error);
        socket.emit('call_error', { message: 'Failed to accept call.' });
      }
    });

    // 3. Reject incoming call (CALL_REJECTED)
    socket.on('CALL_REJECTED', async ({ roomId }) => {
      const callSession = activeCalls.get(roomId);
      if (!callSession) {
        return socket.emit('call_error', { message: 'Call session not found or expired.' });
      }

      console.log(`📞 Socket Call Rejected in room ${roomId}`);
      clearTimeout(callSession.ringTimeoutId);

      try {
        // Update database call record status to REJECTED
        await prisma.call.update({
          where: { id: callSession.callId },
          data: { status: 'REJECTED' }
        });

        await prisma.callEvent.create({
          data: { callId: callSession.callId, type: 'REJECTED', userId }
        });

        // Clean up in-memory sessions
        activeCalls.delete(roomId);
        activeUserCalls.delete(callSession.callerId);
        activeUserCalls.delete(callSession.receiverId);

        // Notify both parties (all their active tabs) to stop ringing and play busy tone
        io.to(`user_${callSession.callerId}`).emit('CALL_REJECTED', { roomId, status: 'REJECTED' });
        io.to(`user_${callSession.receiverId}`).emit('CALL_REJECTED', { roomId, status: 'REJECTED' });

      } catch (error) {
        console.error('Error rejecting call:', error);
      }
    });

    // 4. End active call (CALL_ENDED)
    socket.on('CALL_ENDED', async ({ roomId }) => {
      const callSession = activeCalls.get(roomId);
      if (!callSession) {
        return socket.emit('CALL_ENDED', { roomId });
      }

      console.log(`📞 Socket Call Ended in room ${roomId}`);
      clearTimeout(callSession.ringTimeoutId);

      try {
        const endTime = new Date();
        let duration = 0;

        if (callSession.startTime) {
          duration = Math.round((endTime.getTime() - callSession.startTime.getTime()) / 1000);
        }

        // Update database call record status to ENDED and write duration
        await prisma.call.update({
          where: { id: callSession.callId },
          data: { status: 'ENDED', endTime, duration }
        });

        await prisma.callEvent.create({
          data: { callId: callSession.callId, type: 'ENDED', userId }
        });

        // Clean up in-memory sessions
        activeCalls.delete(roomId);
        activeUserCalls.delete(callSession.callerId);
        activeUserCalls.delete(callSession.receiverId);

        // Notify all sockets in room and personal rooms
        io.to(roomId).emit('CALL_ENDED', { roomId, duration });
        io.to(`user_${callSession.callerId}`).emit('CALL_ENDED', { roomId, duration });
        io.to(`user_${callSession.receiverId}`).emit('CALL_ENDED', { roomId, duration });

        // Force everyone to leave room
        const roomSockets = io.sockets.adapter.rooms.get(roomId);
        if (roomSockets) {
          roomSockets.forEach(sid => {
            const s = io.sockets.sockets.get(sid);
            if (s) s.leave(roomId);
          });
        }

      } catch (error) {
        console.error('Error ending call:', error);
        socket.emit('CALL_ENDED', { roomId });
      }
    });

    // 5. WebRTC signaling relay events (Offer, Answer, ICE Candidates)
    socket.on('WEBRTC_OFFER', (payload) => {
      socket.to(payload.roomId).emit('WEBRTC_OFFER', { sdp: payload.sdp, senderId: userId });
    });

    socket.on('WEBRTC_ANSWER', (payload) => {
      socket.to(payload.roomId).emit('WEBRTC_ANSWER', { sdp: payload.sdp, senderId: userId });
    });

    socket.on('WEBRTC_ICE', (payload) => {
      socket.to(payload.roomId).emit('WEBRTC_ICE', { candidate: payload.candidate, senderId: userId });
    });

    // 6. Media State Toggles Synchronization
    socket.on('toggle_mic', ({ roomId, isMuted }) => {
      socket.to(roomId).emit('peer_toggled_mic', { isMuted, userId });
      const callSession = activeCalls.get(roomId);
      if (callSession) {
        prisma.callEvent.create({
          data: {
            callId: callSession.callId,
            type: isMuted ? 'MUTED' : 'UNMUTED',
            userId
          }
        }).catch(err => console.error('Failed to log mic toggle event:', err));
      }
    });

    socket.on('toggle_camera', ({ roomId, isCameraOn }) => {
      socket.to(roomId).emit('peer_toggled_camera', { isCameraOn, userId });
      const callSession = activeCalls.get(roomId);
      if (callSession) {
        prisma.callEvent.create({
          data: {
            callId: callSession.callId,
            type: isCameraOn ? 'CAMERA_ON' : 'CAMERA_OFF',
            userId
          }
        }).catch(err => console.error('Failed to log camera toggle event:', err));
      }
    });

    socket.on('screen_share_start', ({ roomId }) => {
      socket.to(roomId).emit('peer_toggled_screen_share', { isScreenSharing: true, userId });
    });

    socket.on('screen_share_stop', ({ roomId }) => {
      socket.to(roomId).emit('peer_toggled_screen_share', { isScreenSharing: false, userId });
    });

    // ==========================================
    // AI MEETING NOTES & TRANSCRIPTION SIGNALING
    // ==========================================
    socket.on('meeting_transcript_chunk', async ({ roomId, meetingId, text, speakerName, speakerId }) => {
      if (!roomId || !meetingId || !text) return;

      try {
        // 1. Persist the speech chunk log in database
        const transcript = await prisma.meetingTranscript.create({
          data: {
            meetingId,
            speakerId: speakerId || userId,
            speakerName: speakerName || socket.username || 'Speaker',
            text: text.trim()
          }
        });

        // 2. Broadcast updated chunk immediately to everyone in the room
        io.to(roomId).emit('meeting_transcript_updated', transcript);

        // 3. Auto-incremental live notes compilation threshold check
        const count = await prisma.meetingTranscript.count({
          where: { meetingId }
        });

        if (count > 0 && count % 5 === 0) {
          console.log(`🤖 Triggering auto-incremental AI meeting notes generation for meeting: ${meetingId}`);
          
          const allTranscripts = await prisma.meetingTranscript.findMany({
            where: { meetingId },
            orderBy: { createdAt: 'asc' }
          });

          // Compile notes using non-blocking background invocation
          aiService.generateMeetingNotesText(allTranscripts).then(async (content) => {
            // Extract action items
            const actionItemsArray = [];
            const checkboxRegex = /- \[([ xX])] (.*)/g;
            let match;
            while ((match = checkboxRegex.exec(content)) !== null) {
              actionItemsArray.push({
                text: match[2].trim(),
                completed: match[1].toLowerCase() === 'x'
              });
            }

            // Save meeting notes to cache DB
            const notes = await prisma.meetingNotes.create({
              data: {
                meetingId,
                content,
                actionItems: JSON.stringify(actionItemsArray),
                generatedAt: new Date()
              }
            });

            // Log usage under meeting creator system tokens
            await aiService.logUsage(userId, `/meeting-notes-auto`, Math.max(20, aiService.estimateTokens(content)));

            // Broadcast real-time live notes draft update to all call members
            io.to(roomId).emit('meeting_notes_updated', notes);
            console.log(`⚡ Live AI Meeting Notes updated & broadcasted for room: ${roomId}`);
          }).catch(err => {
            console.error('Incremental AI Meeting Notes generation background failed:', err.message);
          });
        }

      } catch (err) {
        console.error('Socket meeting_transcript_chunk processing failure:', err.message);
      }
    });

    // ==========================================
    // VOICE ROOM SIGNALING & STATE
    // ==========================================

    socket.on('VOICE_ROOM_JOIN', async ({ roomId }) => {
      try {
        socket.voiceRoomId = roomId;
        // Upsert VoiceRoomMember
        await prisma.voiceRoomMember.upsert({
          where: {
            roomId_userId: { roomId, userId }
          },
          update: {
            isMuted: false,
            isDeafened: false,
            isSpeaking: false,
            joinedAt: new Date()
          },
          create: {
            roomId,
            userId,
            isMuted: false,
            isDeafened: false,
            isSpeaking: false,
            role: 'member'
          }
        });

        socket.join(`voice_room_${roomId}`);

        // Get all members to send full state
        const members = await prisma.voiceRoomMember.findMany({
          where: { roomId },
          include: { user: { select: { id: true, username: true, avatarUrl: true } } }
        });

        io.to(`voice_room_${roomId}`).emit('VOICE_ROOM_PARTICIPANTS_UPDATE', { roomId, members });
      } catch (error) {
        console.error('Failed to join voice room:', error);
      }
    });

    socket.on('VOICE_ROOM_LEAVE', async ({ roomId }) => {
      try {
        socket.voiceRoomId = null;
        await prisma.voiceRoomMember.deleteMany({
          where: { roomId, userId }
        });

        socket.leave(`voice_room_${roomId}`);

        await handleVoiceRoomMemberLeave(roomId);
      } catch (error) {
        console.error('Failed to leave voice room:', error);
      }
    });

    socket.on('VOICE_ROOM_MUTE', async ({ roomId, isMuted }) => {
      try {
        await prisma.voiceRoomMember.updateMany({
          where: { roomId, userId },
          data: { isMuted }
        });
        const members = await prisma.voiceRoomMember.findMany({
          where: { roomId },
          include: { user: { select: { id: true, username: true, avatarUrl: true } } }
        });
        io.to(`voice_room_${roomId}`).emit('VOICE_ROOM_PARTICIPANTS_UPDATE', { roomId, members });
      } catch (error) {
        console.error('Failed to mute in voice room:', error);
      }
    });

    socket.on('VOICE_ROOM_DEAFEN', async ({ roomId, isDeafened }) => {
      try {
        await prisma.voiceRoomMember.updateMany({
          where: { roomId, userId },
          data: { isDeafened }
        });
        const members = await prisma.voiceRoomMember.findMany({
          where: { roomId },
          include: { user: { select: { id: true, username: true, avatarUrl: true } } }
        });
        io.to(`voice_room_${roomId}`).emit('VOICE_ROOM_PARTICIPANTS_UPDATE', { roomId, members });
      } catch (error) {
        console.error('Failed to deafen in voice room:', error);
      }
    });

    socket.on('VOICE_ROOM_SPEAKING', ({ roomId, isSpeaking }) => {
      // Throttle/Optimized real-time speaking state (bypasses DB for speed)
      socket.to(`voice_room_${roomId}`).emit('VOICE_ROOM_SPEAKING_UPDATE', { userId, isSpeaking });
    });

    socket.on('VOICE_ROOM_SIGNAL', ({ targetId, roomId, signal }) => {
      // Route WebRTC signaling payload specifically to target user
      io.to(`user_${targetId}`).emit('VOICE_ROOM_SIGNAL', {
        senderId: userId,
        roomId,
        signal
      });
    });

    // Disconnection sequence
    socket.on('disconnect', async () => {
      console.log(`User disconnected: ${socket.username} (${socket.id})`);

      // 1. Tab-level active voice room cleanup (crucial for multi-tab users)
      if (socket.voiceRoomId) {
        const roomId = socket.voiceRoomId;
        const otherSockets = onlineUsers.get(userId) || new Set();
        let stillInRoom = false;
        
        for (const sid of otherSockets) {
          if (sid !== socket.id) {
            const otherSocket = io.sockets.sockets.get(sid);
            if (otherSocket && otherSocket.voiceRoomId === roomId) {
              stillInRoom = true;
              break;
            }
          }
        }
        
        if (!stillInRoom) {
          try {
            await prisma.voiceRoomMember.deleteMany({
              where: { roomId, userId }
            });
            await handleVoiceRoomMemberLeave(roomId);
          } catch (err) {
            console.error('Failed to cleanup voice room member on tab disconnect:', err.message);
          }
        }
      }

      const userSockets = onlineUsers.get(userId);

      if (userSockets) {
        userSockets.delete(socket.id);
        if (userSockets.size === 0) {
          // No more active connections for this user, transition presence to offline
          onlineUsers.delete(userId);

          // CRITICAL: Clean up running calls if the user dropped entirely
          if (activeUserCalls.has(userId)) {
            const roomId = activeUserCalls.get(userId);
            activeUserCalls.delete(userId);
            
            const callSession = activeCalls.get(roomId);
            if (callSession) {
              console.log(`🧹 Socket Clean Up: ending active call room ${roomId} due to user ${socket.username} going completely offline`);
              
              clearTimeout(callSession.ringTimeoutId);
              const endTime = new Date();
              let duration = 0;
              if (callSession.startTime) {
                duration = Math.round((endTime.getTime() - callSession.startTime.getTime()) / 1000);
              }

              const finalStatus = callSession.status === 'RINGING' ? 'MISSED' : 'ENDED';
              prisma.call.update({
                where: { id: callSession.callId },
                data: { status: finalStatus, endTime, duration }
              }).catch(err => console.error('Error auto-ending call on offline disconnect:', err));

              prisma.callEvent.create({
                data: { callId: callSession.callId, type: 'ENDED', userId, details: 'User disconnected' }
              }).catch(err => console.error('Error logging disconnect call event:', err));

              activeCalls.delete(roomId);
              
              const peerId = callSession.callerId === userId ? callSession.receiverId : callSession.callerId;
              activeUserCalls.delete(peerId);
              
              io.to(`user_${peerId}`).emit('CALL_ENDED', { roomId, duration, reason: 'Peer disconnected' });
            }
          }

          try {
            const lastSeenTime = new Date();
            await prisma.user.update({
              where: { id: userId },
              data: {
                isOnline: false,
                lastSeen: lastSeenTime,
              },
            });

            const statusPayload = {
              userId,
              isOnline: false,
              lastSeen: lastSeenTime,
            };

            // Voice Room cleanup on disconnect
            const voiceMemberships = await prisma.voiceRoomMember.findMany({ where: { userId } });
            if (voiceMemberships.length > 0) {
              await prisma.voiceRoomMember.deleteMany({ where: { userId } });
              for (const membership of voiceMemberships) {
                await handleVoiceRoomMemberLeave(membership.roomId);
              }
            }

            // Broadcast offline status with last seen details to all clients
            socket.broadcast.emit('user_status', statusPayload);
            socket.broadcast.emit('user_offline', statusPayload);
          } catch (err) {
            console.error('Error updating presence offline status:', err.message);
          }
        }
      }
    });

    // ==========================================
    // ASYNCHRONOUS INITIALIZATION FLOWS
    // ==========================================

    // Track active connection socket id (multi-tab / session management)
    if (!onlineUsers.has(userId)) {
      onlineUsers.set(userId, new Set());
    }
    onlineUsers.get(userId).add(socket.id);

    // Join a personal user room so other servers or routes can target messages directly to this user
    socket.join(`user_${userId}`);

    // Update presence to online in DB in background
    prisma.user.update({
      where: { id: userId },
      data: { isOnline: true },
    }).then(() => {
      const statusPayload = { userId, isOnline: true };
      // Broadcast online status to everyone
      socket.broadcast.emit('user_status', statusPayload);
      socket.broadcast.emit('user_online', statusPayload);
    }).catch((err) => {
      console.error('Error updating presence online status:', err.message);
    });
  });

  return io;
};
