import React from 'react';

export default function SpeakingIndicator({ isSpeaking, children }) {
  return (
    <div className={`relative inline-block rounded-full transition-all duration-200 ${isSpeaking ? 'ring-4 ring-green-500 shadow-[0_0_15px_rgba(34,197,94,0.6)]' : 'ring-transparent'}`}>
      {children}
    </div>
  );
}
