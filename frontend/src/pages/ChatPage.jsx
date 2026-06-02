import React from 'react';
import Sidebar from '../components/chat/Sidebar.jsx';
import ChatWindow from '../components/chat/ChatWindow.jsx';
import AIAssistantPanel from '../components/chat/AIAssistantPanel.jsx';
import SummaryModal from '../components/chat/SummaryModal.jsx';
import { useSocket } from '../hooks/useSocket.js';
import { useChatStore } from '../store/useChatStore.js';
import { useAIStore } from '../store/useAIStore.js';
import { useSummaryStore } from '../store/useSummaryStore.js';
import { useVoiceRoomStore } from '../store/useVoiceRoomStore.js';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, Phone, PhoneOff, ExternalLink } from 'lucide-react';

const ChatPage = () => {
  // Activate real-time socket event listeners
  useSocket();

  const navigate = useNavigate();
  const selectedChat = useChatStore((state) => state.selectedChat);
  const selectChat = useChatStore((state) => state.selectChat);

  const { activeRoomId, rooms, leaveVoiceRoom } = useVoiceRoomStore();
  const room = rooms.find((r) => r.id === activeRoomId);

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-darkBg select-none relative">
      <h1 className="sr-only">PulseChat Real-Time Messaging Dashboard</h1>

      {/* WhatsApp-Style Active Call Banner */}
      {activeRoomId && room && (
        <div className="w-full bg-gradient-to-r from-emerald-600 to-green-600 px-6 py-2.5 flex items-center justify-between text-white border-b border-green-500/30 z-30 shrink-0 shadow-lg shadow-green-500/10">
          <div className="flex items-center gap-3">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white"></span>
            </span>
            <Phone className="w-4 h-4 animate-bounce text-white shrink-0" />
            <span className="text-xs font-semibold tracking-wide truncate max-w-xs md:max-w-md">
              Active group voice call in <span className="underline font-bold">{room.name}</span>
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => navigate('/group-call')}
              className="text-[10px] uppercase font-extrabold tracking-wider bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg border border-white/20 transition-all flex items-center gap-1 hover:scale-105"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Return to call</span>
            </button>
            <button
              onClick={() => leaveVoiceRoom()}
              className="text-[10px] uppercase font-extrabold tracking-wider bg-red-600 hover:bg-red-700 px-3 py-1.5 rounded-lg border border-red-500/30 transition-all flex items-center gap-1 hover:scale-105"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>End Call</span>
            </button>
          </div>
        </div>
      )}

      {/* Main dashboard contents container */}
      <div className="flex-1 flex w-full min-h-0 relative overflow-hidden">
        {/* 
          Sidebar Area:
          Occupies full viewport width on mobile if no conversation is selected.
          Always displays side-by-side on tablet/desktop widths.
        */}
        <div 
          className={`h-full ${
            selectedChat ? 'hidden md:flex' : 'flex w-full md:w-auto shrink-0'
          }`}
        >
          <Sidebar />
        </div>

        {/* 
          Chat Window Conversation Area:
          Occupies full viewport width on mobile when a conversation is active.
          Displays on the right side on larger screen formats.
        */}
        <div 
          className={`h-full flex-1 relative ${
            !selectedChat ? 'hidden md:flex' : 'flex w-full'
          }`}
        >
          {/* Responsive Mobile Float Back Button */}
          {selectedChat && (
            <button
              onClick={() => selectChat(null)}
              title="Back to Chats List"
              className="absolute left-3.5 top-[18px] z-20 md:hidden p-1 text-slate-400 hover:text-white rounded-full bg-slate-900/50 hover:bg-slate-900/80 border border-white/5 transition-all duration-200"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}
          
          {/* We add a padding adjustment on mobile header to make room for back button */}
          <div className={`h-full w-full flex flex-col ${selectedChat ? 'pl-11 md:pl-0' : ''}`}>
            <ChatWindow />
          </div>
        </div>

        {/* Slide-out AI Side drawer */}
        <AIAssistantPanel />
        <SummaryModal />
      </div>
    </div>
  );
};

export default ChatPage;
