import React, { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute.jsx';

// Code-split pages for lazy loading
const LoginPage = lazy(() => import('../pages/LoginPage.jsx'));
const RegisterPage = lazy(() => import('../pages/RegisterPage.jsx'));
const ChatPage = lazy(() => import('../pages/ChatPage.jsx'));
const VoiceRoomsPage = lazy(() => import('../pages/VoiceRoomsPage.jsx'));
const GroupCallPage = lazy(() => import('../pages/GroupCallPage.jsx'));

// Glowing cyber-aesthetic fallback loader
const PremiumSpinner = () => (
  <div className="flex h-screen w-screen items-center justify-center bg-darkBg relative overflow-hidden select-none">
    <div className="absolute -top-48 -left-48 w-96 h-96 bg-accentBlue/15 rounded-full blur-[96px]" />
    <div className="absolute -bottom-48 -right-48 w-96 h-96 bg-primaryGreen/10 rounded-full blur-[96px]" />
    
    <div className="flex flex-col items-center gap-4 p-8 rounded-2xl glass-panel border border-white/5 shadow-glass animate-msg">
      <div className="w-10 h-10 rounded-full border-2 border-t-accentBlue border-r-indigo-600 border-b-transparent border-l-transparent animate-spin shadow-neonBlue" />
      <span className="text-xs font-semibold text-slate-300 tracking-wider uppercase">Loading PulseChat...</span>
    </div>
  </div>
);

const AppRoutes = () => {
  return (
    <Suspense fallback={<PremiumSpinner />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <ChatPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/voice-rooms"
          element={
            <ProtectedRoute>
              <VoiceRoomsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/group-call"
          element={
            <ProtectedRoute>
              <GroupCallPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
};

export default AppRoutes;
