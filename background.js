/**
 * Beap Extension - Background Service Worker
 * Phase 1 + Phase 2: Extension & Audio State Management
 * 
 * Manages extension state, handles communication between
 * content script and popup UI, and processes audio data.
 * 
 * @see https://developer.chrome.com/docs/extensions/develop/api/service-worker
 */

'use strict';

// Console logging helper with extension prefix
const log = {
  info: (msg, data) => console.log(`[Beap-BG] ${msg}`, data || ''),
  warn: (msg, data) => console.warn(`[Beap-BG] ${msg}`, data || ''),
  error: (msg, data) => console.error(`[Beap-BG] ${msg}`, data || ''),
  video: (action, data) => console.log(`[Beap-BG-Video] ${action}`, data || ''),
  audio: (action, data) => console.log(`[Beap-BG-Audio] ${action}`, data || '')
};

// Extension state
const state = {
  enabled: true,
  tabId: null,
  videoDetected: false,
  videoState: null,
  audioCaptureActive: false,
  audioEnergy: 0,
  lastAction: null
};

// Audio statistics
const audioStats = {
  totalChunksProcessed: 0,
  speechChunks: 0,
  silenceChunks: 0,
  lastEnergy: 0,
  startTime: null
};

/**
 * Initialize extension state from storage
 */
async function initState() {
  try {
    const stored = await chrome.storage.sync.get(['enabled']);
    state.enabled = stored.enabled !== false; // Default to true
    log.info('Initial state loaded', state);
    updateBadge();
  } catch (e) {
    log.error('Error loading state from storage', e);
    state.enabled = true;
  }
}

/**
 * Update extension badge based on state
 * Badge shows "ON" or "OFF" to indicate extension status
 */
function updateBadge() {
  const text = state.enabled ? 'ON' : 'OFF';
  const color = state.enabled ? '#4CAF50' : '#999999';
  
  chrome.action.setBadgeText({ text: text });
  chrome.action.setBadgeBackgroundColor({ color: color });
  log.info('Badge updated', { text, color });
}

/**
 * Send message to content script
 * @param {Object} message - Message to send
 * @param {Function} callback - Response callback
 */
function sendToContentScript(message, callback) {
  if (!state.tabId) {
    log.warn('No active tab ID for content script communication');
    callback({ success: false, error: 'No active tab' });
    return;
  }

  chrome.tabs.sendMessage(state.tabId, message, (response) => {
    if (chrome.runtime.lastError) {
      log.error('Error sending to content script', chrome.runtime.lastError);
      callback({ success: false, error: chrome.runtime.lastError.message });
      return;
    }
    callback(response);
  });
}

// ============================================
// Audio Processing (Phase 2)
// ============================================

/**
 * Process audio energy data from content script
 * @param {Object} data - Audio energy data
 */
function processAudioEnergy(data) {
  state.audioEnergy = data.rms;
  state.audioCaptureActive = data.isSpeech;
  
  audioStats.lastEnergy = data.rms;
  
  // Update stats
  if (data.isSpeech) {
    audioStats.speechChunks++;
  } else {
    audioStats.silenceChunks++;
  }

  log.audio('Audio energy update', {
    rms: data.rms.toFixed(6),
    isSpeech: data.isSpeech,
    avgEnergy: audioStats.lastEnergy.toFixed(6)
  });
}

/**
 * Process audio chunk for STT
 * @param {Object} data - Audio chunk data
 */
function processAudioChunk(data) {
  audioStats.totalChunksProcessed++;
  
  // Log chunk details
  log.audio('Audio chunk for STT', {
    duration: data.duration,
    samples: data.samples.length,
    rms: data.rms.toFixed(6),
    isSpeech: data.isSpeech,
    totalChunks: audioStats.totalChunksProcessed
  });

  // In future phases, this will send to Whisper WASM worker
  // For now, we just log the chunk data
  if (audioStats.startTime === null) {
    audioStats.startTime = Date.now();
  }
}

/**
 * Get audio statistics
 * @returns {Object} Audio statistics
 */
function getAudioStats() {
  const runtime = audioStats.startTime 
    ? (Date.now() - audioStats.startTime) / 1000 
    : 0;

  return {
    ...audioStats,
    runtime,
    speechRatio: audioStats.totalChunksProcessed > 0
      ? (audioStats.speechChunks / audioStats.totalChunksProcessed * 100).toFixed(1) + '%'
      : '0%'
  };
}

// ============================================
// Message Handlers
// ============================================

