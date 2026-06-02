import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuthStore } from '../store/useAuthStore.js';
import { MessageCircle, ShieldAlert, UserPlus } from 'lucide-react';

const RegisterPage = () => {
  const navigate = useNavigate();
  
  const { register, token, error, clearError, isLoading } = useAuthStore();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    // If already logged in, redirect to chat home
    if (token) {
      navigate('/', { replace: true });
    }
    clearError();
  }, [token, navigate, clearError]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setValidationError('');

    if (!username.trim() || !email.trim() || !password.trim()) {
      setValidationError('Please fill in all registration fields');
      return;
    }

    // Production-Grade Strict Password Policy Matcher
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+=\[\]{};':"\\|,.<>\/?`~\-]).{8,}$/;
    if (!passwordRegex.test(password)) {
      setValidationError(
        'Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special character.'
      );
      return;
    }

    if (password !== confirmPassword) {
      setValidationError('Passwords do not match');
      return;
    }

    const success = await register(username.trim(), email.trim(), password);
    if (success) {
      navigate('/');
    }
  };

  return (
    <div className="min-h-screen w-screen flex items-center justify-center p-4 relative overflow-hidden bg-darkBg">
      {/* Decorative Neon Blurs */}
      <div className="absolute -top-36 -left-36 w-72 h-72 bg-accentBlue/20 rounded-full blur-[96px] select-none" />
      <div className="absolute -bottom-36 -right-36 w-72 h-72 bg-primaryGreen/15 rounded-full blur-[96px] select-none" />

      {/* Form Container Card */}
      <div className="w-full max-w-md rounded-2xl glass-panel shadow-glass border border-white/5 p-8 relative z-10 animate-msg">
        
        {/* Brand Banner */}
        <div className="flex flex-col items-center mb-6 text-center select-none">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-accentBlue to-indigo-600 flex items-center justify-center shadow-neonBlue text-white mb-3">
            <MessageCircle className="w-6 h-6" />
          </div>
          <h1 id="register-brand-title" className="text-xl font-bold text-white/90 tracking-wide">Create Account</h1>
          <p className="text-slate-400 text-xs mt-1">Get started with a secure private chat account</p>
        </div>

        <form id="register-auth-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
          {/* Display general errors */}
          {(error || validationError) && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-200 animate-msg">
              <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{validationError || error}</span>
            </div>
          )}

          {/* Username input */}
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Username</label>
            <input
              id="register-username-input"
              type="text"
              placeholder="E.g., johndoe"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-4 py-2 text-sm rounded-xl glass-input outline-none text-slate-200"
              disabled={isLoading}
            />
          </div>

          {/* Email input */}
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Email Address</label>
            <input
              id="register-email-input"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-2 text-sm rounded-xl glass-input outline-none text-slate-200"
              disabled={isLoading}
            />
          </div>

          {/* Password input */}
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Password</label>
            <input
              id="register-password-input"
              type="password"
              placeholder="Min. 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2 text-sm rounded-xl glass-input outline-none text-slate-200"
              disabled={isLoading}
            />
          </div>

          {/* Confirm Password input */}
          <div className="flex flex-col gap-1">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Confirm Password</label>
            <input
              id="register-confirm-password-input"
              type="password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-4 py-2 text-sm rounded-xl glass-input outline-none text-slate-200"
              disabled={isLoading}
            />
          </div>

          <button
            id="register-submit-btn"
            type="submit"
            disabled={isLoading}
            className="w-full mt-2 py-2.5 text-sm font-semibold rounded-xl bg-gradient-to-r from-accentBlue to-indigo-600 hover:from-blue-600 hover:to-indigo-700 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 disabled:cursor-not-allowed border border-white/10 shadow-neonBlue disabled:shadow-none hover:shadow-lg transition-all duration-200 text-white flex items-center justify-center gap-2"
          >
            {isLoading ? (
              <span>Creating Account...</span>
            ) : (
              <>
                <span>Sign Up</span>
                <UserPlus className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        {/* Action Link Footer */}
        <div className="mt-6 text-center text-xs text-slate-400">
          <span>Already have an account? </span>
          <Link id="register-to-login-link" to="/login" className="text-accentBlue hover:underline font-medium">Sign in here</Link>
        </div>
      </div>
    </div>
  );
};

export default RegisterPage;
