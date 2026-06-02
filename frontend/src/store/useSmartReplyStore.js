import { create } from 'zustand';
import API from '../services/api.js';

export const useSmartReplyStore = create((set, get) => ({
  selectedMessage: null,
  mode: 'casual',
  suggestions: [],
  isLoading: false,
  error: null,

  // Set message active context and fetch suggestions
  setSelectedMessage: (message) => {
    if (!message) {
      get().clearSelectedMessage();
      return;
    }
    set({ selectedMessage: message, error: null, suggestions: [] });
    get().fetchSmartReplies();
  },

  // Set mode / tone and automatically regenerate if context is active
  setMode: (newMode) => {
    const validModes = ['professional', 'friendly', 'formal', 'casual', 'technical'];
    const modeLower = newMode.toLowerCase();
    if (!validModes.includes(modeLower)) return;

    set({ mode: modeLower });
    if (get().selectedMessage) {
      get().fetchSmartReplies();
    }
  },

  // Deselect message and wipe suggestion arrays
  clearSelectedMessage: () => {
    set({
      selectedMessage: null,
      suggestions: [],
      isLoading: false,
      error: null
    });
  },

  // Synchronously retrieve suggestion chips from API
  fetchSmartReplies: async () => {
    const { selectedMessage, mode } = get();
    if (!selectedMessage) return;

    set({ isLoading: true, error: null, suggestions: [] });

    try {
      const response = await API.post('/ai/smart-replies', {
        messageId: selectedMessage.id,
        conversationId: selectedMessage.conversationId,
        mode
      });

      set({
        suggestions: response.data.suggestions || [],
        isLoading: false
      });
    } catch (err) {
      console.error('Error fetching smart reply suggestions:', err.message);
      set({
        error: err.response?.data?.message || 'Failed to generate suggestions',
        isLoading: false,
        suggestions: []
      });
    }
  }
}));
