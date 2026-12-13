// All cues are synthesized locally. Times are relative to the Web Audio clock.
const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let master = null,
  sceneId = 0,
  sceneTimers = [],
  transition = null;
function unlock() {
  try {
    if (!audio) {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      master = audio.createGain();
      master.gain.value = sound ? 0.78 : 0;
      master.connect(audio.destination);
    }
    if (audio.state === "suspended") audio.resume().catch(() => {});
  } catch {}
}
function tone(kind, strength = 0) {
  if (!sound || !master || document.hidden || audio.state === "closed") return;
  const start = audio.currentTime + 0.01;
  function note(t, hz, duration, volume = 0.11, end = hz, type = "sine") {
    const osc = audio.createOscillator(),
      gate = audio.createGain(),
      a = start + t;
    osc.type = type;
    osc.frequency.setValueAtTime(hz, a);
    osc.frequency.exponentialRampToValueAtTime(end, a + duration * 0.76);
    gate.gain.setValueAtTime(0.0001, a);
    gate.gain.exponentialRampToValueAtTime(
      volume,
      a + Math.min(0.015, duration * 0.18),
    );
    gate.gain.exponentialRampToValueAtTime(0.0001, a + duration);
    osc.connect(gate);
    gate.connect(master);
    osc.start(a);
    osc.stop(a + duration + 0.015);
    osc.onended = () => {
      osc.disconnect();
      gate.disconnect();
    };
  }
  function bell(t, hz, d = 0.42, v = 0.15) {
    note(t, hz, d, v);
    note(t, hz * 2, d * 0.57, v * 0.24);
  }
  switch (kind) {
    case "join":
      note(0, 365, 0.16, 0.14, 610);
      bell(0.095, 880, 0.38);
      bell(0.17, 1108, 0.36, 0.09);
      break;
    case "round":
      [392, 523, 659, 784].forEach((x, i) => bell(i * 0.105, x, 0.39));
      note(0.31, 196, 0.7, 0.14, 196, "triangle");
      bell(0.46, 1046, 0.62);
      break;
    case "pulse":
      for (const [offset, vol] of [
        [0, 0.33],
        [0.17, 0.21],
      ]) {
        note(offset, 142, 0.22, vol, 59, "sine");
        note(offset, 245, 0.09, 0.07 + 0.012 * strength, 106, "triangle");
      }
      break;
    case "reveal":
      note(0, 145, 0.68, 0.21, 46);
      note(0.22, 230, 0.58, 0.1, 520, "triangle");
      note(0.57, 122, 0.24, 0.25, 58);
      bell(0.72, 784, 0.5);
      break;
    case "win":
      [523, 659, 784, 1046, 1318].forEach((x, i) => bell(i * 0.098, x, 0.64));
      note(0.3, 261, 0.65, 0.13);
      break;
    case "lose":
      [392, 330, 261].forEach((x, i) =>
        note(i * 0.14, x, 0.39, 0.13, x * 0.92, "triangle"),
      );
      break;
    case "done":
      bell(0, 659, 0.19);
      bell(0.065, 988, 0.22);
      break;
    case "timeout":
      note(0, 392, 0.22, 0.11, 220);
      break;
    default:
      note(0, 680, 0.095, 0.075, 550);
  }
}
function soundUI() {
  const key = $("#sound");
  key.innerHTML = ic(sound ? "volume-2" : "volume-x");
  key.setAttribute("aria-pressed", String(sound));
  key.title = sound ? "كتم الصوت" : "تشغيل الصوت";
  if (master)
    master.gain.setTargetAtTime(sound ? 0.78 : 0, audio.currentTime, 0.01);
}
function after(ms, fn) {
  const n = sceneId;
  sceneTimers.push(
    setTimeout(() => {
      if (n === sceneId) fn();
    }, ms),
  );
}
function cleanScene() {
  sceneId++;
  sceneTimers.forEach(clearTimeout);
  sceneTimers = [];
  document.querySelectorAll(".verdict,.confetti").forEach((el) => el.remove());
  transition?.cancel();
}
function glide() {
  if (reducedMotion()) return;
  transition = app.animate(
    [
      { opacity: 0.35, transform: "translateY(12px)" },
      { opacity: 1, transform: "none" },
    ],
    { duration: 310, easing: "cubic-bezier(.22,1,.36,1)" },
  );
}
function confetti() {
  if (reducedMotion()) return;
  const shades = [
    "#ffcc57",
    "#ff94b7",
    "#6ed9ae",
    "#a68bff",
    "#fdf4dd",
    "#7cdcff",
  ];
  for (let i = 0; i < (innerWidth > 700 ? 86 : 48); i++) {
    const el = document.createElement("i"),
      left = i % 2 === 0,
      sign = left ? 1 : -1,
      travel = (15 + Math.random() * 72) * sign;
    el.className = "confetti";
    el.setAttribute("aria-hidden", "true");
    el.style.cssText = `left:${left ? -1 : 100}%;top:74vh;background:${shades[i % 6]};width:${6 + (i % 6)}px;height:${8 + (i % 10)}px;border-radius:${i % 3 ? 2 : 50}%;animation:none;z-index:120`;
    document.body.append(el);
    const rise = -(32 + Math.random() * 55);
    const motion = el.animate(
      [
        {
          transform: "translate(0,0) rotate(0deg)",
          easing: "cubic-bezier(.15,.72,.6,1)",
        },
        {
          transform: `translate(${travel * 0.62}vw,${rise}vh) rotate(${sign * 325}deg)`,
          offset: 0.39,
          easing: "cubic-bezier(.45,0,.82,.6)",
        },
        {
          transform: `translate(${travel}vw,33vh) rotate(${sign * 820}deg)`,
          opacity: 0.3,
        },
      ],
      {
        duration: 1500 + Math.random() * 950,
        delay: Math.random() * 240,
        fill: "both",
      },
    );
    motion.onfinish = () => el.remove();
  }
}
function verdict(s) {
  const r = s.result,
    won = s.spectator || s.impostor !== r.caught;
  const celebrate = () => {
    tone(won ? "win" : "lose");
    if (won) confetti();
  };
  if (reducedMotion()) {
    celebrate();
    return;
  }
  let card = document.createElement("div");
  card.className = "verdict";
  card.setAttribute("role", "status");
  let names = s.spectator ? [] : r.impostors || [];
  const headline = r.guessed
    ? "الدخيل خمّن الكلمة!"
    : r.caught
      ? "انكشف الدخيل!"
      : r.tie
        ? "تعادل التصويت!"
        : "الدخيل فلت منكم!";
  card.innerHTML = `<div class="halo"></div><div class="cut"><span>الجولة ${s.round}</span><div class="disguise">${ic("venetian-mask")}</div><div class="facesOut">${names.length ? names.map((name, i) => `<div>${avatar(r.portraits?.[i] ?? 0)}<strong>${esc(name)}</strong></div>`).join("") : ic("venetian-mask")}</div><h1>${headline}</h1><p>${s.spectator ? "نتيجة التصويت" : won ? "فاز فريقك" : "فاز الفريق الثاني"}</p></div><button>تخطي</button>`;
  document.body.append(card);
  tone("reveal");
  let played = false;
  function finish() {
    if (!played) {
      played = true;
      celebrate();
    }
  }
  card.querySelector("button").onclick = () => {
    card.remove();
    finish();
  };
  after(1150, finish);
  after(2950, () => card.remove());
}
function cuePhase(s) {
  cleanScene();
  glide();
  if (s.phase === "album") {
    tone("win");
    confetti();
  } else if (["result", "final"].includes(s.phase)) verdict(s);
  else if (s.phase === "reveal" || (s.phase === "task" && s.step === 0))
    tone("round");
  else if (s.phase !== "lobby") tone("tick");
}
function timerFx(t) {
  const timer = $("#timer");
  if (!timer) return;
  timer.classList.toggle("urgent", t > 0 && t <= 5);
  if (t <= 5 && t > 0) {
    tone("pulse", 5 - t);
    if (!reducedMotion())
      timer.animate(
        [
          { transform: "scale(1)" },
          { transform: "scale(1.12)", offset: 0.14 },
          { transform: "scale(1)", offset: 0.34 },
          { transform: "scale(1.065)", offset: 0.52 },
          { transform: "scale(1)" },
        ],
        { duration: 480 },
      );
  } else if (t === 0) tone("timeout");
}
