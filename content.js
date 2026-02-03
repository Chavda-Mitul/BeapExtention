/**
 * Beap Extension - Content Script
 * Phase 1 + Phase 2: Video Detection & Audio Capture Pipeline
 * 
 * Detects YouTube HTML5 video element and captures real-time audio
 * using Web Audio API without disrupting playback.
 * 
 * @see https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API
 */

(function() {
  'use strict';

  // Console logging helper with extension prefix
  const log = {
    info: (msg, data) => console.log(`[Beap] ${msg}`, data || ''),
    warn: (msg, data) => console.warn(`[Beap] ${msg}`, data || ''),
    error: (msg, data) => console.error(`[Beap] ${msg}`, data || ''),
    video: (action, data) => console.log(`[Beap-Video] ${action}`, data || ''),
    audio: (action, data) => console.log(`[Beap-Audio] ${action}`, data || '')
  };

  // ============================================
  // State Management
  // ============================================

  let videoElement = null;
  let videoDetected = false;
  let videoState = {
    currentTime: 0,
    muted: false,
    volume: 1,
    duration: 0,
    paused: true
  };

  // Audio pipeline state
  let audioContext = null;
  let mediaElementSource = null;
  let analyserNode = null;
  let audioWorkletNode = null;
  let audioWorkletPort = null;
  let audioCaptureEnabled = false;
  let audioEnergy = 0;
  let audioChunkBuffer = [];
  const CHUNK_DURATION_MS = 500; // 0.5 seconds per chunk
  let audioProcessingInterval = null;

  // ============================================
  // Video Control Functions
  // ============================================

  /**
   * Safely access video properties
   * @param {HTMLVideoElement} video - The video element
   * @returns {Object|null} Safe video state object or null if error
   */
  function getVideoState(video) {
    if (!video) return null;
    try {
      return {
        currentTime: typeof video.currentTime === 'number' ? video.currentTime : 0,
        muted: typeof video.muted === 'boolean' ? video.muted : false,
        volume: typeof video.volume === 'number' ? video.volume : 1,
        duration: typeof video.duration === 'number' ? video.duration : 0,
        paused: typeof video.paused === 'boolean' ? video.paused : true
      };
    } catch (e) {
      log.error('Error accessing video properties', e);
      return null;
    }
  }

  /**
   * Update local video state and notify background
   */
  function updateVideoState() {
    if (!videoElement) return;
    const newState = getVideoState(videoElement);
    if (newState && JSON.stringify(newState) !== JSON.stringify(videoState)) {
      videoState = newState;
      log.video('State updated', videoState);
    }
  }

  /**
   * Notify background script of events
   * @param {string} event - Event name
   * @param {Object} data - Event data
   */
  function notifyBackground(event, data) {
    try {
      chrome.runtime.sendMessage(
        { type: event, data, timestamp: Date.now() },
        (response) => {
          if (chrome.runtime.lastError) {
            log.warn(`Could not send ${event} to background`, chrome.runtime.lastError.message);
          } else {
            log.info(`Sent ${event} to background`, response);
          }
        }
      );
    } catch (e) {
      log.error(`Error sending ${event} to background`, e);
    }
  }

  /**
   * Set up event listeners for video element
   * @param {HTMLVideoElement} video - The video element
   */
  function setupVideoEventListeners(video) {
    const events = ['timeupdate', 'volumechange', 'play', 'pause', 'loadedmetadata'];
    
    events.forEach(event => {
      video.addEventListener(event, () => {
        updateVideoState();
        const state = getVideoState(video);
        if (state) notifyBackground('videoStateChanged', state);
        
        // Manage audio capture based on playback state
        if (event === 'play') {
          startAudioCapture();
        } else if (event === 'pause') {
          stopAudioCapture();
        }
      });
    });

    log.video('Event listeners set up');
  }

  // ============================================
  // Audio Capture Pipeline (Phase 2)
  // ============================================

  /**
   * Calculate RMS (Root Mean Square) of audio data
   * Measures audio energy/loudness
   * @param {Float32Array} samples - Audio samples
   * @returns {number} RMS value (0-1)
   */
  function calculateRMS(samples) {
    if (!samples || samples.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < samples.length; i++) {
      sum += samples[i] * samples[i];
    }
    return Math.sqrt(sum / samples.length);
  }

  /**
   * Check if audio level is above silence threshold
   * @param {number} rms - RMS value
   * @param {number} threshold - Silence threshold (default 0.01)
   * @returns {boolean} True if not silent
   */
  function isAboveSilenceThreshold(rms, threshold = 0.01) {
    return rms > threshold;
  }

  /**
   * Initialize Web Audio API context
   * @returns {AudioContext|null} AudioContext or null if failed
   */
  function initAudioContext() {
    if (audioContext) {
      return audioContext;
    }

    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) {
        log.error('Web Audio API not supported in this browser');
        return null;
      }

      audioContext = new AudioContextClass();
      log.info('AudioContext created', {
        sampleRate: audioContext.sampleRate,
        state: audioContext.state
      });

      return audioContext;
    } catch (e) {
      log.error('Failed to create AudioContext', e);
      return null;
    }
  }

  /**
   * Set up audio capture pipeline:
   * video → MediaElementSource → AnalyserNode → AudioWorklet
   */
  function setupAudioCapture() {
    if (!videoElement || !audioContext) {
      log.warn('Cannot setup audio capture: video or AudioContext not ready');
      return false;
    }

    try {
      // Check if source already connected
      if (mediaElementSource) {
        log.audio('Audio source already connected');
        return true;
      }

      // Create MediaElementSource from video element
      // crossOrigin="anonymous" is required for YouTube videos
      mediaElementSource = audioContext.createMediaElementSource(videoElement);
      log.audio('MediaElementSource created');

      // Create AnalyserNode for real-time analysis
      analyserNode = audioContext.createAnalyser();
      analyserNode.fftSize = 2048;
      analyserNode.smoothingTimeConstant = 0.8;
      log.audio('AnalyserNode created', { fftSize: analyserNode.fftSize });

      // Connect: video → source → analyser → destination
      // Note: We don't connect to destination to avoid echo!
      mediaElementSource.connect(analyserNode);
      
      // Also connect to destination for testing (can be removed)
      // mediaElementSource.connect(audioContext.destination);

      log.audio('Audio pipeline connected: video → source → analyser');
      log.info('Audio capture pipeline setup complete');

      return true;
    } catch (e) {
      log.error('Failed to setup audio capture', e);
      return false;
    }
  }

  /**
   * Process audio data from analyser
   * Extracts PCM frames and calculates energy
   */
  function processAudioFrame() {
    if (!analyserNode || !audioContext) return;

    const bufferLength = analyserNode.fftSize;
    const dataArray = new Float32Array(bufferLength);
    
    try {
      analyserNode.getFloatTimeDomainData(dataArray);
      
      // Calculate RMS (audio energy)
      const rms = calculateRMS(dataArray);
      audioEnergy = rms;

      // Log audio energy levels periodically
      const isSpeech = isAboveSilenceThreshold(rms);
      log.audio('Audio frame processed', {
        rms: rms.toFixed(6),
        isSpeech: isSpeech,
        samples: bufferLength
      });

      // Notify background of audio energy
      notifyBackground('audioEnergy', {
        rms: rms,
        isSpeech: isSpeech,
        timestamp: Date.now()
      });

      // Accumulate non-silent audio chunks for STT
      if (isSpeech) {
        audioChunkBuffer.push({
          samples: dataArray,
          rms: rms,
          timestamp: audioContext.currentTime
        });
      }

      // Process accumulated chunks
      processAudioChunks();

    } catch (e) {
      log.error('Error processing audio frame', e);
    }
  }

  /**
   * Process accumulated audio chunks
   * Combines chunks into ~0.5-1 second buffers
   */
  function processAudioChunks() {
    // Target chunk duration: 0.5-1 second
    const targetDuration = 1.0; // 1 second
    const sampleRate = audioContext ? audioContext.sampleRate : 16000;
    const targetSamples = sampleRate * targetDuration;
    const samplesPerFrame = analyserNode ? analyserNode.fftSize : 2048;

    // Calculate total samples in buffer
    let totalSamples = 0;
    for (const chunk of audioChunkBuffer) {
      totalSamples += chunk.samples.length;
    }

    // If we have enough samples, create a chunk
    if (totalSamples >= targetSamples / 2) {
      // Concatenate all samples
      const combinedSamples = new Float32Array(totalSamples);
      let offset = 0;
      
      for (const chunk of audioChunkBuffer) {
        combinedSamples.set(chunk.samples, offset);
        offset += chunk.samples.length;
      }

      // Calculate average RMS for the chunk
      const chunkRMS = calculateRMS(combinedSamples);

      log.audio('Audio chunk ready for STT', {
        duration: offset / sampleRate,
        samples: offset,
        avgRMS: chunkRMS.toFixed(6),
        isSpeech: isAboveSilenceThreshold(chunkRMS)
      });

      // Send chunk to background for STT processing
      notifyBackground('audioChunk', {
        samples: Array.from(combinedSamples),
        rms: chunkRMS,
        duration: offset / sampleRate,
        timestamp: Date.now()
      });

      // Clear buffer after processing
      audioChunkBuffer = [];
    }
  }

  /**
   * Start audio capture when video plays
   */
  function startAudioCapture() {
    if (audioCaptureEnabled) {
      log.audio('Audio capture already running');
      return;
    }

    log.info('Starting audio capture...');

    // Initialize AudioContext if needed
    if (!audioContext) {
      const ctx = initAudioContext();
      if (!ctx) {
        log.error('Failed to initialize AudioContext');
        return;
      }
    }

    // Resume AudioContext if suspended (browser policy)
    if (audioContext.state === 'suspended') {
      audioContext.resume().then(() => {
        log.audio('AudioContext resumed from suspended state');
      }).catch(e => {
        log.error('Failed to resume AudioContext', e);
        return;
      });
    }

    // Setup audio pipeline
    if (!setupAudioCapture()) {
      return;
    }

    // Start processing audio frames
    // Use requestAnimationFrame for efficient processing
    audioCaptureEnabled = true;
    
    const processFrame = () => {
      if (!audioCaptureEnabled) return;
      processAudioFrame();
      requestAnimationFrame(processFrame);
    };

    processFrame();
    log.audio('Audio capture started');
  }

  /**
   * Stop audio capture when video pauses
   */
  function stopAudioCapture() {
    if (!audioCaptureEnabled) {
      log.audio('Audio capture not running');
      return;
    }

    audioCaptureEnabled = false;
    
    // Clear audio buffer
    audioChunkBuffer = [];
    
    log.audio('Audio capture stopped');
  }

  /**
   * Clean up audio resources
   */
  function cleanupAudio() {
    stopAudioCapture();

    if (mediaElementSource) {
      try {
        mediaElementSource.disconnect();
      } catch (e) {
        log.warn('Error disconnecting MediaElementSource', e);
      }
      mediaElementSource = null;
    }

    if (analyserNode) {
      try {
        analyserNode.disconnect();
      } catch (e) {
        log.warn('Error disconnecting AnalyserNode', e);
      }
      analyserNode = null;
    }

    if (audioContext) {
      try {
        audioContext.close();
      } catch (e) {
        log.warn('Error closing AudioContext', e);
      }
      audioContext = null;
    }

    log.audio('Audio resources cleaned up');
  }

  /**
   * Get current audio energy level
   * @returns {number} Current RMS value
   */
  function getAudioEnergy() {
    return audioEnergy;
  }

  /**
   * Check if audio capture is currently active
   * @returns {boolean} Audio capture status
   */
  function isAudioCaptureActive() {
    return audioCaptureEnabled;
  }

  // ============================================
  // Video Detection
  // ============================================

  /**
   * Detect video element in the DOM
   * YouTube uses various selectors, so we try multiple approaches
   * @returns {boolean} Whether video was detected
   */
  function detectVideoElement() {
    // Try YouTube's standard video element first
    const video = document.querySelector('video.html5-main-video');
    
    if (video && video !== videoElement) {
      videoElement = video;
      videoDetected = true;
      
      log.info('Video element detected via YouTube selector');
      log.video('element', {
        tagName: video.tagName,
        src: video.src ? 'present' : 'not present',
        readyState: video.readyState,
        crossOrigin: video.crossOrigin
      });

      setupVideoEventListeners(video);
      const state = getVideoState(video);
      if (state) notifyBackground('videoDetected', state);

      return true;
    }

    // Fallback: generic video element
    const genericVideo = document.querySelector('video');
    if (genericVideo && genericVideo !== videoElement) {
      videoElement = genericVideo;
      videoDetected = true;
      
      log.info('Video element detected via generic selector');
      log.video('element', {
        tagName: genericVideo.tagName,
        src: genericVideo.src ? 'present' : 'not present'
      });

      setupVideoEventListeners(genericVideo);
      const state = getVideoState(genericVideo);
      if (state) notifyBackground('videoDetected', state);

      return true;
    }

    return false;
  }

  // ============================================
  // Message Handling
  // ============================================

  /**
   * Handle messages from popup/background
   * @param {Object} message - Message from popup/background
   * @param {Object} sender - Message sender info
   * @param {Function} sendResponse - Function to send response
   * @returns {boolean} Whether to keep message channel open
   */
  function handleMessage(message, sender, sendResponse) {
    log.info('Message received from popup/background', message);

    // Handle ping first (no type check needed)
    if (message.action === 'ping') {
      sendResponse({ 
        success: true, 
        detected: videoDetected,
        audioCaptureActive: audioCaptureEnabled,
        audioEnergy: audioEnergy,
        timestamp: Date.now() 
      });
      return true;
    }

    // Video control actions
    switch (message.action) {
      case 'getVideoState':
        sendResponse({
          success: true,
          detected: videoDetected,
          state: getVideoState(videoElement) || undefined,
          audioCaptureActive: audioCaptureEnabled,
          audioEnergy: audioEnergy
        });
        break;

      case 'mute':
        if (videoElement) {
          videoElement.muted = true;
          log.video('Muted via popup');
          sendResponse({ success: true, action: 'muted' });
        } else {
          sendResponse({ success: false, error: 'Video not detected' });
        }
        break;

      case 'unmute':
        if (videoElement) {
          videoElement.muted = false;
          log.video('Unmuted via popup');
          sendResponse({ success: true, action: 'unmuted' });
        } else {
          sendResponse({ success: false, error: 'Video not detected' });
        }
        break;

      case 'skipForward':
        if (videoElement) {
          const skipAmount = message.seconds || 10;
          videoElement.currentTime += skipAmount;
          log.video(`Skipped forward ${skipAmount}s`);
          sendResponse({ success: true, action: 'skipped', seconds: skipAmount });
        } else {
          sendResponse({ success: false, error: 'Video not detected' });
        }
        break;

      // Phase 2: Audio capture control
      case 'startAudioCapture':
        startAudioCapture();
        sendResponse({ success: true, audioCaptureActive: audioCaptureEnabled });
        break;

      case 'stopAudioCapture':
        stopAudioCapture();
        sendResponse({ success: true, audioCaptureActive: audioCaptureEnabled });
        break;

      case 'getAudioEnergy':
        sendResponse({
          success: true,
          audioEnergy: audioEnergy,
          audioCaptureActive: audioCaptureEnabled
        });
        break;

      default:
        sendResponse({ success: false, error: 'Unknown action' });
    }

    return true; // Keep message channel open for async responses
  }

  // ============================================
  // Initialization
  // ============================================

  /**
   * Initialize content script
   */
  function init() {
    log.info('Beap extension initializing (Phase 1 + 2)');
    log.info('Video detection + Audio capture pipeline');

    // Register message handler
    chrome.runtime.onMessage.addListener(handleMessage);

    // Try to detect video immediately
    if (detectVideoElement()) {
      return;
    }

    // If video not found, set up observer for dynamic content
    // YouTube loads videos dynamically, so we need to observe DOM changes
    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.addedNodes.length > 0 || mutation.target.querySelector('video')) {
          if (detectVideoElement()) {
            observer.disconnect();
            log.info('Mutation observer disconnected - video found');
            break;
          }
        }
      }
    });

    // Observe the document body for changes
    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    log.info('Mutation observer set up - waiting for video element');
  }

  // Handle page unload - cleanup audio resources
  window.addEventListener('beforeunload', () => {
    cleanupAudio();
  });

  // Start initialization when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    // DOM already loaded, initialize immediately
    init();
  }

  // Log when content script loads
  log.info('Beap content script loaded successfully');
})();
