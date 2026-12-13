const flowNames = {
  preset: "قواعد الطور",
  textDraw: "كتابة ثم رسم",
  drawText: "رسم ثم كتابة",
  draw: "رسم فقط",
  text: "كتابة فقط",
  ends: "كتابة في البداية والنهاية",
  first: "كتابة في البداية فقط",
  last: "كتابة في النهاية فقط",
  question: "جملة واحدة",
  picture: "رسمة واحدة",
  own: "رسم فردي",
  bg: "رسم مع خلفية",
  blindBg: "خلفية دون معاينة",
};
const timerNames = {
  preset: "قواعد الطور",
  normal: "عادي",
  fast: "سريع",
  slow: "بطيء",
  down: "متناقص",
  up: "متزايد",
  dynamic: "ديناميكي",
  unlimited: "غير محدد",
  host: "قرار المضيف",
  firstFast: "الدور الأول أسرع",
  firstSlow: "الدور الأول أبطأ",
  manual: "مخصص",
};
const countNames = {
  preset: "تلقائي",
  exact: "عدد مخصص",
  half: "قليل • النصف",
  most: "معظم الأدوار • 75%",
  all: "جميع الأدوار",
  extra: "جميع الأدوار + 1",
  twice: "200%",
  triple: "300%",
};
function estimate(s) {
  let n = Math.max(
      s.mode === "solo" ? 1 : 3,
      state.players.filter((p) => p.online).length,
    ),
    m = s.mode,
    f = s.flow,
    t = s.timer;
  if (modes[m]) {
    let times = [1, n].map((k) =>
      Math.ceil(
        (s.rounds * (6 + k * s.seconds + s.voteSeconds + (s.guess ? 15 : 0))) /
          60,
      ),
    );
    return (
      (m === "random" ? times.join(" – ") : times[+(m === "shared")]) +
      " دقيقة كحد تقريبي"
    );
  }
  if (
    ["dynamic", "host", "unlimited"].includes(t) ||
    (t === "preset" &&
      (s.unlimited || (f === "preset" && ["art", "solo"].includes(m))))
  )
    return "متغيرة";
  let base =
    f === "preset"
      ? {
          solo: 1,
          art: 1,
          body: 3,
          ice: n + 1,
          complement: n + 1,
          coop: 6,
          score: n + (n % 2 === 0),
        }[m] || n
      : n + Number(["question", "picture"].includes(f));
  let count = {
      preset: s.turns || base,
      exact: s.turns,
      half: Math.ceil(n / 2),
      most: Math.ceil(0.75 * n),
      all: n,
      extra: n + 1,
      twice: 2 * n,
      triple: 3 * n,
    }[s.countMode],
    sum = 0;
  if (!Number.isInteger(count) || count < 1 || count > 30)
    return "تحقق من الأدوار";
  if (f === "preset")
    f =
      {
        normal: "textDraw",
        score: "textDraw",
        story: "text",
        secret: "textDraw",
        ice: "first",
        coop: "first",
        sandwich: "ends",
      }[m] || "draw";
  for (let i = 0; i < count; i++) {
    let writing =
      f === "text" ||
      (f === "textDraw" && i % 2 === 0) ||
      (f === "drawText" && i % 2) ||
      (f === "ends" && (!i || i === count - 1)) ||
      (["first", "question"].includes(f) && !i) ||
      (f === "last" && i === count - 1) ||
      (f === "picture" && i > 0);
    let sec = writing ? s.write : s.seconds;
    if (t === "preset") {
      if (m === "knock" && s.decay) sec = Math.max(20, sec + 30 - i * 15);
      if (m === "background" && !i) sec *= 1.5;
      if (m === "secret" || (m === "complement" && !i)) sec *= 0.5;
      sec *= 100 / s.speed;
      if (
        s.flow === "preset" &&
        ((m === "knock" && i) || (m === "sandwich" && i > 1 && i < count - 1))
      )
        sec += 8;
    }
    if (t === "fast" || (!i && t === "firstFast")) sec /= 2;
    if (t === "slow" || (!i && t === "firstSlow")) sec *= 2;
    if (t === "down") sec -= 10 * i;
    if (t === "up") sec += 10 * i;
    sum += Math.max(5, Math.round(sec));
  }
  return (
    Math.floor(sum / 60) +
    " د و " +
    (sum % 60) +
    " ث" +
    (s.moderate ? " + المراجعة" : "")
  );
}
function resetHome(msg) {
  session = null;
  state = null;
  layoutKey = "";
  sessionStorage.removeItem("doodleSession");
  params.delete("invite");
  params.delete("room");
  params.delete("watch");
  history.replaceState(null, "", location.pathname);
  home();
  toast(msg);
}
function roomActions(s) {
  document.querySelectorAll(".corner").forEach((x) => x.remove());
  if (s.spectator) return;
  let bar = document.createElement("aside");
  bar.className = "corner";
  if (s.phase === "lobby")
    bar.innerHTML = `<button id="customSettings" class="secondary">${ic("settings")} إعدادات مخصصة</button>`;
  if (s.host)
    bar.innerHTML += `<button id="deleteRoom" class="pink" title="حذف الغرفة" aria-label="حذف الغرفة">${ic("trash-2")}</button>`;
  if (s.phase === "lobby") document.body.append(bar);
  else $(".header-actions").append(bar);
  if ($("#customSettings")) $("#customSettings").onclick = customSettings;
  if ($("#deleteRoom"))
    $("#deleteRoom").onclick = () => {
      if (
        confirm("حذف الغرفة وإنهاء اللعب للجميع؟ راح تنحذف الرسومات والنقاط.")
      )
        send({ type: "delete" });
    };
}
function syncTimer(s) {
  if (s.phase !== "task") return;
  if (s.deadline && !$("#timer"))
    $(".task .spread")?.insertAdjacentHTML(
      "beforeend",
      '<div class="timer" id="timer"></div>',
    );
  if (s.deadline) $("#countdown")?.remove();
  else if (s.host && s.settings.timer === "host" && !$("#countdown")) {
    $(".task .spread").insertAdjacentHTML(
      "beforeend",
      '<button id="countdown">ابدأ العد النهائي</button>',
    );
    $("#countdown").onclick = () => send({ type: "countdown" });
  }
}
function reviewUI(s) {
  app.innerHTML = `<section class="panel"><div class="row spread"><h2>${ic("shield-check")} مراجعة الأعمال</h2><div id="timer"></div></div>${s.host ? '<p>اختر قراراً لكل عمل. تُحجب الأعمال غير المعتمدة عند انتهاء الوقت.</p><div class="gallery" id="queue"></div><button class="green wide" id="publish">تأكيد المراجعة</button>' : "بانتظار مراجعة المضيف"}</section>`;
  if (!s.host) return;
  for (let x of s.review) {
    let row = document.createElement("article");
    row.innerHTML = `<b>${esc(x.name)}</b><select data-review="${x.index}"><option value="reject">حجب</option><option value="allow">موافقة</option>${x.self ? "" : '<option value="kick">حجب وطرد</option>'}</select>`;
    for (let item of x.items) {
      if ("text" in item)
        row.insertAdjacentHTML(
          "beforeend",
          "<blockquote>" + esc(item.text) + "</blockquote>",
        );
      else {
        let c = document.createElement("canvas");
        c.className = "sheet";
        composite(c, [item.ink]);
        row.append(c);
      }
      if (item.note)
        row.insertAdjacentHTML("beforeend", "<p>" + esc(item.note) + "</p>");
    }
    $("#queue").append(row);
  }
  $("#publish").onclick = () => {
    let list = (v) =>
      Array.from(document.querySelectorAll("[data-review]"))
        .filter((b) => b.value === v)
        .map((b) => +b.dataset.review);
    send({
      type: "publish",
      step: s.step,
      reject: list("reject"),
      kick: list("kick"),
    });
  };
}
function inviteLink(key) {
  let u = new URL(link());
  u.searchParams.set("invite", key);
  return u.href;
}
function showInvite(m) {
  let dest = $("#issued");
  if (!dest) return;
  dest.innerHTML = `<label>رابط للاستخدام مرة واحدة<input readonly dir="ltr" value="${esc(inviteLink(m.key))}"></label><button id="copyOne">نسخ الرابط</button><button id="cancelOne" class="pink">إلغاء الدعوة</button>`;
  $("#copyOne").onclick = () => copy(inviteLink(m.key));
  $("#cancelOne").onclick = () => {
    send({ type: "revoke", key: m.key });
    dest.textContent = "أُلغيت الدعوة";
  };
}
function customSettings() {
  const owner = state.host;
  let cfg = { ...state.settings },
    presets = state.presets;
  popup(
    ic("sliders-horizontal") + " إعدادات مخصصة",
    '<section id="fields"></section><p id="estimate"></p><section id="actions"></section><p id="notice" role="status"></p>',
  );
  const dialog = $("dialog");
  dialog.classList.add("config");
  function notice(t) {
    $("#notice").textContent = t;
  }
  function update() {
    if ($("#estimate"))
      $("#estimate").textContent = "المدة المقدّرة • " + estimate(cfg);
  }
  function renderFields() {
    let m = cfg.mode,
      native = cfg.flow === "preset",
      basic = !!modes[m],
      textOnly = cfg.flow === "text" || (native && m === "story"),
      fixed = native && ["body", "solo"].includes(m);
    let html = `<h3>${catalog[m][1]} · ${owner ? "التغييرات تُطبّق بعد الحفظ" : "عرض فقط"}</h3>`;
    function row(key, icon, title, desc, opts, max) {
      let val = cfg[key],
        control =
          typeof val === "boolean"
            ? `<div class="switch">${[true, false].map((x) => `<button type="button" data-toggle="${key}" data-v="${+x}" aria-pressed="${x === val}">${x ? "تشغيل" : "إيقاف"}</button>`).join("")}</div>`
            : max
              ? `<input data-opt="${key}" type="number" min="${opts}" max="${max}" value="${val}">`
              : `<select data-opt="${key}">${Object.entries(opts)
                  .map(
                    ([k, v]) =>
                      `<option value="${esc(k)}" ${k === String(val) ? "selected" : ""}>${esc(v)}</option>`,
                  )
                  .join("")}</select>`;
      html += `<div class="settingRow"><div>${ic(icon)}<b>${title}</b><small>${desc}</small></div>${control}</div>`;
    }
    if (basic) {
      const categories = [
        "عشوائي",
        "حيوانات",
        "أكل",
        "أشياء",
        "أماكن",
        "مواصلات",
        ...(state.categories || []),
        cfg.category,
      ];
      row(
        "category",
        "palette",
        "الفئة",
        "مصدر الكلمة السرية",
        Object.fromEntries(categories.map((x) => [x, x])),
      );
      if (categories.slice(0, 6).includes(cfg.category))
        row("difficulty", "sliders-horizontal", "الصعوبة", "للكلمات الجاهزة", {
          easy: "سهل",
          medium: "متوسط",
          hard: "صعب",
        });
      row("seconds", "timer", "الرسم", "بالثواني لكل دور", 10, 180);
      row("voteSeconds", "timer", "التصويت", "بالثواني", 10, 90);
      row(
        "rounds",
        "rotate-ccw",
        "الجولات",
        "عدد المباريات حتى الترتيب النهائي",
        1,
        10,
      );
      row(
        "impostors",
        "venetian-mask",
        "الدخلاء",
        "الدخيل الثاني يحتاج ٥ لاعبين",
        { 1: "واحد", 2: "اثنان" },
      );
      row("guess", "search", "تخمين الدخيل", "محاولة خلال ١٥ ثانية");
    } else {
      row(
        "timer",
        "timer",
        "الوقت",
        "مدة الكتابة والرسم على الخادم",
        timerNames,
      );
      if (["dynamic", "host"].includes(cfg.timer))
        row(
          "tail",
          "clock",
          "العد النهائي",
          cfg.timer === "dynamic"
            ? "بعد انتهاء أكثر من نصف اللاعبين"
            : "يبدأه المضيف بالثواني",
          5,
          120,
        );
      if (cfg.timer === "preset" && m === "knock")
        row("decay", "timer", "وقت متناقص", "تقليل الوقت مع كل دور");
      if (
        !["unlimited", "host", "dynamic"].includes(cfg.timer) &&
        !(cfg.timer === "preset" && ["solo", "art"].includes(m) && native)
      ) {
        if (!textOnly)
          row("seconds", "pencil", "الرسم", "المدة الأساسية بالثواني", 10, 180);
        if (
          !["own", "draw", "bg", "blindBg"].includes(cfg.flow) &&
          (!native ||
            [
              "normal",
              "score",
              "secret",
              "story",
              "ice",
              "coop",
              "sandwich",
            ].includes(m))
        )
          row(
            "write",
            "notebook-pen",
            "الكتابة",
            "المدة الأساسية بالثواني",
            10,
            180,
          );
      }
      row(
        "flow",
        "route",
        "ترتيب المهام",
        "أي ترتيب جديد يستبدل تسلسل الطور الجاهز",
        flowNames,
      );
      if (!fixed) {
        row(
          "countMode",
          "shuffle",
          "الأدوار",
          "المراحل التي تتكوّن منها كل سلسلة",
          countNames,
        );
        if (cfg.countMode === "exact")
          row(
            "turns",
            "sliders-horizontal",
            "عدد الأدوار",
            "من ١ إلى ٣٠، ومنها ١ و٢ و٣ و٥ و١٠ و٢٠",
            1,
            30,
          );
      }
      if (!fixed && !textOnly && !["question", "picture"].includes(cfg.flow))
        row(
          "keep",
          "copy",
          "واصل الرسم",
          "تبقى المساهمات السابقة في طبقات مقفلة",
          { off: "متوقف", all: "جميع الرسومات", last: "السابقة فقط" },
        );
      if (!(m === "solo" && native))
        row("secrecy", "eye-off", "السرية", "إخفاء العمل أثناء تنفيذه");
      if (!textOnly && !(native && m === "body")) {
        row(
          "animate",
          "film",
          "رسوم متحركة",
          "تشغيل الرسومات كإطارات في الألبوم",
        );
        if (cfg.animate)
          row("fps", "play", "سرعة العرض", "إطار في الثانية", 1, 24);
      }
      row(
        "moderate",
        "shield-check",
        "الإشراف",
        "يراجع المضيف كل مرحلة خلال ٩٠ ثانية، ثم تُحجب الأعمال غير المعتمدة",
      );
      row(
        "credits",
        "users",
        "أسماء المساهمين",
        "تظهر للاعبين بعد انتهاء اللعبة",
      );
      row("autoAlbum", "image", "عرض تلقائي", "تغيير المجموعة كل ١٢ ثانية");
    }
    if (basic || (m === "score" && ["preset", "textDraw"].includes(cfg.flow)))
      row("scoreboard", "trophy", "لوحة النتائج", "احتساب النقاط وعرض الترتيب");
    if (!textOnly)
      row(
        "shape",
        "rectangle-horizontal",
        "شكل اللوحة",
        "تثبت النسبة حتى نهاية اللعب",
        {
          classic: "الأصلي 3:2",
          standard: "قياسي 4:3",
          square: "مربع 1:1",
          wide: "أفقي 16:9",
          tall: "عمودي 9:16",
        },
      );
    $("#fields").innerHTML =
      "<fieldset " + (owner ? "" : "disabled") + ">" + html + "</fieldset>";
    dialog.querySelectorAll("[data-toggle]").forEach(
      (b) =>
        (b.onclick = () => {
          cfg[b.dataset.toggle] = !!+b.dataset.v;
          renderFields();
        }),
    );
    dialog.querySelectorAll("[data-opt]").forEach(
      (el) =>
        (el.oninput = () => {
          let k = el.dataset.opt;
          cfg[k] = typeof cfg[k] === "number" ? +el.value : el.value;
          if (k === "flow") {
            Object.assign(cfg, {
              animate:
                cfg.flow === "preset"
                  ? presets[m].animate
                  : ["bg", "blindBg"].includes(cfg.flow),
              keep: cfg.flow === "preset" ? presets[m].keep : "off",
              scoreboard:
                m === "score" && ["preset", "textDraw"].includes(cfg.flow),
              secrecy: cfg.flow === "preset" ? presets[m].secrecy : false,
              countMode: "preset",
              turns: 0,
            });
          }
          if (k === "countMode") cfg.turns = cfg.countMode === "exact" ? 5 : 0;
          if (k === "timer") {
            cfg.unlimited = false;
            cfg.speed = 100;
          }
          if (el.tagName === "SELECT") renderFields();
          else update();
        }),
    );
    update();
  }
  renderFields();
  if (!owner) return;
  $("#actions").innerHTML =
    `<div class="row"><button id="restore">استعادة الافتراضي</button><button id="copyCfg">نسخ الإعدادات</button><button id="importCfg">استيراد</button><button id="saveLocal">حفظ باسم</button><select aria-label="إعداداتي" id="localCfg"></select></div>
 <div class="row"><label>صلاحية الدعوة بالدقائق<input id="ttl" type="number" min="1" max="1440" value="30"></label><button id="issue">إنشاء دعوة فردية</button></div><div id="issued"></div><div id="existing"></div>
 <div class="row"><button id="applyCfg" class="green">حفظ الإعدادات</button><button id="cancelCfg">إلغاء</button></div>`;
  function encode() {
    let c = { ...cfg };
    if (
      !["عشوائي", "حيوانات", "أكل", "أشياء", "أماكن", "مواصلات"].includes(
        c.category,
      )
    )
      c.category = "عشوائي";
    return "DC4-" + btoa(encodeURIComponent(JSON.stringify(c)));
  }
  function load(code) {
    try {
      let c = JSON.parse(
        decodeURIComponent(atob(code.trim().replace(/^DC4-/, ""))),
      );
      if (
        !Object.hasOwn(presets, c.mode) ||
        Object.keys(c).length !== Object.keys(presets[c.mode]).length ||
        Object.keys(presets[c.mode]).some(
          (k) => typeof c[k] !== typeof presets[c.mode][k],
        )
      )
        throw Error();
      cfg = c;
      renderFields();
      notice("تم الاستيراد. اضغط حفظ لتطبيقه.");
    } catch {
      notice("رمز غير صالح");
    }
  }
  $("#restore").onclick = () => {
    cfg = { ...presets[cfg.mode] };
    renderFields();
  };
  $("#copyCfg").onclick = async () => {
    await copy(encode());
    notice("رمز الإعدادات لا يتضمن الكلمات الخاصة أو بيانات الغرفة.");
  };
  $("#importCfg").onclick = () => {
    let c = prompt("الصق رمز DC4");
    if (c) load(c);
  };
  let saved = [];
  try {
    saved = JSON.parse(localStorage.clubPresets || "[]");
  } catch {}
  function redraw() {
    $("#localCfg").innerHTML =
      '<option value="">إعداداتي المحفوظة</option>' +
      saved
        .map(([name], i) => `<option value="${i}">${esc(name)}</option>`)
        .join("");
  }
  redraw();
  $("#localCfg").onchange = (e) => {
    if (e.target.value !== "") load(saved[+e.target.value][1]);
  };
  $("#saveLocal").onclick = () => {
    let name = prompt("اسم الإعداد");
    if (name) {
      try {
        saved.unshift([name.slice(0, 45), encode()]);
        localStorage.clubPresets = JSON.stringify(saved);
        redraw();
        notice("حُفظ على هذا الجهاز");
      } catch {
        notice("التخزين المحلي غير متاح");
      }
    }
  };
  $("#applyCfg").onclick = () => {
    for (let el of dialog.querySelectorAll("[data-opt]"))
      if (!el.reportValidity()) return;
    if (send({ type: "settings", settings: cfg })) dialog.close();
  };
  $("#cancelCfg").onclick = () => dialog.close();
  $("#issue").onclick = () => {
    if ($("#ttl").reportValidity())
      send({ type: "invite", minutes: +$("#ttl").value });
  };
  for (const [j, x] of (state.invitations || []).entries()) {
    let b = document.createElement("button");
    b.textContent = "إلغاء دعوة " + (j + 1);
    b.onclick = () => {
      send({ type: "revoke", key: x.key });
      b.remove();
    };
    $("#existing").append(b);
  }
}
