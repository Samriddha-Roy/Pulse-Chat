import { useEffect, useRef } from 'react';
import socketService from '../services/socket.js';
import API from '../services/api.js';
import { useCallStore } from '../store/useCallStore.js';
import { useMediaStore } from '../store/useMediaStore.js';
import { useToastStore } from '../store/useToastStore.js';

export const useWebRTC = () => {
  const {
    roomId,
    callState,
    callType,
    isMuted,
    isCameraOn,
    isScreenSharing,
    setPeerMuted,
    setPeerCameraOn,
    setPeerScreenSharing,
    resetStore,
    setCallState,
    setConnectionQuality,
    startDurationTracking
  } = useCallStore();

  const { localStream, setRemoteStream, screenStream } = useMediaStore();
  const pcRef = useRef(null);

  // 1. Fetch ICE Server Configurations and Initialize RTCPeerConnection
  const createPeerConnection = async () => {
    if (pcRef.current) return pcRef.current;

    let iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
    try {
      const response = await API.get('/calls/ice-servers');
      if (response.data?.iceServers) {
        iceServers = response.data.iceServers;
      }
    } catch (err) {
      console.warn('⚡ WebRTC: Failed to fetch ICE configurations, using static fallback STUN servers:', err.message);
    }

    console.log('⚡ WebRTC: Creating RTCPeerConnection with servers:', iceServers);
    const pc = new RTCPeerConnection({ iceServers });
    pcRef.current = pc;
    useCallStore.getState().setPeerConnection(pc);

    // Track ICE state → connection quality in Zustand
    pc.oniceconnectionstatechange = () => {
      const state = pc.iceConnectionState;
      console.log(`⚡ WebRTC: ICE Connection State changed to: ${state}`);

      if (state === 'connected' || state === 'completed') {
        setConnectionQuality('excellent');
      } else if (state === 'checking') {
        setConnectionQuality('good');
      } else if (state === 'disconnected') {
        setConnectionQuality('reconnecting');
        console.warn('⚡ WebRTC: ICE disconnected. Triggering ICE restart...');
        handleIceRestart();
      } else if (state === 'failed') {
        setConnectionQuality('failed');
        console.warn('⚡ WebRTC: ICE failed. Triggering ICE restart...');
        handleIceRestart();
      }
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      console.log(`⚡ WebRTC: Connection State changed to: ${state}`);
      if (state === 'connected') {
        setCallState('CONNECTED');
        setConnectionQuality('excellent');
        startDurationTracking();
      } else if (state === 'connecting') {
        setCallState('CONNECTING');
        setConnectionQuality('good');
      } else if (state === 'failed' || state === 'closed') {
        console.warn('⚡ WebRTC: Peer Connection failed or closed. Ending call UI.');
        setConnectionQuality('failed');
        setCallState('FAILED');
        useToastStore.getState().addToast('Call connection failed', 'error');
        setTimeout(() => resetStore(), 2000);
      }
    };

    // On remote candidate generated
    pc.onicecandidate = (event) => {
      if (event.candidate && roomId) {
        // Emit generated candidate using WEBRTC_ICE
        socketService.emit('WEBRTC_ICE', { roomId, candidate: event.candidate });
      }
    };

    // On remote track stream received
    pc.ontrack = (event) => {
      console.log('⚡ WebRTC: Remote Track received:', event.track);
      const stream = event.streams && event.streams[0] ? event.streams[0] : new MediaStream([event.track]);
      setRemoteStream(stream);
    };

    // Add local tracks to WebRTC connection
    if (localStream) {
      localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream);
      });
      console.log('⚡ WebRTC: Attached local tracks to PeerConnection');
    }

    // Bind renegotiation needed event (important for screen sharing swap)
    pc.onnegotiationneeded = async () => {
      try {
        console.log('⚡ WebRTC: Negotiation needed, creating offer...');
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socketService.emit('WEBRTC_OFFER', { roomId, sdp: pc.localDescription });
      } catch (err) {
        console.error('Error during renegotiation sequence:', err);
      }
    };

    return pc;
  };

  // 2. Perform ICE Restart for reconnection
  const handleIceRestart = async () => {
    const pc = pcRef.current;
    if (!pc) return;

    try {
      console.log('⚡ WebRTC: Initiating ICE Restart offer negotiation...');
      const offer = await pc.createOffer({ iceRestart: true });
      await pc.setLocalDescription(offer);
      socketService.emit('WEBRTC_OFFER', { roomId, sdp: pc.localDescription });
    } catch (err) {
      console.error('Failed to trigger ICE restart:', err);
    }
  };

  // 3. WebRTC Negotiation Handshakes (Offer/Answer/Candidates)
  useEffect(() => {
    if (callState === 'IDLE') return;

    // Listen to signaling events using uppercase naming conventions
    const handleOffer = async ({ sdp }) => {
      console.log('⚡ WebRTC: Received offer description from peer');
      try {
        const pc = await createPeerConnection();
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        
        socketService.emit('WEBRTC_ANSWER', { roomId, sdp: pc.localDescription });
      } catch (err) {
        console.error('Failed to process WebRTC offer:', err);
      }
    };

    const handleAnswer = async ({ sdp }) => {
      console.log('⚡ WebRTC: Received answer description from peer');
      try {
        const pc = pcRef.current;
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        }
      } catch (err) {
        console.error('Failed to process WebRTC answer:', err);
      }
    };

    const handleIceCandidate = async ({ candidate }) => {
      try {
        const pc = pcRef.current;
        if (pc && candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        }
      } catch (err) {
        console.warn('Failed to add WebRTC ICE candidate:', err);
      }
    };

    const handleCallAccepted = async () => {
      console.log('⚡ WebRTC: Call accepted, starting signaling negotiation...');
      setCallState('CONNECTING');
      try {
        const pc = await createPeerConnection();
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socketService.emit('WEBRTC_OFFER', { roomId, sdp: pc.localDescription });
      } catch (err) {
        console.error('Failed to initialize local offer after call accepted:', err);
      }
    };



    const handlePeerToggledMic = ({ isMuted }) => {
      setPeerMuted(isMuted);
    };

    const handlePeerToggledCamera = ({ isCameraOn }) => {
      setPeerCameraOn(isCameraOn);
    };

    const handlePeerToggledScreenShare = ({ isScreenSharing }) => {
      setPeerScreenSharing(isScreenSharing);
    };

    // Bind Socket listeners
    socketService.on('WEBRTC_OFFER', handleOffer);
    socketService.on('WEBRTC_ANSWER', handleAnswer);
    socketService.on('WEBRTC_ICE', handleIceCandidate);
    socketService.on('CALL_ACCEPTED', handleCallAccepted);
    
    // Media toggle sync
    socketService.on('peer_toggled_mic', handlePeerToggledMic);
    socketService.on('peer_toggled_camera', handlePeerToggledCamera);
    socketService.on('peer_toggled_screen_share', handlePeerToggledScreenShare);

    // Network status listener — triggers ICE restart on recovery, updates quality
    const handleNetworkChange = () => {
      if (navigator.onLine && pcRef.current) {
        console.log('⚡ WebRTC: Internet connection restored. Restarting ICE...');
        setConnectionQuality('reconnecting');
        handleIceRestart();
      } else if (!navigator.onLine) {
        setConnectionQuality('failed');
      }
    };
    window.addEventListener('online', handleNetworkChange);
    window.addEventListener('offline', handleNetworkChange);

    return () => {
      socketService.off('WEBRTC_OFFER', handleOffer);
      socketService.off('WEBRTC_ANSWER', handleAnswer);
      socketService.off('WEBRTC_ICE', handleIceCandidate);
      socketService.off('CALL_ACCEPTED', handleCallAccepted);
      
      socketService.off('peer_toggled_mic', handlePeerToggledMic);
      socketService.off('peer_toggled_camera', handlePeerToggledCamera);
      socketService.off('peer_toggled_screen_share', handlePeerToggledScreenShare);
      
      window.removeEventListener('online', handleNetworkChange);
      window.removeEventListener('offline', handleNetworkChange);
    };
  }, [callState, roomId, localStream]);

  // 4. Handle Live Track replacement for Camera vs Screen Sharing Feed Swaps
  useEffect(() => {
    const pc = pcRef.current;
    if (!pc || !localStream) return;

    const syncTracks = async () => {
      try {
        const senders = pc.getSenders();
        const videoSender = senders.find(s => s.track && s.track.kind === 'video');

        if (isScreenSharing && screenStream) {
          const screenVideoTrack = screenStream.getVideoTracks()[0];
          if (videoSender && screenVideoTrack) {
            console.log('⚡ WebRTC: Replacing camera track with screen share track');
            await videoSender.replaceTrack(screenVideoTrack);
            // Notify peer that screen sharing started
            socketService.emit('screen_share_start', { roomId });
            socketService.emit('toggle_camera', { roomId, isCameraOn: false });
          }
        } else {
          const cameraVideoTrack = localStream.getVideoTracks()[0];
          if (videoSender) {
            if (cameraVideoTrack) {
              console.log('⚡ WebRTC: Restoring camera track after screen share stop');
              await videoSender.replaceTrack(cameraVideoTrack);
            } else {
              // No camera track — send null (mutes video for peer)
              await videoSender.replaceTrack(null);
            }
            socketService.emit('screen_share_stop', { roomId });
            socketService.emit('toggle_camera', { roomId, isCameraOn: !!cameraVideoTrack });
          }
        }
      } catch (err) {
        console.error('Error replacing media sender track:', err);
      }
    };

    syncTracks();
  }, [isScreenSharing, screenStream, localStream]);

  // 5. Autostart connection for receivers since their local stream is ready
  useEffect(() => {
    if (callState === 'CONNECTING' && pcRef.current === null) {
      console.log('⚡ WebRTC: Receiver connecting, establishing channels');
      createPeerConnection();
    }
  }, [callState]);

  // 6. Cleanup hooks to prevent leak
  useEffect(() => {
    return () => {
      if (callState === 'IDLE' && pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
    };
  }, [callState]);

  return pcRef.current;
};
