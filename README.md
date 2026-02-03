# Beap - YouTube Audio Filter

## Phase 1 + Phase 2: Extension Foundation & Audio Capture Pipeline

A Chrome extension (Manifest V3) that detects YouTube videos and captures real-time audio for profanity filtering.

### Features

#### Phase 1: Extension Foundation ✅
- ✅ **Video Detection**: Automatically detects YouTube HTML5 video element
- ✅ **Console Logging**: Confirms video detection with detailed logs
- ✅ **Popup Controls**: Enable/Disable toggle, Mute, and Skip +10s buttons
- ✅ **State Management**: Persistent extension state using chrome.storage
- ✅ **Badge Indicator**: Shows "ON"/"OFF" status on extension icon

#### Phase 2: Audio Capture Pipeline ✅
- ✅ **Web Audio API**: Real-time audio capture without echo
- ✅ **RMS Energy Calculation**: Measures audio loudness
- ✅ **Silence Detection**: Filters out silent audio chunks
- ✅ **Audio Chunking**: Creates 0.5-1 second buffers for STT
- ✅ **Audio Monitoring**: Live visualization in popup UI

### Folder Structure

```
beapExtention/
├── manifest.json              # Chrome extension manifest (V3)
├── background.js              # Background service worker
├── content.js                 # Content script (Phase 1 + 2)
├── popup/
│   ├── popup.html             # Popup UI
│   ├── popup.js               # Popup logic
│   ├── styles.css             # Popup styling
│   └── icons/
│       ├── icon16.png         # 16x16 icon
│       ├── icon48.png         # 48x48 icon
│       └── icon128.png        # 128x128 icon
└── README.md                  # This file
```

### Audio Pipeline Architecture

```
YouTube Video
   ↓
HTML5 <video> Element
   ↓
MediaElementSource (crossOrigin: anonymous)
   ↓
AnalyserNode (fftSize: 2048, smoothing: 0.8)
   ↓
RMS Calculation (audio energy)
   ↓
Silence Filtering (threshold: 0.01)
   ↓
Audio Chunking (0.5-1 second buffers)
   ↓
Background Service Worker
   ↓
[Future] Whisper.cpp WASM STT
```

### Console Logs for Verification

Open Chrome DevTools (F12) and check the Console tab:

- `[Beap]` - General extension logs
- `[Beap-Video]` - Video detection and state changes
- `[Beap-Audio]` - Audio capture and energy levels
- `[Beap-BG]` - Background service worker logs
- `[Beap-Popup]` - Popup UI logs

### Console Output Example

```
[Beap] Content script initializing (Phase 1 + 2)
[Beap] Video element detected via YouTube selector
[Beap-Video] element {tagName: 'VIDEO', src: 'present', readyState: 4}
[Beap] AudioContext created {sampleRate: 48000, state: 'suspended'}
[Beap] MediaElementSource created
[Beap] AnalyserNode created {fftSize: 2048}
[Beap-Audio] Audio frame processed {rms: 0.023456, isSpeech: true, samples: 2048}
[Beap-Audio] Audio chunk for STT {duration: 1.0, samples: 48000, rms: 0.025123}
```

### Installation

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable "Developer mode" in the top right corner
3. Click "Load unpacked"
4. Select the `beapExtention` folder
5. The extension should now be installed and active

### Testing

1. Open YouTube and play any video
2. Open the extension popup
3. Check console for video detection logs
4. Check audio energy in popup (audio section appears when video is detected)
5. Try the popup controls:
   - Toggle extension on/off
   - Click "Mute" to mute the video
   - Click "Unmute" to unmute
   - Click "Skip +10s" to skip forward 10 seconds

### Audio Energy Visualization

The popup now shows:
- **Energy Bar**: Visual representation of audio loudness (0-100%)
- **Audio Capture Status**: Active/Inactive indicator
- **Speech Count**: Number of speech audio chunks detected
- **Silence Count**: Number of silence audio chunks filtered
- **Speech Ratio**: Percentage of speech vs total audio

### Known Limitations (Phase 1 + 2)

- Audio capture may trigger CORS issues with some YouTube videos
- Audio processing runs on main thread (will move to AudioWorklet in future)
- No profanity detection yet (Phase 4)
- No automatic mute/skip actions yet (Phase 5)

### Browser Console API Reference

```javascript
// Check if video is detected
chrome.runtime.sendMessage({ action: 'getVideoState' }, (response) => {
  console.log('Video state:', response);
});

// Get audio energy
chrome.runtime.sendMessage({ action: 'getAudioEnergy' }, (response) => {
  console.log('Audio energy:', response.audioEnergy);
});

// Start audio capture
chrome.runtime.sendMessage({ action: 'startAudioCapture' }, (response) => {
  console.log('Audio capture:', response);
});
```

### Next Phases

- **Phase 3**: Speech-to-Text (Whisper.cpp WASM)
- **Phase 4**: Profanity Detection Engine
- **Phase 5**: Action Engine
- **Phase 6**: User Settings & UI
- **Phase 7**: Performance, Safety & Polish

### License

MIT License
