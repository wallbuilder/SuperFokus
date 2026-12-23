# Health Mode Guidelines

## Overview
Health Mode is a wellness-focused feature that encourages users to take regular breaks from their computer. It addresses "Computer Vision Syndrome" and physical fatigue by enforcing short eye-rest periods and longer movement breaks throughout the day.

## Core Functionality
1. **Periodic Rest Reminders:**
   - **20-20-20 Rule:** Every 20 minutes, the user is prompted to look at something 20 feet away for 20 seconds.
   - **Movement Breaks:** Every hour (or a user-defined interval), the user is prompted to stand up and stretch for several minutes.

2. **Enforcement Levels:**
   - **Soft Reminder (current):** A non-blocking popup appears, which the user can easily dismiss.
   - **Interactive Full-Screen Activity (planned, replaces Strict/Kiosk):** Like Pomo Style's block mode, the screen is covered by an interactive activity (e.g. an eye exercise or a posture stretch) that disappears once the user has completed it. Skip, idle pause and multi-monitor support will be designed around this.

3. **Reminders Due Together:**
   - Reminder intervals can line up (Eye Saver every 20 min and Posture Check every 45 min meet every 180 min, their lowest common multiple).
   - Every reminder that is due (or due within a few seconds) is shown in **one combined popup** listing each activity, open long enough for the longest one. One popup must never overwrite another.
   - All reminders that fired together reset from the same moment so they stay in step. This works for any number of reminder types.

4. **Smart Pause:**
   - If the user is already away from their computer (detected via system idle time), Health Mode should automatically pause its timers to avoid "double-breaking".
   - It should resume only once activity is detected again.

## Implementation Details
- **Always on Top:** The break windows must use `alwaysOnTop: true` and `level: 'screen-saver'` (on macOS) to ensure they are visible over all other applications.
- **IPC Handshake:** The break window should signal the main process when it is successfully displayed, so the timer can begin.
- **Fullscreen Logic:** Use Electron's `setKiosk` or `setFullScreen` methods for strict enforcement modes to prevent the user from Alt-Tabbing away from the break.

## User Experience (UX) Standards
- Controls follow the shared mode pattern: "▶ Start Health Mode" switches to "■ Stop", with a Pause/Resume button while running.
- A session counts as completed in stats once at least one reminder was delivered; otherwise it is recorded as interrupted.
- The break window should display helpful wellness tips or simple stretch animations.
- Calming background colors and typography should be used to reduce visual stress.
- A "Skip" button may be provided in "Soft" mode, but should be hidden or require a confirmation in "Strict" mode.

## Edge Case Handling
- **Emergency Override:** There must be a hidden way to close a hard-locked break window in case of an emergency (e.g., a specific key combination).
- **Multiple Displays:** Health Mode must ideally dim or block all connected monitors, not just the primary one.
- **Video Playback Detection:** The mode should optionally detect if a video is playing (e.g., during a meeting) and defer the break until the video stops.

## Future Enhancements
- Integration with fitness trackers (e.g., Apple Health, Fitbit) to synchronize break data.
- "Guided Breathing" exercises during the rest periods.
- Support for "Hydration Tracking" reminders.
- Custom stretch routines that the user can pick from.
