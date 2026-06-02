import { create } from 'zustand';

export const useMediaStore = create((set, get) => ({
  localStream: null,
  remoteStream: null,
  screenStream: null,
  audioDevices: [],
  videoDevices: [],
  selectedAudioDevice: '',
  selectedVideoDevice: '',
  isSwitchingCamera: false,
  currentCameraIndex: 0,

  // Enumerate input hardware (mics, cameras)
  enumerateDevices: async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const audioInput = devices.filter(d => d.kind === 'audioinput');
      const videoInput = devices.filter(d => d.kind === 'videoinput');

      set({
        audioDevices: audioInput,
        videoDevices: videoInput,
        selectedAudioDevice: get().selectedAudioDevice || audioInput[0]?.deviceId || '',
        selectedVideoDevice: get().selectedVideoDevice || videoInput[0]?.deviceId || '',
      });
    } catch (err) {
      console.error('Failed to enumerate media hardware devices:', err);
    }
  },

  // Get local media stream (Audio and Video) based on call type and chosen hardware
  getLocalStream: async (type) => {
    const { selectedAudioDevice, selectedVideoDevice, localStream } = get();

    // If local stream is already active, return it
    if (localStream) return localStream;

    // Build constraints dynamically
    const audioConstraint = selectedAudioDevice
      ? { deviceId: { exact: selectedAudioDevice }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      : { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
    const videoConstraint = type === 'VIDEO'
      ? (selectedVideoDevice ? { deviceId: { exact: selectedVideoDevice } } : { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } })
      : false;

    const constraints = { audio: audioConstraint, video: videoConstraint };

    try {
      console.log('⚡ MediaStore: Getting media stream with constraints:', constraints);
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      set({ localStream: stream });
      // Re-enumerate to get labeled devices now that permissions are granted
      await get().enumerateDevices();
      return stream;
    } catch (err) {
      console.warn('⚡ MediaStore: Primary getUserMedia failed, attempting fallback...', err.message);

      // Fallback 1: If VIDEO failed, try AUDIO only
      if (type === 'VIDEO') {
        try {
          console.log('⚡ MediaStore: Trying audio-only fallback...');
          const audioOnlyStream = await navigator.mediaDevices.getUserMedia({
            audio: audioConstraint,
            video: false
          });
          set({ localStream: audioOnlyStream });
          return audioOnlyStream;
        } catch (e2) {
          console.warn('⚡ MediaStore: Audio fallback failed too.', e2.message);
        }
      }

      // Fallback 2: Generate a dummy silent audio/blank video stream so call doesn't crash
      try {
        console.log('⚡ MediaStore: Creating dummy stream as ultimate fallback');

        // 2a. Synthetic Video Track (Canvas display showing placeholder)
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#0f172a'; // slate-900
        ctx.fillRect(0, 0, 640, 480);
        ctx.fillStyle = '#64748b'; // slate-500
        ctx.font = 'bold 22px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Camera Unavailable', 320, 225);
        ctx.font = '16px Inter, sans-serif';
        ctx.fillStyle = '#475569';
        ctx.fillText('Permissions denied or hardware missing', 320, 260);

        const canvasStream = canvas.captureStream(10); // 10 FPS placeholder
        const videoTrack = canvasStream.getVideoTracks()[0];

        // 2b. Synthetic Audio Track (Silence using Web Audio API)
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const audioCtx = new AudioCtx();
        const dst = audioCtx.createMediaStreamDestination();
        const gainNode = audioCtx.createGain();
        gainNode.gain.setValueAtTime(0, audioCtx.currentTime); // 100% silent
        gainNode.connect(dst);
        const audioTrack = dst.stream.getAudioTracks()[0];

        const dummyStream = new MediaStream([videoTrack, audioTrack]);
        set({ localStream: dummyStream });
        return dummyStream;
      } catch (fallbackErr) {
        console.error('⚡ MediaStore: Ultimate dummy fallback failed:', fallbackErr);
        throw err; // throw original if even dummy fails
      }
    }
  },

  // ─── Switch Camera — cycle to next available camera mid-call ───────────────
  // `pc` = RTCPeerConnection instance from useCallStore
  switchCamera: async (pc) => {
    const { videoDevices, currentCameraIndex, localStream, isSwitchingCamera } = get();

    if (isSwitchingCamera) return; // Guard against double-tap
    if (!videoDevices || videoDevices.length < 2) {
      console.warn('⚡ MediaStore: Only one camera available, cannot switch.');
      return;
    }

    set({ isSwitchingCamera: true });
    try {
      const nextIndex = (currentCameraIndex + 1) % videoDevices.length;
      const nextDevice = videoDevices[nextIndex];

      console.log(`⚡ MediaStore: Switching to camera ${nextIndex}: ${nextDevice.label || nextDevice.deviceId}`);

      // Acquire new camera stream
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: nextDevice.deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });

      const newVideoTrack = newStream.getVideoTracks()[0];
      if (!newVideoTrack) throw new Error('No video track from new camera');

      // Stop the old video track
      if (localStream) {
        localStream.getVideoTracks().forEach(t => {
          t.stop();
          localStream.removeTrack(t);
        });
        localStream.addTrack(newVideoTrack);
      }

      // Replace the sender track on the live RTCPeerConnection so the peer sees the new camera
      if (pc) {
        const senders = pc.getSenders();
        const videoSender = senders.find(s => s.track && s.track.kind === 'video');
        if (videoSender) {
          await videoSender.replaceTrack(newVideoTrack);
          console.log('⚡ MediaStore: Replaced RTC sender video track for camera switch');
        }
      }

      set({
        currentCameraIndex: nextIndex,
        selectedVideoDevice: nextDevice.deviceId,
        localStream: localStream, // trigger re-render
      });

      // Handle browser stopping the track externally (user revokes camera)
      newVideoTrack.onended = () => {
        console.warn('⚡ MediaStore: Camera track ended externally');
        set({ isSwitchingCamera: false });
      };
    } catch (err) {
      console.error('⚡ MediaStore: Camera switch failed:', err.message);
    } finally {
      set({ isSwitchingCamera: false });
    }
  },

  // Stop all active tracks inside a stream to release hardware access lights
  stopLocalStream: () => {
    const { localStream, screenStream } = get();
    if (localStream) {
      localStream.getTracks().forEach(track => {
        track.stop();
        console.log(`⚡ MediaStore: Stopped track: ${track.kind}`);
      });
    }
    if (screenStream) {
      screenStream.getTracks().forEach(track => {
        track.stop();
        console.log(`⚡ MediaStore: Stopped screen track: ${track.kind}`);
      });
    }
    set({ localStream: null, screenStream: null, remoteStream: null, isSwitchingCamera: false, currentCameraIndex: 0 });
  },

  // Toggle local track states programmatically
  toggleMic: (enabled) => {
    const { localStream } = get();
    if (localStream) {
      localStream.getAudioTracks().forEach(track => { track.enabled = enabled; });
    }
  },

  toggleCamera: (enabled) => {
    const { localStream } = get();
    if (localStream) {
      localStream.getVideoTracks().forEach(track => { track.enabled = enabled; });
    }
  },

  // Switch mic input hardware mid-call
  changeAudioDevice: async (deviceId, type) => {
    set({ selectedAudioDevice: deviceId });
    const { localStream } = get();
    if (localStream) {
      localStream.getAudioTracks().forEach(track => track.stop());
      const newAudioConstraint = { deviceId: { exact: deviceId } };
      const newVideoConstraint = type === 'VIDEO'
        ? (get().selectedVideoDevice ? { deviceId: { exact: get().selectedVideoDevice } } : true)
        : false;

      try {
        const newStream = await navigator.mediaDevices.getUserMedia({
          audio: newAudioConstraint,
          video: newVideoConstraint
        });
        const currentTracks = localStream.getTracks();
        currentTracks.forEach(t => localStream.removeTrack(t));
        newStream.getTracks().forEach(t => localStream.addTrack(t));
        set({ localStream });
        return localStream;
      } catch (err) {
        console.error('Failed to change audio device:', err);
      }
    }
  },

  // Switch camera input hardware mid-call (from settings panel) — also replaces RTC sender
  changeVideoDevice: async (deviceId, type, pc) => {
    set({ selectedVideoDevice: deviceId });
    const { localStream } = get();
    if (localStream && type === 'VIDEO') {
      localStream.getVideoTracks().forEach(track => track.stop());

      const newAudioConstraint = get().selectedAudioDevice ? { deviceId: { exact: get().selectedAudioDevice } } : true;
      const newVideoConstraint = { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } };

      try {
        const newStream = await navigator.mediaDevices.getUserMedia({
          audio: newAudioConstraint,
          video: newVideoConstraint
        });

        const newVideoTrack = newStream.getVideoTracks()[0];

        // Replace tracks inside active local stream
        const currentTracks = localStream.getTracks();
        currentTracks.forEach(t => localStream.removeTrack(t));
        newStream.getTracks().forEach(t => localStream.addTrack(t));

        // CRITICAL: also replace the RTC sender so the peer sees the new camera
        if (pc && newVideoTrack) {
          const senders = pc.getSenders();
          const videoSender = senders.find(s => s.track && s.track.kind === 'video');
          if (videoSender) {
            await videoSender.replaceTrack(newVideoTrack);
            console.log('⚡ MediaStore: Replaced RTC sender after changeVideoDevice');
          }
        }

        set({ localStream });
        return localStream;
      } catch (err) {
        console.error('Failed to change video device:', err);
      }
    }
  },

  // Set remote stream from WebRTC
  setRemoteStream: (stream) => {
    set({ remoteStream: stream });
  },

  // Toggle Screen Sharing
  startScreenShare: async () => {
    try {
      console.log('⚡ MediaStore: Acquiring screen capture feed...');
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { cursor: 'always', width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false
      });
      set({ screenStream: stream });
      return stream;
    } catch (err) {
      console.error('⚡ MediaStore: Screen sharing aborted:', err);
      throw err;
    }
  },

  stopScreenShare: () => {
    const { screenStream } = get();
    if (screenStream) {
      screenStream.getTracks().forEach(track => track.stop());
      set({ screenStream: null });
    }
  }
}));
