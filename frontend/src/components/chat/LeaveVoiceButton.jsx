import React from 'react';
import { useVoiceRoomStore } from '../../store/useVoiceRoomStore';
import { PhoneOff } from 'lucide-react';

export default function LeaveVoiceButton() {
  const { leaveVoiceRoom } = useVoiceRoomStore();

  return (
    <button 
      onClick={leaveVoiceRoom}
      className="bg-red-500/20 hover:bg-red-500/40 text-red-500 transition-colors p-2 rounded-full"
      title="Disconnect"
    >
      <PhoneOff className="w-5 h-5" />
    </button>
  );
}
