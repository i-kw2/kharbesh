let chosen = 0,
  movie,
  slides;
const creatures = [
    "cat",
    "rabbit",
    "dog",
    "bird",
    "fish",
    "ghost",
    "turtle",
    "squirrel",
    "panda",
    "snail",
    "bug",
    "rat",
  ],
  hues = [
    "#ffbc62",
    "#f9a0c3",
    "#8ce0c1",
    "#9ad3ff",
    "#c5acff",
    "#ffe275",
    "#b9ea72",
    "#ff906c",
    "#cdd9eb",
    "#62e0ed",
    "#e18ddf",
    "#f1c29a",
  ];
function ic(key) {
  return `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none">${paths[key]}</svg>`;
}
function avatar(i) {
  return `<span class="face" style="--tone:${hues[i]}">${ic(creatures[i])}</span>`;
}
function home() {
  cleanScene();
  oldPhase = "";
  oldRound = 0;
  disposeInk();
  document.querySelectorAll("dialog,.corner").forEach((x) => x.remove());
  clearInterval(movie);
  clearInterval(slides);
  document.body.classList.remove("playing");
  document.body.dataset.phase = "home";
  app.className = "";
  app.innerHTML = `<section class="panel welcome"><h1>خربش<span>!</span></h1><p>ارسمها مع ربعك واكتشف الدخيل</p>
<label for="name">اسمك المستعار</label><input id="name" maxlength="20" placeholder="اكتب اسمك" autocomplete="nickname">
<label>اختر شخصيتك</label><div class="faces">${creatures.map((k, i) => `<button aria-label="${["قط", "أرنب", "كلب", "عصفور", "سمكة", "شبح", "سلحفاة", "سنجاب", "باندا", "حلزون", "خنفساء", "فأر"][i]}" aria-pressed="${i === chosen}">${avatar(i)}</button>`).join("")}</div>
<button id="create" class="wide green">${ic("plus")} أنشئ غرفة</button><div class="divide">أو ادخل بكود الغرفة</div><input id="room" dir="ltr" maxlength="5" placeholder="ROOM CODE" value="${esc(params.get("room") || "")}"><div class="grid2"><button id="join">${ic("door-open")} انضم</button><button id="watch" class="secondary">${ic("tv")} مشاهدة</button></div></section>`;
  document.querySelectorAll(".faces button").forEach(
    (b, i) =>
      (b.onclick = () => {
        chosen = i;
        document
          .querySelectorAll(".faces button")
          .forEach((x) => x.setAttribute("aria-pressed", x === b));
      }),
  );
  if (
    /^[0-9a-z]{5}$/i.test(params.get("room") || "") &&
    params.get("watch") !== "1"
  ) {
    const code = params.get("room").toUpperCase();
    $(".welcome p").textContent =
      "دعوة للغرفة " + code + " • اكتب اسمك واختر شخصيتك";
    $("#create").hidden =
      $("#watch").hidden =
      $(".divide").hidden =
      $("#room").hidden =
        true;
    $("#join").parentElement.className = "inviteOnly";
    $("#join").innerHTML = ic("door-open") + " انضم إلى الغرفة " + code;
    $(".welcome").insertAdjacentHTML(
      "beforeend",
      '<a href="./">العودة للبداية</a>',
    );
    $(".welcome a").onclick = (e) => {
      e.preventDefault();
      resetHome("اختر غرفة جديدة");
    };
    $("#name").onkeydown = (e) => {
      if (e.key === "Enter") enter("join");
    };
  }
  for (let k of ["create", "join", "watch"])
    $("#" + k).onclick = () => enter(k === "watch" ? "spectate" : k);
}
function popup(title, content) {
  document.querySelector("dialog")?.remove();
  let d = document.createElement("dialog");
  d.innerHTML = `<div class="row spread"><h2>${title}</h2><button class="mini" aria-label="إغلاق">${ic("x")}</button></div>${content}`;
  document.body.append(d);
  d.querySelector("button").onclick = () => d.close();
  d.onclose = () => d.remove();
  d.showModal();
}
function options(s) {
  const mode = s.mode;
  if (modes[mode])
    return (
      settingsHTML(s).replace(
        /<h3>.*?<\/div><div class="grid2">/s,
        '<div class="grid2">',
      ) + extras(s)
    );
  function select(k, title, values) {
    return `<label>${title}<select data-setting="${k}">${values
      .map((v) => {
        let [x, n] = Array.isArray(v) ? v : [v, v];
        return `<option value="${+x}" ${s[k] === x ? "selected" : ""}>${n}</option>`;
      })
      .join("")}</select></label>`;
  }
  const yes = [
      [true, "نعم"],
      [false, "لا"],
    ],
    secs = [15, 30, 45, 60, 90, 120, 180];
  let out = "";
  if (!["art", "solo"].includes(mode)) {
    if (mode !== "story") out += select("seconds", "مدة الرسم بالثواني", secs);
    if (
      [
        "normal",
        "secret",
        "coop",
        "score",
        "story",
        "sandwich",
        "ice",
      ].includes(mode)
    )
      out += select("write", "مدة الكتابة بالثواني", secs);
    if (!["body", "ice", "complement"].includes(mode))
      out += select(
        "turns",
        mode === "background"
          ? "المراحل مع الخلفية"
          : mode === "animation"
            ? "الإطارات"
            : "المراحل",
        [
          [0, "تلقائي"],
          ...(mode === "score"
            ? [3, 5, 7, 9, 11]
            : [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
        ],
      );
    if (mode === "knock") out += select("decay", "الوقت المتناقص", yes);
    out +=
      select("speed", "سرعة المؤقت", [
        [50, "بطيء"],
        [100, "عادي"],
        [150, "سريع"],
      ]) + select("unlimited", "بدون مؤقت", yes);
  }
  if (["background", "animation", "solo"].includes(mode))
    out += select("fps", "إطار في الثانية", [2, 4, 6, 8, 12, 16, 24]);
  return `<div class="grid2">${out + select("credits", "عرض الأسماء للاعبين في النتائج", yes) + select("autoAlbum", "تصفّح تلقائي للألبوم", yes)}</div><p>تُحفظ التغييرات مباشرة.</p>`;
}
function lobby(s) {
  const mode = s.settings.mode,
    min = mode === "solo" ? 1 : 3,
    ready = s.players.filter((p) => p.online).length >= min;
  let scroll = $(".shelf")?.scrollTop || 0,
    open = $(".roster")?.open ?? innerWidth > 740;
  function cards(a, b) {
    return Object.entries(catalog)
      .slice(a, b)
      .map(
        (
          [key, [icon, name, desc]],
          i,
        ) => `<div class="tile" style="--tone:${hues[(i + a) % 6]};--delay:${i * 24}ms">
<button class="pick" data-pick="${key}" aria-pressed="${key === mode}" ${s.host ? "" : 'aria-disabled="true"'}><span class="badge">${ic(icon)}</span><b>${name}</b><small>${desc}${["individual","shared","random"].includes(key) ? "" : " · قيد النقل إلى Firebase"}</small>${key === mode ? `<span class="picked">${ic(s.host ? "settings" : "check")}</span>` : ""}</button>
<button class="help" data-info="${key}" aria-label="شرح ${name}">${ic("info")}</button></div>`,
      )
      .join("");
  }
  app.innerHTML = `<div class="roomlayout"><section class="panel friends"><div class="row spread"><h2>${ic("users")} غرفة الأصدقاء</h2><b dir="ltr" class="pill">${s.count} / 10</b></div>
<div class="roominfo"><div><small>كود الغرفة</small><div class="code" dir="ltr">${s.code}</div></div><button id="qrzoom" aria-label="تكبير رمز الدخول"><img class="qr" src="${esc(qrDataURL(link()))}" alt="QR"></button></div>
<div class="invites"><button id="invite">${ic("link")} رابط الدخول</button><button id="tvlink" class="secondary">${ic("tv")} التلفزيون</button><button id="share" aria-label="مشاركة الدعوة">${ic("share-2")}</button></div>
${s.spectator ? "<p>بانتظار اللاعبين</p>" : `<details class="roster" ${open ? "open" : ""}><summary>اللاعبون</summary>${s.players.map((p) => `<div class="friend">${avatar(p.avatar)}<b>${esc(p.name)} ${p.host ? ic("crown") : ""} ${p.self ? "(أنت)" : ""}</b><i class="dot ${p.online ? "online" : ""}"></i>${s.host && !p.self ? `<button class="help" aria-label="طرد" data-kick="${p.id}">${ic("x")}</button>` : ""}</div>`).join("")}${'<div class="empty">بانتظار لاعب</div>'.repeat(Math.max(0, Math.min(10 - s.count, 4 - s.count)))}</details>`}
</section>
<section class="panel selectMode"><div class="row spread"><h2>اختيار الطور</h2>${s.host ? `<button class="secondary" id="settings">${ic("settings")} إعدادات الجولة</button>` : ""}</div>
<div class="shelf"><h3>الأطوار الأساسية</h3><div class="catalog">${cards(0, 3)}</div><h3>فئات أخرى</h3><div class="catalog">${cards(3)}</div></div>
<div class="startbar"><div><strong>${catalog[mode][1]}${s.modified ? " · مخصص" : ""}</strong><small>${s.host ? (ready ? "الكل جاهز" : "تحتاج ٣ لاعبين متصلين") : "بانتظار المضيف"}</small></div>${s.host ? `<button class="green" id="start" ${ready ? "" : "disabled"}>${ic("play")} ابدأ اللعب</button>` : ""}</div></section></div>`;
  $(".shelf").scrollTop = scroll;
  $("#share").onclick = async () => {
    if (!navigator.share) return copy(link());
    try {
      await navigator.share({ title: "خربش!", url: link() });
    } catch (e) {
      if (e.name !== "AbortError") copy(link());
    }
  };
  $("#invite").onclick = () => copy(link());
  $("#tvlink").onclick = () => copy(link(true));
  $("#qrzoom").onclick = () =>
    popup("امسح الرمز للدخول", `<img width="100%" src="${esc($(".qr").src)}">`);
  document.querySelectorAll("[data-info]").forEach(
    (b) =>
      (b.onclick = () => {
        let [icon, name, desc, detail] = catalog[b.dataset.info];
        popup(
          ic(icon) + " " + name,
          `<p>${desc}</p><p class="detail">${esc(detail)}</p>`,
        );
      }),
  );
  if (!s.host) return;
  function configure() {
    if (!modes[mode]) return customSettings();
    popup("إعدادات " + catalog[mode][1], options(s.settings));
    bindSettings();
    if ($("#saveCat"))
      $("#saveCat").addEventListener("click", () =>
        document.querySelector("dialog")?.close(),
      );
  }
  $("#settings").onclick = configure;
  document
    .querySelectorAll("[data-pick]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          b.dataset.pick === mode
            ? configure()
            : send({ type: "settings", settings: { mode: b.dataset.pick } })),
    );
  $("#start").onclick = () => send({ type: "start" });
  document.querySelectorAll("[data-kick]").forEach(
    (b) =>
      (b.onclick = () => {
        if (confirm("طرد هذا اللاعب؟"))
          send({ type: "kick", id: b.dataset.kick });
      }),
  );
}
function reveal(s) {
  let bad = s.impostor;
  app.innerHTML = `<section class="cinema ${bad ? "spy" : ""}"><div class="beam"></div><article>${
    s.secret
      ? `
<div class="portrait">${avatar(s.avatar)}<b>${ic(bad ? "venetian-mask" : "brush")}</b></div>
<small>${ic("lock")} سرّك بينك وبين جهازك</small><h1>${bad ? "أنت الدخيل!" : "أنت رسام!"}</h1><p>${bad ? "حاول تندمج معاهم ولا تنكشف." : "ارسم الكلمة واكتشف الدخيل."}</p><div class="keyword">الكلمة السرية<strong>${bad ? "؟ ؟ ؟" : esc(s.secret)}</strong></div>`
      : `<h1>${ic("clock")} استعدّوا للجولة</h1><p>اللاعبون يتعرّفون على أدوارهم</p>`
  }<div id="timer"></div></article></section>`;
}
