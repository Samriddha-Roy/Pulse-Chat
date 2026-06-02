import React, { useState, useEffect, useRef } from 'react';
import { useAuthStore } from '../../store/useAuthStore.js';
import { useChatStore } from '../../store/useChatStore.js';
import { useCallStore } from '../../store/useCallStore.js';
import Avatar from '../common/Avatar.jsx';
import MessageBubble from './MessageBubble.jsx';
import socketService from '../../services/socket.js';
import API from '../../services/api.js';
import axios from 'axios';
import { Send, Phone, Video, Search, MoreVertical, ShieldAlert, Sparkles, MessageCircle, Paperclip, X, FileText, Film, Loader2, Globe } from 'lucide-react';
import { useAIStore } from '../../store/useAIStore.js';
import FloatingAIButton from './FloatingAIButton.jsx';
import AICommandPalette from './AICommandPalette.jsx';
import { useSummaryStore } from '../../store/useSummaryStore.js';
import { useSmartReplyStore } from '../../store/useSmartReplyStore.js';
import { useTranslationStore } from '../../store/useTranslationStore.js';
import { useDigestStore } from '../../store/useDigestStore.js';
import GroupDigestCard from './GroupDigestCard.jsx';
import { useNavigate } from 'react-router-dom';
import { useVoiceRoomStore } from '../../store/useVoiceRoomStore.js';

