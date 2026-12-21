# SF checklist

Unchecked tasks are open ("[ ]"). Checked tasks are complete ("[X]").

## DASHBOARD AND HEADER

- [x] Rewrite the Dashboard descriptions to explain what each mode helps you do.
  - Repeating Reminders — Get regular nudges to stay on track.
  - Pomo Style — Build a rhythm of focused work and breaks.
  - Micro-Task Sprint — Give each task its own countdown.
  - Flow State — Work at your own pace and track your focus time.
  - Health Mode — Get reminders to rest your eyes and check your posture.
  - Workflows — Combine multiple focus modes into one automated session.

- [x] Fade the SuperFokus header text to 40% opacity on hover in every theme.
  Use a 200 ms transition and restore full opacity when the pointer leaves.

- [x] Add an optional date and time display in Customization, off by default.
  Place it on the right just before the theme toggle. Follow the system's
  12/24-hour format and hide the date first when space is tight.

## MODE SETUP AND LIVE SUMMARIES

- [x] Show a live summary before starting each mode, following Repeating Reminders.
  Update it as settings change. These are examples, not fixed schedules.
  - Repeating Reminders — Every 15 minutes · 5 reminders · 1h 15m total
  - Pomo Style — 4 focus sessions · 3 breaks · 1h 55m total
  - Micro-Task Sprint — 6 tasks · 2 minutes each · 12 minutes total
  - Flow State — Track your focus until you stop the session.
  - Health Mode — Eye reminders every 20 minutes · Posture checks every 30 minutes
  - Workflows — 3 modes · 2 breaks · Estimated duration of 2h 30m

- [x] Make Pomo Style blocks draggable using the same interaction as Workflows.

- [x] Simplify Health Mode setup. Explain what each reminder does and when it appears.

- [x] Add small looping illustrations beside each Health Mode feature, with short
  captions underneath. Use still illustrations when reduced motion is enabled.
  - Eye Saver — Show someone looking away from the monitor at a distant object.
  - Posture Check — Show a side view of someone moving from slouching to sitting upright.

- [x] Rename "Total Estimated Duration" to "Estimated duration" in Workflows.

## REPEATING REMINDERS

- [x] Stack "Keep reminding me" below "Remind me every" at all window widths.

- [x] Default popup close time to 3 seconds for new configurations and presets
  without a saved duration. Preserve explicitly saved durations.

- [x] Add "Close all reminder popups together" to Popup settings, on by default.
  Save it globally, independent of presets. Make it the only editable reminder
  setting during an active session.
  - Help text — Clicking "Close now" dismisses all open repeating reminder popups.
  When enabled with multiple reminders open, label the button "Close all".
  Otherwise show "Close now" and dismiss only that popup. Each popup still
  expires independently. Never dismiss popups from other modes.

## PRESET MANAGEMENT

- [x] Require unique preset names within each mode, including built-in names.
  Trim leading and trailing spaces and compare names without regard to case.
  Allow the same name in different modes.
- [x] Protect built-in presets from updates and deletion. Offer these actions so
  users can save copies without overwriting the original.
  - Unsaved configuration — Save New Preset
  - Built-in preset, unchanged or modified — Save New Preset
  - Saved custom preset, unchanged — Save New Preset, Delete
  - Saved custom preset, modified — Update, Save New Preset, Delete

## FOKUS STATS AND SESSION HISTORY

- [x] Fix session tracking before expanding Fokus Stats. A session runs from Start
  until manual stop or automatic completion. Store durations in seconds and
  round only for display. Exclude pauses and count overlapping focus time once.
  Show one expandable history entry per session with start and end times,
  duration, mode and completion status. Group the details as follows.
  - Repeating Reminders — One session with the reminder count and interval.
  - Pomo Style — One session with individual work blocks and breaks.
  - Micro-Task Sprint — One session with individual tasks.
  - Workflows — One session with expandable stages.
  - Health Mode — Separate health activity, excluded from focus totals.

- [x] Expand Fokus Stats. Lead with focus time today, sessions completed,
  current streak and daily goal progress.
  Below those, show weekly and monthly charts, an activity heatmap, average
  session duration, mode breakdown and most-used mode, personal records
  including longest uninterrupted session, completed versus interrupted
  sessions and Session History.

## THEMES AND TRANSITIONS

- [x] Darken Dark Mode while keeping its navy palette.
  Background #0D111B · Container #141A28 · Inputs #1C2538
  Borders #303B50 · Primary text #F1F5F9 · Secondary text #A8B3C7

- [x] Add Ice and Minimalist themes.
  - Ice — Available year-round. Use frosted surfaces, soft blue shadows and
  gentle blue gradients. Background #EAF6FC · Cards #F8FDFF · Primary text
  #173B52 · Accent #087DA8 · Borders #BADCEB
  - Minimalist — Use subtle shadows, restrained colors and no gradients.
  Background #F7F7F7 · Cards #FFFFFF · Primary text #242424
  Accent #404040 · Borders #E2E2E2

- [x] Add theme transition choices. Offer Slide from left, Slide from right,
  Fade and No transition. Keep the existing transition as the default.
  Aim for 400 ms for animated transitions and honor system reduced motion.

