import React from 'react';
import VoiceRoomSidebar from '../components/chat/VoiceRoomSidebar';
import VoiceRoomPanel from '../components/chat/VoiceRoomPanel';
import { useVoiceRoomStore } from '../store/useVoiceRoomStore';
import { ChevronLeft } from 'lucide-react';

export default function VoiceRoomsPage() {
  const { activeRoomId, leaveVoiceRoom } = useVoiceRoomStore();

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-darkBg select-none relative">
      <h1 className="sr-only">PulseChat Voice Rooms</h1>

      {/* Sidebar Area */}
      <div 
        className={`h-full ${
          activeRoomId ? 'hidden md:flex' : 'flex w-full md:w-auto shrink-0'
        }`}
      >
        <VoiceRoomSidebar />
      </div>

      {/* Main Panel Area */}
      <div 
        className={`h-full flex-1 relative ${
          !activeRoomId ? 'hidden md:flex' : 'flex w-full'
        }`}
      >
        {/* Responsive Mobile Float Back Button */}
        {activeRoomId && (
          <button
            onClick={() => leaveVoiceRoom()}
            title="Leave Room & Back to List"
            className="absolute left-3.5 top-[18px] z-20 md:hidden p-1 text-slate-400 hover:text-white rounded-full bg-slate-900/50 hover:bg-slate-900/80 border border-white/5 transition-all duration-200"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        
        <VoiceRoomPanel />
      </div>
    </div>
  );
}
