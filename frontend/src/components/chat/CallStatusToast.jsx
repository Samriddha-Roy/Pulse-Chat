import React, { useEffect, useState } from 'react';
import { PhoneOff, X } from 'lucide-react';
import { useCallStore } from '../../store/useCallStore.js';

const CallStatusToast = () => {
  const { callState, duration, currentCall } = useCallStore();
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState('');
  const [subMessage, setSubMessage] = useState('');

  const formatDuration = (seconds) => {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hrs > 0 ? hrs + ':' : ''}${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  useEffect(() => {
    if (['REJECTED', 'MISSED', 'ENDED', 'FAILED'].includes(callState)) {
      const currentUser = JSON.parse(sessionStorage.getItem('chat_user'));
      const isCaller = currentCall?.caller?.id === currentUser?.id;
      const peerName = isCaller ? currentCall?.receiver?.username : currentCall?.caller?.username;

      if (callState === 'REJECTED') {
        const rejectReason = useCallStore.getState().rejectReason;
        if (rejectReason === 'BUSY') {
          setMessage('User Busy');
          setSubMessage(isCaller ? `${peerName} is busy on another call.` : 'You were busy.');
        } else if (rejectReason === 'OFFLINE') {
          setMessage('User Offline');
          setSubMessage(isCaller ? `${peerName} is currently offline.` : 'You were offline.');
        } else {
          setMessage('Call Declined');
          setSubMessage(isCaller ? `${peerName} rejected the call.` : 'You rejected the call.');
        }
      } else if (callState === 'MISSED') {
        setMessage('Missed Call');
        setSubMessage(isCaller ? 'No one answered.' : `From ${peerName}`);
      } else if (callState === 'FAILED') {
        setMessage('Call Failed');
        setSubMessage('Connection could not be established.');
      } else if (callState === 'ENDED') {
        setMessage('Call Ended');
        setSubMessage(`Duration: ${formatDuration(duration)}`);
      }
      
      setVisible(true);
      
      const timer = setTimeout(() => {
        setVisible(false);
      }, 4000);
      
      return () => clearTimeout(timer);
    }
    // Deliberately NOT hiding on IDLE to allow the toast to persist for its 4s duration
    // even after the store is reset.
  }, [callState, duration, currentCall]);

  if (!visible) return null;

  return (
    <div className="fixed top-20 right-6 z-[120] animate-msg">
      <div className="flex items-center gap-4 bg-slate-900 border border-white/10 shadow-2xl p-4 rounded-2xl min-w-[280px]">
        <div className="w-10 h-10 rounded-full bg-rose-500/20 flex items-center justify-center shrink-0">
          <PhoneOff className="w-5 h-5 text-rose-400" />
        </div>
        <div className="flex flex-col flex-1">
          <span className="text-sm font-bold text-white">{message}</span>
          <span className="text-xs text-slate-400">{subMessage}</span>
        </div>
        <button 
          onClick={() => setVisible(false)}
          className="p-1.5 text-slate-500 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export default CallStatusToast;
