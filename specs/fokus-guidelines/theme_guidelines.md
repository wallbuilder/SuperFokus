# Adding a SuperFokus theme

A theme is ready when you can preview it, save it, restart the app, and switch away from it while a session keeps running. Check the dashboard and the other Electron windows. Each window renders its own HTML and CSS.

## Register the theme

- [ ] Choose a stable ID such as `minimalist`. Use it for the stored value, the radio button value, both header-toggle options, and the body class `minimalist-mode`. Existing profiles store these IDs in `themeMode`, `customToggleState1`, and `customToggleState2`.
- [ ] Add the header label to `modeLabels` and the readable name to `modeNames`. The window theme helper uses `modeNames` to recognize theme classes. [Theme registry](../../src/renderer/ui/theme/theme-config.js)
- [ ] In **Customization → Themes**, add the radio button and an option in both **Toggle 1** and **Toggle 2**. Wire up startup selection, live preview, Save, Discard, and header-toggle synchronization. If the new palette is dark, check the `isDark` value sent to other windows. [Settings markup](../../index.html) · [Theme controls](../../src/renderer/ui/theme/theme-ui.js) · [Theme engine](../../src/renderer/ui/theme/theme-engine.js)

## Make the palette readable in every window

| Surface | What to check |
| --- | --- |
| Dashboard | Define the page and header gradients, surfaces, headings, body and secondary text, borders, input colors, and accent on the theme’s body class. Inspect Quick Look, Quick Start, Workflows, and the progress subtitle at desktop and narrow widths. |
| Controls and settings | Check labels against their actual backgrounds, especially the lightest part of a gradient. Tab through buttons, the mode picker, text inputs, and toggles. Keyboard focus, selected options, disabled controls, and paused timers should be distinguishable. |
| Mini-timer | Check the timer digits, mode label, progress bar, and pause/resume icon. Open it after selecting the theme, then switch themes while it is already open. |
| Reminder and break windows | Check the message, countdown, and action button in a regular reminder and a fullscreen break. Verify that switching back to Light restores their original colors. |

For a Cyber variant, define `--cyber-ink` and `--cyber-muted` in the auxiliary palette stylesheet. The `cyber-` prefix enables the shared Cyber styles in those windows. For another theme family, define its surfaces and foregrounds in the window styles that consume them. [Window palettes](../../src/renderer/ui/theme/window-palettes.css) · [Mini-timer](../../src/renderer/ui/timer-window.html) · [Reminder](../../src/renderer/ui/popup.html) · [Fullscreen break](../../src/renderer/ui/fullscreen-popup.html)

## Switch themes during a session

- [ ] Use the existing `applyTheme` and `set-theme` paths. The shared `applyWindowTheme` helper paints the target palette before revealing it. Keep the title, tiles, gradients, text, icons, and borders on the same transition. [Window theme helper](../../src/renderer/ui/theme/window-theme.js) · [Transition styles](../../src/renderer/ui/theme/theme-transition.css)
- [ ] Switch to the new theme and back using both the header and Customization. Try several quick switches. The final selection, radio button, and header label should agree.
- [ ] With reduced motion enabled, the palette should change immediately. On restart, the saved palette should appear directly.
- [ ] Pause a session, switch themes, and resume it. Check the same session is selected in Quick Look and the mini-timer still shows the correct time and controls.

## Verify the change

Add the new ID to the theme-pair test and its expected window colors. Include it in the Quick Look layout checks. The tests cover the rendered transition, rapid switches, reduced motion, and desktop and narrow layouts. [Theme transition tests](../../tests/e2e/theme-transition.spec.js) · [Quick Look tests](../../tests/e2e/quick-look.spec.js)

Run the focused checks from the repository root, then run the full suite with `npm test`.

```sh
npx playwright test tests/e2e/theme-transition.spec.js tests/e2e/quick-look.spec.js tests/e2e/settings-persistence.spec.js --workers=1
```
