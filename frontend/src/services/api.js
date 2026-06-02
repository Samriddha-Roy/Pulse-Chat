import axios from 'axios';
import socketService from './socket.js';

const API = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  withCredentials: true, // Crucial: allows sending and receiving secure HTTP-only cookies
  headers: {
    'Content-Type': 'application/json',
  },
});

// Flag to prevent redundant refresh calls in parallel
let isRefreshing = false;
let failedQueue = [];

const processQueue = (error, token = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

// Automatically inject JWT Access Token from sessionStorage to requests if available
API.interceptors.request.use(
  (config) => {
    const token = sessionStorage.getItem('chat_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Intercept responses for automated silent refresh tokens on 401 Unauthorized errors
API.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Skip refresh token logic if the call itself fails or is login/register/logout
    if (
      !originalRequest ||
      originalRequest.url.includes('/auth/login') ||
      originalRequest.url.includes('/auth/register') ||
      originalRequest.url.includes('/auth/refresh')
    ) {
      return Promise.reject(error);
    }

    // 401 Unauthorized signals an expired access token
    if (error.response && error.response.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        // Queue this request until the token refresh operation completes
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return API(originalRequest);
          })
          .catch((err) => {
            return Promise.reject(err);
          });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        // Request a brand new access token from the backend
        // Secured by HTTP-only cookie automatically passed due to withCredentials
        const response = await axios.post(
          `${import.meta.env.VITE_API_URL || 'http://localhost:5000/api'}/auth/refresh`,
          {},
          { withCredentials: true }
        );

        const { accessToken } = response.data;

        // Persist the new access token
        sessionStorage.setItem('chat_token', accessToken);

        // Update the active Socket.IO connection's authentication token so handshakes match
        if (socketService.socket) {
          socketService.socket.auth = { token: accessToken };
        }

        // Update authorization header on the default configuration and the original request
        API.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;

        processQueue(null, accessToken);
        isRefreshing = false;

        // Retry the original failed request
        return API(originalRequest);
      } catch (refreshError) {
        // Refresh token failed, expired, or revoked - wipe credentials and force login
        processQueue(refreshError, null);
        isRefreshing = false;

        console.error('Session refresh failed or expired, forcing logout...', refreshError.message);
        
        sessionStorage.removeItem('chat_token');
        sessionStorage.removeItem('chat_user');
        
        // Disconnect sockets cleanly
        socketService.disconnect();

        window.location.href = '/login';
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export default API;
