import { io } from 'socket.io-client';
import axios from 'axios';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

class SocketService {
  socket = null;

  connect(token) {
    if (this.socket) {
      // Dynamic token updates so reconnection attempts use the latest valid token
      this.socket.auth = { token };
      if (this.socket.connected) return this.socket;
      this.socket.connect();
      return this.socket;
    }

    this.socket = io(SOCKET_URL, {
      auth: { token },
      autoConnect: false,
      reconnectionAttempts: Infinity, // Keep trying to reconnect
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      randomizationFactor: 0.5,
      transports: ['websocket', 'polling'] // Prefer websocket for better real-time latency
    });

    this.socket.connect();

    // Standard Connection Event Handlers
    this.socket.on('connect', () => {
      console.log('⚡ Socket connected to server:', this.socket.id);
    });

    this.socket.on('disconnect', (reason) => {
      console.warn('⚡ Socket disconnected:', reason);
    });

    this.socket.on('connect_error', async (error) => {
      console.error('⚡ Socket connection error:', error.message);

      // Handle expired token by attempting a silent token refresh
      if (error.message === 'Authentication error: Token expired') {
        console.log('⚡ Socket token expired. Attempting silent token refresh...');
        try {
          const response = await axios.post(
            `${import.meta.env.VITE_API_URL || 'http://localhost:5000/api'}/auth/refresh`,
            {},
            { withCredentials: true }
          );
          const { accessToken } = response.data;

          // Save the new access token to persistent session storage
          sessionStorage.setItem('chat_token', accessToken);

          // Update the active Socket.IO connection's auth token
          this.socket.auth = { token: accessToken };

          // Update the AuthStore using a dynamic import to avoid circular dependencies
          try {
            const { useAuthStore } = await import('../store/useAuthStore.js');
            useAuthStore.setState({ token: accessToken });
          } catch (storeErr) {
            console.error('⚡ Failed to update AuthStore with refreshed token:', storeErr.message);
          }

          console.log('⚡ Socket token successfully refreshed. Reconnecting socket...');
          this.socket.connect();
        } catch (refreshError) {
          console.error('⚡ Socket token refresh failed. Cleaning up session and forcing logout:', refreshError.message);
          sessionStorage.removeItem('chat_token');
          sessionStorage.removeItem('chat_user');
          this.socket.disconnect();
          window.location.href = '/login';
        }
      }
    });

    // Reconnection Tracking Event Handlers
    this.socket.on('reconnect_attempt', (attempt) => {
      console.log(`⚡ Socket attempting automatic reconnection (attempt ${attempt}/5)...`);
    });

    this.socket.on('reconnect', (attempt) => {
      console.log(`⚡ Socket successfully reconnected on attempt ${attempt}`);
    });

    this.socket.on('reconnect_failed', () => {
      console.error('⚡ Socket automatic reconnection failed after maximum attempts');
    });

    return this.socket;
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      console.log('⚡ Socket closed manually');
    }
  }

  emit(event, data) {
    if (this.socket && this.socket.connected) {
      this.socket.emit(event, data);
    } else {
      console.warn(`⚡ Attempted to emit event "${event}" but socket is not active/connected`);
      throw new Error('Socket not connected');
    }
  }

  on(event, callback) {
    if (this.socket) {
      this.socket.on(event, callback);
    }
  }

  off(event, callback) {
    if (this.socket) {
      this.socket.off(event, callback);
    }
  }
}

const socketService = new SocketService();
export default socketService;
