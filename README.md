# SuperFokus

SuperFokus is a high-performance, Electron-based productivity suite designed to help you master your attention, regulate computer usage,
and maintain healthy digital habits. By combining structured focus intervals, system-wide distraction blocking, and health-centric
reminders, SuperFokus provides a comprehensive environment for deep work and mindful computing.

 ## Overview
 
 ### Core Fokus Modes

  SuperFokus offers five distinct modes to accommodate various workflows and cognitive needs:

  1. Multi-Mode Workflows (The Engine)
  The ultimate productivity architect. Build complex, automated sessions by stacking different Fokus modes.
   - Drag-and-Drop or Keyboard Builder: Sequence Pomo phases, Sprints, Repeating Reminders, and Break blocks via drag-and-drop or keyboard activation.
   - Automated Transitions: SuperFokus handles the hand-off between different modes seamlessly.
   - Cycle Management: Configure how many cycles each block runs in your custom workflow sequence.

  2. Pomo Style (Structured Rhythm)
  A refined implementation of the Pomodoro Technique for balanced work and recovery.
   - Dynamic Sequences: Configure custom strings of Work and Break phases.
   - Enforcement Levels: Choose between gentle notifications or strict, full-screen "Focus Overlays" to ensure you take your breaks.
   - Preset Library: Load optimized configurations like "Deep Work (50/10)" or "Quick Study (25/5)" instantly.

  3. Flow State Stopwatch (Open-Ended)
  Designed for when you're "in the zone" and don't want a countdown to interrupt your momentum.
   - Mindful Chimes: Set recurring ambient pings (e.g., every 15 minutes) to maintain time awareness without breaking focus.
   - Visual Persistence: Includes a dedicated, always-on-top timer window to keep your progress visible.

  4. Micro-Task Sprints (Velocity)
  Ideal for tackling procrastination or clearing a high volume of small tasks.
   - Rapid Intervals: Assign set times (5, 10, or 15 minutes) to specific tasks.
   - Task Stacking: Enter a list of tasks and sprint through them with optional auto-start.

  5. Repeating Reminders (Classic)
  The foundational mode for building consistency.
   - Precise Intervals: Set loops down to the second.
   - Custom Persistence: Configure autoclose timers for popup reminders to ensure they don't linger.

  ---

 ### Sidebar Tools & Features

   - 📊 Fokus Stats: Integrated analytics dashboard with a 7-day activity heatmap and total focus time tracking.
   - 🔒 System-Wide Site Blocker:
       - Dual Logic: Supports both Blacklist (block specific sites) and Whitelist (allow only specific sites) modes.
       - Kernel-Level Feel: Modifies the system hosts file for robust, browser-agnostic blocking.
       - Note: Requires Administrator privileges for system modification.
   - ❤️ Health Mode ("The Body Guard"):
       - 20-20-20 Eye Saver: Automated reminders to rest your eyes every 20 minutes.
       - Posture Alignment: Periodic prompts to stretch and correct your seating position.
   - ⚙️ Deep Customization:
       - Theme Engine: Switch between Light, Dark, Ice, Minimalist, and Cyber themes with configurable view transitions.
       - Acoustic Environments: Select between "Classic", "Nature (Zen)", and "Mechanical" sound packs, or upload your own notification
         and ambient sounds.
       - Paused-Focus Reminders: Reminds you to resume when a focus mode stays paused past a configurable threshold (enabled by default), with click-to-focus and your choice of built-in app sounds, OS notification sounds, or mute.
       - Global Hotkeys: System-wide shortcuts (`Ctrl/Cmd + Shift + P` to Pause/Resume, `Ctrl/Cmd + Shift + B` to toggle Site Blocker), configurable in **Customization → Integration**.
       - Smart Auto-Pause on Idle: Optional setting in **Customization → Advanced** to automatically pause running timers when your system is idle.
   - 🖥️ System Tray Quick-Actions: Live session timer/paused status in the tray tooltip, plus **Pause / Resume Focus** and **End Session** controls directly from the tray menu.

  ---

 ### Technical Architecture

  SuperFokus is built with a focus on precision and system integrity:
   - Engine: Built with Electron.js and Vanilla JavaScript/CSS for maximum performance and a lightweight footprint.
   - Timer Precision: Utilizes a timestamp-based calculation system rather than standard setInterval to prevent drift during long sessions
     or system sleep.
   - Secure Escalation: Uses an elevated helper script via @vscode/sudo-prompt to safely modify system files only when necessary.
   - Persistence: Local configuration and session history are managed via electron-store for reliable data retention.

 ### Installation

   1. Download the latest SuperFokus release for your operating system (**.exe** for Windows, **.dmg** for macOS) from the Releases (https://github.com/wallbuilder/SuperFokus/releases) page.
   2. Install and open SuperFokus *(v1.1.0-beta binaries are intentionally unsigned — no Microsoft Authenticode or Apple Developer ID certificate)*:
      - **Windows (SmartScreen):** Run `SuperFokus Setup 1.1.0-beta.exe`. When Windows SmartScreen shows *"Windows protected your PC"*, click **More info**, then click **Run anyway**, and approve the Administrator prompt to install into `C:\Program Files\SuperFokus`.
      - **macOS (Gatekeeper):** Open the `.dmg`, drag **SuperFokus.app** to `/Applications`, and attempt to open it once. When macOS reports that SuperFokus cannot be verified, open **System Settings → Privacy & Security**, scroll down to Security, and click **Open Anyway**.
   3. **Site Blocker Note:** Launch SuperFokus normally as a standard user (do **not** use "Run as Administrator"). SuperFokus automatically prompts for elevation only when applying or clearing system hosts or proxy rules.

 ## Development Setup (FOR NEW CONTRIBUTORS ONLY)

  To contribute or build from source:

    1. Clone the repository through your terminal (use the `cd` command to switch to a designated folder first, assuming you're using PowerShell)
    `git clone https://github.com/wallbuilder/SuperFokus.git`
    
    2. Install dependencies
    `npm install`
    
    3. Run the application in development mode
    `npm start`
    
    Use `npm run build` for an unpacked app or `npm run dist` for the Windows installer.



  ---

 ## Credits
  
  ### Contributors
   - **wallbuilder**: Founder / Lead Coder / Project Creator
   - **A1A2J2**: Co-founder / Secondary Coder / Lead Asset Creator
   - **cat2d430**: Tester

  ### AI Systems
   SuperFokus was developed with significant implementation, architectural, and technical assistance from:
   - **Gemini Models** (by Google): Gemini 3.1 Pro Preview, Gemini 3 Flash, Gemini 2.5 Pro/Flash/Lite.
   - **Claude Models** (by Anthropic): Claude Haiku 4.5, Claude Sonnet 4.6.
   - **GitHub Copilot / Other Models**: ChatGPT-4.1, GPT 5 Mini, Qwen 3 Coder 8B, Qwen 3 32B, Raptor Mini, Mai Code 1 Flash.