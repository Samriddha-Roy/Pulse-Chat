import React, { useEffect, useState } from 'react';
import { useAIStore } from '../../store/useAIStore.js';
import { useChatStore } from '../../store/useChatStore.js';
import { X, Sparkles, MessageCircle, FileText, CheckSquare, Trash2, Cpu, AlertTriangle, Languages } from 'lucide-react';

const AIAssistantPanel = () => {
  const { selectedChat } = useChatStore();
  const { 
    isAssistantOpen, 
    toggleAssistant, 
    isStreaming, 
    isLoading, 
    currentResponse, 
    currentCommand, 
    error, 
    usageStats, 
    fetchUsageStats, 
    executeCommand, 
    clearResponse,
    setDraftMessageToInject
  } = useAIStore();

  const [activeTone, setActiveTone] = useState('professional');

  // Synchronize spend limits on open
  useEffect(() => {
    if (isAssistantOpen) {
      fetchUsageStats();
    }
  }, [isAssistantOpen]);

  // Clean responses if active chat switches (Strict Isolation)
  useEffect(() => {
    clearResponse();
  }, [selectedChat?.id]);

  if (!isAssistantOpen) return null;

  // Premium Custom Markdown & JSON reply parser
  const renderResponseContent = () => {
    if (error) {
      return (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex gap-3 animate-msg">
          <AlertTriangle className="w-5 h-5 shrink-0 text-rose-400" />
          <div className="flex flex-col gap-1">
            <span className="font-bold">Execution Failed</span>
            <p className="leading-relaxed">{error}</p>
          </div>
        </div>
      );
    }

    if (isLoading) {
      return (
        <div className="flex flex-col items-center justify-center py-16 gap-3 select-none">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-accentBlue to-indigo-600 flex items-center justify-center shadow-neonBlue text-white animate-spin">
            <Sparkles className="w-5 h-5" />
          </div>
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest animate-pulse">
            Consulting PulseChat AI...
          </span>
        </div>
      );
    }

    if (!currentResponse) {
      return (
        <div className="flex flex-col items-center justify-center py-20 text-center text-slate-500 select-none animate-msg">
          <Sparkles className="w-8 h-8 text-slate-600 mb-3" />
          <p className="text-xs max-w-[200px] leading-relaxed">
            Choose an AI slash command, type a command in the input box, or select a quick action below.
          </p>
        </div>
      );
    }

    // Special handling for /reply JSON responses
    if (currentCommand === '/reply') {
      try {
        // Attempt to clean JSON formatting tags
        let cleanText = currentResponse.trim();
        if (cleanText.startsWith('```json')) {
          cleanText = cleanText.substring(7);
        }
        if (cleanText.endsWith('```')) {
          cleanText = cleanText.substring(0, cleanText.length - 3);
        }
        cleanText = cleanText.trim();

        const optionsArray = JSON.parse(cleanText);

        if (Array.isArray(optionsArray)) {
          return (
            <div className="flex flex-col gap-3 animate-msg">
              <span className="text-[10px] font-bold tracking-wider text-accentBlue uppercase">
                💡 Contextual replies suggested:
              </span>
              <div className="flex flex-col gap-2">
                {optionsArray.map((opt, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      setDraftMessageToInject(opt);
                      toggleAssistant(false); // Close drawer for fast delivery
                    }}
                    type="button"
                    className="w-full text-left px-4 py-3 rounded-xl border border-white/5 bg-white/5 hover:bg-activeChat hover:border-accentBlue/30 text-xs font-semibold text-slate-200 transition-all duration-200 hover:scale-[1.01] active:scale-95"
                  >
                    "{opt}"
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-400 italic">
                * Clicking a suggestion will load it into your chat entry field.
              </p>
            </div>
          );
        }
      } catch (err) {
        // If JSON parsing fails (e.g. during partial stream), fall back to standard text rendering
      }
    }

    // Basic HTML parser for Markdown text chunks
    // Normalize missing newlines before headers if the AI mashes them together
    const preprocessedText = currentResponse.replace(/([^\n])(#+ )/g, '$1\n$2');
    const lines = preprocessedText.split('\n');

    const renderInline = (str) => {
      const tokens = str.split(/(\*\*.*?\*\*|\*.*?\*)/g);
      return tokens.map((token, i) => {
        if (token.startsWith('**') && token.endsWith('**') && token.length >= 4) {
          return <strong key={i} className="text-white font-bold">{token.slice(2, -2)}</strong>;
        }
        if (token.startsWith('*') && token.endsWith('*') && token.length >= 2) {
          return <em key={i} className="text-slate-300 italic">{token.slice(1, -1)}</em>;
        }
        return token;
      });
    };

    return (
      <div className="flex flex-col gap-2.5 text-xs text-slate-300 leading-relaxed font-sans animate-msg select-text">
        {lines.map((line, idx) => {
          const trimmed = line.trim();
          
          if (trimmed.startsWith('# ')) {
            return (
              <h1 key={idx} className="text-base font-bold text-white mt-5 tracking-wide border-b border-white/10 pb-1.5">
                {renderInline(trimmed.substring(2))}
              </h1>
            );
          }
          if (trimmed.startsWith('## ')) {
            return (
              <h2 key={idx} className="text-[14px] font-bold text-white/95 mt-5 tracking-wide border-b border-white/5 pb-1">
                {renderInline(trimmed.substring(3))}
              </h2>
            );
          }
          if (trimmed.startsWith('### ')) {
            return (
              <h3 key={idx} className="text-sm font-bold text-white/95 mt-4 first:mt-0 tracking-wide border-b border-white/5 pb-1">
                {renderInline(trimmed.substring(4))}
              </h3>
            );
          }
          if (trimmed.startsWith('#### ')) {
            return (
              <h4 key={idx} className="text-xs font-bold text-accentBlue mt-3 tracking-wide">
                {renderInline(trimmed.substring(5))}
              </h4>
            );
          }
          if (trimmed.startsWith('- [ ] ') || trimmed.startsWith('- [x] ')) {
            const isChecked = trimmed.startsWith('- [x] ');
            return (
              <div key={idx} className="flex items-start gap-2.5 my-0.5">
                <input 
                  type="checkbox" 
                  checked={isChecked} 
                  readOnly 
                  className="mt-0.5 rounded border-white/10 bg-slate-950 text-accentBlue focus:ring-0 focus:ring-offset-0 pointer-events-none" 
                />
                <span className={isChecked ? 'line-through text-slate-500 font-medium' : 'text-slate-200 font-medium'}>
                  {renderInline(trimmed.substring(6))}
                </span>
              </div>
            );
          }
          if (trimmed.startsWith('* ') || trimmed.startsWith('- ')) {
            return (
              <li key={idx} className="list-disc pl-2 ml-3 text-slate-200 font-medium my-0.5">
                {renderInline(trimmed.substring(2))}
              </li>
            );
          }
          if (trimmed === '') {
            return <div key={idx} className="h-2" />;
          }

          return <p key={idx}>{renderInline(trimmed)}</p>;
        })}

        {isStreaming && (
          <span className="inline-block w-1.5 h-3.5 ml-1 bg-accentBlue animate-pulse rounded-full align-middle" />
        )}
      </div>
    );
  };

  // Quota indicators calculations
  const totalLimit = usageStats.limit || 50000;
  const totalUsed = usageStats.used || 0;
  const percentUsed = Math.min(100, Math.round((totalUsed / totalLimit) * 100));
  const isCloseToQuota = percentUsed >= 85;

  return (
    <div className="w-full md:w-[360px] h-full border-l border-white/5 bg-panelBg/95 backdrop-blur-glass flex flex-col z-30 shrink-0 select-none animate-msg">
      
      {/* Sliding Drawer Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/5 bg-slate-950/20">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-accentBlue" />
          <span className="font-bold text-xs tracking-wider text-white uppercase">AI Assistant</span>
        </div>
        <button
          onClick={() => toggleAssistant(false)}
          className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Main Drawer Output Log */}
      <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
        
        {/* Active Command indicator */}
        {currentCommand && (
          <div className="flex items-center justify-between py-1 px-3 rounded-lg bg-white/5 border border-white/5 text-[9px] uppercase tracking-wider font-semibold text-slate-400">
            <span>Executing: {currentCommand}</span>
            <button 
              onClick={clearResponse}
              disabled={isStreaming || isLoading}
              className="text-slate-500 hover:text-rose-400 disabled:opacity-30 disabled:hover:text-slate-500 transition-colors"
              title="Clear active log"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Formatted Content Area */}
        <div className="flex-1 min-h-[220px]">
          {renderResponseContent()}
        </div>

        {/* /rewrite controller block */}
        {currentCommand === '/rewrite' && (
          <div className="p-3 bg-white/5 border border-white/5 rounded-xl flex flex-col gap-2">
            <span className="text-[9px] uppercase tracking-wider font-bold text-slate-400">Select Writing Style Tone:</span>
            <div className="grid grid-cols-3 gap-1.5">
              {['professional', 'casual', 'concise'].map(toneOpt => (
                <button
                  key={toneOpt}
                  type="button"
                  onClick={() => {
                    setActiveTone(toneOpt);
                    if (selectedChat) {
                      executeCommand('/rewrite', selectedChat.id, { tone: toneOpt, customPrompt: currentResponse || '' });
                    }
                  }}
                  className={`py-1.5 rounded-lg text-[10px] font-bold uppercase transition-all ${
                    activeTone === toneOpt 
                      ? 'bg-accentBlue text-white shadow-neonBlue'
                      : 'bg-slate-900 border border-white/5 text-slate-400 hover:bg-white/5 hover:text-slate-200'
                  }`}
                >
                  {toneOpt}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Direct shortcuts */}
        <div className="mt-4 flex flex-col gap-2">
          <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest select-none">Quick Actions</span>
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => selectedChat && executeCommand('/summarize', selectedChat.id)}
              disabled={isStreaming || isLoading || !selectedChat}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-[10px] font-bold uppercase rounded-xl bg-slate-900/60 border border-white/5 text-slate-300 hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed hover:text-white transition-all active:scale-95"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>Summarize</span>
            </button>
            <button
              onClick={() => selectedChat && executeCommand('/notes', selectedChat.id)}
              disabled={isStreaming || isLoading || !selectedChat}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-[10px] font-bold uppercase rounded-xl bg-slate-900/60 border border-white/5 text-slate-300 hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed hover:text-white transition-all active:scale-95"
            >
              <FileText className="w-3.5 h-3.5 text-emerald-400" />
              <span>Notes</span>
            </button>
            <button
              onClick={() => selectedChat && executeCommand('/actionitems', selectedChat.id)}
              disabled={isStreaming || isLoading || !selectedChat}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-[10px] font-bold uppercase rounded-xl bg-slate-900/60 border border-white/5 text-slate-300 hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed hover:text-white transition-all active:scale-95 animate-pulse"
            >
              <CheckSquare className="w-3.5 h-3.5 text-rose-400" />
              <span>Actions</span>
            </button>
            <button
              onClick={() => selectedChat && executeCommand('/reply', selectedChat.id)}
              disabled={isStreaming || isLoading || !selectedChat}
              className="flex items-center justify-center gap-1.5 px-3 py-2 text-[10px] font-bold uppercase rounded-xl bg-slate-900/60 border border-white/5 text-slate-300 hover:bg-white/5 disabled:opacity-40 disabled:cursor-not-allowed hover:text-white transition-all active:scale-95"
            >
              <MessageCircle className="w-3.5 h-3.5 text-accentBlue" />
              <span>Suggestions</span>
            </button>
          </div>
        </div>

      </div>

      {/* Visual Token Spending ring/bar and Quota Indicator */}
      <div className="p-4 border-t border-white/5 bg-slate-950/40 flex flex-col gap-2">
        <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 tracking-wider select-none">
          <div className="flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-slate-500" />
            <span>DAILY LIMIT PROGRESS</span>
          </div>
          <span className={isCloseToQuota ? 'text-rose-400 animate-pulse font-extrabold' : 'text-slate-300'}>
            {percentUsed}% USED
          </span>
        </div>

        {/* Spend progress bar */}
        <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden border border-white/5 relative">
          <div 
            style={{ width: `${percentUsed}%` }}
            className={`h-full rounded-full transition-all duration-300 ${
              isCloseToQuota 
                ? 'bg-rose-500 shadow-neonGreen' 
                : percentUsed > 50 
                  ? 'bg-yellow-500 shadow-neonBlue' 
                  : 'bg-gradient-to-r from-accentBlue to-indigo-500 shadow-neonBlue'
            }`}
          />
        </div>

        <div className="flex justify-between text-[9px] text-slate-500 font-semibold select-none">
          <span>{totalUsed.toLocaleString()} tokens</span>
          <span>{totalLimit.toLocaleString()} quota limit</span>
        </div>
      </div>

    </div>
  );
};

export default AIAssistantPanel;
