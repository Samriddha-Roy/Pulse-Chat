import { create } from 'zustand';
import API from '../services/api.js';

export const useSummaryStore = create((set, get) => ({
  summaries: [],
  isSummaryModalOpen: false,
  isJobLoading: false,
  currentJobId: null,
  currentJobStatus: 'PENDING',
  currentSummary: null,
  jobError: null,

  // Open/Close Summary Modal
  toggleSummaryModal: (isOpen) => {
    const nextState = isOpen !== undefined ? isOpen : !get().isSummaryModalOpen;
    set({ isSummaryModalOpen: nextState });
    if (!nextState) {
      // Clear current execution states on close
      set({
        currentJobId: null,
        currentSummary: null,
        jobError: null,
        isJobLoading: false
      });
    }
  },

  // Retrieve cached summaries list for active sidebar view
  fetchLatestSummaries: async (conversationId) => {
    if (!conversationId) return;
    try {
      const response = await API.get(`/ai/summary/latest/${conversationId}`);
      set({ summaries: response.data });
    } catch (err) {
      console.error('Error fetching summaries list:', err.message);
    }
  },

  // Request a summary: triggers cache lookup or enqueues a background job
  requestSummary: async (conversationId, range) => {
    set({
      isJobLoading: true,
      jobError: null,
      currentSummary: null,
      currentJobId: null,
      currentJobStatus: 'PENDING',
      isSummaryModalOpen: true // Open modal immediately
    });

    try {
      const response = await API.post('/ai/summary', { conversationId, range });
      
      set({ isJobLoading: false });

      if (response.status === 200 && response.data.cached) {
        // Cache Hit!
        set({
          currentSummary: response.data.summary,
          currentJobId: null,
          currentJobStatus: 'COMPLETED'
        });
        get().fetchLatestSummaries(conversationId);
      } else if (response.status === 202) {
        // Cache Miss / Job created or currently in progress
        const job = response.data.job;
        
        if (job.status === 'COMPLETED' && job.resultId) {
          // If already completed in another call
          set({
            currentSummary: response.data.result,
            currentJobStatus: 'COMPLETED'
          });
          get().fetchLatestSummaries(conversationId);
        } else {
          set({
            currentJobId: job.id,
            currentJobStatus: job.status
          });
          // Start background status polling
          get().startPolling(job.id, conversationId);
        }
      }
    } catch (err) {
      console.error('Request summary failed:', err.message);
      set({
        jobError: err.response?.data?.message || 'Failed to initialize AI summary.',
        isJobLoading: false
      });
    }
  },

  // Polling loop fallback (guarantees completion signals even if WebSocket disconnects)
  startPolling: (jobId, conversationId) => {
    const pollInterval = setInterval(async () => {
      // If modal closed or job changed, clear loop
      if (get().currentJobId !== jobId || !get().isSummaryModalOpen) {
        clearInterval(pollInterval);
        return;
      }

      try {
        const response = await API.get(`/ai/summary/job/${jobId}`);
        const job = response.data;

        set({ currentJobStatus: job.status });

        if (job.status === 'COMPLETED') {
          clearInterval(pollInterval);
          set({
            currentSummary: job.result,
            currentJobId: null
          });
          get().fetchLatestSummaries(conversationId);
        } else if (job.status === 'FAILED') {
          clearInterval(pollInterval);
          set({
            jobError: job.error || 'AI summary worker encountered a critical error.',
            currentJobId: null
          });
        }
      } catch (err) {
        console.error('Job polling tick failure:', err.message);
        clearInterval(pollInterval);
        set({
          jobError: 'Lost connection to task worker.',
          currentJobId: null
        });
      }
    }, 1500); // Poll status every 1.5s
  },

  // WebSocket real-time override triggers
  handleSocketSummaryComplete: (payload) => {
    const { jobId, summaryId, conversationId } = payload;
    // Only intercept if we are actively waiting for this job
    if (get().currentJobId === jobId) {
      set({ isJobLoading: true }); // Brief loading to fetch result
      API.get(`/ai/summary/job/${jobId}`)
        .then((res) => {
          set({
            currentSummary: res.data.result,
            currentJobId: null,
            currentJobStatus: 'COMPLETED',
            isJobLoading: false
          });
          get().fetchLatestSummaries(conversationId);
        })
        .catch(() => {
          set({ isJobLoading: false });
        });
    }
  },

  handleSocketSummaryFailed: (payload) => {
    const { jobId, error } = payload;
    if (get().currentJobId === jobId) {
      set({
        jobError: error || 'Background summary generation failed.',
        currentJobId: null,
        currentJobStatus: 'FAILED'
      });
    }
  }
}));
