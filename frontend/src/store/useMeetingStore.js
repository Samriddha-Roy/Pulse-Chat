import { create } from 'zustand';
import API from '../services/api.js';
import socketService from '../services/socket.js';
import { useToastStore } from './useToastStore.js';

export const useMeetingStore = create((set, get) => ({
  activeMeeting: null,
  transcripts: [],
  notes: '',
  actionItems: [],
  isSidebarOpen: false,
  isGenerating: false,
  roomId: null,

  // Load meeting details or auto-create it, and bind sockets
  fetchActiveMeeting: async (roomId) => {
    if (!roomId) return;
    set({ roomId });

    try {
      const response = await API.get(`/meetings/active/${roomId}`);
      const meeting = response.data;
      
      set({ 
        activeMeeting: meeting,
        notes: meeting.notes?.[0]?.content || '',
        actionItems: meeting.notes?.[0]?.actionItems ? JSON.parse(meeting.notes[0].actionItems) : []
      });

      // Fetch existing transcripts for this meeting
      const transRes = await API.get(`/meetings/${meeting.id}/notes`);
      // If we want transcripts, let's fetch them
      // We will also load transcripts from database
      const notesRes = await API.get(`/meetings/${meeting.id}/notes`);
      if (notesRes.data) {
        set({ 
          notes: notesRes.data.content,
          actionItems: notesRes.data.actionItems ? JSON.parse(notesRes.data.actionItems) : []
        });
      }

      // Bind socket events for real-time sync
      const socket = socketService.socket || socketService;
      if (socket) {
        socket.off('meeting_transcript_updated');
        socket.off('meeting_notes_updated');

        socket.on('meeting_transcript_updated', (transcript) => {
          if (get().activeMeeting?.id === transcript.meetingId) {
            set((state) => ({
              transcripts: [...state.transcripts, transcript]
            }));
          }
        });

        socket.on('meeting_notes_updated', (notes) => {
          if (get().activeMeeting?.id === notes.meetingId) {
            set({
              notes: notes.content,
              actionItems: notes.actionItems ? JSON.parse(notes.actionItems) : []
            });
            useToastStore.getState().addToast('⚡ AI Meeting Notes updated in real-time!', 'success');
          }
        });
      }

    } catch (err) {
      console.error('Failed to load active meeting context:', err.message);
    }
  },

  // Toggle notes sidebar visibility
  toggleNotesSidebar: () => {
    set((state) => ({ isSidebarOpen: !state.isSidebarOpen }));
  },

  // Set notes sidebar visibility directly
  setSidebarOpen: (isOpen) => {
    set({ isSidebarOpen: isOpen });
  },

  // Append transcript chunk locally (e.g. for self speech transcription)
  addTranscriptChunk: (chunk) => {
    if (get().activeMeeting?.id === chunk.meetingId) {
      set((state) => ({
        transcripts: [...state.transcripts, chunk]
      }));
    }
  },

  // Manually trigger notes compile using AI completions
  triggerGenerateNotes: async () => {
    const { activeMeeting } = get();
    if (!activeMeeting) return;

    set({ isGenerating: true });
    try {
      const response = await API.post(`/meetings/${activeMeeting.id}/notes/generate`);
      const notes = response.data;
      set({
        notes: notes.content,
        actionItems: notes.actionItems ? JSON.parse(notes.actionItems) : [],
        isGenerating: false
      });
      useToastStore.getState().addToast('📝 AI Meeting Notes compiled successfully!', 'success');
    } catch (err) {
      console.error('Failed to generate notes:', err.message);
      set({ isGenerating: false });
      useToastStore.getState().addToast(err.response?.data?.message || 'Failed to generate meeting notes', 'error');
    }
  },

  // Share notes card summary directly into current room chat thread
  shareToChat: async () => {
    const { activeMeeting } = get();
    if (!activeMeeting) return;

    try {
      await API.post(`/meetings/${activeMeeting.id}/share`);
      useToastStore.getState().addToast('✅ Meeting Summary shared to chat feed!', 'success');
    } catch (err) {
      console.error('Failed to share notes:', err.message);
      useToastStore.getState().addToast('Failed to share notes to chat', 'error');
    }
  },

  // Reset Zustand state on call session tear downs
  resetStore: () => {
    const socket = socketService.socket || socketService;
    if (socket) {
      socket.off('meeting_transcript_updated');
      socket.off('meeting_notes_updated');
    }
    set({
      activeMeeting: null,
      transcripts: [],
      notes: '',
      actionItems: [],
      isSidebarOpen: false,
      isGenerating: false,
      roomId: null
    });
  }
}));
