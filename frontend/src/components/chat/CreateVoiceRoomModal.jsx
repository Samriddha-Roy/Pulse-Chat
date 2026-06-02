import React, { useState } from 'react';
import Modal from '../common/Modal.jsx';
import { useVoiceRoomStore } from '../../store/useVoiceRoomStore';

export default function CreateVoiceRoomModal({ isOpen, onClose }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('🎙️');
  const [maxParticipants, setMaxParticipants] = useState(50);
  const { createVoiceRoom } = useVoiceRoomStore();
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    
    setIsLoading(true);
    try {
      await createVoiceRoom({ name, description, icon, maxParticipants });
      onClose();
      setName('');
      setDescription('');
      setIcon('🎙️');
    } catch (error) {
      console.error('Failed to create voice room', error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Create Voice Room">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Room Name</label>
          <input
            type="text"
            placeholder="E.g., General Audio, Gaming Lounge"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-4 py-2 text-sm rounded-xl glass-input outline-none text-slate-200"
            required
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Description (Optional)</label>
          <input
            type="text"
            placeholder="What's this room about?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-4 py-2 text-sm rounded-xl glass-input outline-none text-slate-200"
          />
        </div>

        <div className="flex gap-4">
          <div className="flex flex-col gap-1.5 w-1/3">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Icon Emoji</label>
            <input
              type="text"
              value={icon}
              onChange={(e) => setIcon(e.target.value)}
              className="w-full px-4 py-2 text-sm rounded-xl glass-input outline-none text-slate-200 text-center"
              maxLength={2}
            />
          </div>
          
          <div className="flex flex-col gap-1.5 w-2/3">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Max Participants</label>
            <input
              type="number"
              value={maxParticipants}
              onChange={(e) => setMaxParticipants(Number(e.target.value))}
              min="2"
              max="99"
              className="w-full px-4 py-2 text-sm rounded-xl glass-input outline-none text-slate-200"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isLoading || !name.trim()}
          className="w-full mt-4 py-2.5 text-sm font-semibold rounded-xl bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed border border-white/10 transition-all text-white"
        >
          {isLoading ? 'Creating...' : 'Create Room'}
        </button>
      </form>
    </Modal>
  );
}
