import { create } from 'zustand';
import API from '../services/api.js';

export const useAIStore = create((set, get) => ({
  isAssistantOpen: false,
  isStreaming: false,
  isLoading: false,
  currentResponse: '',
  currentCommand: '',
  error: null,
  usageStats: { used: 0, limit: 50000, remaining: 50000 },
  draftMessageToInject: '',

  // Set the message to be injected into ChatWindow input
  setDraftMessageToInject: (text) => set({ draftMessageToInject: text }),

  // Toggle the right-side sliding assistant drawer
  toggleAssistant: (isOpen) => {
    const nextState = isOpen !== undefined ? isOpen : !get().isAssistantOpen;
    set({ isAssistantOpen: nextState });
  },

  // Clear current answers and statuses
  clearResponse: () => {
    set({
      currentResponse: '',
      currentCommand: '',
      error: null
    });
  },

  // Fetch daily spending totals
  fetchUsageStats: async () => {
    try {
      const response = await API.get('/ai/usage');
      set({ usageStats: response.data });
    } catch (err) {
      console.error('Error fetching AI usage stats:', err.message);
    }
  },

  // Execute an AI Slash command via SSE Stream
  executeCommand: async (command, conversationId, options = {}) => {
    // 1. Reset states & force open the sliding drawer for real-time visibility
    set({
      isLoading: true,
      isStreaming: true,
      currentCommand: command,
      currentResponse: '',
      error: null,
      isAssistantOpen: true
    });

    const token = sessionStorage.getItem('chat_token');
    const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

    try {
      const response = await fetch(`${apiBase}/ai/command`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          command,
          conversationId,
          targetLanguage: options.targetLanguage,
          customPrompt: options.customPrompt,
          tone: options.tone
        })
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.message || `API error (HTTP ${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let done = false;
      let buffer = '';

      // Set loading state to false as soon as connection succeeds
      set({ isLoading: false });

      while (!done) {
        const { value, done: doneReading } = await reader.read();
        done = doneReading;

        if (value) {
          buffer += decoder.decode(value, { stream: !done });
          const lines = buffer.split('\n\n');
          
          // Hold onto incomplete last line
          buffer = lines.pop() || '';

          for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine) continue;

            if (trimmedLine.startsWith('data: ')) {
              try {
                const dataJson = JSON.parse(trimmedLine.substring(6));
                
                if (dataJson.chunk) {
                  // Optimistically stream appending text
                  set((state) => ({
                    currentResponse: state.currentResponse + dataJson.chunk
                  }));
                }

                if (dataJson.done) {
                  set({ isStreaming: false });
                  // Re-fetch quota to refresh progress bars in real-time
                  get().fetchUsageStats();
                }

                if (dataJson.error) {
                  set({ error: dataJson.error, isStreaming: false });
                }
              } catch (parseErr) {
                // Ignore chunk parsing anomalies
              }
            }
          }
        }
      }

      // Process any leftover buffer
      if (buffer.startsWith('data: ')) {
        try {
          const dataJson = JSON.parse(buffer.substring(6));
          if (dataJson.chunk) {
            set((state) => ({
              currentResponse: state.currentResponse + dataJson.chunk
            }));
          }
          if (dataJson.done) {
            set({ isStreaming: false });
            get().fetchUsageStats();
          }
          if (dataJson.error) {
            set({ error: dataJson.error, isStreaming: false });
          }
        } catch (e) {}
      }

    } catch (err) {
      console.error('AI Stream failed to execute:', err.message);
      set({
        error: err.message || 'Connection lost during stream transmission.',
        isLoading: false,
        isStreaming: false
      });
    }
  }
}));
