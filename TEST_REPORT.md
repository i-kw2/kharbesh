# v0.5.0-alpha.1 — local checks

| Check | Result |
|---|---|
| Node syntax check of all docs/*.js and docs/*.mjs | PASS |
| tests/test_firebase_core.cjs: shared/individual/random, 5 simulated members, 2 impostors, reveal/draw/undo/redo/vote/results/reset, spectator secrecy, permissions | PASS |
| Local QR generation with mocked canvas | PASS (not physical scanning) |
| database.rules.json JSON parse | PASS (not a Firebase rules compile) |
| Firebase Emulator, live auth/database, cross-device gameplay, browser UI, host failover, advanced modes, quota/load | NOT TESTED / not implemented where noted |

Reproduce: `node tests/test_firebase_core.cjs` and `node --check docs/firebase-room.js`.
