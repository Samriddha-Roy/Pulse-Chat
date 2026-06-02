import React, { useState, useEffect } from 'react';
import { useAuthStore } from '../../store/useAuthStore.js';
import { useChatStore } from '../../store/useChatStore.js';
import Avatar from '../common/Avatar.jsx';
import Modal from '../common/Modal.jsx';
import API from '../../services/api.js';
import { useNavigate } from 'react-router-dom';
import { MessageSquarePlus, Users, LogOut, Search, MessageSquareCode, Plus, UserPlus, Check, Sparkles, Headphones } from 'lucide-react';
import SummarySidebarTab from './SummarySidebarTab.jsx';

const Sidebar = () => {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const { chats, fetchChats, selectChat, selectedChat, createDirectChat, createGroupChat, socketStatus, activeTypers } = useChatStore();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [isNewChatOpen, setIsNewChatOpen] = useState(false);
  const [isNewGroupOpen, setIsNewGroupOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState('chats');

  useEffect(() => {
    if (!selectedChat) {
      setActiveTab('chats');
    }
  }, [selectedChat?.id]);

  const handleCopyId = () => {
    if (user?.customId) {
      navigator.clipboard.writeText(user.customId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };
  
  // Modals Search states
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);

  // Group creation selections
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [selectedGroupUsers, setSelectedGroupUsers] = useState([]);
  const [isCreatingChat, setIsCreatingChat] = useState(false);

  useEffect(() => {
    fetchChats();
  }, [fetchChats]);

  // Handle DB-level User Search for Direct Chat
  const handleSearchUsers = async (query) => {
    if (!query) {
      setSearchResults([]);
      return;
    }
    setIsSearching(true);
    try {
      const res = await API.get(`/auth/search?query=${query}`);
      setSearchResults(res.data);
    } catch (err) {
      console.error('Error searching users:', err);
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    const delayDebounce = setTimeout(() => {
      handleSearchUsers(userSearchQuery);
    }, 300);
    return () => clearTimeout(delayDebounce);
  }, [userSearchQuery]);

  const handleStartDirectChat = async (targetUserId) => {
    if (isCreatingChat) return;
    setIsCreatingChat(true);
    try {
      const success = await createDirectChat(targetUserId);
      if (success) {
        setIsNewChatOpen(false);
        setUserSearchQuery('');
        setSearchResults([]);
      }
    } catch (err) {
      console.error('Error starting direct chat:', err);
    } finally {
      setIsCreatingChat(false);
    }
  };

  // Toggle user inclusion in Group chat creation
  const handleToggleGroupUser = (targetUser) => {
    setSelectedGroupUsers((prev) => {
      const exists = prev.some((u) => u.id === targetUser.id);
      if (exists) {
        return prev.filter((u) => u.id !== targetUser.id);
      } else {
        return [...prev, targetUser];
      }
    });
  };

  const handleAssembleGroup = async () => {
    if (!groupName.trim() || selectedGroupUsers.length === 0 || isCreatingChat) return;
    setIsCreatingChat(true);
    const userIds = selectedGroupUsers.map((u) => u.id);
    try {
      const success = await createGroupChat(groupName, userIds, groupDescription);
      if (success) {
        setIsNewGroupOpen(false);
        setGroupName('');
        setGroupDescription('');
        setSelectedGroupUsers([]);
        setUserSearchQuery('');
        setSearchResults([]);
      }
    } catch (err) {
      console.error('Error assembling group:', err);
    } finally {
      setIsCreatingChat(false);
    }
  };

  // Helper: Retrieve the other participant's details in a 1-to-1 conversation
  const getOtherParticipant = (chat) => {
    if (chat.isGroup) return null;
    return chat.participants.find((p) => p.user.id !== user?.id)?.user;
  };

  // Filter conversations locally based on search bar query
  const filteredChats = chats.filter((chat) => {
    if (chat.isGroup) {
      return chat.name.toLowerCase().includes(searchQuery.toLowerCase());
    } else {
      const otherUser = getOtherParticipant(chat);
      return otherUser?.username.toLowerCase().includes(searchQuery.toLowerCase());
    }
  });

  const formatMessageTime = (timeString) => {
    if (!timeString) return '';
    const date = new Date(timeString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div className="flex flex-col h-full w-full md:w-[350px] lg:w-[400px] border-r border-white/5 bg-panelBg/30 backdrop-blur-md">
      
      {/* Sidebar Header Banner */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-white/5 bg-slate-900/10">
        <div className="flex items-center gap-3">
          <Avatar src={user?.avatarUrl} name={user?.username} isOnline={socketStatus === 'connected'} size="md" />
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-white/90 leading-tight">{user?.username}</span>
              {user?.customId && (
                <button
                  onClick={handleCopyId}
                  title="Click to copy Unique ID"
                  className={`text-[9px] px-1.5 py-0.5 rounded font-mono font-medium border transition-all duration-200 cursor-pointer ${
                    copied 
                      ? 'bg-primaryGreen/20 border-primaryGreen/40 text-primaryGreen' 
                      : 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-300'
                  }`}
                >
                  {copied ? 'Copied!' : user.customId}
                </button>
              )}
            </div>
            {socketStatus === 'connected' && (
              <span className="text-xs text-primaryGreen drop-shadow-neonGreen font-semibold animate-pulse">Connected</span>
            )}
            {socketStatus === 'connecting' && (
              <span className="text-xs text-blue-400 font-medium animate-pulse">Connecting...</span>
            )}
            {socketStatus === 'reconnecting' && (
              <span className="text-xs text-amber-400 font-semibold animate-pulse">Reconnecting...</span>
            )}
            {socketStatus === 'error' && (
              <span className="text-xs text-red-400 font-semibold animate-pulse">Connection Error</span>
            )}
            {socketStatus === 'disconnected' && (
              <span className="text-xs text-slate-400 font-medium">Offline</span>
            )}
          </div>
        </div>
        
        {/* Header Actions Panel */}
        <div className="flex items-center gap-2">
          <button 
            onClick={() => navigate('/voice-rooms')}
            title="Voice Rooms"
            className="p-2 text-slate-400 hover:text-green-400 hover:bg-white/5 rounded-full transition-all duration-200"
          >
            <Headphones className="w-5 h-5" />
          </button>
          
          <button 
            onClick={() => setIsNewChatOpen(true)}
            title="Start Direct Message"
            className="p-2 text-slate-400 hover:text-accentBlue hover:bg-white/5 rounded-full transition-all duration-200"
          >
            <UserPlus className="w-5 h-5" />
          </button>
          
          <button 
            onClick={() => {
              setIsNewGroupOpen(true);
              setGroupName('');
              setGroupDescription('');
              setSelectedGroupUsers([]);
            }}
            title="Create Group Chat"
            className="p-2 text-slate-400 hover:text-primaryGreen hover:bg-white/5 rounded-full transition-all duration-200"
          >
            <Users className="w-5 h-5" />
          </button>

          <button 
            onClick={logout}
            title="Log Out"
            className="p-2 text-slate-400 hover:text-red-400 hover:bg-white/5 rounded-full transition-all duration-200"
          >
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Local Conversation Search Box */}
      <div className="p-4 border-b border-white/5">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Search or start a new chat"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 text-sm rounded-xl glass-input outline-none text-slate-200"
          />
        </div>
      </div>

      {/* Sleek Tab Bar Navigation */}
      <div className="px-4 pb-3 pt-1 border-b border-white/5 flex gap-2">
        <button
          onClick={() => setActiveTab('chats')}
          type="button"
          className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all border ${
            activeTab === 'chats'
              ? 'bg-activeChat border-white/10 text-white shadow-neonBlue'
              : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Chats
        </button>
        <button
          disabled={!selectedChat}
          onClick={() => setActiveTab('ai_summaries')}
          type="button"
          title={!selectedChat ? 'Select a conversation first' : 'View AI Summaries History'}
          className={`flex-1 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all border ${
            !selectedChat ? 'opacity-30 cursor-not-allowed' : ''
          } ${
            activeTab === 'ai_summaries'
              ? 'bg-activeChat border-white/10 text-white shadow-neonBlue'
              : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          AI Summaries
        </button>
      </div>

      {/* Active Chats list / Summary Tab */}
      <div className="flex-1 overflow-y-auto flex flex-col">
        {activeTab === 'ai_summaries' && selectedChat ? (
          <SummarySidebarTab />
        ) : (
          filteredChats.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-48 px-6 text-center text-slate-500">
              <MessageSquareCode className="w-10 h-10 mb-2 opacity-40 text-accentBlue" />
              <p className="text-sm font-medium">No conversation entries found</p>
              <p className="text-xs mt-1">Tap the plus icons above to discover online contacts!</p>
            </div>
          ) : (
            filteredChats.map((chat) => {
              const isSelected = selectedChat?.id === chat.id;
              const otherUser = getOtherParticipant(chat);
              const latestMsg = chat.messages?.[0];
              const typers = activeTypers[chat.id] || {};
              const otherTypers = Object.entries(typers).filter(([uid]) => uid !== user?.id);
              const isTyping = otherTypers.length > 0;

              return (
                <div
                  key={chat.id}
                  onClick={() => selectChat(chat)}
                  className={`flex items-center gap-4 px-6 py-4 cursor-pointer transition-all duration-150 relative border-b border-white/5 ${
                    isSelected ? 'bg-activeChat/65 border-l-4 border-l-accentBlue' : 'hover:bg-sidebarHover/40'
                  }`}
                >
                  {chat.isGroup ? (
                    <Avatar src={chat.avatarUrl} name={chat.name} size="md" />
                  ) : (
                    <Avatar 
                      src={otherUser?.avatarUrl} 
                      name={otherUser?.username} 
                      isOnline={otherUser?.isOnline} 
                      size="md" 
                    />
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold text-white/95 truncate">
                        {chat.isGroup ? chat.name : otherUser?.username}
                      </span>
                      <span className="text-xs text-slate-400">
                        {formatMessageTime(latestMsg?.createdAt || chat.updatedAt)}
                      </span>
                    </div>
                    
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-slate-400 truncate flex-1">
                        {isTyping ? (
                          <span className="text-xs font-semibold text-primaryGreen drop-shadow-neonGreen animate-pulse">
                            {chat.isGroup 
                              ? `${otherTypers.map(([, name]) => name).join(', ')} is typing...` 
                              : 'typing...'}
                          </span>
                        ) : latestMsg ? (
                          <>
                            <span className="font-medium text-slate-300">
                              {latestMsg.senderId === user?.id ? 'You: ' : `${latestMsg.sender?.username || 'Member'}: `}
                            </span>
                            {latestMsg.content}
                          </>
                        ) : (
                          <span className="italic text-slate-500">No messages yet</span>
                        )}
                      </p>

                      {/* Unread Badge Count */}
                      {chat.unreadCount > 0 && (
                        <span className="inline-flex items-center justify-center px-2 py-0.5 text-xs font-bold leading-none text-white bg-accentBlue rounded-full animate-pulse shadow-neonBlue min-w-[20px]">
                          {chat.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )
        )}
      </div>

      {/* MODAL 1: START DIRECT MESSAGE CHAT */}
      <Modal isOpen={isNewChatOpen} onClose={() => setIsNewChatOpen(false)} title="Search and Start Chat">
        <div className="flex flex-col gap-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by username, email, or Unique ID..."
              value={userSearchQuery}
              onChange={(e) => setUserSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 text-sm rounded-xl glass-input outline-none text-slate-200"
            />
          </div>

          <div className="flex flex-col gap-2 mt-2 max-h-[300px] overflow-y-auto">
            {isSearching ? (
              <div className="text-center py-4 text-slate-400 text-sm">Searching...</div>
            ) : searchResults.length === 0 ? (
              <div className="text-center py-4 text-slate-500 text-xs">
                {userSearchQuery ? 'No active users found' : 'Type to query contacts'}
              </div>
            ) : (
              searchResults.map((searchUser) => (
                <div
                  key={searchUser.id}
                  onClick={() => handleStartDirectChat(searchUser.id)}
                  className="flex items-center gap-3 p-3 rounded-xl hover:bg-white/5 cursor-pointer border border-transparent hover:border-white/5 transition-all duration-150"
                >
                  <Avatar src={searchUser.avatarUrl} name={searchUser.username} isOnline={searchUser.isOnline} size="md" />
                  <div className="flex flex-col min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-white/90 leading-tight truncate">{searchUser.username}</span>
                      {searchUser.customId && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded font-mono font-medium bg-white/5 border border-white/10 text-slate-400">
                          {searchUser.customId}
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-slate-400 truncate mt-0.5">{searchUser.statusMessage}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* MODAL 2: CREATE GROUP CHAT */}
      <Modal isOpen={isNewGroupOpen} onClose={() => setIsNewGroupOpen(false)} title="Assemble New Group">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Group Name</label>
            <input
              type="text"
              placeholder="E.g., Engineering Team, Project X"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              className="w-full px-4 py-2 text-sm rounded-xl glass-input outline-none text-slate-200"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Group Description</label>
            <input
              type="text"
              placeholder="Describe group purpose or topics..."
              value={groupDescription}
              onChange={(e) => setGroupDescription(e.target.value)}
              className="w-full px-4 py-2 text-sm rounded-xl glass-input outline-none text-slate-200"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Add Group Members</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search username, email, or Unique ID..."
                value={userSearchQuery}
                onChange={(e) => setUserSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 text-sm rounded-xl glass-input outline-none text-slate-200"
              />
            </div>

            {/* Selected group users preview bubbles */}
            {selectedGroupUsers.length > 0 && (
              <div className="flex flex-wrap gap-2 p-2 mt-2 bg-slate-900/25 rounded-xl border border-white/5">
                {selectedGroupUsers.map((u) => (
                  <div 
                    key={u.id} 
                    className="flex items-center gap-1.5 pl-1.5 pr-2 py-0.5 rounded-full bg-accentBlue/25 border border-accentBlue/40 text-xs font-medium text-blue-200 animate-msg"
                  >
                    <Avatar src={u.avatarUrl} name={u.username} size="sm" />
                    <span>{u.username}</span>
                    <button 
                      onClick={() => handleToggleGroupUser(u)} 
                      className="ml-1 text-slate-400 hover:text-white rounded-full bg-white/5 w-4 h-4 flex items-center justify-center font-bold"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Selection list search results */}
            <div className="flex flex-col gap-1.5 mt-2 max-h-[180px] overflow-y-auto">
              {isSearching ? (
                <div className="text-center py-2 text-slate-400 text-xs">Searching...</div>
              ) : searchResults.length === 0 ? (
                <div className="text-center py-2 text-slate-500 text-xs">
                  {userSearchQuery ? 'No active users found' : 'Type to query contacts'}
                </div>
              ) : (
                searchResults.map((searchUser) => {
                  const isChecked = selectedGroupUsers.some((u) => u.id === searchUser.id);
                  return (
                    <div
                      key={searchUser.id}
                      onClick={() => handleToggleGroupUser(searchUser)}
                      className={`flex items-center justify-between p-2.5 rounded-xl hover:bg-white/5 cursor-pointer border border-transparent hover:border-white/5 transition-all duration-150 ${
                        isChecked ? 'bg-white/5 border-white/10' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Avatar src={searchUser.avatarUrl} name={searchUser.username} isOnline={searchUser.isOnline} size="sm" />
                        <div className="flex items-center gap-1.5 truncate">
                          <span className="font-semibold text-xs text-white/95 leading-tight truncate">{searchUser.username}</span>
                          {searchUser.customId && (
                            <span className="text-[8px] px-1 py-0.2 rounded font-mono font-medium bg-white/5 border border-white/10 text-slate-400">
                              {searchUser.customId}
                            </span>
                          )}
                        </div>
                      </div>
                      
                      {isChecked ? (
                        <span className="flex items-center justify-center w-5 h-5 rounded-full bg-primaryGreen text-white shadow-neonGreen border border-primaryGreen">
                          <Check className="w-3 h-3" />
                        </span>
                      ) : (
                        <span className="flex items-center justify-center w-5 h-5 rounded-full border border-white/20 text-slate-500 hover:border-accentBlue hover:text-accentBlue transition-colors">
                          <Plus className="w-3.5 h-3.5" />
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <button
            onClick={handleAssembleGroup}
            disabled={!groupName.trim() || selectedGroupUsers.length === 0}
            className="w-full mt-2 py-2.5 text-sm font-semibold rounded-xl bg-gradient-to-r from-accentBlue to-indigo-600 hover:from-blue-600 hover:to-indigo-700 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 disabled:cursor-not-allowed border border-white/10 shadow-neonBlue hover:shadow-lg transition-all duration-200 text-white"
          >
            Assemble Group
          </button>
        </div>
      </Modal>
    </div>
  );
};

export default Sidebar;
