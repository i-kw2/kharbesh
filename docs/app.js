"use strict";
const $ = (s) => document.querySelector(s),
  app = $("#app"),
  colors = [
    "#ef4444",
    "#ff922b",
    "#ffd43b",
    "#35b779",
    "#36c9e6",
    "#3869ef",
    "#9b51e0",
    "#ffffff",
    "#9096a4",
    "#202036",
  ];
const backend = (window.DOODLE_BACKEND || location.origin).replace(/\/$/, "");
const params = new URLSearchParams(location.search);
let ws,
  state = null,
  session = null,
  pending = null,
  retry = 0,
  layoutKey = "",
  sound = true,
  audio = null,
  brush = { color: colors[9], size: 12, alpha: 1, erase: false },
  activeStroke = null,
  activeCanvas = null,
  lastSend = 0,
  clockOffset = 0,
  oldPhase = "",
  oldRound = 0;
try {
  session = JSON.parse(sessionStorage.getItem("doodleSession") || "null");
  if (params.get("room") && session?.code !== params.get("room").toUpperCase())
    session = null;
  if (params.get("watch") === "1" && session && !session.spectator)
    session = null;
} catch {}
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
function toast(t) {
  const el = $("#toast");
  el.textContent = t;
  el.style.display = "block";
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.style.display = "none"), 3200);
}
document.addEventListener("pointerdown", unlock);
document.addEventListener("keydown", unlock);
try {
  sound = localStorage.kharbeshSound !== "off";
} catch {}
$("#full").innerHTML = ic("maximize");
soundUI();
$("#sound").onclick = () => {
  sound = !sound;
  soundUI();
  try {
    localStorage.kharbeshSound = sound ? "on" : "off";
  } catch {}
  unlock();
  tone("tick");
};
$("#full").onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else
    document.documentElement
      .requestFullscreen?.()
      .catch(() => toast("ملء الشاشة غير مدعوم"));
};
function send(d) {
  if (ws?.readyState === 1) {
    if (
      state?.phase === "task" &&
      d.type === "stroke" &&
      state.task?.cursor != null
    )
      d.cursor = state.task.cursor;
    if (state?.phase === "task" && d.type === "frame" && $("#done")?.disabled)
      return false;
    if (state?.phase === "task") {
      if (d.type === "done") clearTimeout($("#entry")?.delay);
      d.step = state.step;
      if (d.type === "done") d.text = $("#entry")?.value || "";
    }
    if (d.type === "done") tone("done");
    else if (d.type === "settings") tone("tick");
    ws.send(JSON.stringify(d));
    return true;
  }
  toast("الاتصال غير متاح، حاول مرة أخرى");
  return false;
}
function connect(d) {
  pending = d || pending;
  if (ws?.readyState === 1) {
    if (pending) {
      send(pending);
      pending = null;
    }
    return;
  }
  if (ws?.readyState === 0) return;
  if (
    !/^https?:\/\//.test(backend) ||
    (location.protocol === "https:" && !backend.startsWith("https:"))
  ) {
    toast("اضبط رابط الخادم HTTPS في config.js");
    return;
  }
  ws = new WebSocket(backend.replace(/^http/, "ws") + "/ws");
  $("#status").textContent = "◌ جاري الاتصال";
  ws.onopen = () => {
    $("#status").textContent = "● متصل";
    retry = 0;
    if (pending) {
      send(pending);
      pending = null;
    } else if (session) send({ type: "resume", ...session });
  };
  ws.onmessage = (e) => {
    let m = JSON.parse(e.data);
    if (m.type === "invitation") {
      showInvite(m);
      return;
    }
    if (m.type === "deleted") {
      resetHome("تم حذف الغرفة");
      return;
    }
    if (m.type === "session") {
      if (params.has("invite")) {
        params.delete("invite");
        history.replaceState(
          null,
          "",
          location.pathname + "?" + params.toString(),
        );
      }
      session = {
        code: m.code,
        token: m.token,
        spectator: params.get("watch") === "1" || lastAction === "spectate",
      };
      sessionStorage.setItem("doodleSession", JSON.stringify(session));
    } else if (m.type === "state") {
      if (state?.hostOnline && m.state.hostOnline === false)
        toast("انقطع اتصال المضيف");
      if (
        state?.hostName &&
        m.state.hostName &&
        state.hostName !== m.state.hostName
      )
        toast("انتقلت إدارة الغرفة إلى " + m.state.hostName);
      if (
        (state?.phase === "lobby" &&
          m.state.phase === "lobby" &&
          m.state.count > state.count) ||
        (!state && m.state.phase === "lobby" && lastAction === "join")
      )
        tone("join");
      state = m.state;
      if (session) {
        session.spectator = state.spectator;
        sessionStorage.setItem("doodleSession", JSON.stringify(session));
      }
      clockOffset = state.serverTime * 1000 - Date.now();
      render();
    } else if (m.type === "error") {
      pendingInk = [];
      paintAll();
      toast(m.message);
      if (m.expired && session) {
        session = state = null;
        layoutKey = "";
        home();
        sessionStorage.removeItem("doodleSession");
      }
    } else if (m.type === "kicked") {
      session = null;
      state = null;
      sessionStorage.removeItem("doodleSession");
      layoutKey = "";
      home();
      toast("تم إخراجك من الغرفة");
    }
  };
  ws.onclose = (e) => {
    if (e.code === 4001) {
      session = state = null;
      sessionStorage.removeItem("doodleSession");
      layoutKey = "";
      home();
      toast("الجلسة مفتوحة في نافذة أخرى");
    }
    $("#status").textContent = "● غير متصل";
    if (session) setTimeout(() => connect(), Math.min(8000, 800 * ++retry));
  };
  ws.onerror = () => {
    if (!session) toast("تعذر الوصول إلى الخادم. تحقق من الإعدادات.");
  };
}
let lastAction = "";
function enter(type) {
  let name = $("#name").value.trim(),
    code = $("#room").value.trim().toUpperCase();
  if (type !== "spectate" && !name) {
    toast("اكتب اسمك أولاً");
    return;
  }
  if (type !== "create" && !/^[A-Z0-9]{5}$/.test(code)) {
    toast("اكتب كود الغرفة المكون من 5 أحرف");
    return;
  }
  lastAction = type;
  connect({
    type,
    name,
    code,
    avatar: chosen,
    invite: type === "join" ? params.get("invite") : null,
  });
}
function link(watch = false) {
  let u = new URL(location.href);
  u.search = "";
  u.hash = "";
  u.searchParams.set("room", state.code);
  if (watch) u.searchParams.set("watch", "1");
  return u.href;
}
async function copy(t) {
  try {
    await navigator.clipboard.writeText(t);
    toast("تم نسخ الرابط");
  } catch {
    prompt("انسخ الرابط", t);
  }
}
const modes = Object.fromEntries(
  Object.entries(catalog)
    .slice(0, 3)
    .map(([key, [icon, name]]) => [key, [ic(icon), name]]),
);
function settingsHTML(s) {
  return `<h3>${ic("settings")} إعدادات الجولة</h3><div class="modegrid">${Object.entries(
    modes,
  )
    .map(
      ([k, [icon, n]]) =>
        `<button class="mode ${s.mode === k ? "selected" : ""}" data-mode="${k}"><strong>${icon}</strong>${n}</button>`,
    )
    .join(
      "",
    )}</div><div class="grid2"><label>الفئة<select data-setting="category">${["عشوائي", "حيوانات", "أكل", "أشياء", "أماكن", "مواصلات", ...(state.categories || [])].map((c) => `<option ${s.category === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label><label>وقت الرسم (ث)<select data-setting="seconds">${[15, 30, 45, 60, 90, 120, 180].map((n) => `<option ${n === s.seconds ? "selected" : ""}>${n}</option>`).join("")}</select></label><label>وقت التصويت (ث)<select data-setting="voteSeconds">${[15, 30, 45, 60, 90].map((n) => `<option ${n === s.voteSeconds ? "selected" : ""}>${n}</option>`).join("")}</select></label><label>عدد الجولات<select data-setting="rounds">${Array.from({ length: 10 }, (_, i) => `<option ${i + 1 === s.rounds ? "selected" : ""}>${i + 1}</option>`).join("")}</select></label><label>عدد الدخلاء<select data-setting="impostors">${[1, 2].map((n) => `<option ${n === s.impostors ? "selected" : ""}>${n}</option>`).join("")}</select></label></div>`;
}
function extras(s) {
  return `<div class="grid2">
<label>الصعوبة<select data-setting="difficulty" ${state.categories?.includes(s.category) ? "disabled" : ""}>${[
    ["easy", "سهل"],
    ["medium", "متوسط"],
    ["hard", "صعب"],
  ]
    .map(
      ([k, v]) =>
        `<option value="${k}" ${s.difficulty === k ? "selected" : ""}>${v}</option>`,
    )
    .join("")}</select></label>
<label>فرصة الدخيل<select data-setting="guess"><option value="0">بدون تخمين</option><option value="1" ${s.guess ? "selected" : ""}>تخمين خلال ١٥ ثانية</option></select></label></div>
<details><summary>${ic("plus")} أضف فئة خاصة</summary><p class="sub">اكتب من ٣ إلى ٦٠ كلمة، كل كلمة بسطر أو افصلها بفاصلة. حفظ نفس الاسم يستبدل كلماته. الصعوبة للفئات الجاهزة فقط.</p><input id="cat" maxlength="20" placeholder="اسم الفئة"><textarea id="words" rows="4" maxlength="2040" placeholder="دلة، فنجال، تمر"></textarea><button id="saveCat" class="secondary">حفظ واختيار الفئة</button></details>
<p class="sub">الفريق الفائز يكسب ١٠٠ نقطة لكل لاعب، والتصويت الصحيح يضيف ٥٠ نقطة. التعادل لصالح الدخلاء. من ٥ لاعبين تقدر تختار دخيلين ويكفي كشف واحد. إذا فعّلت التخمين، للدخيل المكشوف محاولة وحدة يقلب فيها النتيجة.</p>`;
}
function bindSettings() {
  if ($("#saveCat"))
    $("#saveCat").onclick = () =>
      send({
        type: "custom",
        name: $("#cat").value.trim(),
        words: $("#words")
          .value.split(/[,،\n]/)
          .map((x) => x.trim())
          .filter(Boolean),
      });
  document
    .querySelectorAll("[data-mode]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          send({ type: "settings", settings: { mode: b.dataset.mode } })),
    );
  document.querySelectorAll("[data-setting]").forEach(
    (b) =>
      (b.onchange = () =>
        send({
          type: "settings",
          settings: {
            [b.dataset.setting]: ["category", "difficulty"].includes(
              b.dataset.setting,
            )
              ? b.value
              : typeof state.settings[b.dataset.setting] === "boolean"
                ? b.value === "1"
                : Number(b.value),
          },
        })),
  );
}
function boardHTML(key) {
  return `<div class="board"><canvas data-board="${esc(key)}" width="${W}" height="${H}"></canvas><span class="tag">${key === "shared" ? "الرسمة المشتركة" : esc(key)}</span></div>`;
}
let frame = 0;
function paintAll() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    if (state) paintBoards();
  });
}
window.addEventListener("resize", paintAll);
function draw(s) {
  app.innerHTML = `<section class="panel"><div class="row spread"><h2>${ic("pencil")} جولة ${s.round} / ${s.settings.rounds}</h2><div class="timer" id="timer">--</div></div><span class="pill">${modes[s.mode][1]}</span>${s.secret ? `<div class="secret ${s.impostor ? "danger" : ""}"><small>${s.impostor ? "دورك سري" : "الكلمة السرية"}</small><h2>${esc(s.secret)}</h2></div>` : ""}<p id="progress" class="sub"></p><div class="boards">${Object.keys(s.boards).map(boardHTML).join("")}</div>${s.canDraw ? toolsHTML() : `<p class="sub">${s.spectator ? "شاشة المشاهدة • الرسامين مجهولين" : "انتظر دورك أو انتهاء باقي اللاعبين"}</p>`}${s.host ? '<button id="end" class="pink">إنهاء اللعبة</button>' : ""}</section>`;
  if (s.canDraw) bindDraw();
  if (s.host)
    $("#end").onclick = () => {
      if (confirm("إنهاء اللعبة؟")) send({ type: "end" });
    };
}
function voting(s) {
  app.innerHTML = `<section class="panel"><div class="row spread"><h2>${ic("search")} منو الدخيل؟</h2><div class="timer" id="timer">--</div></div><p id="progress" class="sub"></p><div class="boards">${Object.keys(s.boards).map(boardHTML).join("")}</div>${s.spectator ? "<p>بانتظار تصويت اللاعبين...</p>" : s.hasVoted ? `<p>${ic("check")} تم التصويت</p>` : `<div class="row">${s.choices.map((c) => `<button class="voteBtn" data-vote="${esc(c.id)}">${esc(c.label)}</button>`).join("")}</div><p class="sub">لا يمكنك التصويت لنفسك.</p>`}</section>`;
  document
    .querySelectorAll("[data-vote]")
    .forEach(
      (b) => (b.onclick = () => send({ type: "vote", target: b.dataset.vote })),
    );
}
function guess(s) {
  app.innerHTML = `<section class="panel"><div class="row spread"><h2>فرصة أخيرة للدخيل</h2><div class="timer" id="timer"></div></div>
${s.canGuess ? '<form id="guess"><label>شنو الكلمة؟ عندك محاولة وحدة<input id="answer" required maxlength="32" autocomplete="off"></label><button class="wide green">تأكيد التخمين</button></form>' : "<p>انكشف دخيل! ننتظر تخمينه للكلمة.</p>"}
<div class="boards">${Object.keys(s.boards).map(boardHTML).join("")}</div></section>`;
  if (s.canGuess) {
    $("#guess").onsubmit = (e) => {
      e.preventDefault();
      send({ type: "guess", word: $("#answer").value.trim() });
    };
    $("#answer").focus();
  }
}
function results(s) {
  let r = s.result;
  app.innerHTML = `<section class="panel"><div class="winner"><h2>${ic("trophy")} ${r.guessed ? " الدخيل خمّن الكلمة وفاز!" : r.tie ? "تعادل التصويت وفاز الدخيل!" : r.caught ? " انكشف الدخيل!" : " الدخيل فاز!"}</h2><p>الكلمة: <b>${esc(r.word)}</b></p>${r.impostors ? `<p>الدخيل: ${esc(r.impostors.join("، "))}</p>` : ""}</div><div class="boards">${Object.keys(s.boards).map(boardHTML).join("")}</div>${r.authors?.length ? `<p>${r.authors.map((a) => esc(a.board + " — " + a.name)).join(" • ")}</p>` : ""}${s.scores?.length ? `<h3>${ic("trophy")} النقاط</h3>${s.scores.map((x) => `<div class="score"><b>${1 + s.scores.filter((y) => y.score > x.score).length} · ${esc(x.name)} ${x.bonus ? "<small>+٥٠ تصويت صحيح</small>" : ""}</b><b>${x.score}</b></div>`).join("")}` : ""}${s.host ? `${s.phase === "result" ? settingsHTML(s.settings) + extras(s.settings) + '<button id="next" class="wide green">الجولة التالية ←</button>' : ""}<button id="reset" class="wide secondary">العودة للغرفة</button>` : ""}</section>`;
  if (s.host) {
    bindSettings();
    if ($("#next")) $("#next").onclick = () => send({ type: "next" });
    $("#reset").onclick = () => send({ type: "reset" });
  }
}
function render() {
  const s = state;
  app.className = s.spectator ? "tv" : "";
  let k = JSON.stringify([
    s.phase,
    s.step,
    s.review?.length,
    s.phase === "review" ? s.vetted : null,
    s.task?.cursor,
    s.task?.preview,
    !!s.task,
    s.round,
    s.mode,
    s.categories,
    s.canGuess,
    s.canDraw,
    s.hasVoted,
    s.host,
    s.spectator,
    Object.keys(s.boards),
    s.phase === "lobby"
      ? [s.players, s.settings, s.count]
      : s.phase === "result" || s.phase === "final"
        ? s.settings
        : null,
    s.phase === "vote" ? s.choices : null,
  ]);
  if (k !== layoutKey) {
    if (activeStroke) {
      activeStroke = null;
      activeCanvas = null;
    }
    disposeInk();
    sizeBoard(s);
    layoutKey = k;
    document.body.dataset.phase = s.phase;
    document.body.classList.toggle("playing", s.phase !== "lobby");
    clearInterval(movie);
    clearInterval(slides);
    if (s.phase !== "lobby")
      document.querySelectorAll("dialog").forEach((x) => x.remove());
    if (s.phase === "lobby") lobby(s);
    else if (s.phase === "review") reviewUI(s);
    else if (s.phase === "reveal") reveal(s);
    else if (s.phase === "task") taskUI(s);
    else if (s.phase === "album") albumUI(s);
    else if (s.phase === "draw") draw(s);
    else if (s.phase === "vote") voting(s);
    else if (s.phase === "guess") guess(s);
    else results(s);
    roomActions(s);
  }
  if ($("#progress"))
    $("#progress").textContent = ["draw", "task"].includes(s.phase)
      ? `اكتمل ${s.done} من ${s.total}`
      : `صوّت ${s.voted} من ${s.total}`;
  syncTimer(s);
  paintAll();
  if (oldPhase !== s.phase || oldRound !== s.round || lastStep !== s.step) {
    cuePhase(s);
    oldPhase = s.phase;
    oldRound = s.round;
    lastStep = s.step;
    lastTick = -1;
    window.scrollTo(0, 0);
  }
  tick();
}
let lastTick = -1,
  lastStep = -1,
  lastDeadline = 0;
function tick() {
  if (!state || !$("#timer")) return;
  let t = Math.max(
    0,
    Math.ceil((state.deadline * 1000 - Date.now() - clockOffset) / 1000),
  );
  $("#timer").textContent =
    String(Math.floor(t / 60)).padStart(2, "0") +
    ":" +
    String(t % 60).padStart(2, "0");
  if (lastDeadline !== state.deadline) {
    lastDeadline = state.deadline;
    lastTick = -1;
  }
  if (t !== lastTick && state.deadline) timerFx(t);
  lastTick = t;
}
setInterval(tick, 200);
home();
$(".brand").onclick = (e) => {
  e.preventDefault();
  if (state) {
    if (confirm("مغادرة الغرفة؟")) {
      sessionStorage.removeItem("doodleSession");
      session = null;
      if (ws) {
        ws.onclose = ws.onmessage = null;
        ws.close();
        ws = null;
      }
      resetHome("غادرت الغرفة");
      $("#status").textContent = "جاهز";
    }
  }
};
if (session) connect();
else if (params.get("watch") === "1" && params.get("room")) enter("spectate");
