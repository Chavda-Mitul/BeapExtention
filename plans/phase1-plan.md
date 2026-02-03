# Phase 1: Extension Foundation Plan

## Overview
Create a working Chrome extension (Manifest V3) that can detect and control the YouTube player.

## Folder Structure

```
beapExtention/
├── manifest.json          # Chrome extension manifest (V3)
├── background.js          # Background service worker
├── content.js             # Content script for video detection
├── popup/
│   ├── popup.html         # Popup UI
│   ├── popup.js           # Popup logic
│   ├── styles.css         # Popup styling
│   └── icons/
│       ├── icon16.png     # 16x16 icon
│       ├── icon48.png     # 48x48 icon
│       └── icon128.png    # 128x128 icon
└── _locales/
    └── en/
        └── messages.json  # Localized messages
```

## Implementation Details

### 1. manifest.json
- Manifest V3 format
- Content scripts for `https://www.youtube.com/watch*`
- Popup UI
- Background service worker
- Required permissions:
  - `activeTab` or `scripting`
  - `storage`

### 2. content.js
- Injected on YouTube watch pages
- Detects HTML5 `<video>` element
- Uses `MutationObserver` to handle dynamic YouTube DOM
- Safe access to video properties:
  - `video.currentTime`
  - `video.muted`
  - `video.volume`
- Sends video element reference to background script via Message Passing

### 3. background.js
- Service worker (no persistent background page)
- Handles messages from content script and popup
- Manages extension state (enabled/disabled)
- Stores video element reference for controlled access

### 4. popup.html / popup.js / styles.css
- Master Enable/Disable toggle
- Manual "Mute" button
- Manual "Skip +10s" button
- Current extension status display
- Clean, minimal UI

## Console Logs for Verification
- Log when content script loads
- Log when video element is detected
- Log when video properties change
- Log when popup controls are triggered

## Known Limitations (Phase 1)
- Basic video detection only
- No audio processing yet
- No profanity detection yet
- Manual controls only

## Testing Steps
1. Load extension via `chrome://extensions`
2. Open YouTube video
3. Check console for video detection logs
4. Test popup controls
5. Verify video responds to controls
