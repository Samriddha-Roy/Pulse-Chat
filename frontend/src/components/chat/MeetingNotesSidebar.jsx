import React, { useEffect, useRef, useState, useCallback } from 'react';
import { 
  X, Sparkles, Globe, Download, Share2, Play, Square, Loader2, Send, Mic, MicOff, MessageSquare
} from 'lucide-react';
import { useMeetingStore } from '../../store/useMeetingStore.js';
import { useCallStore } from '../../store/useCallStore.js';
import { useAuthStore } from '../../store/useAuthStore.js';
import socketService from '../../services/socket.js';
import API from '../../services/api.js';

const MeetingNotesSidebar = () => {
  const {
    activeMeeting,
    transcripts,
    notes,
    actionItems,
    isSidebarOpen,
    isGenerating,
    toggleNotesSidebar,
    triggerGenerateNotes,
    shareToChat
  } = useMeetingStore();

  const { roomId, callState } = useCallStore();
  const currentUser = useAuthStore((state) => state.user);

  const [simulateDiscussion, setSimulateDiscussion] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [speakText, setSpeakText] = useState('');
  
  const recognitionRef = useRef(null);
  const simulationIntervalRef = useRef(null);
  const scrollRef = useRef(null);

  // Auto-scroll transcripts
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [transcripts]);

  // 🎙️ HTML5 Speech Recognition Controller
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const rec = new SpeechRecognition();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = 'en-US';

    rec.onresult = (event) => {
      const lastResultIndex = event.results.length - 1;
      const text = event.results[lastResultIndex][0].transcript.trim();
      
      if (text && activeMeeting) {
        socketService.emit('meeting_transcript_chunk', {
          roomId,
          meetingId: activeMeeting.id,
          text,
          speakerName: currentUser?.username || 'Speaker',
          speakerId: currentUser?.id
        });
      }
    };

    rec.onerror = (err) => {
      console.warn('Speech recognition error:', err.error);
      setMicActive(false);
    };

    rec.onend = () => {
      if (micActive) {
        try { rec.start(); } catch (e) {}
      }
    };

    recognitionRef.current = rec;

    return () => {
      try { rec.stop(); } catch (e) {}
    };
  }, [activeMeeting, roomId, currentUser, micActive]);

  // Toggle Microphone Speech-to-Text
  const toggleMic = () => {
    const nextState = !micActive;
    setMicActive(nextState);

    if (recognitionRef.current) {
      if (nextState) {
        try { recognitionRef.current.start(); } catch (e) { console.error(e); }
      } else {
        try { recognitionRef.current.stop(); } catch (e) {}
      }
    } else {
      alert("Web Speech API is not supported in this browser. Please use the simulator below!");
      setMicActive(false);
    }
  };

  // 🤖 Interactive Developer Debate Simulator
  const triggerSimulationChunk = useCallback(() => {
    if (!activeMeeting) return;

    const mockSpeakers = [
      { name: 'PM Sarah', id: 'pm-sarah', text: "Let's align on the roadmap. We need to deploy the AI Scribe notes by tomorrow morning." },
      { name: 'Dev Mike', id: 'dev-mike', text: "I already finished the schema migration! Let's double check the socket chunk thresholds for performance." },
      { name: 'DB Bob', id: 'db-bob', text: "The SQLite indexes are created on meetingId and roomId, so queries will easily run under 10ms." },
      { name: 'PM Sarah', id: 'pm-sarah', text: "Excellent work! DB Bob, what about the PDF download layouts?" },
      { name: 'DB Bob', id: 'db-bob', text: "We serve premium CSS print pages, which allows users to save clean layouts as high-res PDFs out-of-the-box." },
      { name: 'Dev Mike', id: 'dev-mike', text: "Perfect. I am triggering the final integration tests now. Everything looks extremely solid!" }
    ];

    // Pick a random chunk
    const randomIndex = Math.floor(Math.random() * mockSpeakers.length);
    const speaker = mockSpeakers[randomIndex];

    socketService.emit('meeting_transcript_chunk', {
      roomId,
      meetingId: activeMeeting.id,
      text: speaker.text,
      speakerName: speaker.name,
      speakerId: speaker.id
    });
  }, [activeMeeting, roomId]);

  useEffect(() => {
    if (simulateDiscussion) {
      // Immediately run one, then repeat every 8 seconds
      triggerSimulationChunk();
      simulationIntervalRef.current = setInterval(triggerSimulationChunk, 8000);
    } else {
      if (simulationIntervalRef.current) {
        clearInterval(simulationIntervalRef.current);
        simulationIntervalRef.current = null;
      }
    }

    return () => {
      if (simulationIntervalRef.current) {
        clearInterval(simulationIntervalRef.current);
      }
    };
  }, [simulateDiscussion, triggerSimulationChunk]);

  // Handle Manual Speech Chunk input send
  const handleSpeakSend = (e) => {
    e.preventDefault();
    if (!speakText.trim() || !activeMeeting) return;

    socketService.emit('meeting_transcript_chunk', {
      roomId,
      meetingId: activeMeeting.id,
      text: speakText.trim(),
      speakerName: currentUser?.username || 'Speaker',
      speakerId: currentUser?.id
    });

    setSpeakText('');
  };

  // Exporters URL streams
  const handleExport = (type) => {
    if (!activeMeeting) return;
    const token = localStorage.getItem('token'); // retrieve API bearer
    const url = `${API.defaults.baseURL}/meetings/${activeMeeting.id}/export/${type}?token=${token}`;
    window.open(url, '_blank');
  };

  if (!isSidebarOpen || callState !== 'CONNECTED') return null;

  return (
    <div className="w-[420px] h-full border-l border-white/5 bg-panelBg/95 backdrop-blur-xl flex flex-col z-30 shrink-0 relative overflow-hidden animate-msg glass-panel">
      {/* Glow decorative headers */}
      <div className="absolute top-0 right-0 w-24 h-24 bg-accentBlue/10 rounded-full blur-2xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-24 h-24 bg-amber-500/5 rounded-full blur-2xl pointer-events-none" />

      {/* Header Info Panel */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/5 relative z-10 bg-slate-900/40">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-accentBlue drop-shadow-neonBlue animate-pulse" />
          <h2 className="font-bold text-white tracking-wide text-sm">AI Meeting Notes</h2>
        </div>
        <button
          onClick={toggleNotesSidebar}
          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary Scrollable Content workspace */}
      <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-6" style={{ contentVisibility: 'auto' }}>
        
        {/* Exporters and shares quickbar */}
        {activeMeeting && notes && (
          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-950/40 border border-white/5">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Export Tools</span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleExport('markdown')}
                title="Download Markdown file"
                className="p-2 text-slate-300 hover:text-white hover:bg-white/5 rounded-lg border border-white/5 transition-all text-xs flex items-center gap-1.5 font-medium shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>MD</span>
              </button>
              <button
                onClick={() => handleExport('pdf')}
                title="Download formatted PDF"
                className="p-2 text-slate-300 hover:text-white hover:bg-white/5 rounded-lg border border-white/5 transition-all text-xs flex items-center gap-1.5 font-medium shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
              <button
                onClick={shareToChat}
                title="Share notes summary card to Chat feed"
                className="p-2 bg-accentBlue/10 hover:bg-accentBlue/20 border border-accentBlue/30 text-accentBlue hover:text-cyan-300 hover:scale-105 rounded-lg transition-all text-xs flex items-center gap-1.5 font-semibold shrink-0"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share Chat</span>
              </button>
            </div>
          </div>
        )}

        {/* Real-time speech transcription console */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-accentBlue uppercase tracking-wider flex items-center gap-1">
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Real-Time Transcript Logs</span>
            </span>
            <button
              onClick={toggleMic}
              className={`text-[10px] font-semibold px-2 py-1 rounded-lg border flex items-center gap-1.5 transition-all ${
                micActive
                  ? 'bg-rose-500/20 border-rose-500/30 text-rose-400 drop-shadow-neonRed animate-pulse'
                  : 'bg-white/5 border-white/5 text-slate-400 hover:text-white'
              }`}
            >
              {micActive ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
              <span>{micActive ? 'Mute SpeechRec' : 'Enable SpeechRec'}</span>
            </button>
          </div>

          <div 
            ref={scrollRef}
            className="h-36 rounded-xl border border-white/5 bg-slate-950/60 p-3 overflow-y-auto flex flex-col gap-2 font-sans scroll-smooth"
          >
            {transcripts.length === 0 ? (
              <div className="h-full flex items-center justify-center text-center p-3 select-none">
                <p className="text-xs text-slate-500 leading-relaxed">
                  Speech transcript chunks will appear here in real-time. Enable speech recognition or activate the simulator below!
                </p>
              </div>
            ) : (
              transcripts.map((t, idx) => (
                <div key={t.id || idx} className="text-xs leading-relaxed animate-msg flex flex-col gap-0.5">
                  <span className="font-bold text-accentBlue/90">{t.speakerName}:</span>
                  <p className="text-slate-300 pl-1.5 border-l border-white/10">{t.text}</p>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Speech capture / simulator playground drawer */}
        <div className="p-4 rounded-2xl bg-slate-950/30 border border-white/5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold text-amber-400 uppercase tracking-widest flex items-center gap-1">
              <Play className="w-3 h-3 animate-pulse" />
              <span>Simulation Playground</span>
            </span>
            
            <button
              onClick={() => setSimulateDiscussion(prev => !prev)}
              className={`text-[9px] font-bold px-2 py-0.5 rounded-full border transition-all ${
                simulateDiscussion
                  ? 'bg-amber-500/20 border-amber-500/30 text-amber-400 drop-shadow-neonGold'
                  : 'bg-white/5 border-white/5 text-slate-400'
              }`}
            >
              {simulateDiscussion ? '🛑 STOP SIMULATOR' : '🤖 AI SIMULATE DEBATE'}
            </button>
          </div>

          <form onSubmit={handleSpeakSend} className="flex gap-2 relative">
            <input
              type="text"
              value={speakText}
              onChange={(e) => setSpeakText(e.target.value)}
              placeholder="Type speech transcript chunk..."
              className="flex-1 bg-black/60 border border-white/5 focus:border-accentBlue rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none transition-all placeholder:text-slate-600"
            />
            <button
              type="submit"
              disabled={!speakText.trim()}
              className="p-2 rounded-xl bg-accentBlue text-white hover:scale-105 transition-all flex items-center justify-center disabled:opacity-40 disabled:scale-100"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>

        {/* Live meeting notes markdown viewer */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-primaryGreen uppercase tracking-wider flex items-center gap-1">
              <Globe className="w-3.5 h-3.5" />
              <span>Live Meeting Notes Draft</span>
            </span>
            <button
              disabled={isGenerating || transcripts.length === 0}
              onClick={triggerGenerateNotes}
              className="p-1.5 text-xs text-slate-300 hover:text-white hover:bg-white/5 rounded-lg border border-white/5 transition-all flex items-center gap-1 font-semibold disabled:opacity-40 disabled:cursor-not-allowed select-none"
            >
              {isGenerating ? (
                <Loader2 className="w-3 h-3 animate-spin text-accentBlue" />
              ) : (
                <Sparkles className="w-3 h-3 text-amber-400 animate-pulse" />
              )}
              <span>{isGenerating ? 'AI Writing...' : 'AI Compile Notes'}</span>
            </button>
          </div>

          <div className="p-4 rounded-2xl bg-slate-950/40 border border-white/5 flex flex-col gap-4 max-h-[380px] overflow-y-auto">
            {!notes ? (
              <div className="text-center p-8 select-none">
                <Loader2 className="w-8 h-8 animate-spin text-accentBlue/60 mx-auto mb-3" />
                <p className="text-xs text-slate-500 leading-relaxed">
                  Waiting for speaker transcripts... Notes will compile and update in real-time as speech is captured!
                </p>
              </div>
            ) : (
              <div className="meeting-notes-markdown text-xs text-slate-300 leading-relaxed font-sans flex flex-col gap-3">
                {/* Executive Summary */}
                {notes.includes('# Executive Summary') && (
                  <div className="flex flex-col gap-1">
                    <span className="font-bold text-white text-xs uppercase tracking-wider border-b border-white/5 pb-0.5">Executive Summary</span>
                    <p className="text-slate-400 italic">
                      {notes.match(/# Executive Summary\s+([\s\S]*?)(?=\n#|$)/)?.[1]?.trim() || 'None.'}
                    </p>
                  </div>
                )}

                {/* Key Discussion Points */}
                {notes.includes('# Key Discussion Points') && (
                  <div className="flex flex-col gap-1 mt-2">
                    <span className="font-bold text-white text-xs uppercase tracking-wider border-b border-white/5 pb-0.5">Key Discussion Points</span>
                    <div className="text-slate-300 pl-1">
                      {notes.match(/# Key Discussion Points\s+([\s\S]*?)(?=\n#|$)/)?.[1]?.trim()?.split('\n').map((pt, i) => (
                        <p key={i} className="mb-1">{pt}</p>
                      )) || 'None.'}
                    </div>
                  </div>
                )}

                {/* Decisions */}
                {notes.includes('# Decisions') && (
                  <div className="flex flex-col gap-1 mt-2">
                    <span className="font-bold text-white text-xs uppercase tracking-wider border-b border-white/5 pb-0.5">Decisions</span>
                    <div className="text-slate-300 pl-1">
                      {notes.match(/# Decisions\s+([\s\S]*?)(?=\n#|$)/)?.[1]?.trim()?.split('\n').map((pt, i) => (
                        <p key={i} className="mb-1">{pt}</p>
                      )) || 'None.'}
                    </div>
                  </div>
                )}

                {/* Action Items Interactive Checklist */}
                {actionItems.length > 0 && (
                  <div className="flex flex-col gap-1 mt-2">
                    <span className="font-bold text-white text-xs uppercase tracking-wider border-b border-white/5 pb-0.5">Action Items</span>
                    <div className="flex flex-col gap-1.5 pl-1 mt-1">
                      {actionItems.map((item, idx) => (
                        <label key={idx} className="flex items-start gap-2 cursor-pointer group select-none">
                          <input 
                            type="checkbox" 
                            checked={item.completed} 
                            readOnly
                            className="mt-0.5 accent-accentBlue rounded border-white/10 bg-slate-900 w-3.5 h-3.5 cursor-pointer shrink-0" 
                          />
                          <span className={`text-[11px] leading-tight ${
                            item.completed ? 'line-through text-slate-500' : 'text-slate-300 group-hover:text-white transition-colors'
                          }`}>
                            {item.text}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {/* Deadlines */}
                {notes.includes('# Deadlines') && (
                  <div className="flex flex-col gap-1 mt-2">
                    <span className="font-bold text-white text-xs uppercase tracking-wider border-b border-white/5 pb-0.5">Deadlines</span>
                    <div className="text-slate-400 pl-1">
                      {notes.match(/# Deadlines\s+([\s\S]*?)(?=\n#|$)/)?.[1]?.trim()?.split('\n').map((pt, i) => (
                        <p key={i} className="mb-1">{pt}</p>
                      )) || 'None.'}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};

export default MeetingNotesSidebar;
