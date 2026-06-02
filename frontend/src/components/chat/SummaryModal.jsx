import React, { useState } from 'react';
import { useSummaryStore } from '../../store/useSummaryStore.js';
import { useChatStore } from '../../store/useChatStore.js';
import { X, Sparkles, Copy, FileDown, AlertTriangle, Loader2, Calendar, ClipboardCheck, ArrowRight } from 'lucide-react';

const SummaryModal = () => {
  const { selectedChat } = useChatStore();
  const {
    isSummaryModalOpen,
    toggleSummaryModal,
    isJobLoading,
    currentJobId,
    currentJobStatus,
    currentSummary,
    jobError,
    requestSummary
  } = useSummaryStore();

  const [selectedRange, setSelectedRange] = useState('LAST_50');
  const [copied, setCopied] = useState(false);

  if (!isSummaryModalOpen) return null;

  const handleGenerate = () => {
    if (selectedChat) {
      requestSummary(selectedChat.id, selectedRange);
    }
  };

  const getRangeLabel = (range) => {
    switch (range) {
      case 'LAST_50': return 'Last 50 Messages';
      case 'LAST_500': return 'Last 500 Messages';
      case 'ALL': return 'Full History';
      case 'DAILY_DIGEST': return 'Daily digest (24h)';
      case 'WEEKLY_DIGEST': return 'Weekly digest (7d)';
      default: return range;
    }
  };

  // Compile entire summary payload as single beautiful markdown report
  const compileMarkdownReport = () => {
    if (!currentSummary) return '';
    return `# PulseChat Conversation Summary Report
Generated on: ${new Date(currentSummary.createdAt).toLocaleString()}
Scope: ${getRangeLabel(currentSummary.range)}

## 📝 Summary
${currentSummary.summaryText}

## 📌 Key Topics
${currentSummary.keyTopics}

## 💡 Decisions Made
${currentSummary.decisions}

## 📅 Action Items
${currentSummary.actionItems}

## ❓ Open Questions
${currentSummary.openQuestions}

---
Generated securely by PulseChat AI Assistant.
`;
  };

  // Clipboard copy handler
  const handleCopy = async () => {
    const reportText = compileMarkdownReport();
    if (!reportText) return;
    try {
      await navigator.clipboard.writeText(reportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      alert('Failed to copy to clipboard.');
    }
  };

  // Export summary markdown report to client PC
  const handleExport = () => {
    const reportText = compileMarkdownReport();
    if (!reportText) return;

    const blob = new Blob([reportText], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    
    const timestamp = new Date().toISOString().slice(0,10);
    link.setAttribute('download', `PulseChat_Summary_${selectedRange}_${timestamp}.md`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const parseSectionText = (text) => {
    if (!text) return null;
    const lines = text.split('\n');
    return (
      <div className="flex flex-col gap-1.5 text-xs text-slate-300 select-text leading-relaxed">
        {lines.map((line, idx) => {
          const trimmed = line.trim();
          if (trimmed.startsWith('* ') || trimmed.startsWith('- ')) {
            return (
              <li key={idx} className="list-disc pl-1 ml-3.5 text-slate-200 font-medium my-0.5">
                {trimmed.substring(2)}
              </li>
            );
          }
          if (trimmed.startsWith('- [ ] ') || trimmed.startsWith('- [x] ')) {
            const checked = trimmed.startsWith('- [x] ');
            return (
              <div key={idx} className="flex items-start gap-2.5 my-0.5 font-medium text-slate-200">
                <input 
                  type="checkbox" 
                  checked={checked} 
                  readOnly 
                  className="mt-0.5 rounded border-white/10 bg-slate-950 text-accentBlue focus:ring-0 focus:ring-offset-0 pointer-events-none" 
                />
                <span className={checked ? 'line-through text-slate-500' : ''}>{trimmed.substring(6)}</span>
              </div>
            );
          }
          return <p key={idx}>{line}</p>;
        })}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 animate-msg select-none">
      <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-3xl glass-panel shadow-glass border border-white/5 overflow-hidden relative">
        
        {/* Decorative lighting */}
        <div className="absolute -top-32 -left-32 w-64 h-64 bg-accentBlue/20 rounded-full blur-[80px]" />
        <div className="absolute -bottom-32 -right-32 w-64 h-64 bg-primaryGreen/15 rounded-full blur-[80px]" />

        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/5 bg-slate-950/30 relative z-10">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-amber-400 animate-pulse" />
            <span className="font-bold text-sm tracking-wide text-white uppercase">AI Conversation Summaries</span>
          </div>
          <button
            onClick={() => toggleSummaryModal(false)}
            className="p-1.5 text-slate-400 hover:text-white rounded-full bg-white/5 hover:bg-white/10 transition-colors"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Modal Body Container */}
        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-5 relative z-10">

          {/* 1. Range Selection block (If not currently generating/loading results) */}
          {!currentJobId && !isJobLoading && !currentSummary && !jobError && (
            <div className="flex flex-col gap-4 py-6">
              <div className="text-center">
                <h3 className="text-base font-bold text-white/95 tracking-wide">Generate Conversation Digest</h3>
                <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto leading-relaxed">
                  Let PulseChat AI analyze your chat history, capture core subjects, unresolved questions, checkboxes of action items, and structural notes.
                </p>
              </div>

              {/* Scope Pills */}
              <div className="flex flex-col gap-2.5 max-w-md mx-auto w-full mt-4">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest px-1">Choose summary scope</span>
                <div className="flex flex-col gap-1.5">
                  {[
                    { id: 'LAST_50', label: 'Last 50 messages' },
                    { id: 'LAST_500', label: 'Last 500 messages' },
                    { id: 'ALL', label: 'Full chat history logs' },
                    { id: 'DAILY_DIGEST', label: 'Daily summary digest (24h bounds)' },
                    { id: 'WEEKLY_DIGEST', label: 'Weekly summary digest (7 days bounds)' }
                  ].map(opt => (
                    <button
                      key={opt.id}
                      onClick={() => setSelectedRange(opt.id)}
                      className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl border text-xs font-semibold text-left transition-all ${
                        selectedRange === opt.id
                          ? 'bg-activeChat/80 border-accentBlue/40 text-white shadow-neonBlue'
                          : 'bg-slate-900/50 border-white/5 text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {selectedRange === opt.id && <ArrowRight className="w-4 h-4 text-accentBlue" />}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleGenerate}
                className="mt-6 max-w-md mx-auto w-full py-3.5 rounded-2xl bg-gradient-to-tr from-accentBlue to-indigo-600 text-white border border-white/10 font-bold uppercase tracking-wider text-xs shadow-neonBlue hover:shadow-lg active:scale-95 transition-all duration-200"
              >
                Generate Summary
              </button>
            </div>
          )}

          {/* 2. Loading State / Queue Processing progress visualizer */}
          {(currentJobId || isJobLoading) && (
            <div className="flex flex-col items-center justify-center py-20 gap-4">
              <div className="relative">
                <span className="absolute inset-0 w-12 h-12 rounded-full border border-accentBlue/20 animate-ping" />
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-accentBlue to-indigo-600 flex items-center justify-center shadow-neonBlue text-white animate-spin">
                  <Sparkles className="w-6 h-6 animate-pulse" />
                </div>
              </div>

              <div className="text-center max-w-xs mt-2">
                <h4 className="text-sm font-bold text-slate-200 uppercase tracking-wider">
                  {currentJobStatus === 'PENDING' ? 'Enqueued Job...' : 'Analyzing conversation...'}
                </h4>
                <p className="text-[11px] text-slate-400 leading-relaxed mt-1">
                  {currentJobStatus === 'PENDING' 
                    ? 'Locking SQLite database queue and scheduling background worker...' 
                    : 'Searching message scope logs, filtering unresolved topics, and compiling checkboxes...'}
                </p>
              </div>

              <div className="flex items-center gap-2 px-3 py-1 bg-white/5 rounded-full border border-white/5 text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-accentBlue" />
                <span>Job ID: {currentJobId?.slice(0, 8)}</span>
              </div>
            </div>
          )}

          {/* 3. Job Failure Error screen */}
          {jobError && (
            <div className="p-5 bg-rose-500/10 border border-rose-500/20 rounded-2xl flex gap-3.5 animate-msg my-4 max-w-md mx-auto">
              <AlertTriangle className="w-6 h-6 shrink-0 text-rose-400" />
              <div className="flex flex-col gap-1.5 text-left">
                <span className="font-bold text-xs text-rose-300 uppercase tracking-wide">Task Processing Failed</span>
                <p className="text-xs text-slate-300 leading-relaxed">{jobError}</p>
                <button
                  onClick={() => {
                    toggleSummaryModal(false);
                    toggleSummaryModal(true); // Reset state
                  }}
                  className="mt-2 text-[10px] font-bold text-accentBlue hover:text-white uppercase transition-colors text-left"
                >
                  Configure scope and retry
                </button>
              </div>
            </div>
          )}

          {/* 4. Display compiled Summary results */}
          {currentSummary && (
            <div className="flex flex-col gap-6 animate-msg">
              
              <div className="flex items-center justify-between p-3.5 bg-white/5 border border-white/5 rounded-2xl">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-slate-400" />
                  <span className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">
                    Cached Digest: {getRangeLabel(currentSummary.range)}
                  </span>
                </div>
                <span className="text-[9px] font-bold text-slate-500 uppercase tracking-widest">
                  Created {new Date(currentSummary.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>

              <div className="flex flex-col gap-4">
                
                {/* Section: Summary paragraph */}
                <div className="flex flex-col gap-1.5 border-b border-white/5 pb-4 last:border-0 last:pb-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">📝 Executive Summary</span>
                  <p className="text-xs text-slate-200 font-medium leading-relaxed font-sans select-text">{currentSummary.summaryText}</p>
                </div>

                {/* Section: Key Topics list */}
                <div className="flex flex-col gap-1.5 border-b border-white/5 pb-4 last:border-0 last:pb-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-violet-400">📌 Key Topics Discussed</span>
                  {parseSectionText(currentSummary.keyTopics)}
                </div>

                {/* Section: Decisions Made list */}
                <div className="flex flex-col gap-1.5 border-b border-white/5 pb-4 last:border-0 last:pb-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">💡 Important Decisions Made</span>
                  {parseSectionText(currentSummary.decisions)}
                </div>

                {/* Section: Action Items Checkboxes */}
                <div className="flex flex-col gap-1.5 border-b border-white/5 pb-4 last:border-0 last:pb-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400">📅 Action Items & Deadlines</span>
                  {parseSectionText(currentSummary.actionItems)}
                </div>

                {/* Section: Open Questions list */}
                <div className="flex flex-col gap-1.5 border-b border-white/5 pb-4 last:border-0 last:pb-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400">❓ Unresolved Open Questions</span>
                  {parseSectionText(currentSummary.openQuestions)}
                </div>

              </div>

            </div>
          )}

        </div>

        {/* Modal Footer (Display active Copy/Export actions only on completed summaries) */}
        {currentSummary && (
          <div className="px-6 py-4 border-t border-white/5 bg-slate-950/40 relative z-10 flex items-center justify-end gap-3">
            <button
              onClick={() => {
                toggleSummaryModal(false);
                toggleSummaryModal(true); // Reset state to pick another range
              }}
              type="button"
              className="px-4 py-2 text-[10px] font-bold uppercase rounded-xl bg-slate-900 border border-white/5 text-slate-400 hover:text-white hover:bg-slate-900/80 active:scale-95 transition-all"
            >
              Analyze Another Scope
            </button>
            <button
              onClick={handleCopy}
              type="button"
              className="flex items-center gap-1.5 px-4 py-2 text-[10px] font-bold uppercase rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 hover:text-white active:scale-95 border border-white/5 transition-all"
            >
              {copied ? (
                <>
                  <ClipboardCheck className="w-3.5 h-3.5 text-primaryGreen" />
                  <span>Copied Report</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Report</span>
                </>
              )}
            </button>
            <button
              onClick={handleExport}
              type="button"
              className="flex items-center gap-1.5 px-4 py-2 text-[10px] font-bold uppercase rounded-xl bg-gradient-to-tr from-accentBlue to-indigo-600 border border-white/10 text-white shadow-neonBlue active:scale-95 transition-all"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>Export Markdown</span>
            </button>
          </div>
        )}

      </div>
    </div>
  );
};

export default SummaryModal;
