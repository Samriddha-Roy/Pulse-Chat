import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuthStore } from '../store/useAuthStore.js';
import { MessageCircle, ShieldAlert, Sparkles, LogIn, Phone, Key, Mail } from 'lucide-react';

const LoginPage = () => {
  const navigate = useNavigate();
  
  const { login, loginWithGoogle, sendPhoneOTP, verifyPhoneOTP, token, error, clearError, isLoading } = useAuthStore();

  // Navigation tab state: 'credentials' or 'phone'
  const [activeTab, setActiveTab] = useState('credentials');

  // Standard login states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Phone OTP login states
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');

  const [validationError, setValidationError] = useState('');

  // 1. Google OAuth Client Initialization
  useEffect(() => {
    // Dynamic OIDC script injection to remain lightweight and production-compliant
    const script = document.createElement('script');
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.google) {
        window.google.accounts.id.initialize({
          client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID || "564883447926-logoutexample.apps.googleusercontent.com", // client id
          callback: handleGoogleCredentialResponse,
        });
        
        // Render official premium Google OAuth Button inside placeholder
        window.google.accounts.id.renderButton(
          document.getElementById("google-signin-btn"),
          { 
            theme: "dark", 
            size: "large", 
            width: "100%", 
            text: "signin_with",
            shape: "pill" 
          }
        );
      }
    };
    document.body.appendChild(script);

    return () => {
      try {
        document.body.removeChild(script);
      } catch (e) {}
    };
  }, [activeTab]);

  useEffect(() => {
    // Redirect if already authenticated
    if (token) {
      navigate('/', { replace: true });
    }
    clearError();
    setValidationError('');
  }, [token, navigate, clearError, activeTab]);

  // Google credential verify callback
  const handleGoogleCredentialResponse = async (response) => {
    setValidationError('');
    const success = await loginWithGoogle(response.credential);
    if (success) {
      navigate('/');
    }
  };

  // Google Sandbox Fallback Submit
  const handleSandboxGoogleLogin = async () => {
    setValidationError('');
    const success = await loginWithGoogle('sandbox_google_token');
    if (success) {
      navigate('/');
    }
  };

  // Standard Login Submit
  const handleStandardSubmit = async (e) => {
    e.preventDefault();
    setValidationError('');

    if (!email.trim() || !password.trim()) {
      setValidationError('Please fill in all credential fields');
      return;
    }

    const success = await login(email.trim(), password);
    if (success) {
      navigate('/');
    }
  };

  // Phone OTP SMS Dispatch Submit
  const handleSendOTP = async (e) => {
    e.preventDefault();
    setValidationError('');

    if (!phoneNumber.trim()) {
      setValidationError('Please enter a valid phone number');
      return;
    }

    // Basic E.164 phone formatting validation (+14155552671)
    const phoneRegex = /^\+[1-9]\d{1,14}$/;
    if (!phoneRegex.test(phoneNumber.trim())) {
      setValidationError('Please use E.164 format, e.g. +14155552671 (include country code and plus)');
      return;
    }

    const success = await sendPhoneOTP(phoneNumber.trim());
    if (success) {
      setOtpSent(true);
    }
  };

  // Phone OTP SMS Verification Submit
  const handleVerifyOTP = async (e) => {
    e.preventDefault();
    setValidationError('');

    if (!otpCode.trim() || otpCode.length < 4) {
      setValidationError('Please enter a valid verification code');
      return;
    }

    const success = await verifyPhoneOTP(phoneNumber.trim(), otpCode.trim());
    if (success) {
      navigate('/');
    }
  };

  return (
    <div className="min-h-screen w-screen flex items-center justify-center p-4 relative overflow-hidden bg-darkBg">
      {/* Premium Cyberpunk/Glassmorphic Blurs */}
      <div className="absolute -top-36 -left-36 w-72 h-72 bg-accentBlue/20 rounded-full blur-[96px] select-none" />
      <div className="absolute -bottom-36 -right-36 w-72 h-72 bg-primaryGreen/15 rounded-full blur-[96px] select-none" />

      {/* Form Card Container */}
      <div className="w-full max-w-md rounded-2xl glass-panel shadow-glass border border-white/5 p-8 relative z-10 animate-msg">
        
        {/* Brand Banner Header */}
        <div className="flex flex-col items-center mb-6 text-center select-none">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-accentBlue to-indigo-600 flex items-center justify-center shadow-neonBlue text-white mb-3 animate-pulse">
            <MessageCircle className="w-6 h-6" />
          </div>
          <h1 id="login-brand-title" className="text-2xl font-bold text-white/90 tracking-wide">PulseChat Workspace</h1>
          <p className="text-slate-400 text-xs mt-1">Select your secure authentication method below</p>
        </div>

        {/* Tab Selectors */}
        <div className="flex p-1 rounded-xl bg-white/5 border border-white/5 mb-6">
          <button
            type="button"
            onClick={() => { setActiveTab('credentials'); setOtpSent(false); }}
            className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded-lg transition-all duration-200 ${
              activeTab === 'credentials' 
                ? 'bg-gradient-to-r from-accentBlue to-indigo-600 text-white shadow-neonBlue' 
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Credentials / OAuth</span>
          </button>
          
          <button
            type="button"
            onClick={() => { setActiveTab('phone'); setValidationError(''); }}
            className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded-lg transition-all duration-200 ${
              activeTab === 'phone' 
                ? 'bg-gradient-to-r from-accentBlue to-indigo-600 text-white shadow-neonBlue' 
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Phone className="w-3.5 h-3.5" />
            <span>Phone SMS OTP</span>
          </button>
        </div>

        {/* Display general validation and backend errors */}
        {(error || validationError) && (
          <div className="flex items-start gap-2.5 p-3.5 mb-5 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-200 animate-msg">
            <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{validationError || error}</span>
          </div>
        )}

        {/* TAB 1: STANDARD CREDENTIALS & GOOGLE OAUTH */}
        {activeTab === 'credentials' && (
          <div className="flex flex-col gap-5">
            <form id="login-auth-form" onSubmit={handleStandardSubmit} className="flex flex-col gap-4">
              {/* Email / Username field */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Email or Username</label>
                <input
                  id="login-email-input"
                  type="text"
                  placeholder="you@example.com or username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-4 py-2.5 text-sm rounded-xl glass-input outline-none text-slate-200 focus:border-accentBlue/40 transition-colors"
                  disabled={isLoading}
                />
              </div>

              {/* Password field */}
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Password</label>
                  <a id="login-forgot-password-link" href="#" className="text-[10px] text-accentBlue hover:underline">Forgot password?</a>
                </div>
                <input
                  id="login-password-input"
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-4 py-2.5 text-sm rounded-xl glass-input outline-none text-slate-200 focus:border-accentBlue/40 transition-colors"
                  disabled={isLoading}
                />
              </div>

              <button
                id="login-submit-btn"
                type="submit"
                disabled={isLoading}
                className="w-full mt-1.5 py-3 text-sm font-semibold rounded-xl bg-gradient-to-r from-accentBlue to-indigo-600 hover:from-blue-600 hover:to-indigo-700 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 disabled:cursor-not-allowed border border-white/10 shadow-neonBlue disabled:shadow-none hover:shadow-lg transition-all duration-200 text-white flex items-center justify-center gap-2"
              >
                {isLoading ? (
                  <span>Signing In...</span>
                ) : (
                  <>
                    <span>Sign In</span>
                    <LogIn className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {/* Separator */}
            <div className="flex items-center gap-3 py-1 select-none">
              <div className="h-[1px] flex-1 bg-white/5" />
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Or Continue With</span>
              <div className="h-[1px] flex-1 bg-white/5" />
            </div>

            {/* Google Identity Placeholder Container */}
            <div className="flex flex-col gap-1 text-center">
              <div id="google-signin-btn" className="w-full min-h-[40px] flex justify-center items-center overflow-hidden rounded-xl" />
              <button
                type="button"
                onClick={handleSandboxGoogleLogin}
                className="w-full mt-2 py-2.5 text-xs font-semibold rounded-xl border border-dashed border-white/20 hover:border-white/40 text-slate-400 hover:text-slate-200 transition-colors flex items-center justify-center gap-2 bg-white/[0.02] active:scale-95 duration-100"
              >
                <Sparkles className="w-3.5 h-3.5 text-accentBlue animate-pulse" />
                <span>Simulate Google Sign-In (Sandbox Fallback)</span>
              </button>
              <span className="text-[9px] text-slate-500 mt-1 select-none">Protected by Google Identity SSO</span>
            </div>
          </div>
        )}

        {/* TAB 2: PHONE NUMBER OTP (TWILIO VERIFY) */}
        {activeTab === 'phone' && (
          <div className="flex flex-col gap-4">
            {!otpSent ? (
              // Phase 1: Request SMS OTP
              <form onSubmit={handleSendOTP} className="flex flex-col gap-5">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Phone Number (E.164 format)</label>
                  <input
                    type="tel"
                    placeholder="E.g., +14155552671"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    className="w-full px-4 py-2.5 text-sm rounded-xl glass-input outline-none text-slate-200 focus:border-accentBlue/40 transition-colors"
                    disabled={isLoading}
                  />
                  <span className="text-[10px] text-slate-400">Include country code prefix and <code>+</code>. Dispatches real SMS.</span>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3 text-sm font-semibold rounded-xl bg-gradient-to-r from-accentBlue to-indigo-600 hover:from-blue-600 hover:to-indigo-700 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 disabled:cursor-not-allowed border border-white/10 shadow-neonBlue disabled:shadow-none hover:shadow-lg transition-all duration-200 text-white flex items-center justify-center gap-2"
                >
                  {isLoading ? <span>Sending Code...</span> : <span>Send Verification Code</span>}
                </button>
              </form>
            ) : (
              // Phase 2: Verify SMS OTP
              <form onSubmit={handleVerifyOTP} className="flex flex-col gap-5">
                <div className="flex flex-col gap-2 p-3 bg-white/5 rounded-xl border border-white/5 select-none">
                  <span className="text-[10px] text-slate-400">OTP code dispatched to:</span>
                  <span className="text-sm font-bold text-slate-200 tracking-wide">{phoneNumber}</span>
                  <button
                    type="button"
                    onClick={() => setOtpSent(false)}
                    className="text-[10px] text-accentBlue hover:underline text-left mt-1"
                  >
                    Edit Phone Number
                  </button>
                </div>

                {/* Local Sandbox SMS Notice Alert */}
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-accentBlue/10 border border-accentBlue/20 text-xs text-blue-200 select-none animate-msg">
                  <Sparkles className="w-4 h-4 text-accentBlue shrink-0 mt-0.5 animate-pulse" />
                  <div>
                    <span className="font-bold text-white">Local Development Helper:</span> If your backend Twilio SMS integration is offline, you can complete authentication using the simulated code <code className="bg-white/25 px-1.5 py-0.5 rounded text-white font-bold tracking-wider">123456</code>.
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Verification OTP Code</label>
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="Enter 6-digit code"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-4 py-2.5 text-sm rounded-xl glass-input outline-none text-slate-200 focus:border-accentBlue/40 text-center tracking-widest font-bold"
                    disabled={isLoading}
                  />
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3 text-sm font-semibold rounded-xl bg-gradient-to-r from-accentBlue to-indigo-600 hover:from-blue-600 hover:to-indigo-700 disabled:from-slate-800 disabled:to-slate-900 disabled:text-slate-500 disabled:cursor-not-allowed border border-white/10 shadow-neonBlue disabled:shadow-none hover:shadow-lg transition-all duration-200 text-white flex items-center justify-center gap-2"
                >
                  {isLoading ? <span>Verifying...</span> : <span>Verify & Sign In</span>}
                </button>
              </form>
            )}
          </div>
        )}

        {/* Footer Link */}
        <div className="mt-6 text-center text-xs text-slate-400 select-none">
          <span>New to the application? </span>
          <Link id="login-to-register-link" to="/register" className="text-accentBlue hover:underline font-medium">Create an account</Link>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;
