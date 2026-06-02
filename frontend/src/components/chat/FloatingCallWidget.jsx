import React from 'react';
import { PhoneOff, Mic, MicOff, Video as VideoIcon, VideoOff, Monitor, Sparkles } from 'lucide-react';
import { useCallStore } from '../../store/useCallStore.js';
import { useMediaStore } from '../../store/useMediaStore.js';
import { useMeetingStore } from '../../store/useMeetingStore.js';

const FloatingCallWidget = () => {
  const { 
    activeCall, 
    callState,
    isMuted, 
    isCameraOn, 
    isScreenSharing, 
    duration, 
    toggleLocalMic, 
    toggleLocalCamera, 
    endCall 
  } = useCallStore();

  const { startScreenShare, stopScreenShare } = useMediaStore();

  if (!activeCall || callState !== 'CONNECTED') return null;

  const handleScreenShareToggle = async () => {
    if (isScreenSharing) {
      stopScreenShare();
    } else {
      try {
        await startScreenShare();
      } catch (e) {
        console.warn('Screen sharing cancelled or denied');
      }
    }
  };

  const formatDuration = (seconds) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hrs > 0 ? hrs + ':' : ''}${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="fixed bottom-6 right-6 z-[100] flex items-center gap-3 p-3 bg-slate-900/90 backdrop-blur-xl border border-white/10 shadow-2xl rounded-2xl animate-msg cursor-move hover:border-primaryGreen/30 transition-all duration-300">
      
      {/* Duration & Pulse */}
      <div className="flex flex-col items-center justify-center px-2 min-w-[60px]">
        <div className="flex items-center gap-1.5 mb-1">
          <span className="w-2 h-2 rounded-full bg-primaryGreen animate-pulse"></span>
          <span className="text-xs font-bold text-white tracking-wider">LIVE</span>
        </div>
        <span className="text-sm font-mono text-primaryGreen font-semibold">
          {formatDuration(duration)}
        </span>
      </div>

      <div className="w-px h-10 bg-white/10 mx-1"></div>

      {/* Controls */}
      <div className="flex items-center gap-2">
        <button
          onClick={toggleLocalMic}
          className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all shadow-md ${
            isMuted ? 'bg-rose-500/20 text-rose-500' : 'bg-white/10 text-white hover:bg-white/20'
          }`}
          title={isMuted ? 'Unmute Mic' : 'Mute Mic'}
        >
          {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        <button
          onClick={toggleLocalCamera}
          className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all shadow-md ${
            !isCameraOn ? 'bg-rose-500/20 text-rose-500' : 'bg-white/10 text-white hover:bg-white/20'
          }`}
          title={isCameraOn ? 'Turn Off Camera' : 'Turn On Camera'}
        >
          {!isCameraOn ? <VideoOff className="w-5 h-5" /> : <VideoIcon className="w-5 h-5" />}
        </button>

        <button
          onClick={handleScreenShareToggle}
          className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all shadow-md ${
            isScreenSharing ? 'bg-accentBlue/80 text-white' : 'bg-white/10 text-white hover:bg-white/20'
          }`}
          title={isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
        >
          <Monitor className="w-5 h-5" />
        </button>

        <button
          onClick={useMeetingStore.getState().toggleNotesSidebar}
          className={`w-12 h-12 rounded-xl flex items-center justify-center transition-all shadow-md ${
            useMeetingStore((state) => state.isSidebarOpen)
              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30 shadow-[0_0_10px_rgba(245,158,11,0.25)] animate-pulse'
              : 'bg-white/10 text-white hover:bg-white/20'
          }`}
          title="Toggle Meeting Notes"
        >
          <Sparkles className="w-5 h-5" />
        </button>

        <button
          onClick={endCall}
          className="w-12 h-12 rounded-xl bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shadow-[0_0_15px_rgba(244,63,94,0.3)] transform hover:scale-105 active:scale-95 transition-all ml-1"
          title="End Call"
        >
          <PhoneOff className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};

export default FloatingCallWidget;
