import { useEffect } from 'react';
import { useAuthStore } from '../store/useAuthStore.js';
import { useChatStore } from '../store/useChatStore.js';
import { useCallStore } from '../store/useCallStore.js';
import { useToastStore } from '../store/useToastStore.js';
import { useSummaryStore } from '../store/useSummaryStore.js';
import { useVoiceRoomStore, setupVoiceRoomSocketListeners } from '../store/useVoiceRoomStore.js';
import socketService from '../services/socket.js';

export const useSocket = () => {
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const addMessageToChat = useChatStore((state) => state.addMessageToChat);
  const updateUserStatus = useChatStore((state) => state.updateUserStatus);
  const setTyping = useChatStore((state) => state.setTyping);
  const setSocketStatus = useChatStore((state) => state.setSocketStatus);

  useEffect(() => {
    if (!token) return;

    // Establish/Resume WebSocket Connection
    const socket = socketService.connect(token);

    // Sync current user identity to Voice Room Store
    if (user?.id) {
      useVoiceRoomStore.getState().initStore(user.id);
    }

    // Initial connection status sync
    if (socketService.socket?.connected) {
      setSocketStatus('connected');
      const initialActiveRoomId = useVoiceRoomStore.getState().activeRoomId;
      if (initialActiveRoomId) {
        console.log(`⚡ Hook: Restoring voice room ${initialActiveRoomId} on socket mount`);
        socketService.socket.emit('VOICE_ROOM_JOIN', { roomId: initialActiveRoomId });
      }
    } else {
      setSocketStatus('connecting');
    }

    // 1. Connection State Lifecycle Handlers
    const handleConnect = () => {
      console.log('⚡ Hook: Socket connected');
      setSocketStatus('connected');
      
      // Auto-restore active voice room connection if one was active in store
      const activeRoomId = useVoiceRoomStore.getState().activeRoomId;
      if (activeRoomId) {
        console.log(`⚡ Hook: Re-joining active voice room ${activeRoomId} on socket reconnection`);
        socketService.socket?.emit('VOICE_ROOM_JOIN', { roomId: activeRoomId });
      }
    };

    const handleDisconnect = (reason) => {
      console.log('⚡ Hook: Socket disconnected due to:', reason);
      setSocketStatus('disconnected');
    };

    const handleConnectError = (error) => {
      console.error('⚡ Hook: Socket connection error:', error.message);
      setSocketStatus('error');
    };

    const handleReconnectAttempt = (attempt) => {
      console.log(`⚡ Hook: Socket reconnecting... (attempt ${attempt}/5)`);
      setSocketStatus('reconnecting');
    };

    const handleReconnectFailed = () => {
      console.error('⚡ Hook: Socket reconnection failed');
      setSocketStatus('error');
    };

    // 2. Chat Activity Handlers
    const handleNewMessage = (message) => {
      console.log('⚡ WS Event: message payload received', message);
      addMessageToChat(message);
    };

    const handleUserStatus = (statusPayload) => {
      console.log('⚡ WS Event: user presence update', statusPayload);
      updateUserStatus(statusPayload);
    };

    const handleUserOnline = (payload) => {
      console.log('⚡ WS Event: user_online', payload);
      updateUserStatus({ userId: payload.userId, isOnline: true });
    };

    const handleUserOffline = (payload) => {
      console.log('⚡ WS Event: user_offline', payload);
      updateUserStatus({ userId: payload.userId, isOnline: false, lastSeen: payload.lastSeen });
    };

    const handleTyping = ({ conversationId, userId, username }) => {
      setTyping(conversationId, userId, username, true);
    };

    const handleStopTyping = ({ conversationId, userId }) => {
      setTyping(conversationId, userId, null, false);
    };

    const handleMessagesRead = ({ conversationId, readerId }) => {
      console.log('⚡ WS Event: messages_read/message_seen', { conversationId, readerId });
      useChatStore.getState().markMessagesAsReadLocally(conversationId, readerId);
    };

    // 3. Audio/Video Calling signaling listeners
    const handleIncomingCallEvent = (payload) => {
      console.log('⚡ WS Event: CALL_INITIATE', payload);
      useCallStore.getState().handleIncomingCall(payload);
    };

    const handleCallRingingEvent = (payload) => {
      console.log('⚡ WS Event: CALL_RINGING', payload);
      useCallStore.setState({ callId: payload.callId });
    };

    const handleCallErrorEvent = (payload) => {
      console.error('⚡ WS Event: call_error', payload);
      useToastStore.getState().addToast(payload.message || 'Call failed.', 'error');
      useCallStore.getState().resetStore();
    };

    const handleCallRejectedEvent = (payload) => {
      console.log('⚡ WS Event: CALL_REJECTED', payload);
      const status = payload?.status;
      useCallStore.setState({ 
        callState: 'REJECTED', 
        rejectReason: status || 'REJECTED',
        incomingCall: null, 
        activeCall: null 
      });
      const message = status === 'BUSY' ? 'User is busy on another call' : 
                      status === 'OFFLINE' ? 'User is offline' : 'Call rejected';
      useToastStore.getState().addToast(message, 'warning');
      setTimeout(() => useCallStore.getState().resetStore(), 2000);
    };

    const handleCallEndedEvent = (payload) => {
      console.log('⚡ WS Event: CALL_ENDED', payload);
      useCallStore.setState({ callState: 'ENDED', incomingCall: null, activeCall: null });
      useToastStore.getState().addToast(payload?.reason === 'Peer disconnected' ? 'Call ended: peer disconnected' : 'Call ended by remote user', 'info');
      setTimeout(() => useCallStore.getState().resetStore(), 2000);
    };

    const handleCallMissedEvent = (payload) => {
      console.log('⚡ WS Event: CALL_MISSED', payload);
      useCallStore.setState({ callState: 'MISSED', incomingCall: null, activeCall: null });
      useToastStore.getState().addToast('Call missed (no answer)', 'warning');
      setTimeout(() => useCallStore.getState().resetStore(), 2000);
    };

    const handleSummaryComplete = (payload) => {
      console.log('⚡ WS Event: summary_completed', payload);
      useSummaryStore.getState().handleSocketSummaryComplete(payload);
    };

    const handleSummaryFailed = (payload) => {
      console.log('⚡ WS Event: summary_failed', payload);
      useSummaryStore.getState().handleSocketSummaryFailed(payload);
    };

    // Bind Listeners
    socketService.on('connect', handleConnect);
    socketService.on('disconnect', handleDisconnect);
    socketService.on('connect_error', handleConnectError);
    socketService.on('reconnect_attempt', handleReconnectAttempt);
    socketService.on('reconnect_failed', handleReconnectFailed);

    socketService.on('receive_message', handleNewMessage);
    socketService.on('message_received', handleNewMessage);
    socketService.on('user_status', handleUserStatus);
    socketService.on('user_online', handleUserOnline);
    socketService.on('user_offline', handleUserOffline);
    socketService.on('typing', handleTyping);
    socketService.on('typing_start', handleTyping);
    socketService.on('stop_typing', handleStopTyping);
    socketService.on('typing_stop', handleStopTyping);
    socketService.on('messages_read', handleMessagesRead);
    socketService.on('message_seen', handleMessagesRead);

    socketService.on('CALL_INITIATE', handleIncomingCallEvent);
    socketService.on('CALL_RINGING', handleCallRingingEvent);
    socketService.on('call_error', handleCallErrorEvent);
    socketService.on('CALL_REJECTED', handleCallRejectedEvent);
    socketService.on('CALL_ENDED', handleCallEndedEvent);
    socketService.on('CALL_MISSED', handleCallMissedEvent);
    socketService.on('summary_completed', handleSummaryComplete);
    socketService.on('summary_failed', handleSummaryFailed);

    // Setup group calling / voice room listeners
    setupVoiceRoomSocketListeners(socketService.socket || socketService);

    // Cleanup listeners on unmount or token rotation
    return () => {
      socketService.off('connect', handleConnect);
      socketService.off('disconnect', handleDisconnect);
      socketService.off('connect_error', handleConnectError);
      socketService.off('reconnect_attempt', handleReconnectAttempt);
      socketService.off('reconnect_failed', handleReconnectFailed);

      socketService.off('receive_message', handleNewMessage);
      socketService.off('message_received', handleNewMessage);
      socketService.off('user_status', handleUserStatus);
      socketService.off('user_online', handleUserOnline);
      socketService.off('user_offline', handleUserOffline);
      socketService.off('typing', handleTyping);
      socketService.off('typing_start', handleTyping);
      socketService.off('stop_typing', handleStopTyping);
      socketService.off('typing_stop', handleStopTyping);
      socketService.off('messages_read', handleMessagesRead);
      socketService.off('message_seen', handleMessagesRead);

      socketService.off('CALL_INITIATE', handleIncomingCallEvent);
      socketService.off('CALL_RINGING', handleCallRingingEvent);
      socketService.off('call_error', handleCallErrorEvent);
      socketService.off('CALL_REJECTED', handleCallRejectedEvent);
      socketService.off('CALL_ENDED', handleCallEndedEvent);
      socketService.off('CALL_MISSED', handleCallMissedEvent);
      socketService.off('summary_completed', handleSummaryComplete);
      socketService.off('summary_failed', handleSummaryFailed);

      // Clean up group calling / voice room listeners
      const s = socketService.socket || socketService;
      if (s) {
        s.off('VOICE_ROOM_PARTICIPANTS_UPDATE');
        s.off('VOICE_ROOM_SPEAKING_UPDATE');
        s.off('VOICE_ROOM_SIGNAL');
        s.off('VOICE_ROOM_DISSOLVED');
      }
    };
  }, [token, user, addMessageToChat, updateUserStatus, setTyping, setSocketStatus]);
};