const ChatWindow = () => {
  const currentUser = useAuthStore((state) => state.user);
  const { 
    selectedChat, 
    messages, 
    sendMessage, 
    activeTypers, 
    hasMoreMessages, 
    isFetchingMore, 
    fetchMoreMessages 
  } = useChatStore();

  const initiateCall = useCallStore((state) => state.initiateCall);
  const navigate = useNavigate();
  const { joinVoiceRoom, createVoiceRoom, fetchRooms } = useVoiceRoomStore();
  const [showGroupInfo, setShowGroupInfo] = useState(false);
  const [activeGroupCallRoom, setActiveGroupCallRoom] = useState(null);

  const checkActiveGroupCall = async () => {
    if (!selectedChat?.isGroup) {
      setActiveGroupCallRoom(null);
      return;
    }
    try {
      const response = await API.get('/voice-rooms?includePrivate=true');
      const groupRoom = response.data.find(
        r => r.name === selectedChat.name && !r.isPublic && r._count?.members > 0
      );
      setActiveGroupCallRoom(groupRoom || null);
    } catch (err) {
      console.error('Failed to check active group call:', err);
    }
  };

  useEffect(() => {
    checkActiveGroupCall();
    const interval = setInterval(checkActiveGroupCall, 5000);
    return () => clearInterval(interval);
  }, [selectedChat?.id]);

  const handleGroupCall = async (type) => {
    if (!selectedChat) return;
    try {
      await fetchRooms();
      const currentRooms = useVoiceRoomStore.getState().rooms;
      let targetRoom = currentRooms.find(r => r.name === selectedChat.name && !r.isPublic);
      
      if (!targetRoom) {
        targetRoom = await createVoiceRoom({
          name: selectedChat.name,
          description: selectedChat.description || `Voice call for group ${selectedChat.name}`,
          icon: type === 'VIDEO' ? '📹' : '🎙️',
          maxParticipants: 50,
          isPublic: false // Excludes the room from the public listings in Voice Rooms Sidebar
        });
      }
      
      await joinVoiceRoom(targetRoom.id);
      navigate('/group-call');
    } catch (error) {
      console.error('Failed to initiate group call:', error);
      alert('Failed to start group call. Please try again.');
    }
  };

  const executeCommand = useAIStore((state) => state.executeCommand);
  const draftMessageToInject = useAIStore((state) => state.draftMessageToInject);
  const setDraftMessageToInject = useAIStore((state) => state.setDraftMessageToInject);
  
  const requestSummary = useSummaryStore((state) => state.requestSummary);

  const {
    selectedMessage,
    mode,
    suggestions,
    isLoading: isRepliesLoading,
    error: repliesError,
    setMode,
    clearSelectedMessage,
    fetchSmartReplies
  } = useSmartReplyStore();

  const {
    preferredLanguage,
    setPreferredLanguage,
    autoTranslate,
    toggleAutoTranslate,
    translateEntireFeed,
    translateSingleMessage,
    isLoading: isTranslationLoading
  } = useTranslationStore();

  const {
    fetchGroupDigest,
    bindSocketEvents,
    getDigestForConv
  } = useDigestStore();

  const [inputContent, setInputContent] = useState('');
  const [isTypingLocal, setIsTypingLocal] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const [paletteFilter, setPaletteFilter] = useState('');
  
  const [attachedFile, setAttachedFile] = useState(null);
  const [filePreview, setFilePreview] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isDragActive, setIsDragActive] = useState(false);
  const [uploadedFileData, setUploadedFileData] = useState(null);

  const messagesEndRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const fileInputRef = useRef(null);

  const clearAttachment = () => {
    setAttachedFile(null);
    setFilePreview('');
    setUploadedFileData(null);
    setUploadProgress(0);
    setIsUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileChange = async (file) => {
    if (!file) return;
    const maxSize = 50 * 1024 * 1024; // 50MB
    if (file.size > maxSize) {
      alert('File size exceeds the 50MB limit.');
      return;
    }
    setAttachedFile(file);
    setUploadProgress(0);
    setIsUploading(true);

    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => setFilePreview(e.target.result);
      reader.readAsDataURL(file);
    } else if (file.type.startsWith('video/')) {
      setFilePreview(URL.createObjectURL(file));
    } else {
      setFilePreview('');
    }

    try {
      const formData = new FormData();
      formData.append('file', file);

      const response = await API.post('/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (progressEvent) => {
          const progress = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          setUploadProgress(progress);
        },
      });

      const { fileUrl } = response.data;

      setUploadedFileData({
        fileUrl,
        fileName: file.name,
        fileType: file.type,
        fileSize: file.size,
      });
    } catch (err) {
      console.error('File upload pipeline failed:', err);
      alert(err.response?.data?.message || 'Failed to upload attachment.');
      clearAttachment();
    } finally {
      setIsUploading(false);
    }
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setIsDragActive(true);
    } else if (e.type === "dragleave") {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileChange(e.dataTransfer.files[0]);
    }
  };

  // Inject AI suggested reply into the chat input
  useEffect(() => {
    if (draftMessageToInject) {
      setInputContent(draftMessageToInject);
      setDraftMessageToInject('');
    }
  }, [draftMessageToInject, setDraftMessageToInject]);

  // Clear active smart reply message context on chat selection transitions
  useEffect(() => {
    clearSelectedMessage();
    setShowGroupInfo(false);
  }, [selectedChat?.id, clearSelectedMessage]);

  // ── Bind digest WebSocket listener once on mount ──
  useEffect(() => {
    bindSocketEvents();
  }, [bindSocketEvents]);

  // ── Fetch Group Digest when switching to a group chat ──
  useEffect(() => {
    if (selectedChat?.isGroup && selectedChat?.id) {
      fetchGroupDigest(selectedChat.id);
    }
  }, [selectedChat?.id, selectedChat?.isGroup, fetchGroupDigest]);

  // Real-time Incoming Message Auto-Translator Effect
  const prevAutoTranslate = useRef(autoTranslate);

  useEffect(() => {
    // 1. If turned on just now, translate the existing visible feed
    if (autoTranslate && !prevAutoTranslate.current) {
      if (selectedChat?.id) {
        translateEntireFeed(selectedChat.id);
      }
      prevAutoTranslate.current = autoTranslate;
    } else if (!autoTranslate && prevAutoTranslate.current) {
      prevAutoTranslate.current = autoTranslate;
    }

    if (!autoTranslate || messages.length === 0) return;
    
    // 2. Auto-translate recent untranslated incoming messages
    const langKey = preferredLanguage.toLowerCase().trim();
    const storeState = useTranslationStore.getState();
    
    // Check the last 5 messages to catch any burst messages
    const recentMessages = messages.slice(-5);
    recentMessages.forEach((msg) => {
      if (msg.senderId !== currentUser?.id && msg.content) {
        const alreadyTranslated = storeState.messageTranslations[msg.id]?.[langKey];
        if (!alreadyTranslated) {
          translateSingleMessage(msg.id);
        }
      }
    });

  }, [messages, autoTranslate, preferredLanguage, currentUser?.id, selectedChat?.id, translateSingleMessage, translateEntireFeed]);

  const scrollContainerRef = useRef(null);
  const isPaginatingRef = useRef(false);
  const prevScrollHeightRef = useRef(0);
  const prevChatIdRef = useRef(null);

  // Trigger paginated message retrieval when scrolling to the top
  const handleScroll = async () => {
    const container = scrollContainerRef.current;
    if (!container) return;

    // Trigger load when within 25px of the top
    if (container.scrollTop <= 25 && hasMoreMessages && !isFetchingMore) {
      isPaginatingRef.current = true;
      prevScrollHeightRef.current = container.scrollHeight;
      await fetchMoreMessages();
    }
  };

  // Manage scrolling state (initial scroll vs pagination scroll vs new message scroll)
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    // 1. If we switched conversations, force scroll to the bottom immediately
    if (selectedChat?.id !== prevChatIdRef.current) {
      container.scrollTop = container.scrollHeight;
      prevChatIdRef.current = selectedChat?.id;
      isPaginatingRef.current = false;
      return;
    }

    // 2. If we just completed pagination (prepending logs), restore the scroll anchor position
    if (isPaginatingRef.current) {
      const scrollHeightDiff = container.scrollHeight - prevScrollHeightRef.current;
      container.scrollTop = scrollHeightDiff;
      isPaginatingRef.current = false;
      return;
    }

    // 3. If we received a new message or typing updates, scroll to the bottom
    // We only auto-scroll to the bottom if the user is already near the bottom (within 250px) to prevent annoying scroll jumps
    const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 250;
    const lastMessage = messages[messages.length - 1];
    const isSentByMe = lastMessage?.senderId === currentUser?.id;

    if (isNearBottom || isSentByMe) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, activeTypers, selectedChat]);

  const handleSelectCommand = (commandId, options = {}) => {
    setShowPalette(false);
    if (!selectedChat) return;

    if (commandId === '/rewrite') {
      const draft = inputContent.replace(/^\/\w*/, '').trim();
      executeCommand('/rewrite', selectedChat.id, { customPrompt: draft, ...options });
    } else {
      executeCommand(commandId, selectedChat.id, options);
    }

    setInputContent('');
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (showPalette) return;
    if (!inputContent.trim() && !uploadedFileData) return;

    // Disconnect typing state locally and notify socket immediately
    if (isTypingLocal) {
      socketService.emit('stop_typing', { conversationId: selectedChat.id });
      socketService.emit('typing_stop', { conversationId: selectedChat.id });
      setIsTypingLocal(false);
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);

    const success = await sendMessage(inputContent.trim(), uploadedFileData);
    if (success) {
      setInputContent('');
      clearAttachment();
      clearSelectedMessage();
    }
  };

  // Capture input events and emit 'typing' WebSockets
  const handleInputChange = (e) => {
    const val = e.target.value;
    setInputContent(val);

    if (val.startsWith('/') && !val.includes(' ')) {
      setShowPalette(true);
      setPaletteFilter(val);
    } else {
      setShowPalette(false);
    }

    if (!selectedChat) return;

    if (!isTypingLocal) {
      setIsTypingLocal(true);
      socketService.emit('typing', { conversationId: selectedChat.id });
      socketService.emit('typing_start', { conversationId: selectedChat.id });
    }

    // Debounce: emit 'stop_typing' after 1.8 seconds of no input
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    
    typingTimeoutRef.current = setTimeout(() => {
      socketService.emit('stop_typing', { conversationId: selectedChat.id });
      socketService.emit('typing_stop', { conversationId: selectedChat.id });
      setIsTypingLocal(false);
    }, 1800);
  };

  // Helper: Retrieve other participant details
  const getOtherParticipant = () => {
    if (!selectedChat || selectedChat.isGroup) return null;
    return selectedChat.participants.find((p) => p.user.id !== currentUser?.id)?.user;
  };

  // Helper: Format relative presence label
  const getPresenceLabel = () => {
    const otherUser = getOtherParticipant();
    if (!otherUser) {
      if (selectedChat?.isGroup) {
        return `${selectedChat.participants.length} group members`;
      }
      return '';
    }

    // Check if the other user is currently typing
    const typers = activeTypers[selectedChat.id] || {};
    const otherTyperUsername = typers[otherUser.id];
    if (otherTyperUsername) {
      return 'typing...';
    }

    if (otherUser.isOnline) {
      return 'Online';
    }

    if (otherUser.lastSeen) {
      const date = new Date(otherUser.lastSeen);
      const now = new Date();
      const isToday = date.toDateString() === now.toDateString();
      
      const yesterday = new Date(now);
      yesterday.setDate(now.getDate() - 1);
      const isYesterday = date.toDateString() === yesterday.toDateString();
      
      const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      
      if (isToday) {
        return `last seen today at ${timeStr}`;
      } else if (isYesterday) {
        return `last seen yesterday at ${timeStr}`;
      } else {
        const dateStr = date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
        return `last seen on ${dateStr} at ${timeStr}`;
      }
    }

    return 'Offline';
  };

  // Fallback Welcome Screen (Cyberpunk Dark Mode)
  if (!selectedChat) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-darkBg chat-grid-bg">
        <div className="max-w-md p-8 rounded-2xl glass-panel shadow-glass border border-white/5 flex flex-col items-center relative overflow-hidden group">
          
          {/* Animated decorative glow */}
          <div className="absolute -top-24 -left-24 w-48 h-48 bg-accentBlue/20 rounded-full blur-[64px]" />
          <div className="absolute -bottom-24 -right-24 w-48 h-48 bg-primaryGreen/15 rounded-full blur-[64px]" />

          <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-accentBlue to-indigo-600 flex items-center justify-center shadow-neonBlue mb-6 text-white transition-all duration-300 group-hover:scale-105">
            <MessageCircle className="w-8 h-8" />
          </div>

          <h2 className="text-2xl font-bold text-white/90 mb-3 tracking-wide">Scalable Real-Time Chat</h2>
          <p className="text-slate-400 text-sm leading-relaxed mb-6">
            Welcome to the messaging platform. Discover active contacts, form channels, and stream texts with sub-millisecond delivery times.
          </p>

          <div className="flex items-center gap-2 py-1.5 px-3 rounded-full bg-white/5 border border-white/5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 select-none">
            <Sparkles className="w-3.5 h-3.5 text-accentBlue" />
            <span>Ready for 3,000+ Concurrent Sessions</span>
          </div>
        </div>
      </div>
    );
  }

  const otherUser = getOtherParticipant();
  const typers = activeTypers[selectedChat.id] || {};
  const groupTypers = Object.entries(typers).filter(([uid]) => uid !== currentUser.id);
  const presenceLabel = getPresenceLabel();

  return (
    <div className="flex-1 flex h-full relative overflow-hidden">
      <div 
        className="flex-1 flex flex-col h-full bg-darkBg relative overflow-hidden"
      onDragEnter={handleDrag}
      onDragOver={handleDrag}
      onDragLeave={handleDrag}
      onDrop={handleDrop}
    >
      
      {/* Premium glowing Drag-and-Drop Overlay */}
      {isDragActive && (
        <div 
          className="absolute inset-0 bg-darkBg/95 backdrop-blur-md border-2 border-dashed border-accentBlue/40 m-4 rounded-2xl z-50 flex flex-col items-center justify-center gap-4 transition-all duration-300 animate-msg"
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
        >
          <div className="w-16 h-16 rounded-2xl bg-accentBlue/10 border border-accentBlue/25 flex items-center justify-center text-accentBlue shadow-neonBlue animate-bounce">
            <Paperclip className="w-8 h-8" />
          </div>
          <div className="text-center">
            <h3 className="text-lg font-bold text-white/95 tracking-wide">Drop attachments here</h3>
            <p className="text-xs text-slate-400 mt-1">Images, videos, and files up to 50MB</p>
          </div>
        </div>
      )}
      
      {/* Header Info Panel */}
      <div className="flex items-center justify-between px-6 py-3 border-b border-white/5 bg-panelBg/20 backdrop-blur-md z-10">
        <div 
          onClick={() => {
            if (selectedChat.isGroup) {
              setShowGroupInfo(!showGroupInfo);
            }
          }}
          className={`flex items-center gap-3 ${selectedChat.isGroup ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}`}
        >
          {selectedChat.isGroup ? (
            <Avatar src={selectedChat.avatarUrl} name={selectedChat.name} size="md" />
          ) : (
            <Avatar 
              src={otherUser?.avatarUrl} 
              name={otherUser?.username} 
              isOnline={otherUser?.isOnline} 
              size="md" 
            />
          )}

          <div className="flex flex-col min-w-0">
            <span className="font-semibold text-white/95 leading-tight truncate">
              {selectedChat.isGroup ? selectedChat.name : otherUser?.username}
            </span>
            <span className={`text-xs mt-0.5 font-medium truncate ${
              presenceLabel === 'typing...' 
                ? 'text-primaryGreen drop-shadow-neonGreen font-semibold animate-pulse' 
                : presenceLabel === 'Online' 
                  ? 'text-primaryGreen' 
                  : 'text-slate-400'
            }`}>
              {presenceLabel}
            </span>
          </div>
        </div>

        {/* Action icons bar */}
        <div className="flex items-center gap-1">
          
          {/* Preferred Language Select Dropdown */}
          <select
            value={preferredLanguage}
            onChange={(e) => setPreferredLanguage(e.target.value)}
            title="Set Preferred Language"
            className="text-[10px] bg-slate-950 border border-white/5 hover:border-white/10 rounded-lg px-2 py-1 text-slate-300 focus:outline-none focus:border-accentBlue transition-colors mr-1 cursor-pointer shrink-0 font-medium"
          >
            {['English', 'Spanish', 'French', 'Hindi', 'German', 'Japanese', 'Chinese', 'Arabic', 'Russian', 'Portuguese', 'Italian', 'Vietnamese', 'Korean'].map((l) => (
              <option key={l} value={l} className="bg-slate-950 text-slate-300 text-xs">
                {l}
              </option>
            ))}
          </select>

          {/* Auto-Translate Toggle Switch */}
          <button
            onClick={toggleAutoTranslate}
            title={`Real-time Auto-translate incoming messages: ${autoTranslate ? 'Active (Green)' : 'Inactive'}`}
            className={`p-2 rounded-full hover:bg-white/5 transition-all flex items-center justify-center shrink-0 ${
              autoTranslate
                ? 'text-primaryGreen drop-shadow-neonGreen animate-pulse font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Globe className="w-4 h-4" />
          </button>

          {/* Bulk Batch Translate Entire visible Feed */}
          <button
            disabled={isTranslationLoading}
            onClick={() => selectedChat && translateEntireFeed(selectedChat.id)}
            title={`Batch Translate visible feed to ${preferredLanguage}`}
            className={`p-2 rounded-full hover:bg-white/5 transition-all flex items-center justify-center shrink-0 ${
              isTranslationLoading
                ? 'text-accentBlue animate-spin'
                : 'text-accentBlue hover:text-cyan-300 hover:scale-105'
            }`}
          >
            {isTranslationLoading ? (
              <Loader2 className="w-4 h-4 animate-spin text-accentBlue" />
            ) : (
              <Globe className="w-4 h-4 text-cyan-400 hover:drop-shadow-neonBlue" />
            )}
          </button>

          {/* Summarize Conversation Header Action */}
          <button
            onClick={() => selectedChat && requestSummary(selectedChat.id, 'LAST_50')}
            title="Summarize Conversation"
            className="p-2 text-amber-400 hover:text-amber-300 rounded-full hover:bg-white/5 transition-all group"
          >
            <Sparkles className="w-4 h-4 animate-pulse group-hover:scale-110 transition-transform" />
          </button>

          <button 
            disabled={!selectedChat || (!selectedChat.isGroup && !otherUser)}
            onClick={() => {
              if (selectedChat.isGroup) {
                handleGroupCall('AUDIO');
              } else if (otherUser) {
                initiateCall(otherUser, 'AUDIO');
              }
            }}
            title={selectedChat.isGroup ? "Join/Start Group Voice Call" : "Place Audio Call"}
            className="p-2 text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed rounded-full hover:bg-white/5 transition-colors"
          >
            <Phone className="w-4 h-4" />
          </button>
          <button 
            disabled={!selectedChat || (!selectedChat.isGroup && !otherUser)}
            onClick={() => {
              if (selectedChat.isGroup) {
                handleGroupCall('VIDEO');
              } else if (otherUser) {
                initiateCall(otherUser, 'VIDEO');
              }
            }}
            title={selectedChat.isGroup ? "Join/Start Group Video Call" : "Place Video Call"}
            className="p-2 text-slate-400 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed rounded-full hover:bg-white/5 transition-colors"
          >
            <Video className="w-4 h-4" />
          </button>
          <button className="p-2 text-slate-400 hover:text-white rounded-full hover:bg-white/5 transition-colors">
            <Search className="w-4 h-4" />
          </button>
          <button className="p-2 text-slate-400 hover:text-white rounded-full hover:bg-white/5 transition-colors">
            <MoreVertical className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* AI Group Digest "While You Were Away" Card */}
      {selectedChat.isGroup && (
        <GroupDigestCard
          conversationId={selectedChat.id}
          isGroup={selectedChat.isGroup}
        />
      )}

      {/* Active Group Call glowing banner */}
      {selectedChat.isGroup && activeGroupCallRoom && (
        <div className="mx-6 mt-4 p-4 rounded-2xl border border-green-500/25 bg-green-500/5 backdrop-blur-md flex items-center justify-between gap-4 animate-pulse shadow-[0_0_20px_rgba(74,222,128,0.1)]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-green-500/10 border border-green-500/30 flex items-center justify-center text-green-400">
              <Phone className="w-5 h-5 animate-bounce" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-white/95 leading-tight">Active Group Call</h4>
              <p className="text-xs text-green-400 mt-0.5 font-medium">
                {activeGroupCallRoom.members?.length || 1} participant{activeGroupCallRoom.members?.length !== 1 ? 's' : ''} currently in call
              </p>
            </div>
          </div>
          <button
            onClick={async () => {
              await joinVoiceRoom(activeGroupCallRoom.id);
              navigate('/group-call');
            }}
            className="px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-xl bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white shadow-lg shadow-green-500/25 transition-all duration-200"
          >
            Join Call
          </button>
        </div>
      )}

      {/* Messages Archives List scroll container */}
      <div 
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto p-6 chat-grid-bg"
      >
        {isFetchingMore && (
          <div className="flex justify-center items-center py-2 mb-4 animate-pulse select-none">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/50 border border-white/5 shadow-glass">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-accentBlue" />
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Syncing history...</span>
            </div>
          </div>
        )}

        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-slate-500 text-xs">
            <p className="px-4 py-1.5 rounded-full bg-slate-900/60 border border-white/5 select-none font-medium text-slate-400">
              🔒 Messages are encrypted and transmitted securely.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <MessageBubble 
              key={msg.id} 
              message={msg} 
              isGroup={selectedChat.isGroup} 
            />
          ))
        )}

        {/* Group typing dots indicator */}
        {selectedChat.isGroup && groupTypers.length > 0 && (
          <div className="flex items-center gap-2 text-xs text-slate-400 mt-2 select-none animate-msg">
            <span className="font-semibold text-accentBlue">
              {groupTypers.map(([, name]) => name).join(', ')}
            </span>
            <span>is typing</span>
            <div className="flex gap-0.5 items-center pl-1">
              <span className="w-1.5 h-1.5 rounded-full bg-primaryGreen typing-dot" />
              <span className="w-1.5 h-1.5 rounded-full bg-primaryGreen typing-dot" />
              <span className="w-1.5 h-1.5 rounded-full bg-primaryGreen typing-dot" />
            </div>
          </div>
        )}

        {/* Direct chat typing bubble */}
        {!selectedChat.isGroup && Object.keys(typers).filter(uid => uid !== currentUser?.id).length > 0 && (
          <div className="flex w-full mb-2 justify-start animate-msg">
            <div className="bg-messageRecv text-white/95 border border-white/5 rounded-2xl rounded-tl-none px-4 py-2 flex items-center gap-2 shadow-sm">
              <span className="text-xs text-slate-400 font-medium">typing</span>
              <div className="flex gap-0.5 items-center pl-1">
                <span className="w-1.5 h-1.5 rounded-full bg-primaryGreen typing-dot" />
                <span className="w-1.5 h-1.5 rounded-full bg-primaryGreen typing-dot" />
                <span className="w-1.5 h-1.5 rounded-full bg-primaryGreen typing-dot" />
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Upload Progress Loader and Attachment Previews */}
      {(attachedFile || isUploading) && (
        <div className="mx-6 mb-3 p-3 bg-panelBg/80 border border-white/5 rounded-xl flex flex-col gap-2 relative animate-msg">
          <button 
            type="button" 
            onClick={clearAttachment} 
            disabled={isUploading}
            className="absolute top-2 right-2 p-1 text-slate-400 hover:text-white rounded-full bg-slate-900/40 hover:bg-slate-900/80 transition-all border border-white/5"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-3">
            {attachedFile?.type.startsWith('image/') && filePreview ? (
              <img src={filePreview} alt="Preview" className="w-12 h-12 object-cover rounded-lg border border-white/10" />
            ) : attachedFile?.type.startsWith('video/') && filePreview ? (
              <div className="w-12 h-12 rounded-lg bg-slate-900 border border-white/10 flex items-center justify-center relative overflow-hidden">
                <Film className="w-5 h-5 text-accentBlue" />
              </div>
            ) : (
              <div className="w-12 h-12 rounded-lg bg-slate-900 border border-white/10 flex items-center justify-center">
                <FileText className="w-5 h-5 text-accentBlue" />
              </div>
            )}

            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-slate-200 truncate">{attachedFile?.name || 'Uploading file...'}</p>
              <p className="text-[10px] text-slate-400 mt-0.5">
                {attachedFile ? `${(attachedFile.size / 1024 / 1024).toFixed(2)} MB` : ''}
              </p>
            </div>
          </div>

          <div className="w-full bg-slate-900/80 rounded-full h-1.5 mt-1 overflow-hidden border border-white/5">
            <div 
              style={{ width: `${uploadProgress}%` }} 
              className={`h-full bg-gradient-to-r from-accentBlue to-indigo-500 rounded-full transition-all duration-200 ${
                isUploading ? 'shadow-neonBlue animate-pulse' : 'bg-primaryGreen shadow-neonGreen'
              }`}
            />
          </div>
          <div className="flex justify-between items-center text-[10px] text-slate-400 mt-0.5 px-0.5">
            <span>{isUploading ? 'Uploading to server...' : 'File ready to transmit'}</span>
            <span className="font-semibold">{uploadProgress}%</span>
          </div>
        </div>
      )}

      {/* Message sender text entry panel */}
      <div className="p-4 border-t border-white/5 bg-panelBg/20 backdrop-blur-md z-10">
        
        {/* Smart Reply: Selected Message Context Banner */}
        {selectedMessage && (
          <div className="mb-3 px-4 py-2 bg-slate-900/60 border border-accentBlue/25 rounded-xl flex items-center justify-between gap-3 animate-msg relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-accentBlue" />
            <div className="flex-1 min-w-0">
              <span className="text-[10px] uppercase font-bold text-accentBlue tracking-wider block leading-none">Smart Reply Target</span>
              <p className="text-xs text-slate-300 truncate mt-1">
                "{selectedMessage.content}"
              </p>
            </div>
            <button
              type="button"
              onClick={clearSelectedMessage}
              title="Clear selection"
              className="p-1 rounded-lg bg-white/5 text-slate-400 hover:text-white border border-white/5 transition-all duration-150"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSend} className="flex items-center gap-3">
          
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={(e) => handleFileChange(e.target.files?.[0])} 
            className="hidden" 
          />
          
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            title="Attach Media or File"
            className="p-2.5 rounded-xl bg-white/5 text-slate-400 hover:text-white border border-white/5 hover:bg-white/10 transition-all duration-200"
          >
            {isUploading ? (
              <Loader2 className="w-4 h-4 animate-spin text-accentBlue" />
            ) : (
              <Paperclip className="w-4 h-4" />
            )}
          </button>
          
          {/* Sparkles button to trigger autocomplete command palette */}
          <button
            type="button"
            disabled={isUploading}
            onClick={() => {
              setInputContent('/');
              setPaletteFilter('/');
              setShowPalette(true);
            }}
            title="AI Command Palette (/)"
            className="p-2.5 rounded-xl bg-white/5 text-slate-400 hover:text-white border border-white/5 hover:bg-white/10 transition-all duration-200 relative group"
          >
            <Sparkles className="w-4 h-4 text-amber-400 animate-pulse group-hover:scale-110 transition-transform" />
          </button>

          <input
            type="text"
            placeholder="Type a message or '/' for AI commands..."
            value={inputContent}
            onChange={handleInputChange}
            disabled={isUploading}
            className="flex-1 px-4 py-2.5 text-sm rounded-xl glass-input outline-none text-slate-200"
            autoFocus
          />
          <button
            type="submit"
            disabled={(!inputContent.trim() && !uploadedFileData) || isUploading}
            className="flex items-center justify-center p-2.5 rounded-xl bg-gradient-to-tr from-accentBlue to-indigo-600 text-white disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 disabled:cursor-not-allowed border border-white/10 shadow-neonBlue disabled:shadow-none hover:shadow-lg transition-all duration-200"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>

        {/* Smart Reply Tone Modes & Suggestion Chips Row */}
        {selectedMessage && (
          <div className="mt-3 flex flex-col gap-2 border-t border-white/5 pt-2 animate-msg">
            
            {/* Tone Selector Pills */}
            <div className="flex items-center justify-between gap-4 py-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider select-none shrink-0 flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-400" />
                Reply Tone:
              </span>
              <div className="flex flex-wrap gap-1.5 justify-end">
                {['Casual', 'Friendly', 'Professional', 'Formal', 'Technical'].map((t) => {
                  const isActive = mode === t.toLowerCase();
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setMode(t)}
                      className={`text-[10px] font-semibold px-2.5 py-0.5 rounded-full transition-all duration-150 ${
                        isActive
                          ? 'bg-accentBlue text-white shadow-neonBlue'
                          : 'bg-white/5 text-slate-400 hover:bg-white/10 hover:text-slate-200'
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Reply Suggestions Chips */}
            <div className="flex flex-col gap-1">
              {isRepliesLoading ? (
                /* Glowing Cyberpunk Skeleton Loader */
                <div className="flex items-center gap-2 animate-pulse py-1">
                  <div className="h-7 bg-white/5 border border-white/5 rounded-xl flex-1" />
                  <div className="h-7 bg-white/5 border border-white/5 rounded-xl flex-1" />
                  <div className="h-7 bg-white/5 border border-white/5 rounded-xl flex-1" />
                </div>
              ) : repliesError ? (
                <div className="flex items-center gap-2 p-2 rounded-xl bg-red-950/20 border border-red-500/20 text-red-400 text-xs select-none">
                  <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                  <span className="truncate">{repliesError}</span>
                  <button 
                    onClick={fetchSmartReplies}
                    className="ml-auto text-[10px] underline font-bold uppercase tracking-wider hover:text-white shrink-0"
                  >
                    Retry
                  </button>
                </div>
              ) : (
                <div className="flex flex-col md:flex-row gap-2 py-1 overflow-x-auto select-none">
                  {suggestions.map((suggestion, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setInputContent(suggestion);
                        // Shift focus back to input box
                        const inputEl = document.querySelector('input[placeholder*="Type a message"]');
                        if (inputEl) inputEl.focus();
                      }}
                      className="text-xs text-left px-3 py-1.5 rounded-xl bg-slate-900/50 hover:bg-slate-800 border border-white/5 hover:border-accentBlue/40 text-slate-300 hover:text-white transition-all duration-150 truncate flex-1 hover:shadow-neonBlue animate-msg"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
            </div>

          </div>
        )}
      </div>

      {/* Floating AI Utilities */}
      <FloatingAIButton />
      <AICommandPalette 
        isOpen={showPalette} 
        onClose={() => setShowPalette(false)} 
        filterText={paletteFilter} 
        onSelectCommand={handleSelectCommand} 
      />
    </div>

    {/* Group Info Drawer Slide-out (Cyberpunk Glassmorphism Sidebar) */}
    {selectedChat?.isGroup && showGroupInfo && (
      <div className="w-80 border-l border-white/5 bg-panelBg/85 backdrop-blur-xl h-full flex flex-col shrink-0 overflow-hidden animate-msg z-20">
        <div className="p-4 border-b border-white/5 flex items-center justify-between bg-darkBg/50">
          <h3 className="font-bold text-white/90 text-xs uppercase tracking-wider">Group Details</h3>
          <button 
            onClick={() => setShowGroupInfo(false)}
            className="p-1.5 rounded-lg hover:bg-white/5 text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        
        <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center">
          <Avatar src={selectedChat.avatarUrl} name={selectedChat.name} size="lg" />
          <h4 className="font-bold text-white/90 mt-4 text-lg text-center break-words w-full">{selectedChat.name}</h4>
          
          <div className="w-full mt-6 bg-white/5 border border-white/5 rounded-2xl p-4 shadow-inner">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Group Description</span>
            <p className="text-xs text-slate-300 leading-relaxed break-words">{selectedChat.description || "Welcome to the group!"}</p>
          </div>
          
          <div className="w-full mt-6 flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-3 shrink-0">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Group Members ({selectedChat.participants.length})</span>
            </div>
            
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {selectedChat.participants.map((p) => (
                <div key={p.user.id} className="flex items-center gap-3 p-1.5 rounded-xl hover:bg-white/5 border border-transparent hover:border-white/5 transition-all">
                  <Avatar 
                    src={p.user.avatarUrl} 
                    name={p.user.username} 
                    isOnline={p.user.isOnline} 
                    size="sm" 
                  />
                  <div className="flex flex-col min-w-0 flex-1">
                    <span className="text-xs font-semibold text-white/95 leading-tight truncate">{p.user.username}</span>
                    <span className="text-[10px] text-slate-400 truncate mt-0.5">{p.user.statusMessage || "Hey there! I am using this chat app."}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    )}
  </div>
);
};

export default ChatWindow;