- [x] Fix low contrast in expanded Dark Mode dropdowns on Windows.
  Verified the open Repeating Reminders > Preset menu and checked the
  colors of all 16 dropdowns in Electron, including disabled options.
  Light and all four Cyber themes retained their original colors.

## CUSTOMIZATION CONTROLS

- [x] Outline the Customization modal and logical groups with subtle 1px
  theme-aware borders. Keep stronger Cyber outlines. Avoid boxing every setting.

- [x] Highlight tabs on hover while keeping text fully opaque. Make the selected
  tab visually distinct from a hovered tab.
  - Light — Soft purple tint
  - Dark — Soft accent glow
  - Cyber themes — Matching neon glow
  - Ice — Soft blue highlight
  - Minimalist — Light grey highlight

- [x] Put "Save" on the left (35%) and "Save and Close" on the right (65%) in
  Theme settings. Make "Save and Close" the primary action.
  Save applies changes and leaves the modal open. Save and Close applies
  changes and returns to the previous screen. The X discards unsaved previews.

## SITE BLOCKER

### Essential

- [x] Make Site Blocker visually distinct from every other option in the sidebar.
  Give it a dedicated card between Fokus Stats and Customization. Replace the
  padlock with a shield. Use extra padding, a subtle accent background and
  outline, and a soft glow when active. Match every theme.
  Show live status below the title, e.g. "Active · 6 websites blocked".

- [x] Redesign the Site Blocker modal around the user's choices. Start with a
  "Website blocking" switch and the current status. Follow with the mode,
  website count and editable list. Group less common controls under
  "Specific pages", "Advanced settings" and "Setup instructions".
  Put the live summary above "Save and Apply" and keep "Clear all blocks"
  accessible below it.

- [x] Replace the mode dropdown with two selectable cards under "What would you
  like to do?" Make the selected mode clear in every theme.
  - Block sites — Block selected websites and allow everything else.
  Recommend this for everyday use.
  - Allow only — Allow selected websites and block everything else.
  Recommend this for strict focus sessions. Warn users about the restriction
  before applying it. Update list labels and help text to match the mode.

- [x] Replace the one-per-line text boxes with editable lists for websites and
  specific pages. Show a count and give each entry Edit and Remove actions.
  Add entries with Enter or the + button. Clean up pasted addresses, flag
  invalid entries and detect duplicates. Preserve bulk input through
  "Add multiple websites" and provide search for longer lists.

- [x] Keep the sidebar, Dashboard Quick Look and modal in sync with the blocking
  service. Show success only after the service confirms the change. Keep the
  last confirmed status visible while edits are pending. Pair colors with text.
  - Grey — Inactive
  - Animated indicator — Applying changes…
  - Green — Blocking active
  - Amber — Setup required
  - Red — Couldn't apply changes
  - Theme accent — Changes pending

### High priority

- [x] Turn technical setup instructions into a collapsible checklist with a
  progress count, e.g. "Setup requirements · 2/3". Show only the steps needed
  for the selected mode, such as adding websites, granting administrator
  permission or configuring the browser. Put detailed proxy, DNS and cache
  guidance behind "View setup instructions". Distinguish automatic checks
  from steps the user must confirm manually.

- [x] Separate "Turn off blocking" from "Clear all blocks". Turning blocking off
  keeps the website list. Clearing all blocks removes all blocking rules
  after confirmation. Keep this recovery action easy to find but visually
  secondary to "Save and Apply".

- [x] Show a live summary of what will happen when changes are applied. Update
  the mode, counts and wording as the user edits the rules.
  - Block sites — 6 websites will be blocked. All other websites will remain accessible.
  - Allow only — Only 4 websites will be accessible. All other websites will be blocked.

### Medium priority

- [x] Add quick collections for Social media, Entertainment, Gaming and Shopping.
  Preview the websites before adding them. Let users save and reuse custom
  collections through the preset system, e.g. Studying, Exam preparation,
  Deep work, No social media or Distraction-free mornings.

### Future update

- [ ] Replace "Continue running even if other Fokus Modes are active" with
  "When should blocking run?" Offer "Until I turn it off", "During Fokus
  sessions", "For a set duration" and "On a schedule". Update the blocking
  service to support each option alongside the UI changes.

## ABOUT SUPERFOKUS, CREDITS AND TUTORIAL

- [x] Overhaul the "About SuperFokus" section in the sidebar

- [x] Credits should still have its own dedicated page, separate from About SuperFokus.

- [x] After the first tutorial run (on first ever app boot), offer tutorial replay only in Customization > Advanced.
  Ask for confirmation before replaying. Use temporary settings during the
  tutorial and restore the user's configuration on completion or early exit.
  - Title — Replay live tutorial?
  - Message — Walk through SuperFokus again with an interactive demonstration
  of its features. Your saved settings and presets will be preserved.
  - Buttons — Cancel | Start Tutorial

## Final review

After completion of all tasks, go through the app and fix all loose ends and security vulnerabilities.

Automated Windows checks and installer packaging passed. Hold distribution pending
the native rebuild, live blocker checks and clean install, upgrade and uninstall
tests listed in [Windows verification](WINDOWS-VERIFICATION.md).
