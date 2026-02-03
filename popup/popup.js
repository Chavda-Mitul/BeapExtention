/**
 * Beap Extension - Popup Script
 * Phase 1 + Phase 2: Popup UI Controller
 * 
 * Handles user interactions, displays extension status,
 * and shows audio energy monitoring.
 * 
 * @see https://developer.chrome.com/docs/extensions/develop/api/tabs
 */

'use strict';

// ============================================
// DOM Elements
// ============================================

const elements = {
  // Status elements
  statusBadge: document.getElementById('statusBadge'),
  statusText: document.getElementById('statusText'),
  
  // Toggle
  enableToggle: document.getElementById('enableToggle'),
  
  // Video status
  videoDetected: document.getElementById('videoDetected'),
  videoInfo: document.getElementById('videoInfo'),
  currentTime: document.getElementById('currentTime'),
  volumeInfo: document.getElementById('volumeInfo'),
  volumeLevel: document.getElementById('volumeLevel'),
  
  // Audio section
  audioSection: document.getElementById('audioSection'),
  energyBar: document.getElementById('energyBar'),
  energyValue: document.getElementById('energyValue'),
  audioCaptureStatus: document.getElementById('audioCaptureStatus'),
  speechCount: document.getElementById('speechCount'),
  silenceCount: document.getElementById('silenceCount'),
  speechRatio: document.getElementById('speechRatio'),
  
  // Buttons
  muteBtn: document.getElementById('muteBtn'),
  unmuteBtn: document.getElementById('unmuteBtn'),
  skipBtn: document.getElementById('skipBtn')
};

// ============================================
// State
// ============================================

let extensionState = {
  enabled: true,
  videoDetected: false,
  videoState: null,
  audioCaptureActive: false,
  audioEnergy: 0,
  audioStats: null
};

// ============================================
// Logging Helper
// ============================================

const log = {
  info: (msg, data) => console.log(`[Beap-Popup] ${msg}`, data || ''),
  warn: (msg, data) => console.warn(`[Beap-Popup] ${msg}`, data || ''),
  error: (msg, data) => console.error(`[Beap-Popup] ${msg}`, data || '')
};

// ============================================
// Utility Functions
// ============================================

/**
 * Format time in MM:SS format
 * @param {number} seconds - Time in seconds
 * @returns {string} Formatted time string
 */
