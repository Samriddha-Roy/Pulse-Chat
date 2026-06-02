import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useCallStore } from '../../store/useCallStore.js';
import { useMediaStore } from '../../store/useMediaStore.js';
import { useWebRTC } from '../../hooks/useWebRTC.js';
import Avatar from '../common/Avatar.jsx';
import {
  Mic, MicOff, Video as VideoIcon, VideoOff,
  Monitor, Minimize2, Settings, RefreshCw, Wifi, WifiOff, Signal, AlertTriangle, Sparkles
} from 'lucide-react';

// New specialized components
import IncomingCallModal from './IncomingCallModal.jsx';
import OutgoingCallModal from './OutgoingCallModal.jsx';
import FloatingCallWidget from './FloatingCallWidget.jsx';
import CallNotification from './CallNotification.jsx';
import CallStatusToast from './CallStatusToast.jsx';
import MeetingNotesSidebar from './MeetingNotesSidebar.jsx';

const CallOverlay = () => {
  // Initialize WebRTC peer session
  useWebRTC();

  const {
    callState,
    callType,
    currentCall,
    isMuted,
    isCameraOn,
    isScreenSharing,
    isSpeakerOn,
    peerMuted,
    peerCameraOn,
    peerScreenSharing,
    isMinimized,
    duration,
    connectionQuality,
    pc,
    setMinimized,
    switchCamera
  } = useCallStore();

  const {
    localStream,
    remoteStream,
    screenStream,
    audioDevices,
    videoDevices,
    selectedAudioDevice,
    selectedVideoDevice,
    changeAudioDevice,
    changeVideoDevice,
    isSwitchingCamera
  } = useMediaStore();

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);

  const [showSettings, setShowSettings] = useState(false);
  const [controlsKey, setControlsKey] = useState(0);

  const toneIntervalRef = useRef(null);
  const audioContextRef = useRef(null);

  // Restart fade-out animation on mouse move for full screen video
  useEffect(() => {
    if (callState === 'CONNECTED' && callType === 'VIDEO') {
      const handleMouseMove = () => {
        setControlsKey(prev => prev + 1);
      };
      window.addEventListener('mousemove', handleMouseMove);
      return () => window.removeEventListener('mousemove', handleMouseMove);
    }
  }, [callState, callType]);

  // ─── Tone Synthesizer ──────────────────────────────────────────────────────
  const stopTone = useCallback(() => {
    if (toneIntervalRef.current) {
      clearInterval(toneIntervalRef.current);
      toneIntervalRef.current = null;
    }
    if (audioContextRef.current) {
      try { audioContextRef.current.close(); } catch (e) {}
      audioContextRef.current = null;
    }
  }, []);

  const startTone = useCallback((mode) => {
    stopTone();
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioContextRef.current = ctx;

      const playPulse = () => {
        if (!audioContextRef.current || ctx.state === 'closed') return;
        if (ctx.state === 'suspended') ctx.resume();

        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gainNode = ctx.createGain();

        osc1.type = 'sine';
        osc2.type = 'sine';
        gainNode.gain.setValueAtTime(0, ctx.currentTime);

        if (mode === 'ringing') {
          osc1.frequency.setValueAtTime(400, ctx.currentTime);
          osc2.frequency.setValueAtTime(450, ctx.currentTime);
          gainNode.gain.linearRampToValueAtTime(0.15, ctx.currentTime + 0.1);
          gainNode.gain.setValueAtTime(0.15, ctx.currentTime + 1.2);
          gainNode.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.4);
        } else {
          osc1.frequency.setValueAtTime(440, ctx.currentTime);
          osc2.frequency.setValueAtTime(480, ctx.currentTime);
          gainNode.gain.linearRampToValueAtTime(0.08, ctx.currentTime + 0.1);
          gainNode.gain.setValueAtTime(0.08, ctx.currentTime + 1.8);
          gainNode.gain.linearRampToValueAtTime(0, ctx.currentTime + 2.0);
        }

        osc1.connect(gainNode);
        osc2.connect(gainNode);
        gainNode.connect(ctx.destination);
        osc1.start();
        osc2.start();

        const stopMs = mode === 'ringing' ? 1500 : 2100;
        setTimeout(() => {
          try { osc1.stop(); osc2.stop(); osc1.disconnect(); osc2.disconnect(); gainNode.disconnect(); } catch (e) {}
        }, stopMs);
      };

      playPulse();
      toneIntervalRef.current = setInterval(playPulse, mode === 'ringing' ? 3000 : 4000);
    } catch (err) {
      console.warn('⚡ WebAudio: Tone init failed:', err.message);
    }
  }, [stopTone]);

  useEffect(() => {
    if (callState === 'RINGING') {
      startTone('ringing');
    } else if (callState === 'OUTGOING') {
      startTone('dialing');
    } else {
      stopTone();
    }
    return () => stopTone();
  }, [callState, startTone, stopTone]);

  // ─── Attach Streams to Video/Audio Elements ─────────────────────────────────
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, callState]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
      remoteAudioRef.current.muted = !isSpeakerOn;
    }
  }, [remoteStream, callState, isSpeakerOn]);

  useEffect(() => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = !isSpeakerOn;
    }
  }, [isSpeakerOn]);

  const formatDuration = (seconds) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hrs > 0 ? hrs + ':' : ''}${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const NetworkBadge = () => {
    const config = {
      excellent: { icon: <Signal className="w-3.5 h-3.5" />, label: 'Excellent', color: 'text-emerald-400 bg-emerald-400/10 border-emerald-400/20' },
      good: { icon: <Wifi className="w-3.5 h-3.5 animate-pulse" />, label: 'Good', color: 'text-sky-400 bg-sky-400/10 border-sky-400/20' },
      poor: { icon: <Wifi className="w-3.5 h-3.5" />, label: 'Poor Connection', color: 'text-amber-400 bg-amber-400/10 border-amber-400/20' },
      reconnecting: { icon: <RefreshCw className="w-3.5 h-3.5 animate-spin" />, label: 'Reconnecting...', color: 'text-rose-400 bg-rose-400/10 border-rose-400/20' },
      failed: { icon: <WifiOff className="w-3.5 h-3.5" />, label: 'Lost', color: 'text-rose-400 bg-rose-400/10 border-rose-400/20' },
      unknown: { icon: <RefreshCw className="w-3.5 h-3.5 animate-spin" />, label: 'Connecting', color: 'text-slate-400 bg-slate-400/10 border-slate-400/20' },
    };
    const { icon, label, color } = config[connectionQuality] || config.unknown;
    return (
      <div className={`flex items-center gap-1.5 text-[10px] font-semibold px-2.5 py-1 rounded-full border ${color}`}>
        {icon}
        <span>{label}</span>
      </div>
    );
  };

  const peerUser = currentCall?.caller?.id === JSON.parse(sessionStorage.getItem('chat_user'))?.id 
    ? currentCall?.receiver 
    : currentCall?.caller;

  return (
    <>
      <audio ref={remoteAudioRef} autoPlay playsInline style={{ display: 'none' }} />

      {/* Global Notification API Handler */}
      <CallNotification />

      {/* Popups & Widgets */}
      <CallStatusToast />
      <IncomingCallModal />
      <OutgoingCallModal />
      
      {/* Show floating widget for both Audio and Video if connected. 
          For Video, it acts as the pip toggle if minimized. 
          For Audio, it acts as the primary floating widget as requested. */}
      {callState === 'CONNECTED' && <FloatingCallWidget />}

      {/* Full Screen Video UI for Connected Video Calls */}
      {callState === 'CONNECTED' && callType === 'VIDEO' && !isMinimized && (
        <div className="fixed inset-0 h-screen w-screen z-40 flex flex-col bg-black overflow-hidden select-none">
          <div className="w-full h-full relative group flex flex-col">
            
            <div className="absolute inset-0 bg-slate-900 z-0">
              {peerCameraOn && remoteStream ? (
                <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-4 bg-slate-950/80">
                  <div className="relative">
                    <div className="absolute w-32 h-32 bg-accentBlue/10 rounded-full animate-pulse" />
                    <Avatar src={peerUser?.avatarUrl} name={peerUser?.username} size="lg" className="w-24 h-24 rounded-full border-2 border-white/10 z-10 relative online-pulse" />
                  </div>
                  <div className="text-center">
                    <h3 className="text-lg font-semibold text-white/90">{peerUser?.username}</h3>
                    <p className="text-sm text-slate-500 mt-1">Camera off</p>
                  </div>
                </div>
              )}
            </div>

            {(connectionQuality === 'poor' || connectionQuality === 'reconnecting') && (
              <div className="absolute top-20 left-1/2 transform -translate-x-1/2 z-40 bg-amber-500/90 text-white px-4 py-2 rounded-full font-semibold text-xs flex items-center gap-2 shadow-lg animate-msg backdrop-blur-md">
                <AlertTriangle className="w-4 h-4" />
                {connectionQuality === 'reconnecting' ? 'Reconnecting...' : 'Poor Connection'}
              </div>
            )}

            <div key={`header-${controlsKey}`} className="absolute top-0 left-0 w-full h-24 bg-gradient-to-b from-black/70 to-transparent z-30 fade-controls flex items-start justify-between px-6 pt-6 pointer-events-auto">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setMinimized(true)}
                  className="p-2.5 rounded-full bg-black/40 hover:bg-black/60 text-white backdrop-blur-md transition-all flex items-center justify-center"
                  title="Minimize Video"
                >
                  <Minimize2 className="w-5 h-5" />
                </button>

                <button
                  onClick={() => {
                    import('../../store/useMeetingStore.js').then((m) => {
                      m.useMeetingStore.getState().toggleNotesSidebar();
                    });
                  }}
                  className="p-2.5 rounded-full bg-black/40 hover:bg-black/60 text-amber-400 hover:text-amber-300 backdrop-blur-md transition-all flex items-center justify-center animate-pulse"
                  title="AI Meeting Notes"
                >
                  <Sparkles className="w-5 h-5" />
                </button>
              </div>

              <div className="flex flex-col items-center">
                <span className="font-semibold text-lg text-white capitalize shadow-sm">{peerUser?.username}</span>
                <span className="text-sm text-primaryGreen font-medium mt-0.5 drop-shadow-md bg-black/40 px-2 py-0.5 rounded-full">{formatDuration(duration)}</span>
              </div>

              <div className="flex flex-col items-end gap-2">
                <NetworkBadge />
                {peerMuted && (
                  <div className="flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full text-rose-400 bg-black/60 backdrop-blur-md">
                    <MicOff className="w-3.5 h-3.5" />
                    <span>Peer muted</span>
                  </div>
                )}
              </div>
            </div>

            <div className="absolute bottom-32 right-6 w-40 h-56 md:w-56 md:h-80 z-20 rounded-2xl overflow-hidden shadow-2xl border border-white/20 bg-slate-900 transition-transform hover:scale-105 cursor-pointer">
              {isCameraOn && localStream ? (
                <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-slate-800">
                  <Avatar src={currentCall?.caller?.avatarUrl} name={currentCall?.caller?.username} size="md" className="opacity-50" />
                  <VideoOff className="w-5 h-5 text-slate-500 mt-2" />
                </div>
              )}
              {isScreenSharing && (
                <div className="absolute inset-0 bg-accentBlue/80 backdrop-blur-sm flex flex-col items-center justify-center text-center p-2">
                  <Monitor className="w-8 h-8 text-white animate-pulse" />
                  <span className="text-[10px] md:text-xs text-white/90 font-semibold mt-2">Sharing Screen</span>
                </div>
              )}
              {isMuted && (
                <div className="absolute top-2 right-2 p-1.5 bg-black/60 rounded-full backdrop-blur-md">
                  <MicOff className="w-3.5 h-3.5 text-rose-400" />
                </div>
              )}
            </div>

            {/* Note: the bottom controls are removed in favor of the unified FloatingCallWidget which sits in the bottom right corner */}
          </div>
        </div>
      )}
      {/* Real-time Sliding Glassmorphic AI Scribe Sidebar */}
      {callState === 'CONNECTED' && (
        <div className="fixed right-0 top-0 bottom-0 z-[110] h-screen flex">
          <MeetingNotesSidebar />
        </div>
      )}
    </>
  );
};

export default CallOverlay;
