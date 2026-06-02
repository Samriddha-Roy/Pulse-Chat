import React from 'react';
import Avatar from '../common/Avatar.jsx';
import { PhoneCall, PhoneOff, Video as VideoIcon, Phone } from 'lucide-react';
import { useCallStore } from '../../store/useCallStore.js';

const IncomingCallModal = () => {
  const { incomingCall, acceptCall, rejectCall } = useCallStore();

  if (!incomingCall) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-sm p-8 rounded-3xl bg-slate-900 border border-white/10 shadow-2xl flex flex-col items-center text-center relative overflow-hidden animate-msg">
        
        {/* Glow Effects */}
        <div className="absolute -top-20 -right-20 w-40 h-40 bg-primaryGreen/20 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-20 -left-20 w-40 h-40 bg-accentBlue/20 rounded-full blur-3xl pointer-events-none" />

        <div className="mb-4 relative">
          <div className="w-12 h-12 rounded-full bg-primaryGreen/10 border border-primaryGreen/30 flex items-center justify-center animate-bounce mx-auto shadow-[0_0_15px_rgba(34,197,94,0.3)]">
            {incomingCall.type === 'VIDEO' ? (
              <VideoIcon className="w-6 h-6 text-primaryGreen" />
            ) : (
              <Phone className="w-6 h-6 text-primaryGreen" />
            )}
          </div>
        </div>

        <div className="mb-6 relative flex items-center justify-center">
          <div className="absolute w-32 h-32 rounded-full border border-primaryGreen/30 animate-ping" />
          <div className="absolute w-24 h-24 rounded-full border border-primaryGreen/50 animate-pulse delay-150" />
          <Avatar 
            src={incomingCall.caller?.avatarUrl} 
            name={incomingCall.caller?.username} 
            size="lg" 
            className="w-24 h-24 rounded-full border-4 border-slate-800 z-10 relative shadow-xl" 
          />
        </div>

        <h2 className="text-2xl font-bold text-white tracking-wide mb-1 capitalize">
          {incomingCall.caller?.username}
        </h2>

        <div className="flex items-center gap-2 py-1.5 px-4 bg-white/5 rounded-full border border-white/10 mb-8 mt-2">
          <span className="text-xs text-slate-300 font-semibold uppercase tracking-wider">
            WhatsApp {incomingCall.type === 'VIDEO' ? 'Video' : 'Audio'} Call
          </span>
        </div>

        <div className="flex items-center gap-12 justify-center w-full">
          <div className="flex flex-col items-center gap-2">
            <button
              onClick={rejectCall}
              className="w-16 h-16 rounded-full bg-rose-500 hover:bg-rose-600 text-white flex items-center justify-center shadow-[0_0_20px_rgba(244,63,94,0.4)] transform hover:scale-105 active:scale-95 transition-all duration-200"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
            <span className="text-xs text-slate-400 font-medium">Decline</span>
          </div>
          <div className="flex flex-col items-center gap-2">
            <button
              onClick={acceptCall}
              className="w-16 h-16 rounded-full bg-primaryGreen hover:bg-emerald-500 text-white flex items-center justify-center shadow-[0_0_20px_rgba(34,197,94,0.4)] transform hover:scale-105 active:scale-95 transition-all duration-200 animate-pulse"
            >
              {incomingCall.type === 'VIDEO' ? <VideoIcon className="w-7 h-7" /> : <PhoneCall className="w-7 h-7" />}
            </button>
            <span className="text-xs text-slate-400 font-medium">Accept</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default IncomingCallModal;
