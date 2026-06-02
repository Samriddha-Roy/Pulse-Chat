import { create } from 'zustand';
import socketService from '../services/socket.js';
import { useMediaStore } from './useMediaStore.js';
import { useToastStore } from './useToastStore.js';

export const useCallStore = create((set, get) => ({
  callId: null,
  roomId: null,
  callState: 'IDLE', // 'IDLE' | 'OUTGOING' | 'RINGING' | 'CONNECTING' | 'CONNECTED' | 'REJECTED' | 'MISSED' | 'ENDED' | 'FAILED'
  callType: 'AUDIO', // 'AUDIO' | 'VIDEO'
  caller: null,      // { id, username, avatarUrl }
  receiver: null,    // { id, username, avatarUrl }
  rejectReason: null, // 'BUSY' | 'OFFLINE' | 'REJECTED' | null

  // Requested Call Notification System States
  currentCall: null,
  incomingCall: null,
  activeCall: null,
  missedCalls: [],

  // Media states
  isMuted: false,
  isCameraOn: true,
  isScreenSharing: false,
  isSpeakerOn: true,

  // Remote Peer media states
  peerMuted: false,
  peerCameraOn: true,
  peerScreenSharing: false,

  // UI state
  isMinimized: false,
  duration: 0,
  durationIntervalId: null,

  // Network quality: 'excellent' | 'good' | 'poor' | 'reconnecting' | 'failed' | 'unknown'
  connectionQuality: 'unknown',

  // RTCPeerConnection instance
  pc: null,

  setCallState: (state) => {
    set({ callState: state });
    if (state === 'CONNECTED') {
      set({ activeCall: get().currentCall, incomingCall: null });
      const { roomId } = get();
      if (roomId) {
        import('./useMeetingStore.js').then((store) => {
          store.useMeetingStore.getState().fetchActiveMeeting(roomId);
        });
      }
    } else if (['REJECTED', 'MISSED', 'ENDED', 'FAILED'].includes(state)) {
      set({ activeCall: null, incomingCall: null });
      import('./useMeetingStore.js').then((store) => {
        store.useMeetingStore.getState().resetStore();
      });
    }
  },
  setMinimized: (isMinimized) => set({ isMinimized }),
  setPeerConnection: (pc) => set({ pc }),
  toggleSpeaker: () => set((state) => ({ isSpeakerOn: !state.isSpeakerOn })),
  setConnectionQuality: (connectionQuality) => set({ connectionQuality }),

  addMissedCall: (call) => set((state) => ({ missedCalls: [...state.missedCalls, call] })),

  // Switch to next available camera mid-call
  switchCamera: async () => {
    const { pc } = get();
    await useMediaStore.getState().switchCamera(pc);
  },

  // 1. Dial a contact (Outgoing Call initiation)
  initiateCall: async (receiverUser, type) => {
    const roomId = `call_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const currentUser = JSON.parse(sessionStorage.getItem('chat_user'));

    if (!currentUser) return;

    const currentCall = {
      roomId,
      type,
      caller: {
        id: currentUser.id,
        username: currentUser.username,
        avatarUrl: currentUser.avatarUrl
      },
      receiver: {
        id: receiverUser.id,
        username: receiverUser.username,
        avatarUrl: receiverUser.avatarUrl
      }
    };

    // Immediately transition to OUTGOING to render Dialing overlay
    set({
      callState: 'OUTGOING',
      callType: type,
      roomId,
      caller: currentCall.caller,
      receiver: currentCall.receiver,
      currentCall,
      activeCall: null,
      incomingCall: null,
      isMuted: false,
      isCameraOn: type === 'VIDEO',
      isScreenSharing: false,
      duration: 0,
      isMinimized: false,
      isSpeakerOn: true
    });

    try {
      // 1. Request microphone/camera permissions with dummy fallbacks
      await useMediaStore.getState().getLocalStream(type);
      
      // 2. Emit call event over Socket.IO signaling using uppercase event names
      socketService.emit('CALL_INITIATE', {
        receiverId: receiverUser.id,
        type,
        roomId
      });
    } catch (err) {
      console.error('Failed to initiate call:', err);
      set({ callState: 'FAILED' });
      useToastStore.getState().addToast('Call failed: micro/camera permission denied', 'error');
      setTimeout(() => get().resetStore(), 2000);
    }
  },

  // 2. Receive dialing invitation (Incoming Call notification)
  handleIncomingCall: ({ roomId, caller, type, callId }) => {
    const currentUser = JSON.parse(sessionStorage.getItem('chat_user'));
    if (!currentUser) return;

    const currentCall = {
      callId,
      roomId,
      type,
      caller,
      receiver: {
        id: currentUser.id,
        username: currentUser.username,
        avatarUrl: currentUser.avatarUrl
      }
    };

    set({
      callState: 'RINGING', // Set state to RINGING to display ringing overlays
      callType: type,
      roomId,
      callId,
      caller,
      receiver: currentCall.receiver,
      currentCall,
      incomingCall: currentCall,
      activeCall: null,
      isMuted: false,
      isCameraOn: type === 'VIDEO',
      isScreenSharing: false,
      duration: 0,
      isMinimized: false,
      isSpeakerOn: true
    });
  },

  // 3. Accept incoming call request
  acceptCall: async () => {
    const { roomId, callType } = get();
    if (!roomId) return;

    // Transition to CONNECTING state during WebRTC handshakes
    set({ callState: 'CONNECTING', incomingCall: null });

    try {
      // Acquire media streams (highly resilient with dummy fallback)
      await useMediaStore.getState().getLocalStream(callType);
      
      // Send socket acceptance event
      socketService.emit('CALL_ACCEPTED', { roomId });
      
      // We will set CONNECTED once the RTCPeerConnection establishes in useWebRTC
    } catch (err) {
      console.error('Failed to accept call:', err);
      get().rejectCall();
    }
  },

  // 4. Reject incoming call
  rejectCall: () => {
    const { roomId } = get();
    if (roomId) {
      socketService.emit('CALL_REJECTED', { roomId });
    }
    set({ callState: 'REJECTED', rejectReason: 'REJECTED', incomingCall: null, activeCall: null });
    useToastStore.getState().addToast('Call rejected', 'warning');
    setTimeout(() => get().resetStore(), 2000);
  },

  // 5. Terminate active conversation
  endCall: () => {
    const { roomId } = get();
    if (roomId) {
      socketService.emit('CALL_ENDED', { roomId });
    }
    set({ callState: 'ENDED', incomingCall: null, activeCall: null });
    useToastStore.getState().addToast('Call ended', 'info');
    setTimeout(() => get().resetStore(), 2000);
  },

  // 6. Local Controls: Toggle Audio Mic
  toggleLocalMic: () => {
    const { isMuted, roomId } = get();
    const nextState = !isMuted;
    set({ isMuted: nextState });
    
    useMediaStore.getState().toggleMic(!nextState);
    
    if (roomId) {
      socketService.emit('toggle_mic', { roomId, isMuted: nextState });
    }
  },

  // 7. Local Controls: Toggle Video Camera
  toggleLocalCamera: async () => {
    const { isCameraOn, roomId, pc } = get();
    const nextState = !isCameraOn;
    set({ isCameraOn: nextState });
    
    const mediaStore = useMediaStore.getState();
    const localStream = mediaStore.localStream;
    
    if (nextState && localStream) {
      const videoTracks = localStream.getVideoTracks();
      if (videoTracks.length === 0) {
        // We started as audio only, need to acquire a video track
        try {
          const newStream = await navigator.mediaDevices.getUserMedia({ video: true });
          const newVideoTrack = newStream.getVideoTracks()[0];
          if (newVideoTrack) {
            localStream.addTrack(newVideoTrack);
            if (pc) {
              pc.addTrack(newVideoTrack, localStream);
            }
          }
        } catch (err) {
          console.error("Failed to acquire video track mid-call", err);
          set({ isCameraOn: false }); // revert state
          return;
        }
      } else {
        mediaStore.toggleCamera(nextState);
      }
    } else {
      mediaStore.toggleCamera(nextState);
    }
    
    if (roomId) {
      socketService.emit('toggle_camera', { roomId, isCameraOn: nextState });
    }
  },

  // 8. Sync remote state toggles
  setPeerMuted: (peerMuted) => set({ peerMuted }),
  setPeerCameraOn: (peerCameraOn) => set({ peerCameraOn }),
  setPeerScreenSharing: (peerScreenSharing) => set({ peerScreenSharing }),

  // 9. Duration Tracking Clock
  startDurationTracking: () => {
    get().stopDurationTracking();
    const intervalId = setInterval(() => {
      set((state) => ({ duration: state.duration + 1 }));
    }, 1000);
    set({ durationIntervalId: intervalId });
  },

  stopDurationTracking: () => {
    const { durationIntervalId } = get();
    if (durationIntervalId) {
      clearInterval(durationIntervalId);
    }
    set({ durationIntervalId: null });
  },

  // 10. Clean up call state, streams, connections, and reset store variables
  resetStore: () => {
    get().stopDurationTracking();
    useMediaStore.getState().stopLocalStream();
    import('./useMeetingStore.js').then((store) => {
      store.useMeetingStore.getState().resetStore();
    });
    
    const { pc } = get();
    if (pc) {
      try {
        pc.close();
      } catch (err) {
        console.warn('Error closing RTCPeerConnection:', err);
      }
    }

    set({
      callId: null,
      roomId: null,
      callState: 'IDLE',
      caller: null,
      receiver: null,
      currentCall: null,
      incomingCall: null,
      activeCall: null,
      rejectReason: null,
      isMuted: false,
      isCameraOn: true,
      isScreenSharing: false,
      isSpeakerOn: true,
      peerMuted: false,
      peerCameraOn: true,
      peerScreenSharing: false,
      isMinimized: false,
      duration: 0,
      connectionQuality: 'unknown',
      pc: null
    });
  }
}));
