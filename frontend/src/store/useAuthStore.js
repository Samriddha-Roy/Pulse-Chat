import { create } from 'zustand';
import API from '../services/api.js';
import socketService from '../services/socket.js';

// Retrieve cached credentials from sessionStorage for tab persistence
const cachedUser = JSON.parse(sessionStorage.getItem('chat_user') || 'null');
const cachedToken = sessionStorage.getItem('chat_token') || '';

export const useAuthStore = create((set, get) => ({
  user: cachedUser,
  token: cachedToken,
  isLoading: false,
  error: null,

  // Authenticate user & start socket session
  login: async (email, password) => {
    set({ isLoading: true, error: null });
    try {
      const response = await API.post('/auth/login', { email, password });
      const { accessToken, ...userData } = response.data;

      // Save to sessionStorage (tab-scoped isolation, clears on page close)
      sessionStorage.setItem('chat_token', accessToken);
      sessionStorage.setItem('chat_user', JSON.stringify(userData));

      // Connect Socket.IO immediately
      socketService.connect(accessToken);

      set({ user: userData, token: accessToken, isLoading: false });
      return true;
    } catch (err) {
      const errMsg = err.response?.data?.message || 'Login failed. Please check credentials.';
      set({ error: errMsg, isLoading: false });
      return false;
    }
  },

  // Register a new user, auto-login immediately
  register: async (username, email, password, bio) => {
    set({ isLoading: true, error: null });
    try {
      const response = await API.post('/auth/register', { username, email, password, bio });
      const { accessToken, ...userData } = response.data;

      // Save to sessionStorage (clears on page close)
      sessionStorage.setItem('chat_token', accessToken);
      sessionStorage.setItem('chat_user', JSON.stringify(userData));

      // Connect Socket.IO immediately
      socketService.connect(accessToken);

      set({ user: userData, token: accessToken, isLoading: false });
      return true;
    } catch (err) {
      const errMsg = err.response?.data?.message || 'Registration failed. Try again.';
      set({ error: errMsg, isLoading: false });
      return false;
    }
  },

  // Perform full server-side and client-side logout
  logout: async () => {
    set({ isLoading: true });
    try {
      // Invalidate the session on the backend and clear the secure cookie
      await API.post('/auth/logout');
    } catch (err) {
      console.warn('Backend session logout call failed or was already cleared:', err.message);
    } finally {
      // Clear all local session credentials regardless of network success
      sessionStorage.removeItem('chat_token');
      sessionStorage.removeItem('chat_user');
      
      // Close active WebSockets
      socketService.disconnect();

      set({ user: null, token: '', error: null, isLoading: false });
    }
  },

  loginWithGoogle: async (idToken) => {
    set({ isLoading: true, error: null });
    try {
      const response = await API.post('/auth/google', { idToken });
      const { accessToken, ...userData } = response.data;

      sessionStorage.setItem('chat_token', accessToken);
      sessionStorage.setItem('chat_user', JSON.stringify(userData));

      socketService.connect(accessToken);

      set({ user: userData, token: accessToken, isLoading: false });
      return true;
    } catch (err) {
      const errMsg = err.response?.data?.message || 'Google authentication failed.';
      set({ error: errMsg, isLoading: false });
      return false;
    }
  },

  sendPhoneOTP: async (phoneNumber) => {
    set({ isLoading: true, error: null });
    try {
      await API.post('/auth/phone/send-otp', { phoneNumber });
      set({ isLoading: false });
      return true;
    } catch (err) {
      const errMsg = err.response?.data?.message || 'Failed to send SMS code. Check number format.';
      set({ error: errMsg, isLoading: false });
      return false;
    }
  },

  verifyPhoneOTP: async (phoneNumber, code) => {
    set({ isLoading: true, error: null });
    try {
      const response = await API.post('/auth/phone/verify-otp', { phoneNumber, code });
      const { accessToken, ...userData } = response.data;

      sessionStorage.setItem('chat_token', accessToken);
      sessionStorage.setItem('chat_user', JSON.stringify(userData));

      socketService.connect(accessToken);

      set({ user: userData, token: accessToken, isLoading: false });
      return true;
    } catch (err) {
      const errMsg = err.response?.data?.message || 'Incorrect or expired verification code.';
      set({ error: errMsg, isLoading: false });
      return false;
    }
  },

  clearError: () => set({ error: null }),
}));
