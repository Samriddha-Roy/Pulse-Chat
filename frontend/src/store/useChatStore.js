import { create } from 'zustand';
import API from '../services/api.js';
import socketService from '../services/socket.js';

export const useChatStore = create((set, get) => ({
  chats: [],
  selectedChat: null,
  messages: [],
  activeTypers: {}, // chatId -> { userId: username }
  isChatsLoading: false,
  isMessagesLoading: false,
  isFetchingMore: false,
  hasMoreMessages: false,
  oldestMessageCursor: null,
  error: null,
  socketStatus: 'disconnected',

  setSocketStatus: (status) => set({ socketStatus: status }),

  // Fetch all chats for active user
  fetchChats: async () => {
    set({ isChatsLoading: true, error: null });
    try {
      const response = await API.get('/chats');
      set({ chats: response.data, isChatsLoading: false });
    } catch (err) {
      set({ error: 'Failed to fetch conversations.', isChatsLoading: false });
    }
  },

  // Focus a specific conversation
  selectChat: async (chat) => {
    const previousChat = get().selectedChat;
    
    // Clean up room association on previous chat
    if (previousChat) {
      socketService.emit('leave_chat', previousChat.id);
    }

    set({ 
      selectedChat: chat, 
      messages: [], 
      isMessagesLoading: true,
      hasMoreMessages: false,
      oldestMessageCursor: null,
      isFetchingMore: false
    });

    // Join new socket chat room
    socketService.emit('join_chat', chat.id);

    try {
      // Load message logs using paginated format
      const response = await API.get(`/messages/${chat.id}?limit=40&paginated=true`);
      const { messages, nextCursor, hasMore } = response.data;
      
      set({ 
        messages, 
        oldestMessageCursor: nextCursor,
        hasMoreMessages: hasMore,
        isMessagesLoading: false 
      });

      // If there are unread messages, mark them as read in DB
      if (chat.unreadCount > 0) {
        await API.put(`/messages/${chat.id}/read`);
        // Notify others via WebSockets that we've read their messages
        socketService.emit('mark_as_read', { conversationId: chat.id });
        socketService.emit('message_seen', { conversationId: chat.id });
        
        // Reset unread count locally
        set((state) => ({
          chats: state.chats.map((c) =>
            c.id === chat.id ? { ...c, unreadCount: 0 } : c
          ),
        }));
      }
    } catch (err) {
      set({ error: 'Failed to retrieve message logs.', isMessagesLoading: false });
    }
  },

  // Fetch older messages for currently active chat conversation
  fetchMoreMessages: async () => {
    const { selectedChat, oldestMessageCursor, hasMoreMessages, isFetchingMore, messages } = get();
    if (!selectedChat || !hasMoreMessages || isFetchingMore || !oldestMessageCursor) return;

    set({ isFetchingMore: true });

    try {
      const response = await API.get(
        `/messages/${selectedChat.id}?limit=40&cursor=${oldestMessageCursor}&paginated=true`
      );
      const { messages: olderMessages, nextCursor, hasMore } = response.data;

      set({
        messages: [...olderMessages, ...messages], // Prepend historical log messages
        oldestMessageCursor: nextCursor,
        hasMoreMessages: hasMore,
        isFetchingMore: false,
      });
    } catch (err) {
      console.error('Error paginating message logs:', err);
      set({ error: 'Failed to retrieve older messages.', isFetchingMore: false });
    }
  },

  // Create or retrieve 1-to-1 conversation
  createDirectChat: async (userId) => {
    try {
      const response = await API.post('/chats', { userId });
      const chat = response.data;
      
      // Update local chats list if it doesn't already exist
      set((state) => {
        const exists = state.chats.some((c) => c.id === chat.id);
        const updatedChats = exists ? state.chats : [chat, ...state.chats];
        return { chats: updatedChats };
      });

      // Focus the chat immediately
      await get().selectChat(chat);
      return true;
    } catch (err) {
      console.error('Error creating direct chat:', err);
      return false;
    }
  },

  // Create group chat
  createGroupChat: async (name, userIds, description = '') => {
    try {
      const response = await API.post('/chats/group', { name, userIds, description });
      const chat = response.data;

      set((state) => ({
        chats: [chat, ...state.chats],
      }));

      await get().selectChat(chat);
      return true;
    } catch (err) {
      console.error('Error creating group chat:', err);
      return false;
    }
  },

  // Deliver message (Socket first with REST fallback)
  sendMessage: async (content, fileData = null) => {
    const { selectedChat, socketStatus } = get();
    if (!selectedChat) return false;

    const payload = {
      content,
      conversationId: selectedChat.id,
      ...(fileData ? {
        fileUrl: fileData.fileUrl,
        fileName: fileData.fileName,
        fileType: fileData.fileType,
        fileSize: fileData.fileSize
      } : {})
    };

    // 1. Socket-first delivery
    if (socketStatus === 'connected' && socketService.socket?.connected) {
      try {
        socketService.emit('send_message', payload);
        return true;
      } catch (err) {
        console.warn('⚡ WebSocket delivery failed, falling back to REST pipeline...', err.message);
      }
    }

    // 2. REST Fallback Pipeline
    try {
      const response = await API.post('/messages', payload);
      const message = response.data;

      // Add to local message logs if not already captured by the WebSocket broadcast
      set((state) => {
        const exists = state.messages.some((m) => m.id === message.id);
        return {
          messages: exists ? state.messages : [...state.messages, message],
        };
      });

      // Update active chat's last message on sidebar
      set((state) => ({
        chats: state.chats.map((c) =>
          c.id === selectedChat.id
            ? { ...c, messages: [message], updatedAt: new Date().toISOString() }
            : c
        ).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)),
      }));

      return true;
    } catch (err) {
      console.error('Failed to deliver message via REST fallback:', err);
      return false;
    }
  },

  // Real-time hook for incoming WebSocket messages
  addMessageToChat: (message) => {
    const { selectedChat, messages } = get();

    // If message is in currently focused chat
    if (selectedChat && message.conversationId === selectedChat.id) {
      // Prevent duplicate renders for the sender by checking if the message ID already exists locally
      const exists = messages.some((m) => m.id === message.id);
      if (!exists) {
        set((state) => ({
          messages: [...state.messages, message],
        }));
      }

      // Mark message as read in database & notify over WebSockets
      API.put(`/messages/${selectedChat.id}/read`)
        .then(() => {
          socketService.emit('mark_as_read', { conversationId: selectedChat.id });
          socketService.emit('message_seen', { conversationId: selectedChat.id });
        })
        .catch((err) =>
          console.error('Error auto-marking read status:', err.message)
        );
    }

    // Update conversation sidebar preview bubble, sorting it to the top
    set((state) => ({
      chats: state.chats.map((c) => {
        if (c.id === message.conversationId) {
          const isFocused = selectedChat && selectedChat.id === message.conversationId;
          const cachedUserStr = sessionStorage.getItem('chat_user');
          const isSender = cachedUserStr && message.senderId === JSON.parse(cachedUserStr).id;
          return {
            ...c,
            messages: [message],
            updatedAt: new Date().toISOString(),
            unreadCount: isFocused || isSender ? c.unreadCount : c.unreadCount + 1,
          };
        }
        return c;
      }).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)),
    }));
  },

  // Handle presence online/offline events on user status changes
  updateUserStatus: (statusPayload) => {
    const { userId, isOnline, lastSeen } = statusPayload;

    set((state) => ({
      chats: state.chats.map((chat) => ({
        ...chat,
        participants: chat.participants.map((p) => {
          if (p.user.id === userId) {
            return {
              ...p,
              user: {
                ...p.user,
                isOnline,
                lastSeen: lastSeen || p.user.lastSeen,
              },
            };
          }
          return p;
        }),
      })),
      // Update selected chat references if it refers to the target user
      selectedChat: get().selectedChat
        ? {
            ...get().selectedChat,
            participants: get().selectedChat.participants.map((p) => {
              if (p.user.id === userId) {
                return {
                  ...p,
                  user: {
                    ...p.user,
                    isOnline,
                    lastSeen: lastSeen || p.user.lastSeen,
                  },
                };
              }
              return p;
            }),
          }
        : null,
    }));
  },

  // Typing status triggers
  setTyping: (conversationId, userId, username, isTyping) => {
    set((state) => {
      const activeTypers = { ...state.activeTypers };
      if (!activeTypers[conversationId]) {
        activeTypers[conversationId] = {};
      }

      if (isTyping) {
        activeTypers[conversationId][userId] = username;
      } else {
        delete activeTypers[conversationId][userId];
      }

      return { activeTypers };
    });
  },

  // Dynamic double checkmark ticks updater
  markMessagesAsReadLocally: (conversationId, readerId) => {
    const { selectedChat, messages } = get();

    // If the read receipt is for the currently focused conversation
    if (selectedChat && selectedChat.id === conversationId) {
      set((state) => ({
        messages: state.messages.map((msg) =>
          msg.senderId !== readerId ? { ...msg, isRead: true } : msg
        ),
      }));
    }
  },
}));
