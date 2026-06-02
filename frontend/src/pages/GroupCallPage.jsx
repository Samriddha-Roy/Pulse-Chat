import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useVoiceRoomStore } from '../store/useVoiceRoomStore';
import { useAuthStore } from '../store/useAuthStore';
import { Mic, MicOff, Headphones, PhoneOff, Users, ArrowLeft, Volume2, Sparkles } from 'lucide-react';
import Avatar from '../components/common/Avatar';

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

export default function GroupCallPage() {
  const navigate = useNavigate();
  const currentUser = useAuthStore((state) => state.user);
  const {
    activeRoomId,
    rooms,
    participants,
    remoteStreams,
    isMuted,
    isDeafened,
    toggleMute,
    toggleDeafen,
    leaveVoiceRoom,
    initStore,
    fetchRooms
  } = useVoiceRoomStore();

  const room = rooms.find((r) => r.id === activeRoomId);
  const roomName = room?.name || "Active Group Call";
  const roomDescription = room?.description || "Securely connected to high-fidelity audio mesh";

  // Fetch rooms list on mount to resolve call names
  useEffect(() => {
    fetchRooms();
  }, [fetchRooms]);

  useEffect(() => {
    if (currentUser?.id) {
      initStore(currentUser.id);
    }
  }, [currentUser?.id, initStore]);

  // If there's no active room, redirect home
  useEffect(() => {
    if (!activeRoomId) {
      navigate('/');
    }
  }, [activeRoomId, navigate]);

  if (!activeRoomId) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-darkBg text-white/50">
        <div className="flex flex-col items-center gap-3">
          <PhoneOff className="w-12 h-12 text-slate-500 animate-pulse" />
          <p className="text-sm">Connecting or redirecting to chat dashboard...</p>
        </div>
      </div>
    );
  }

  const participantList = Object.values(participants);
  const speakingCount = participantList.filter((p) => p.isSpeaking).length;

  const handleEndCall = () => {
    leaveVoiceRoom();
    navigate('/');
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-darkBg chat-grid-bg relative select-none overflow-hidden">
      {/* Hidden WebRTC Audio Players */}
      <AudioRenderer remoteStreams={remoteStreams} />

      {/* Decorative Glow Elements */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-accentBlue/10 rounded-full blur-[128px] pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-primaryGreen/5 rounded-full blur-[128px] pointer-events-none" />

      {/* Top Header */}
      <header className="h-[72px] px-6 shrink-0 flex items-center justify-between border-b border-white/5 bg-panelBg/20 backdrop-blur-md z-10">
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate('/')}
            title="Minimize & Back to Chats"
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/5 transition-all text-xs font-semibold uppercase tracking-wider"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Feed</span>
          </button>

          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold text-white/95 leading-tight truncate">{roomName}</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-accentBlue/10 border border-accentBlue/25 text-accentBlue font-bold tracking-widest uppercase">
                Group Call
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5 truncate max-w-md">
              {roomDescription}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {speakingCount > 0 && (
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-green-500/10 border border-green-500/20 text-green-400 animate-pulse text-xs font-semibold">
              <Volume2 className="w-3.5 h-3.5" />
              <span>{speakingCount} Speaking</span>
            </div>
          )}

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-slate-300 text-xs font-medium">
            <Users className="w-4 h-4 text-slate-400" />
            <span>
              {participantList.length} Connected
            </span>
          </div>
        </div>
      </header>

      {/* Main Grid Content */}
      <main className="flex-1 overflow-y-auto p-6 md:p-8 flex items-center justify-center">
        {participantList.length === 0 ? (
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="w-16 h-16 rounded-full bg-slate-900 border border-white/10 flex items-center justify-center animate-spin">
              <Sparkles className="w-6 h-6 text-accentBlue" />
            </div>
            <p className="text-slate-400 text-sm">Waiting for other participants to join call...</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6 max-w-7xl w-full">
            {participantList.map((p) => {
              const isMe = p.userId === currentUser?.id;
              return (
                <div
                  key={p.userId}
                  className={`flex flex-col items-center justify-center p-6 rounded-2xl transition-all duration-300 relative border ${
                    p.isSpeaking
                      ? 'bg-green-500/5 border-green-500/30 shadow-[0_0_20px_rgba(34,197,94,0.1)] scale-[1.02]'
                      : 'bg-panelBg/20 border-white/5 hover:border-white/10 hover:bg-panelBg/30'
                  }`}
                >
                  {/* Glowing Speak Circle & Avatar */}
                  <div className="relative">
                    <div
                      className={`rounded-full p-1 transition-all duration-300 ${
                        p.isSpeaking
                          ? 'ring-4 ring-green-500/60 shadow-[0_0_20px_rgba(34,197,94,0.8)] online-pulse'
                          : 'ring-2 ring-white/5'
                      }`}
                    >
                      <Avatar
                        src={p.user.avatarUrl}
                        name={p.user.username}
                        size="lg"
                      />
                    </div>

                    {/* Mute/Deafen indicators stacked overlay */}
                    {(p.isMuted || p.isDeafened) && (
                      <div className="absolute -bottom-1 -right-1 flex gap-1 bg-slate-950/80 border border-white/10 px-1.5 py-1 rounded-full backdrop-blur-sm shadow-md">
                        {p.isMuted && <MicOff className="w-3.5 h-3.5 text-red-500" />}
                        {p.isDeafened && <Headphones className="w-3.5 h-3.5 text-red-500 line-through opacity-70" />}
                      </div>
                    )}
                  </div>

                  {/* Info Labels */}
                  <div className="mt-4 text-center min-w-0 w-full">
                    <span className="font-semibold text-white/90 text-sm block truncate">
                      {p.user.username} {isMe && <span className="text-[10px] text-slate-400 font-normal">(You)</span>}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider mt-1 block ${
                        p.isSpeaking ? 'text-green-400' : 'text-slate-400'
                      }`}
                    >
                      {p.isSpeaking ? 'Speaking' : p.isMuted ? 'Muted' : 'Connected'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Floating Call Controls Tray */}
      <footer className="h-28 shrink-0 flex items-center justify-center p-6 z-10">
        <div className="flex items-center gap-4 bg-slate-950/80 backdrop-blur-xl border border-white/10 px-6 py-4 rounded-3xl shadow-2xl">
          {/* Mute button */}
          <button
            onClick={toggleMute}
            className={`p-4 rounded-full transition-all border shadow-glass hover:scale-105 duration-200 ${
              isMuted
                ? 'bg-red-500/20 text-red-400 border-red-500/30 hover:bg-red-500/30'
                : 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
            }`}
            title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {isMuted ? <MicOff className="w-6 h-6 animate-pulse" /> : <Mic className="w-6 h-6" />}
          </button>

          {/* Deafen button */}
          <button
            onClick={toggleDeafen}
            className={`p-4 rounded-full transition-all border shadow-glass hover:scale-105 duration-200 ${
              isDeafened
                ? 'bg-red-500/20 text-red-400 border-red-500/30 hover:bg-red-500/30'
                : 'bg-white/5 border-white/10 hover:bg-white/10 text-slate-200'
            }`}
            title={isDeafened ? 'Undeafen audio' : 'Deafen audio'}
          >
            {isDeafened ? (
              <Headphones className="w-6 h-6 line-through opacity-70 animate-pulse" />
            ) : (
              <Headphones className="w-6 h-6" />
            )}
          </button>

          <div className="w-px h-8 bg-white/10 mx-2" />

          {/* Red End Call button */}
          <button
            onClick={handleEndCall}
            className="p-4 rounded-full bg-red-600 hover:bg-red-700 text-white shadow-lg shadow-red-600/30 border border-red-500/40 transition-all hover:scale-105 duration-200"
            title="End group call"
          >
            <PhoneOff className="w-6 h-6" />
          </button>
        </div>
      </footer>
    </div>
  );
}
