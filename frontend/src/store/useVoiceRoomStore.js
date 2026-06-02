import { create } from 'zustand';
import api from '../services/api.js';
import socketService from '../services/socket.js';
import { useAuthStore } from './useAuthStore.js';

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const iceCandidateQueues = {}; // userId -> Array of ICE candidates

export const useVoiceRoomStore = create((set, get) => ({
  rooms: [],
  activeRoomId: null,
  participants: {},
  
  localStream: null,
  remoteStreams: {},
  peerConnections: {},
  iceServers: null,
  
  isMuted: false,
  isDeafened: false,
  isSpeaking: false,
  usePushToTalk: false,
  pushToTalkKey: 'v',
  
  myUserId: null, // needed to avoid connecting to self

  initStore: (userId) => {
    set({ myUserId: userId });
  },

  fetchRooms: async () => {
    try {
      const response = await api.get('/voice-rooms?includePrivate=true');
      set({ rooms: response.data });
    } catch (error) {
      console.error('Failed to fetch voice rooms:', error);
    }
  },

  createVoiceRoom: async (roomData) => {
    try {
      const response = await api.post('/voice-rooms', roomData);
      set((state) => ({ rooms: [response.data, ...state.rooms] }));
      return response.data;
    } catch (error) {
      console.error('Failed to create voice room:', error);
      throw error;
    }
  },

  deleteVoiceRoom: async (roomId) => {
    try {
      await api.delete(`/voice-rooms/${roomId}`);
      set((state) => ({ rooms: state.rooms.filter(r => r.id !== roomId) }));
    } catch (error) {
      console.error('Failed to delete voice room:', error);
      throw error;
    }
  },

  joinVoiceRoom: async (roomId) => {
    const socket = socketService.socket || socketService;
    if (!socket) return;
    
    // Disconnect from current room if any
    const { activeRoomId, leaveVoiceRoom } = get();
    if (activeRoomId) {
      if (activeRoomId === roomId) return; // Already in this room
      await leaveVoiceRoom();
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        },
        video: false
      });
      console.log('⚡ VoiceRoom: Requested high-fidelity microphone successfully');
    } catch (err) {
      console.warn('⚡ VoiceRoom: Failed to request advanced mic constraints, trying standard fallback:', err.message);
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: false
        });
        console.log('⚡ VoiceRoom: Fallback standard microphone stream active');
      } catch (fallbackErr) {
        console.error('⚡ VoiceRoom: All microphone stream requests failed:', fallbackErr);
        throw fallbackErr;
      }
    }

    // Fetch dynamic ICE servers (STUN/TURN) from backend
    let iceServers = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ];
    try {
      const response = await api.get('/calls/ice-servers');
      if (response.data?.iceServers) {
        iceServers = response.data.iceServers;
        console.log('⚡ VoiceRoom: Fetched dynamic ICE servers successfully');
      }
    } catch (err) {
      console.warn('⚡ VoiceRoom: Failed to fetch ICE configurations, using static fallback STUN servers:', err.message);
    }

    set({ localStream: stream, activeRoomId: roomId, iceServers });
    socket.emit('VOICE_ROOM_JOIN', { roomId });
  },

  leaveVoiceRoom: () => {
    const { activeRoomId, localStream, peerConnections } = get();
    if (!activeRoomId) return;

    const socket = socketService.socket || socketService;
    if (socket) {
      socket.emit('VOICE_ROOM_LEAVE', { roomId: activeRoomId });
    }

    // Stop local stream
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop());
    }

    // Close all peer connections
    Object.values(peerConnections).forEach(pc => pc.close());

    set({
      activeRoomId: null,
      participants: {},
      localStream: null,
      remoteStreams: {},
      peerConnections: {},
      isSpeaking: false
    });
  },

  toggleMute: () => {
    const { isMuted, localStream, activeRoomId } = get();
    const newMutedState = !isMuted;
    
    if (localStream) {
      localStream.getAudioTracks().forEach(track => {
        track.enabled = !newMutedState;
      });
    }

    const socket = socketService.socket || socketService;
    if (socket && activeRoomId) {
      socket.emit('VOICE_ROOM_MUTE', { roomId: activeRoomId, isMuted: newMutedState });
    }

    set({ isMuted: newMutedState });
  },

  toggleDeafen: () => {
    const { isDeafened, activeRoomId, remoteStreams } = get();
    const newDeafenedState = !isDeafened;
    
    const socket = socketService.socket || socketService;
    if (socket && activeRoomId) {
      socket.emit('VOICE_ROOM_DEAFEN', { roomId: activeRoomId, isDeafened: newDeafenedState });
    }

    set({ isDeafened: newDeafenedState });
  },

  setSpeakingState: (isSpeaking) => {
    const { activeRoomId } = get();
    if (activeRoomId) {
      const socket = socketService.socket || socketService;
      if (socket) {
        socket.emit('VOICE_ROOM_SPEAKING', { roomId: activeRoomId, isSpeaking });
      }
    }
    set({ isSpeaking });
  },

  // ==========================================
  // WebRTC Mesh Networking Logic
  // ==========================================
  
  createPeerConnection: (targetUserId, isInitiator) => {
    const { localStream, activeRoomId, peerConnections, iceServers } = get();
    const socket = socketService.socket || socketService;
    
    // Don't recreate if it exists
    if (peerConnections[targetUserId]) {
      return peerConnections[targetUserId];
    }

    const pc = new RTCPeerConnection({
      iceServers: iceServers || [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ]
    });

    // Add local stream tracks
    if (localStream) {
      localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
    }

    // Handle incoming ICE candidates
    pc.onicecandidate = (event) => {
      if (event.candidate && activeRoomId) {
        socket.emit('VOICE_ROOM_SIGNAL', {
          targetId: targetUserId,
          roomId: activeRoomId,
          signal: { type: 'candidate', candidate: event.candidate }
        });
      }
    };

    // Handle incoming stream tracks
    pc.ontrack = (event) => {
      console.log('⚡ VoiceRoom: Remote Track received:', event.track);
      const stream = event.streams && event.streams[0] ? event.streams[0] : new MediaStream([event.track]);
      set((state) => ({
        remoteStreams: {
          ...state.remoteStreams,
          [targetUserId]: stream
        }
      }));
    };

    // Clean up on disconnect
    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
        get().removePeer(targetUserId);
      }
    };

    set((state) => ({
      peerConnections: { ...state.peerConnections, [targetUserId]: pc }
    }));

    if (isInitiator) {
      pc.createOffer()
        .then(offer => pc.setLocalDescription(offer))
        .then(() => {
          socket.emit('VOICE_ROOM_SIGNAL', {
            targetId: targetUserId,
            roomId: activeRoomId,
            signal: { type: 'offer', offer: pc.localDescription }
          });
        })
        .catch(err => console.error('Error creating offer:', err));
    }

    return pc;
  },

  removePeer: (userId) => {
    if (iceCandidateQueues[userId]) {
      delete iceCandidateQueues[userId];
    }
    set((state) => {
      const pcs = { ...state.peerConnections };
      const streams = { ...state.remoteStreams };
      
      if (pcs[userId]) {
        pcs[userId].close();
        delete pcs[userId];
      }
      
      if (streams[userId]) {
        delete streams[userId];
      }
      
      return { peerConnections: pcs, remoteStreams: streams };
    });
  },

  handleSignal: async ({ senderId, roomId, signal }) => {
    const { createPeerConnection, peerConnections, activeRoomId } = get();
    const socket = socketService.socket || socketService;

    if (!activeRoomId || activeRoomId !== roomId) {
      console.warn('⚡ VoiceRoom: Ignored signal from another room or inactive tab:', roomId);
      return;
    }

    if (signal.type === 'offer') {
      const pc = createPeerConnection(senderId, false);
      await pc.setRemoteDescription(new RTCSessionDescription(signal.offer));
      
      // Drain buffered ICE candidates since remote description is set
      const queue = iceCandidateQueues[senderId] || [];
      while (queue.length > 0) {
        const candidate = queue.shift();
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          console.warn('⚡ VoiceRoom: Failed to add buffered ICE candidate:', err);
        }
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      
      socket.emit('VOICE_ROOM_SIGNAL', {
        targetId: senderId,
        roomId: activeRoomId,
        signal: { type: 'answer', answer: pc.localDescription }
      });
    } else if (signal.type === 'answer') {
      const pc = peerConnections[senderId];
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(signal.answer));
        
        // Drain buffered ICE candidates since remote description is set
        const queue = iceCandidateQueues[senderId] || [];
        while (queue.length > 0) {
          const candidate = queue.shift();
          try {
            await pc.addIceCandidate(new RTCIceCandidate(candidate));
          } catch (err) {
            console.warn('⚡ VoiceRoom: Failed to add buffered ICE candidate:', err);
          }
        }
      }
    } else if (signal.type === 'candidate') {
      const pc = peerConnections[senderId];
      if (pc && pc.remoteDescription && pc.remoteDescription.type) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        } catch (err) {
          console.warn('⚡ VoiceRoom: Failed to add direct ICE candidate:', err);
        }
      } else {
        // Buffer candidate packet until remote description arrives
        if (!iceCandidateQueues[senderId]) {
          iceCandidateQueues[senderId] = [];
        }
        iceCandidateQueues[senderId].push(signal.candidate);
        console.log(`⚡ VoiceRoom: Buffered candidate packet for ${senderId} (negotiation in progress)`);
      }
    }
  },

  updateParticipants: (members) => {
    const { participants, createPeerConnection, removePeer } = get();
    const myUserId = useAuthStore.getState().user?.id;
    if (!myUserId) {
      console.warn('⚠️ VoiceRoom: myUserId is not available yet during participants update');
      return;
    }
    
    const membersMap = members.reduce((acc, m) => {
      acc[m.userId] = m;
      return acc;
    }, {});
    
    // Find new users to connect to (if we are already in the room, we initiate to new people)
    // Actually, a simpler robust mesh strategy: the user with the strictly larger ID initiates the connection to avoid glare
    members.forEach(m => {
      if (m.userId !== myUserId && !participants[m.userId]) {
        if (myUserId > m.userId) {
          createPeerConnection(m.userId, true); // I am the initiator
        }
      }
    });

    // Find users who left
    Object.keys(participants).forEach(userId => {
      if (!membersMap[userId]) {
        removePeer(userId);
      }
    });

    set({ participants: membersMap });
  },

  updateSpeakingStatus: (userId, isSpeaking) => {
    set(state => {
      const updatedParticipants = { ...state.participants };
      if (updatedParticipants[userId]) {
        updatedParticipants[userId] = { ...updatedParticipants[userId], isSpeaking };
      }
      return { participants: updatedParticipants };
    });
  }
}));

// Setup socket listeners outside the store for easier lifecycle management
export const setupVoiceRoomSocketListeners = (socket) => {
  if (!socket) return;

  socket.on('VOICE_ROOM_PARTICIPANTS_UPDATE', ({ members }) => {
    useVoiceRoomStore.getState().updateParticipants(members);
  });

  socket.on('VOICE_ROOM_SPEAKING_UPDATE', ({ userId, isSpeaking }) => {
    useVoiceRoomStore.getState().updateSpeakingStatus(userId, isSpeaking);
  });

  socket.on('VOICE_ROOM_SIGNAL', (payload) => {
    useVoiceRoomStore.getState().handleSignal(payload);
  });

  socket.on('VOICE_ROOM_DISSOLVED', ({ roomId }) => {
    console.log(`🧹 Voice Room ${roomId} was dissolved by the server.`);
    const store = useVoiceRoomStore.getState();
    
    // Remove the room from the available list
    useVoiceRoomStore.setState((state) => ({
      rooms: state.rooms.filter(r => r.id !== roomId)
    }));

    // If I was in the dissolved room, leave it cleanly
    if (store.activeRoomId === roomId) {
      store.leaveVoiceRoom();
    }
  });
};
