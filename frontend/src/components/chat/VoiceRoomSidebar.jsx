import React, { useEffect, useState } from 'react';
import { useVoiceRoomStore, setupVoiceRoomSocketListeners } from '../../store/useVoiceRoomStore';
import JoinVoiceButton from './JoinVoiceButton';
import CreateVoiceRoomModal from './CreateVoiceRoomModal';
import socketService from '../../services/socket.js';
import { useAuthStore } from '../../store/useAuthStore';
import { Users, Volume2, MessageSquare } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function VoiceRoomSidebar() {
  const { rooms, fetchRooms, activeRoomId, participants, initStore } = useVoiceRoomStore();
  const user = useAuthStore((state) => state.user);
  const socket = socketService.socket || socketService;
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    if (user?.id) {
      initStore(user.id);
    }
  }, [user, initStore]);

  useEffect(() => {
    fetchRooms();
  }, [fetchRooms]);

  useEffect(() => {
    if (socket) {
      setupVoiceRoomSocketListeners(socket);
    }
  }, [socket]);

  return (
    <div className="w-80 flex-shrink-0 border-r border-white/5 bg-panelBg/30 backdrop-blur-md flex flex-col h-full">
      {/* Back to Chat header */}
      <div className="p-4 border-b border-white/5 flex items-center justify-between bg-darkBg/50">
        <button 
          onClick={() => navigate('/chat')}
          className="flex items-center text-sm text-slate-400 hover:text-white transition-colors group"
        >
          <MessageSquare className="w-4 h-4 mr-2 group-hover:text-accentBlue transition-colors" />
          Back to Chat
        </button>
      </div>

      <div className="p-4 border-b border-white/5 flex items-center justify-between">
        <h2 className="font-bold text-lg text-white/90 flex items-center">
          <Volume2 className="w-5 h-5 mr-2 text-accentBlue" /> Voice Rooms
        </h2>
        <button 
          onClick={() => setIsCreateModalOpen(true)}
          className="text-xs text-accentBlue hover:text-blue-400 transition-colors bg-accentBlue/10 hover:bg-accentBlue/20 px-3 py-1.5 rounded-full font-medium"
        >
          + Create
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {rooms.map(room => {
          const isActive = activeRoomId === room.id;
          return (
            <div 
              key={room.id}
              className={`p-3 rounded-xl border transition-all ${isActive ? 'bg-accentBlue/10 border-accentBlue/30 shadow-[0_0_15px_rgba(59,130,246,0.1)]' : 'bg-white/5 border-transparent hover:border-white/10 hover:bg-white/10'}`}
            >
              <div className="flex justify-between items-center mb-2">
                <div className="flex items-center space-x-2 truncate font-semibold text-white/90">
                  <span>{room.icon || '🎙️'}</span>
                  <span className="truncate">{room.name}</span>
                </div>
                <div className="flex-shrink-0">
                  <JoinVoiceButton roomId={room.id} />
                </div>
              </div>
              
              <div className="text-xs flex items-center text-slate-400 justify-between">
                <span className="truncate max-w-[150px]">{room.description || 'No description'}</span>
                <span className="flex items-center whitespace-nowrap ml-2">
                  <Users className="w-3 h-3 mr-1" />
                  {isActive ? Object.keys(participants).length : (room._count?.members || 0)} / {room.maxParticipants}
                </span>
              </div>
            </div>
          );
        })}
        {rooms.length === 0 && (
          <div className="text-center text-slate-500 p-8 text-sm bg-white/5 rounded-xl border border-white/5 border-dashed">
            No voice rooms available.<br/>Create one to start talking!
          </div>
        )}
      </div>

      {activeRoomId && (
        <div className="p-4 border-t border-white/5 bg-slate-900/50 text-sm flex items-center text-green-400 font-medium">
          <div className="w-2 h-2 rounded-full bg-green-400 animate-pulse mr-2 shadow-[0_0_8px_rgba(74,222,128,0.8)]"></div>
          Voice Connected
        </div>
      )}

      <CreateVoiceRoomModal 
        isOpen={isCreateModalOpen} 
        onClose={() => setIsCreateModalOpen(false)} 
      />
    </div>
  );
}
