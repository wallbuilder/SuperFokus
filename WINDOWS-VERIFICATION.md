# SuperFokus Windows release review

**Release status — hold for isolated Windows installation and network tests.**

This report belongs to the Phase 7 commit on `windows`. To identify the exact revision, run
`git log -1 --format=%H -- WINDOWS-VERIFICATION.md` on this branch.

## Windows build

- Electron 45.8.2 and electron-builder 26.18.1, x64, NSIS.
- Local build output is `dist/SuperFokus Setup 1.0.0.exe`. The installer is unsigned. No signing certificate was configured.
- Installer SHA-256 is `7640CB363D1A72CC7557EF9E62F567160C2EF3E38916E7AB3F2346EC768DB2EB`.
- The package uses the per-user Electron data directory. Test profiles use isolated absolute paths. The archive excludes development profiles, test output and Rust build caches.
- The checked-in Windows bridge is included. The standalone native build failed at Cargo metadata because Cargo is unavailable. The Electron build and packaged tests succeeded with the existing bridge. Rebuild it on a Windows Rust/MSVC host before distribution.

## Checks

| Area | Evidence |
| --- | --- |
| Unit tests | `node --test tests/*.test.*` passed 11 tests for timing, overlap, midnight, archive recovery, HTTP and HTTPS handling, managed hosts entries and simulated proxy recovery. |
| Dashboard, modes and presets | `npm test -- --workers=2` passed 35 Electron tests across the full suite. Coverage includes Quick Start, Quick Look, timer synchronization, keyboard and pointer reordering, summaries, popup placement and preset protection. |
| Fokus Stats | A legacy profile retained its archive across two restarts. The suite covered more than 50 records, goals and interrupted sessions. |
| Appearance and help | Tests exercised all eight theme choices, expanded-option computed styles, previews, reduced motion, switching, persistence, tour replay, active reminders, keyboard guides and separate Credits. These checks do not cover every theme and window combination visually. |
| Site Blocker | Electron tests used simulated service responses for permission denial, restart, collections, bulk edits, off and clear. Proxy tests use an in-memory registry. HTTP can match paths. HTTPS needs whole-site rules. |
| Dependencies | Both `npm audit` and `npm audit --omit=dev` reported zero known vulnerabilities. `npm ci --dry-run --ignore-scripts` validated the lockfile. Build-tool dependency overrides were verified on Windows only. |
| Installer payload | `npm run dist` built the installer. 7-Zip reported trailing data around the embedded archive. The extracted executable, ASAR and unpacked blocker helper matched the build output by SHA-256. |
| Packaged app | Both `npm run test:package` cases passed with `SUPERFOKUS_PACKAGE_DIR` pointing to the extracted payload. Fresh launch at 100% and an existing profile at 150% each included a restart. The upgrade fixture kept the archive, theme, pin and workflow. A break-only workflow added zero focus seconds and Quick Start launched a reminder. |

## Remaining release gates

A disposable Windows desktop with administrator consent was unavailable. Keep the following checks open until they pass there.

1. Run NSIS for a clean install and for an upgrade over a prior installed build. Check shortcuts, data location, existing profiles and restart. The extracted-payload tests bypass installer actions.
2. Verify domain and HTTP page rules in both modes with a browser using Windows proxy settings. Check UAC approval and denial, an occupied proxy port, a pre-existing proxy, recovery after interruption, and a browser with its own DNS settings. Check that the sidebar, modal and Quick Look agree with actual enforcement.
3. Turn off, reapply, clear and uninstall. Compare the hosts file and proxy settings to the original snapshot. Confirm no app-owned rules or disabled network access remain. Test a read-only hosts file and verify a clear error without permission changes.
4. Verify native Windows menus visually, theme contrast across secondary windows and real display scaling. Check the GitHub link in a browser. Review signing and the native rebuild before publishing.

Scheduled blocking remains outside this release.
