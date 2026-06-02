import React from 'react';
import { useVoiceRoomStore } from '../../store/useVoiceRoomStore';
import ParticipantGrid from './ParticipantGrid';
import LeaveVoiceButton from './LeaveVoiceButton';
import { Mic, MicOff, Headphones, Users, ChevronLeft } from 'lucide-react';

const SingleAudioRenderer = ({ stream }) => {
  const audioRef = React.useRef(null);

  React.useEffect(() => {
    if (audioRef.current && stream) {
      audioRef.current.srcObject = stream;
      audioRef.current.play().catch(err => {
        console.warn('⚡ VoiceRoom: Audio autoplay blocked or failed:', err);
      });
    }
  }, [stream]);

  return (
    <audio
      ref={audioRef}
      autoPlay
      playsInline
      style={{ display: 'none' }}
    />
  );
};

const AudioRenderer = ({ remoteStreams }) => {
  return (
    <>
      {Object.entries(remoteStreams).map(([userId, stream]) => (
        <SingleAudioRenderer key={userId} stream={stream} />
      ))}
    </>
  );
};

export default function VoiceRoomPanel() {
  const { activeRoomId, rooms, participants, remoteStreams, isMuted, isDeafened, toggleMute, toggleDeafen, leaveVoiceRoom } = useVoiceRoomStore();

  const room = rooms.find(r => r.id === activeRoomId);

  if (!activeRoomId || !room) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-darkBg text-white/50 h-full w-full">
        <Headphones className="w-20 h-20 mb-4 opacity-30 text-accentBlue" />
        <h2 className="text-xl font-bold tracking-wide">Select a Voice Room</h2>
        <p className="text-sm mt-1">Join a room to start talking.</p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full w-full bg-darkBg relative overflow-hidden">
      {/* Hidden Audio Elements */}
      <AudioRenderer remoteStreams={remoteStreams} />

      {/* Header */}
      <div className="h-[72px] shrink-0 border-b border-white/5 flex items-center px-6 justify-between bg-panelBg/30 backdrop-blur z-10 w-full pl-16 md:pl-6">
        <div className="flex items-center space-x-3">
          <span className="text-2xl">{room.icon || '🎙️'}</span>
          <div className="flex flex-col">
            <h2 className="font-bold text-lg text-white/90 leading-tight">{room.name}</h2>
            {room.description && <p className="text-xs text-slate-400">{room.description}</p>}
          </div>
        </div>
        <div className="flex items-center space-x-2 text-slate-400 bg-white/5 px-3 py-1 rounded-full border border-white/10">
          <Users className="w-4 h-4" />
          <span className="text-sm font-medium">{Object.keys(participants).length} / {room.maxParticipants}</span>
        </div>
      </div>

      {/* Grid Area */}
      <div className="flex-1 relative w-full h-full overflow-hidden">
        <ParticipantGrid participants={participants} />
      </div>

      {/* Control Tray */}
      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex items-center space-x-4 bg-slate-900/80 backdrop-blur-md border border-white/10 p-3 rounded-2xl shadow-xl z-20">
        <button 
          onClick={toggleMute}
          className={`p-3.5 rounded-full transition-colors shadow-glass ${isMuted ? 'bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30' : 'bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200'}`}
          title={isMuted ? "Unmute" : "Mute"}
        >
          {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>
        
        <button 
          onClick={toggleDeafen}
          className={`p-3.5 rounded-full transition-colors shadow-glass ${isDeafened ? 'bg-red-500/20 text-red-400 border border-red-500/30 hover:bg-red-500/30' : 'bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200'}`}
          title={isDeafened ? "Undeafen" : "Deafen"}
        >
          {isDeafened ? <Headphones className="w-5 h-5 line-through opacity-70" /> : <Headphones className="w-5 h-5" />}
        </button>

        <div className="w-px h-8 bg-white/10 mx-2"></div>

        <LeaveVoiceButton />
      </div>
    </div>
  );
}
