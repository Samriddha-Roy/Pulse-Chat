import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, MessageCircle, Languages, FileText, CheckSquare, Edit3, ChevronRight } from 'lucide-react';

const AI_COMMANDS = [
  {
    id: '/summarize',
    name: '/summarize',
    description: 'Summarize recent conversation highlights',
    icon: Sparkles,
    color: 'text-amber-400 bg-amber-400/10'
  },
  {
    id: '/reply',
    name: '/reply',
    description: 'Suggest 3 short context-aware reply options',
    icon: MessageCircle,
    color: 'text-accentBlue bg-accentBlue/10'
  },
  {
    id: '/translate',
    name: '/translate',
    description: 'Translate messages into English, Spanish, etc.',
    icon: Languages,
    color: 'text-violet-400 bg-violet-400/10',
    hasSubmenu: true
  },
  {
    id: '/notes',
    name: '/notes',
    description: 'Generate structured markdown meeting/discussion notes',
    icon: FileText,
    color: 'text-emerald-400 bg-emerald-400/10'
  },
  {
    id: '/actionitems',
    name: '/actionitems',
    description: 'Extract checkboxes of assigned follow-up tasks',
    icon: CheckSquare,
    color: 'text-rose-400 bg-rose-400/10'
  },
  {
    id: '/rewrite',
    name: '/rewrite',
    description: 'Polish and rewrite your currently typed message',
    icon: Edit3,
    color: 'text-sky-400 bg-sky-400/10'
  }
];

const LANGUAGES = [
  { code: 'English', label: 'English 🇺🇸' },
  { code: 'Spanish', label: 'Spanish 🇪🇸' },
  { code: 'French', label: 'French 🇫🇷' },
  { code: 'German', label: 'German 🇩🇪' },
  { code: 'Japanese', label: 'Japanese 🇯🇵' },
  { code: 'Chinese', label: 'Chinese 🇨🇳' },
  { code: 'Hindi', label: 'Hindi 🇮🇳' }
];

const AICommandPalette = ({ isOpen, onClose, filterText, onSelectCommand }) => {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [submenuOpen, setSubmenuOpen] = useState(false);
  const [selectedCommand, setSelectedCommand] = useState(null);
  
  const containerRef = useRef(null);

  // Filter commands by the typed query (e.g. `/s` matches `/summarize`)
  const filtered = AI_COMMANDS.filter(cmd => 
    cmd.name.toLowerCase().startsWith(filterText.toLowerCase())
  );

  useEffect(() => {
    setSelectedIndex(0);
  }, [filterText]);

  // Keyboard navigation listener
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e) => {
      if (submenuOpen) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelectedIndex(prev => (prev + 1) % LANGUAGES.length);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelectedIndex(prev => (prev - 1 + LANGUAGES.length) % LANGUAGES.length);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setSubmenuOpen(false);
          setSelectedIndex(0);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const lang = LANGUAGES[selectedIndex];
          onSelectCommand(selectedCommand.id, { targetLanguage: lang.code });
          resetPalette();
        }
        return;
      }

      // Normal command list navigation
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex(prev => (prev + 1) % filtered.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(prev => (prev - 1 + filtered.length) % filtered.length);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Enter') {
        if (filtered.length > 0) {
          e.preventDefault();
          handleCommandSelection(filtered[selectedIndex]);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, selectedIndex, filtered, submenuOpen, selectedCommand]);

  const handleCommandSelection = (command) => {
    if (command.hasSubmenu) {
      setSubmenuOpen(true);
      setSelectedCommand(command);
      setSelectedIndex(0);
    } else {
      onSelectCommand(command.id);
      resetPalette();
    }
  };

  const resetPalette = () => {
    setSubmenuOpen(false);
    setSelectedCommand(null);
    setSelectedIndex(0);
    onClose();
  };

  // Scroll active item into view dynamically
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const activeItem = container.querySelector('.active-item');
    if (activeItem) {
      activeItem.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  if (!isOpen || filtered.length === 0) return null;

  return (
    <div 
      ref={containerRef}
      className="absolute bottom-16 left-4 right-4 md:left-6 md:right-24 z-30 p-2 rounded-2xl glass-panel shadow-glass border border-white/5 max-h-[260px] overflow-y-auto animate-msg"
    >
      {/* Submenu Mode (e.g. Translation Languages selection) */}
      {submenuOpen ? (
        <div className="flex flex-col">
          <div className="px-3 py-1.5 border-b border-white/5 flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            <span>Select Target Language</span>
            <button 
              onClick={() => { setSubmenuOpen(false); setSelectedIndex(0); }}
              className="hover:text-white transition-colors"
            >
              Back
            </button>
          </div>
          <div className="mt-1 flex flex-col gap-0.5">
            {LANGUAGES.map((lang, index) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => {
                  onSelectCommand(selectedCommand.id, { targetLanguage: lang.code });
                  resetPalette();
                }}
                className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-xl text-left transition-all ${
                  index === selectedIndex
                    ? 'bg-activeChat text-white active-item'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <span>{lang.label}</span>
                {index === selectedIndex && (
                  <span className="text-[9px] uppercase tracking-wider bg-accentBlue text-white px-1.5 py-0.5 rounded font-bold">
                    Select
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      ) : (
        /* Main Commands Auto-complete List */
        <div className="flex flex-col gap-0.5">
          <div className="px-3 py-1.5 border-b border-white/5 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
            PulseChat AI Commands
          </div>
          <div className="mt-1 flex flex-col gap-0.5">
            {filtered.map((cmd, index) => {
              const Icon = cmd.icon;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  onClick={() => handleCommandSelection(cmd)}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-left rounded-xl transition-all ${
                    index === selectedIndex
                      ? 'bg-activeChat text-white active-item'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${cmd.color}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold flex items-center gap-1.5">
                      <span>{cmd.name}</span>
                      {cmd.hasSubmenu && (
                        <ChevronRight className="w-3 h-3 text-slate-500" />
                      )}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate mt-0.5">
                      {cmd.description}
                    </div>
                  </div>
                  {index === selectedIndex && (
                    <span className="text-[9px] uppercase tracking-wider bg-accentBlue/25 border border-accentBlue/50 text-accentBlue px-1.5 py-0.5 rounded font-bold">
                      Enter
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default AICommandPalette;
