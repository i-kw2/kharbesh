# v0.4.0 local verification

Passed locally on Linux with Python 3.12 and Chromium 133.

- Python compilation and Node syntax check.
- tests/test_game.py with a local server and TEST_URL set to its origin. WebSockets, 3–10 players, rejected 11th, role checks, shared and individual rounds, undo/redo, voting, reconnect, kick and QR PNG response.
- tests/test_release.py with an isolated aiohttp server. Foreign origin rejection, malformed input, disallowed name markup, two rooms, private custom words, one random mode selection, two impostors, successful guess, scoring, hard category, tie, eraser and brush extremes, invalidated token, host transfer with simulated elapsed time and limiter unit check. Some actions exercise server functions directly.
- tests/test_browser.py with Playwright, TEST_URL and CHROMIUM_PATH. Four contexts, custom list, simulated touchscreen tap, resize, DPR, drawing, live anonymous viewer, voting and results. CI workflow included but not executed on GitHub.
- With a fresh local server on port 8174, python tests/test_load.py received 300 strokes across 10 clients and a viewer in 8.93 seconds. Short loopback smoke test only.

Pending Windows launcher verification, real Android/iOS/Safari and TV, audible playback, long sessions, constrained networks, guess timeout and wrong-answer browser flow, reconnect during erasing, public TLS/QR, production proxy and abuse testing. No hosted deployment. See OPERATIONS.md for runtime limitations.

## v0.4.0 browser tests

Run pip install -r requirements.txt playwright and python -m playwright install chromium. Run python tests/test_party.py and python tests/test_release.py with no external server. With python server.py running on port 8080 run python tests/test_game.py and python tests/test_browser.py. Use a fresh server on port 8174 for python tests/test_load.py. CHROMIUM_PATH selects an installed Chromium. CI definition in .github/workflows/ci.yml.

PASS local headless Chromium using three player contexts and a fourth TV context from the lobby through every extra mode, album and reset. Synthetic input via page controls and pointer events. Normal, Knock-Off, Animation, Exquisite Corpse, Story, Missing Piece, Secret, Score, Sandwich and Background used three stages each. Icebreaker and Complement used four, Co-op six, Masterpiece one and Solo one with five editable frames. The test asserted TV state isolation during tasks, completed album content, matching sample score and five frames decoded from the exported GIF. Basic mode browser test checked reveal portrait and anonymous viewer, then drawing, voting and result. No emoji codepoints in UI sources. Separate HTML preview tested for lobby and both roles.

These are automated smoke tests. Not verified with human groups, multiple physical devices, external hosting, large albums or every timer and settings combination. Manual checks recommended for orientation, network loss, audible cues, semantic scoring, animation quality and tablet stylus behavior. No GitHub account or deployment attached.

## v0.4.0 additions • local runs

- PASS tests/test_studio.py. Actual Chromium canvas pixels after mouse drag, synthetic touchscreen tap, worker flood fill, new color over an existing fill, Undo and Redo, reload and session resume, custom color, eyedropper, polygon closure, line snap after zoom, separate frames, viewport width, host deletion. Additional raster assertions covered thin and thick rectangles and ellipses, forward and reverse directions, half opacity and five aspect ratios (40 cases), plus a tiny nested region.
- PASS tests/test_sync.py. Three players plus TV. QR destination compared to the ordinary invitation URL. Direct join and read-only settings. CDP two-finger zoom with no unwanted ink. Uncommitted preview stayed local. All four canvases showed the same inside and outside pixels after ten consecutive fills. A subsequent player could not undo the previous turn.
- PASS tests/test_config.py. All 12 custom task flows plus presets, count calculations, server timer modes, layer selection, secret task suppression, moderation queue and rejection, authorization, score toggling, 100-point team win plus 50 per correct voter, expiry, cancellation, replay denial and room deletion. Some checks use direct engine calls.
- PASS tests/test_fx.py. Chromium OfflineAudioContext rendered distinct non-silent entry, start, double heartbeat, reveal, win and loss signals. Muted render was silent. Simulated countdown emitted five pulse events. Verified victory particles, spectator anonymity and reduced motion. No listening test on physical speakers.
- PASS Kharbesh-Studio.html opened from disk. A user-drawn ellipse filled with red exported as a 1200 by 800 PNG with the expected center color. The local effects controls started an AudioContext and triggered the verdict and particles.
- Remaining limits include physical phone, tablet and TV tests, actual QR camera scanning, large and prolonged sessions, every possible combination of settings, and public hosting. The anti-alias tolerance may treat very similar colors as connected. Use closed contours with visible contrast. Smoke timings depend on the test machine.