/**
 * Handle messages from content script
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  log.info('Message from content script', message);

  // Video detection
  if (message.type === 'videoDetected') {
    state.videoDetected = true;
    state.tabId = sender.tab?.id || state.tabId;
    state.videoState = message.data;
    log.info('Video detected', {
      tabId: state.tabId,
      state: state.videoState
    });
    sendResponse({ success: true, received: true });
  }

  // Video state changes
  if (message.type === 'videoStateChanged') {
    state.videoState = message.data;
    log.video('Video state updated', state.videoState);
    sendResponse({ success: true, received: true });
  }

  // Phase 2: Audio processing
  if (message.type === 'audioEnergy') {
    processAudioEnergy(message.data);
    sendResponse({ success: true, received: true });
  }

  if (message.type === 'audioChunk') {
    processAudioChunk(message.data);
    sendResponse({ success: true, received: true });
  }

  // Handle popup messages
  if (message.action) {
    handlePopupMessage(message, sendResponse);
  }

  return true; // Keep message channel open for async responses
});

/**
 * Handle messages from popup UI
 * @param {Object} message - Message from popup
 * @param {Function} sendResponse - Response callback
 */
function handlePopupMessage(message, sendResponse) {
  log.info('Message from popup', message);

  switch (message.action) {
    case 'getState':
      sendResponse({
        enabled: state.enabled,
        videoDetected: state.videoDetected,
        videoState: state.videoState,
        audioCaptureActive: state.audioCaptureActive,
        audioEnergy: state.audioEnergy,
        audioStats: getAudioStats()
      });
      break;

    case 'toggleEnabled':
      state.enabled = !state.enabled;
      chrome.storage.sync.set({ enabled: state.enabled });
      updateBadge();
      sendResponse({ enabled: state.enabled });
      break;

    case 'mute':
      sendToContentScript({ action: 'mute' }, (response) => {
        state.lastAction = { type: 'mute', timestamp: Date.now() };
        sendResponse(response);
      });
      break;

    case 'unmute':
      sendToContentScript({ action: 'unmute' }, (response) => {
        state.lastAction = { type: 'unmute', timestamp: Date.now() };
        sendResponse(response);
      });
      break;

    case 'skipForward':
      sendToContentScript({ action: 'skipForward', seconds: message.seconds || 10 }, (response) => {
        state.lastAction = { type: 'skip', seconds: message.seconds || 10, timestamp: Date.now() };
        sendResponse(response);
      });
      break;

    case 'startAudioCapture':
      sendToContentScript({ action: 'startAudioCapture' }, (response) => {
        state.audioCaptureActive = response?.audioCaptureActive || false;
        sendResponse(response);
      });
      break;

    case 'stopAudioCapture':
      sendToContentScript({ action: 'stopAudioCapture' }, (response) => {
        state.audioCaptureActive = false;
        sendResponse(response);
      });
      break;

    case 'getAudioEnergy':
      sendResponse({
        success: true,
        audioEnergy: state.audioEnergy,
        audioCaptureActive: state.audioCaptureActive,
        audioStats: getAudioStats()
      });
      break;

    case 'ping':
      sendToContentScript({ action: 'ping' }, (response) => {
        sendResponse(response);
      });
      break;

    default:
      sendResponse({ success: false, error: 'Unknown action' });
  }
}

// ============================================
// Tab Event Listeners
// ============================================

/**
 * Handle tab updates - reset video detection state
 * When navigating to a new YouTube video, we need to re-detect
 */
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tab.url && tab.url.includes('youtube.com/watch')) {
    // New YouTube video page - reset detection state
    if (changeInfo.status === 'loading') {
      log.info('New YouTube video page detected, resetting state');
      state.videoDetected = false;
      state.videoState = null;
      state.audioCaptureActive = false;
      state.audioEnergy = 0;
      // Reset audio stats
      audioStats.totalChunksProcessed = 0;
      audioStats.speechChunks = 0;
      audioStats.silenceChunks = 0;
      audioStats.startTime = null;
    }
  }
});

/**
 * Handle tab activation
 * Update active tab ID when user switches tabs
 */
chrome.tabs.onActivated.addListener((activeInfo) => {
  state.tabId = activeInfo.tabId;
  log.info('Tab activated', { tabId: state.tabId });
});

// ============================================
// Service Worker Lifecycle
// ============================================

/**
 * Handle service worker installation
 */
chrome.runtime.onInstalled.addListener((details) => {
  log.info('Service worker installed', { reason: details.reason });
  initState();
});

/**
 * Handle service worker startup
 * Service workers may be terminated when not in use
 */
chrome.runtime.onStartup.addListener(() => {
  log.info('Service worker started');
  initState();
});

// Initialize on service worker startup
initState();

log.info('Background service worker initialized (Phase 1 + 2)');
