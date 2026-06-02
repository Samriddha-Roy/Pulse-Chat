import React from 'react';
import { Sparkles } from 'lucide-react';
import { useAIStore } from '../../store/useAIStore.js';

const FloatingAIButton = () => {
  const { toggleAssistant, isAssistantOpen } = useAIStore();

  return (
    <div className="absolute bottom-[92px] right-6 z-20 group">
      {/* Premium tooltips */}
      <span className="absolute right-14 top-1/2 -translate-y-1/2 bg-slate-950/90 text-[10px] font-semibold tracking-wider text-slate-300 px-2.5 py-1 rounded-md border border-white/5 whitespace-nowrap shadow-glass opacity-0 group-hover:opacity-100 transition-opacity duration-200 pointer-events-none uppercase">
        PulseChat AI Assistant
      </span>

      {/* Floating Sparkles FAB */}
      <button
        onClick={() => toggleAssistant()}
        type="button"
        title="Toggle AI Assistant Drawer"
        className={`w-12 h-12 rounded-2xl flex items-center justify-center bg-gradient-to-tr from-accentBlue to-indigo-600 text-white border border-white/10 shadow-neonBlue transition-all duration-300 hover:scale-110 hover:rotate-3 active:scale-95 relative overflow-hidden ${
          isAssistantOpen ? 'scale-95 rotate-90 from-indigo-600 to-accentBlue shadow-none' : ''
        }`}
      >
        {/* Animated neon ring */}
        {!isAssistantOpen && (
          <span className="absolute inset-0 rounded-2xl border border-accentBlue/30 animate-ping opacity-75" />
        )}
        
        <Sparkles className={`w-5 h-5 transition-transform duration-300 ${
          isAssistantOpen ? 'rotate-45 text-white/80' : 'group-hover:scale-110'
        }`} />
      </button>
    </div>
  );
};

export default FloatingAIButton;
