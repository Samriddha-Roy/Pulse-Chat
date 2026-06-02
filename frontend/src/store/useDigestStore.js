import { create } from 'zustand';
import API from '../services/api.js';
import socketService from '../services/socket.js';

/**
 * useDigestStore — AI Group Digest ("While You Were Away") Zustand Store
 *
 * Manages per-conversation digest state, background generation tracking,
 * real-time WebSocket listeners, and mark-as-read lifecycle.
 */
export const useDigestStore = create((set, get) => ({
  // ─── Per-Conversation Digest State ────────────────────────────────────
  // Map: conversationId → { status, digest, unreadCount }
  digests: {},

  // Currently focused conversation digest (mirrors active chat)
  activeConversationId: null,

  // Global loader flag (for regenerate spinner)
  isRegenerating: false,

  // Flag: socket listener already registered
  _socketBound: false,

  // ─── Internal Helpers ─────────────────────────────────────────────────

  _setDigestForConv: (conversationId, patch) => {
    set((state) => ({
      digests: {
        ...state.digests,
        [conversationId]: {
          ...(state.digests[conversationId] || {}),
          ...patch
        }
      }
    }));
  },

  // ─── Socket Registration ──────────────────────────────────────────────

  /**
   * Bind the `group_digest_ready` WebSocket event once globally.
   * Called once when the ChatWindow mounts (or auth completes).
   */
  bindSocketEvents: () => {
    if (get()._socketBound) return;
    set({ _socketBound: true });

    socketService.on('group_digest_ready', ({ conversationId, unreadCount, digest }) => {
      console.log('⚡ [Digest] WebSocket: group_digest_ready received for conv:', conversationId);
      get()._setDigestForConv(conversationId, {
        status: 'READY',
        unreadCount,
        digest
      });
    });
  },

  unbindSocketEvents: () => {
    socketService.off('group_digest_ready');
    set({ _socketBound: false });
  },

  // ─── Primary Actions ──────────────────────────────────────────────────

  /**
   * Set the active conversation context.
   * Triggers a fresh digest fetch whenever the conversation changes.
   */
  setActiveConversation: (conversationId) => {
    set({ activeConversationId: conversationId });
  },

  /**
   * Fetch group digest for a given conversation.
   * • If unread < 20 → marks digest as inactive (no card shown).
   * • If READY     → stores digest for instant card render.
   * • If GENERATING → stores status so card shows a loading skeleton.
   */
  fetchGroupDigest: async (conversationId) => {
    if (!conversationId) return;

    get()._setDigestForConv(conversationId, { status: 'LOADING' });

    try {
      const response = await API.get(`/ai/digest/${conversationId}`);
      const data = response.data;

      if (!data.active) {
        get()._setDigestForConv(conversationId, {
          status: 'INACTIVE',
          unreadCount: data.unreadCount || 0,
          digest: null
        });
        return;
      }

      get()._setDigestForConv(conversationId, {
        status: data.status, // 'READY' | 'GENERATING'
        unreadCount: data.unreadCount,
        digest: data.digest || null
      });

    } catch (err) {
      console.error('[Digest] fetchGroupDigest failed:', err.message);
      get()._setDigestForConv(conversationId, { status: 'ERROR' });
    }
  },

  /**
   * Mark a digest as read — hides the "While You Were Away" card.
   */
  markAsRead: async (digestId, conversationId) => {
    try {
      await API.post(`/ai/digest/${digestId}/read`);
      get()._setDigestForConv(conversationId, {
        status: 'INACTIVE',
        digest: null,
        unreadCount: 0
      });
    } catch (err) {
      console.error('[Digest] markAsRead failed:', err.message);
    }
  },

  /**
   * Force-regenerate digest for a conversation (user-triggered).
   * Invalidates the old cache and fetches a fresh AI compilation.
   */
  regenerateDigest: async (conversationId) => {
    set({ isRegenerating: true });
    get()._setDigestForConv(conversationId, { status: 'GENERATING', digest: null });

    try {
      const response = await API.post(`/ai/digest/${conversationId}/regenerate`);
      const data = response.data;

      get()._setDigestForConv(conversationId, {
        status: 'READY',
        unreadCount: data.unreadCount,
        digest: data.digest
      });
    } catch (err) {
      console.error('[Digest] regenerateDigest failed:', err.message);
      get()._setDigestForConv(conversationId, { status: 'ERROR' });
    } finally {
      set({ isRegenerating: false });
    }
  },

  /**
   * Dismiss the digest card locally without marking as read in the DB.
   * Used for the "X" close button shortcut.
   */
  dismissLocal: (conversationId) => {
    get()._setDigestForConv(conversationId, { status: 'INACTIVE', digest: null });
  },

  /**
   * Developer helper: Quick-seed 25 mock unread messages for testing the card.
   * Calls a seeding endpoint and then fetches a fresh digest immediately.
   */
  seedMockUnreads: async (conversationId) => {
    try {
      await API.post(`/ai/digest/${conversationId}/seed-mock`);
      console.log('[Digest] 25 mock unreads seeded. Fetching fresh digest...');
      await get().fetchGroupDigest(conversationId);
    } catch (err) {
      console.warn('[Digest] seedMockUnreads: endpoint not available (expected in prod):', err.message);
      // Gracefully fallback to a simulated local digest for UI preview
      get()._setDigestForConv(conversationId, {
        status: 'READY',
        unreadCount: 25,
        digest: {
          id: 'mock-preview-id',
          summaryText:
            'While you were away, the team discussed sprint planning, resolved a critical bug in the auth flow, and agreed to push the release deadline by 2 days. Sarah assigned Raj to review the PR by EOD.',
          importantMessages: [
            '🚀 Sprint planning complete — Velocity target: 34 points.',
            '🐛 Auth token refresh bug patched in production.',
            '📅 Release pushed to Friday — PM approval pending.',
          ],
          actionItems: [
            'Review PR #247 by end of day (Raj).',
            'Update staging environment with latest build.',
            'Send weekly status report to stakeholders.',
          ],
          mentions: [
            `You were mentioned: "Has anyone confirmed the API quota with @you?"`,
            `Direct question: "Can @you handle the deployment tomorrow?"`,
          ],
          upcomingEvents: [
            'Team Sync — Tomorrow at 2:00 PM.',
            'Client Demo — Friday at 11:00 AM.',
            'Sprint Review — Next Monday at 3:30 PM.',
          ]
        }
      });
    }
  },

  // ─── Selectors ────────────────────────────────────────────────────────

  getDigestForConv: (conversationId) => {
    return get().digests[conversationId] || { status: 'INACTIVE', digest: null, unreadCount: 0 };
  }
}));
