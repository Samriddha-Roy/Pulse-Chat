import React from 'react';
import Avatar from '../common/Avatar.jsx';
import { PhoneOff, Video as VideoIcon, RefreshCw } from 'lucide-react';
import { useCallStore } from '../../store/useCallStore.js';

const OutgoingCallModal = () => {
  const { currentCall, callState, endCall } = useCallStore();

  if (!currentCall || (callState !== 'OUTGOING' && callState !== 'CONNECTING')) return null;

  const isConnecting = callState === 'CONNECTING';
  const peerUser = currentCall.receiver;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-sm p-8 rounded-3xl bg-slate-900 border border-white/10 shadow-2xl flex flex-col items-center text-center relative overflow-hidden animate-msg">
        
        {/* Glow Effects */}
        <div className="absolute -top-20 -left-20 w-40 h-40 bg-accentBlue/20 rounded-full blur-3xl pointer-events-none" />

        <div className="mb-8 relative flex items-center justify-center mt-4">
          {!isConnecting && (
            <>
              <div className="absolute w-36 h-36 rounded-full border border-primaryGreen/20 animate-ping" />
              <div className="absolute w-28 h-28 rounded-full border border-primaryGreen/40 animate-pulse" />
            </>
          )}
          {isConnecting && (
            <div className="absolute w-36 h-36 rounded-full border border-accentBlue/30 animate-pulse" />
          )}
          <Avatar 
            src={peerUser?.avatarUrl} 
            name={peerUser?.username} 
            size="lg" 
            className="w-24 h-24 rounded-full border-4 border-slate-800 z-10 relative shadow-xl online-pulse" 
          />
        </div>

        <h2 className="text-2xl font-bold text-white tracking-wide mb-1 capitalize">
          {peerUser?.username}
        </h2>
        
        {isConnecting ? (
          <div className="flex items-center gap-2 py-1.5 px-4 bg-accentBlue/10 rounded-full border border-accentBlue/20 mb-10 mt-2">
            <RefreshCw className="w-4 h-4 text-accentBlue animate-spin" />
            <span className="text-xs text-accentBlue font-semibold">Connecting secure channel...</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 py-1.5 px-4 bg-primaryGreen/10 rounded-full border border-primaryGreen/20 mb-10 mt-2">
            <span className="w-2 h-2 rounded-full bg-primaryGreen animate-pulse" />
            <span className="text-xs text-primaryGreen font-semibold tracking-wide">Calling...</span>
            {currentCall.type === 'VIDEO' && <VideoIcon className="w-4 h-4 text-primaryGreen ml-1" />}
          </div>
        )}

        <button
          onClick={endCall}
          className="w-16 h-16 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shadow-[0_0_20px_rgba(244,63,94,0.3)] transform hover:scale-105 active:scale-95 transition-all duration-200"
        >
          <PhoneOff className="w-7 h-7" />
        </button>
        <span className="text-xs text-slate-400 font-medium mt-3">Cancel</span>
      </div>
    </div>
  );
};

export default OutgoingCallModal;
