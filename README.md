# KHARBESH | خربش! — v0.5.0-alpha.1

**Experimental rebuild, not the final production release.** This archive is a new modification of the provided v0.4.0 source, not a recovered copy of the previous Deep Research archive.

## النشر التجريبي
1. احتفظ بنسخة احتياطية من مستودع GitHub الحالي. فك الضغط وارفع محتويات المجلد `DoodleClub` إلى فرع تجريبي أولاً. ملفات الموقع موجودة في `docs/`.
2. Firebase Console → Authentication → Sign-in method → Anonymous: Enable. تحقق من إعدادات مشروع `kharbesh-1d096` ومن النطاق `i-kw2.github.io` في Authorized domains إذا تطلبه إعداد Authentication.
3. Realtime Database → Rules: راجع واختبر `database.rules.json` باستخدام Emulator قبل نشرها. لا تستبدل قواعد الإنتاج المقفلة إلا بعد نجاح الاختبارات. استخدم قاعدة اختبار منفصلة إن أمكن.
4. GitHub Pages → Settings → Pages: Deploy from a branch → main → /docs بعد إتمام الاختبار. الرابط المقصود: https://i-kw2.github.io/kharbesh/.
5. افتح الموقع عبر HTTPS. لا يلزم تشغيل Python أو Render أو npm في النسخة المنشورة. تستخدم الواجهة Firebase SDK 11.10.0 من CDN؛ يتطلب تحميل المكتبات اتصالاً بالإنترنت.
6. اختبر إنشاء غرفة والانضمام من متصفحات/أجهزة مختلفة، واستعمل 3–10 لاعبين. لا تستخدم نافذتين بنفس هوية Anonymous Auth لاختبار لاعبين مختلفين؛ استعمل متصفحات/ملفات تعريف مختلفة.

## What changed
- Preserved original HTML, CSS, assets, drawing tools, animations, UI and legacy source.
- Replaced the custom WebSocket connection with Firebase Auth + RTDB transport; room-code reservation uses a transaction. Host handles validated commands and publishes separate per-UID snapshots.
- Ported basic shared, individual and random impostor modes, private word/role views, scores, voting, guessing, settings, drawing/undo/redo, spectator views, invitations, kick/delete and same-UID resume.
- Local QR generation with MIT-licensed QRCode code. Presence uses `.info/connected`, `onDisconnect` and `.info/serverTimeOffset`.
- The previous Python game/server, documentation and tests are retained in `legacy/` for reference, not used by the published frontend. `Kharbesh-Studio.html` is retained unchanged.

## Known blockers / not production-ready
- Advanced party modes (including solo, albums, animations, moderation) are **not ported**; their UI/source are retained and selection is explicitly rejected with an Arabic message.
- Host migration is **not implemented**; gameplay pauses if the host disconnects, until that host reconnects. The owner should explicitly delete rooms before leaving. Multi-tab host concurrency, automatic abandoned-room cleanup and robust offline command recovery are not implemented.
- Per-stroke commands use normalized coordinates, but full authorized snapshots are rewritten on each command, not efficient incremental drawing sync; Spark quota/load performance is unverified.
- Host client can inspect secret state and cheat. Rules separate client views but do not fully prevent abusive room creation, command spam or malicious hosts. Rules require Emulator and adversarial testing. They are experimental; do not publish to a production database without review.
- No live Firebase, multi-device, Emulator, browser rendering, deployment, load or bandwidth tests were performed. No remote settings were changed. No paid services were added.

See `TEST_REPORT.md` and `SECURITY.md` for scope and limitations.
