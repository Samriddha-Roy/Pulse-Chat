import { create } from 'zustand';
import API from '../services/api.js';

export const useTranslationStore = create((set, get) => ({
  preferredLanguage: localStorage.getItem('chat_pref_lang') || 'English',
  autoTranslate: localStorage.getItem('chat_auto_trans') === 'true',
  messageTranslations: {}, // messageId -> { targetLanguage: text }
  activeTranslations: {},  // messageId -> boolean (true = show translation)
  inFlightTranslations: new Set(),
  isLoading: false,

  // Change default preferred target language
  setPreferredLanguage: (lang) => {
    localStorage.setItem('chat_pref_lang', lang);
    set({ preferredLanguage: lang });
  },

  // Toggle real-time incoming auto-translator
  toggleAutoTranslate: () => {
    const nextState = !get().autoTranslate;
    localStorage.setItem('chat_auto_trans', String(nextState));
    set({ autoTranslate: nextState });
  },

  // Toggle visual wrapper text modes (original vs translated)
  toggleShowOriginal: (messageId) => {
    set((state) => ({
      activeTranslations: {
        ...state.activeTranslations,
        [messageId]: !state.activeTranslations[messageId]
      }
    }));
  },

  // Requests translation for a single message in the current preferred language
  translateSingleMessage: async (messageId) => {
    const { preferredLanguage, messageTranslations } = get();
    const langKey = preferredLanguage.toLowerCase().trim();

    // Direct local cache check
    if (messageTranslations[messageId]?.[langKey]) {
      // Toggle to show translation immediately
      set((state) => ({
        activeTranslations: { ...state.activeTranslations, [messageId]: true }
      }));
      return;
    }

    const { inFlightTranslations } = get();
    if (inFlightTranslations.has(messageId)) return;

    set((state) => ({
      inFlightTranslations: new Set(state.inFlightTranslations).add(messageId)
    }));

    try {
      const response = await API.post('/ai/translate', {
        messageId,
        targetLanguage: preferredLanguage
      });

      const { translatedText } = response.data;

      set((state) => {
        const nextInFlight = new Set(state.inFlightTranslations);
        nextInFlight.delete(messageId);
        return {
          messageTranslations: {
            ...state.messageTranslations,
            [messageId]: {
              ...state.messageTranslations[messageId],
              [langKey]: translatedText
            }
          },
          activeTranslations: {
            ...state.activeTranslations,
            [messageId]: true
          },
          inFlightTranslations: nextInFlight
        };
      });
    } catch (err) {
      console.error('Failed to translate single message:', err.message);
      set((state) => {
        const nextInFlight = new Set(state.inFlightTranslations);
        nextInFlight.delete(messageId);
        return { inFlightTranslations: nextInFlight };
      });
    }
  },

  // Optimized batch query to translate all text messages in a single feed
  translateEntireFeed: async (conversationId) => {
    const { preferredLanguage } = get();
    const langKey = preferredLanguage.toLowerCase().trim();

    set({ isLoading: true });

    try {
      const response = await API.post('/ai/translate/batch', {
        conversationId,
        targetLanguage: preferredLanguage
      });

      const { translations } = response.data; // messageId -> translatedText

      set((state) => {
        const nextTranslations = { ...state.messageTranslations };
        const nextActive = { ...state.activeTranslations };

        Object.entries(translations).forEach(([msgId, transText]) => {
          nextTranslations[msgId] = {
            ...nextTranslations[msgId],
            [langKey]: transText
          };
          nextActive[msgId] = true; // Turn on translation displays
        });

        return {
          messageTranslations: nextTranslations,
          activeTranslations: nextActive,
          isLoading: false
        };
      });

    } catch (err) {
      console.error('Failed to translate conversation batch:', err.message);
      set({ isLoading: false });
    }
  }
}));
