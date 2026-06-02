import React from 'react';
import { MicOff, Headphones } from 'lucide-react';
import SpeakingIndicator from './SpeakingIndicator';

export default function ParticipantGrid({ participants }) {
  const participantList = Object.values(participants);

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6 p-6 overflow-y-auto w-full h-full">
      {participantList.map(p => (
        <div key={p.userId} className="flex flex-col items-center justify-center p-4 bg-background-light rounded-xl border border-border shadow-sm">
          <SpeakingIndicator isSpeaking={p.isSpeaking}>
            <div className="relative">
              <img 
                src={p.user.avatarUrl || `https://api.dicebear.com/7.x/avataaars/svg?seed=${p.user.username}`}
                alt={p.user.username}
                className="w-24 h-24 rounded-full object-cover bg-background"
              />
              {(p.isMuted || p.isDeafened) && (
                <div className="absolute -bottom-2 -right-2 bg-background-light p-1.5 rounded-full border border-border flex space-x-1">
                  {p.isMuted && <MicOff className="w-4 h-4 text-red-500" />}
                  {p.isDeafened && <Headphones className="w-4 h-4 text-red-500" />}
                </div>
              )}
            </div>
          </SpeakingIndicator>
          <div className="mt-4 text-center">
            <span className="font-semibold text-text-primary block">{p.user.username}</span>
            <span className="text-xs text-text-secondary capitalize">{p.role}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