function formatTime(seconds) {
  if (!seconds || isNaN(seconds)) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Format volume as percentage
 * @param {number} volume - Volume value (0-1)
 * @returns {string} Volume percentage string
 */
function formatVolume(volume) {
  if (!volume || isNaN(volume)) return '0%';
  return `${Math.round(volume * 100)}%`;
}

/**
 * Format energy as percentage (0-100%)
 * @param {number} energy - RMS energy value (0-1)
 * @returns {string} Energy percentage
 */
function formatEnergy(energy) {
  if (!energy || isNaN(energy)) return '0%';
  // Scale for display (most speech is 0.01-0.5 RMS)
  const scaled = Math.min(Math.round(energy * 200), 100);
  return `${scaled}%`;
}

/**
 * Update audio energy visualization
 * @param {number} energy - RMS energy value
 */
function updateEnergyDisplay(energy) {
  const percentage = formatEnergy(energy);
  elements.energyBar.style.width = percentage;
  elements.energyValue.textContent = percentage;
  
  // Color based on energy level
  if (energy < 0.01) {
    elements.energyBar.style.backgroundColor = '#999'; // Silence
  } else if (energy < 0.05) {
    elements.energyBar.style.backgroundColor = '#4CAF50'; // Low speech
  } else if (energy < 0.2) {
    elements.energyBar.style.backgroundColor = '#FFC107'; // Medium speech
  } else {
    elements.energyBar.style.backgroundColor = '#FF5722'; // Loud speech
  }
}

/**
 * Update UI based on current state
 */
function updateUI() {
  // Update status badge
  if (extensionState.enabled) {
    elements.statusBadge.className = 'status-badge enabled';
    elements.statusText.textContent = 'Enabled';
  } else {
    elements.statusBadge.className = 'status-badge disabled';
    elements.statusText.textContent = 'Disabled';
  }

  // Update toggle
  elements.enableToggle.checked = extensionState.enabled;

  // Update video detection status
  elements.videoDetected.textContent = extensionState.videoDetected ? 'Yes' : 'No';
  elements.videoDetected.className = extensionState.videoDetected ? 'status-value detected' : 'status-value not-detected';

  // Update video info
  if (extensionState.videoState) {
    elements.videoInfo.style.display = 'flex';
    elements.volumeInfo.style.display = 'flex';
    elements.currentTime.textContent = formatTime(extensionState.videoState.currentTime);
    elements.volumeLevel.textContent = formatVolume(extensionState.videoState.volume);
    
    // Update mute/unmute button states
    elements.muteBtn.disabled = !extensionState.videoState.muted;
    elements.unmuteBtn.disabled = extensionState.videoState.muted;
  } else {
    elements.videoInfo.style.display = 'none';
    elements.volumeInfo.style.display = 'none';
    elements.muteBtn.disabled = true;
    elements.unmuteBtn.disabled = true;
  }

  // Update audio section
  if (extensionState.videoDetected && extensionState.enabled) {
    elements.audioSection.style.display = 'block';
  } else {
    elements.audioSection.style.display = 'none';
  }

  // Update audio capture status
  if (extensionState.audioCaptureActive) {
    elements.audioCaptureStatus.textContent = 'Active';
    elements.audioCaptureStatus.className = 'status-value detected';
  } else {
    elements.audioCaptureStatus.textContent = 'Inactive';
    elements.audioCaptureStatus.className = 'status-value not-detected';
  }

  // Update audio energy
  updateEnergyDisplay(extensionState.audioEnergy);

  // Update audio stats
  if (extensionState.audioStats) {
    elements.speechCount.textContent = extensionState.audioStats.speechChunks || 0;
    elements.silenceCount.textContent = extensionState.audioStats.silenceChunks || 0;
    elements.speechRatio.textContent = extensionState.audioStats.speechRatio || '0%';
  }
}

/**
 * Fetch current state from background script
 */
async function fetchState() {
  try {
    const response = await chrome.runtime.sendMessage({ action: 'getState' });
    if (response) {
      extensionState = {
        enabled: response.enabled !== false,
        videoDetected: response.videoDetected || false,
        videoState: response.videoState || null,
        audioCaptureActive: response.audioCaptureActive || false,
        audioEnergy: response.audioEnergy || 0,
        audioStats: response.audioStats || null
      };
      log.info('State fetched from background', extensionState);
      updateUI();
    }
  } catch (e) {
    log.error('Error fetching state from background', e);
    updateUI();
  }
}

/**
 * Toggle extension enabled state
 */
async function toggleEnabled() {
  try {
    const response = await chrome.runtime.sendMessage({ action: 'toggleEnabled' });
    if (response !== undefined) {
      extensionState.enabled = response;
      log.info('Extension toggled', { enabled: extensionState.enabled });
      updateUI();
    }
  } catch (e) {
    log.error('Error toggling extension', e);
  }
}

/**
 * Mute the video
 */
async function muteVideo() {
  try {
    const response = await chrome.runtime.sendMessage({ action: 'mute' });
    if (response?.success) {
      log.info('Video muted');
      fetchState(); // Refresh state
    } else {
      log.warn('Failed to mute video', response?.error);
    }
  } catch (e) {
    log.error('Error muting video', e);
  }
}

/**
 * Unmute the video
 */
async function unmuteVideo() {
  try {
    const response = await chrome.runtime.sendMessage({ action: 'unmute' });
    if (response?.success) {
      log.info('Video unmuted');
      fetchState(); // Refresh state
    } else {
      log.warn('Failed to unmute video', response?.error);
    }
  } catch (e) {
    log.error('Error unmuting video', e);
  }
}

/**
 * Skip forward in the video
 */
async function skipVideo() {
  try {
    const response = await chrome.runtime.sendMessage({ action: 'skipForward', seconds: 10 });
    if (response?.success) {
      log.info('Video skipped forward', response.seconds + 's');
      fetchState(); // Refresh state
    } else {
      log.warn('Failed to skip video', response?.error);
    }
  } catch (e) {
    log.error('Error skipping video', e);
  }
}

// ============================================
// Event Listeners
// ============================================

/**
 * Initialize event listeners
 */
function initEventListeners() {
  // Toggle switch
  elements.enableToggle.addEventListener('change', toggleEnabled);

  // Control buttons
  elements.muteBtn.addEventListener('click', muteVideo);
  elements.unmuteBtn.addEventListener('click', unmuteVideo);
  elements.skipBtn.addEventListener('click', skipVideo);

  log.info('Event listeners initialized');
}

/**
 * Set up periodic state refresh
 * Poll for video state updates every second
 */
function startStatePolling() {
  const pollInterval = setInterval(() => {
    if (extensionState.enabled) {
      fetchState();
    }
  }, 500); // Poll every 500ms for smoother audio visualization

  // Stop polling when popup closes
  window.addEventListener('beforeunload', () => {
    clearInterval(pollInterval);
  });
}

// ============================================
// Initialization
// ============================================

/**
 * Initialize popup
 */
async function init() {
  log.info('Popup initializing (Phase 1 + 2)');

  // Initialize event listeners
  initEventListeners();

  // Fetch initial state
  await fetchState();

  // Start polling for state updates
  startStatePolling();

  log.info('Popup initialized');
}

// Start initialization when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  // DOM already loaded
  init();
}

log.info('Popup script loaded');
