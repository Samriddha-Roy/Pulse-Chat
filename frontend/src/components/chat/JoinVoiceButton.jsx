import React from 'react';
import { useVoiceRoomStore } from '../../store/useVoiceRoomStore';
import { Headphones } from 'lucide-react';

export default function JoinVoiceButton({ roomId }) {
  const { joinVoiceRoom, activeRoomId } = useVoiceRoomStore();

  const handleJoin = async (e) => {
    e.stopPropagation();
    await joinVoiceRoom(roomId);
  };

  if (activeRoomId === roomId) {
    return <span className="text-green-500 text-sm flex items-center"><Headphones className="w-4 h-4 mr-1" /> Connected</span>;
  }

  return (
    <button 
      onClick={handleJoin}
      className="bg-accent/20 hover:bg-accent/40 text-accent transition-colors px-3 py-1 rounded-md text-sm font-medium flex items-center"
    >
      Join
    </button>
  );
}
