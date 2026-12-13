function composite(canvas, layers, stack = false, transparent = false) {
  const tmp = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H * (stack ? layers.length : 1);
  const ctx = canvas.getContext("2d");
  if (!transparent) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  layers.forEach((b, j) => {
    paint(tmp, b, stack ? null : canvas);
    ctx.drawImage(tmp, 0, stack ? j * H : 0);
  });
}
function taskUI(s) {
  const m = s.mode,
    t = s.task,
    j = s.step;
  const titles = {
    ice: j ? "ارسم إجابة للسؤال" : "اكتب سؤالاً",
    body: [
      "ارسم الرأس حتى الخط",
      "ارسم الجذع من الشريط حتى الخط",
      "أكمل الساقين",
    ][j],
    normal: j ? "صف الرسمة" : "اكتب جملة",
    score: j ? "صف الرسمة بدقة" : "اكتب جملة",
    coop: j ? "أضف تفصيلاً للفكرة" : "اكتب فكرة للرسم",
    story: j ? "أكمل القصة بجملة" : "اكتب بداية القصة",
    complement: j ? "أكمل الخطوط بطريقتك" : "ارسم خطوطًا بسيطة",
    secret: t?.write ? "اكتب بالسر" : "ارسم دون رؤية خطوطك",
    sandwich: j ? "صف آخر رسمة" : "اكتب جملة",
    missing: j ? "أضف القطعة المفقودة" : "ارسم جزءاً فقط",
    background: j ? "ارسم الإطار التالي" : "ارسم خلفية المشهد",
    solo: "ارسم خمسة إطارات ثم سلّم",
    art: "ارسم تحفتك بوقتك",
    animation: "ارسم إطار الحركة",
    knock: j ? "أعد الرسم من الذاكرة" : "ارسم ما تتخيل",
  };
  let title = t?.preview
    ? "احفظ الرسمة قبل ما تختفي"
    : !t?.write && ["normal", "score", "sandwich"].includes(m)
      ? j === 1
        ? "ارسم الجملة"
        : "قلّد الرسمة من الذاكرة"
      : titles[m];
  if (t?.instruction) title = t.instruction;
  let field = `<input id="entry" maxlength="180" autocomplete="off" spellcheck="false" type="${s.settings.secrecy ? "password" : "text"}" value="${esc(t?.draft)}" placeholder="${t?.write ? "اكتب هنا" : "ملاحظة للرسام التالي (اختياري)"}">`;
  app.innerHTML = `<section class="panel task"><div class="row spread"><h2>${ic(catalog[m][0])} ${catalog[m][1]} • ${j + 1} / ${s.turns}</h2>${s.deadline ? '<div class="timer" id="timer"></div>' : ""}</div><p class="sub" id="progress"></p>
${
  !t
    ? `<h2>${s.spectator ? "المهمات سرية حتى عرض الألبوم" : "تم التسليم، ننتظر الباقي"}</h2>`
    : `
<h3>${title}</h3>${t.prompt !== undefined ? `<blockquote>${esc(t.prompt) || "بدون نص"}</blockquote>` : ""}
${t.note ? `<p>${esc(t.note)}</p>` : ""}
${t.reference ? '<canvas id="reference" class="sheet"></canvas>' : ""}
${
  t.write
    ? field +
      `<button id="submit" class="green wide">${ic("send")} تسليم</button>`
    : t.preview
      ? '<button id="ready" class="wide green">ابدأ الرسم</button>'
      : `
${t.frames ? `<div class="row frames">${t.frames.map((_, k) => `<button data-frame="${k}" class="${t.cursor === k ? "green" : "secondary"}">${k + 1}</button>`).join("")}<button id="preview">${ic("play")} معاينة</button></div>` : ""}
${t.ghost ? '<button id="ghostBtn" class="secondary">إخفاء المرجع</button>' : ""}
<div class="drawing">${t.strip ? '<div class="strip"><canvas id="strip"></canvas></div>' : ""}
<div class="board layers ${m === "body" && j < 2 ? "seam" : ""}"><canvas id="base"></canvas><canvas id="ghost"></canvas><canvas data-board="ink" width="${W}" height="${H}"></canvas></div></div>
${["animation", "background"].includes(m) ? field : ""}
${toolsHTML()}`
}`
}
${s.host ? '<button id="stop" class="pink">إنهاء وعرض الألبوم</button>' : ""}</section>`;
  if (s.host)
    $("#stop").onclick = () => {
      if (confirm("إنهاء اللعب الآن وعرض الأعمال المحفوظة؟"))
        send({ type: "end" });
    };
  if (!t) return;
  if (t.reference) composite($("#reference"), t.refLayers || [t.reference]);
  if ($("#entry")) {
    let el = $("#entry"),
      last = 0;
    el.oninput = () => {
      if (Date.now() - last > 200) {
        send({ type: "draft", text: el.value });
        last = Date.now();
      }
      clearTimeout(el.delay);
      el.delay = setTimeout(() => {
        if (el.isConnected) send({ type: "draft", text: el.value });
      }, 250);
    };
    if (s.settings.secrecy) {
      el.style.webkitTextSecurity = "disc";
      el.style.color = "transparent";
      el.style.caretColor = "#29204d";
      let mask = document.createElement("div");
      mask.className = "mask";
      el.after(mask);
      el.addEventListener(
        "input",
        () => (mask.textContent = "•".repeat(el.value.length)),
      );
      mask.textContent = "•".repeat(el.value.length);
    }
    if (s.settings.secrecy) el.oncopy = el.oncut = (e) => e.preventDefault();
  }
  if (t.write) {
    $("#submit").onclick = () => send({ type: "done" });
    $("#entry").onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) $("#submit").click();
    };
    return;
  }
  if (t.preview) {
    $("#ready").onclick = () => send({ type: "ready" });
    return;
  }
  composite($("#base"), t.layers);
  if (t.strip) composite($("#strip"), [t.strip]);
  if (t.ghost) {
    composite($("#ghost"), [t.ghost], false, true);
    $("#ghostBtn").onclick = (e) => {
      let off = ($("#ghost").hidden = !$("#ghost").hidden);
      e.target.textContent = off ? "إظهار المرجع" : "إخفاء المرجع";
    };
  }
  if (t.frames) {
    document
      .querySelectorAll("[data-frame]")
      .forEach(
        (b) =>
          (b.onclick = () => send({ type: "frame", index: +b.dataset.frame })),
      );
    $("#preview").onclick = () => {
      popup("معاينة الحركة", '<div id="player"></div>');
      player(
        state.task.frames.map((b) => [b]),
        s.settings.fps,
      );
      $("dialog").addEventListener("close", () => clearInterval(movie));
    };
  }
  bindDraw();
}
function download(blob, ext) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "DoodleClub." + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
function player(frames, fps) {
  $("#player").innerHTML =
    `<canvas class="sheet" id="film"></canvas><div class="row"><label>إطار/ث <select id="fps">${[2, 4, 6, 8, 12, 16, 24].map((x) => `<option ${x === fps ? "selected" : ""}>${x}</option>`).join("")}</select></label><button class="secondary" id="ping">تكرار</button><button id="gif">${ic("download")} GIF</button></div>`;
  let k = 0,
    ping = false,
    canvas = $("#film");
  function seq() {
    return ping ? frames.concat(frames.slice(1, -1).reverse()) : frames;
  }
  function run() {
    clearInterval(movie);
    let all = seq();
    let step = () => composite(canvas, all[k++ % all.length]);
    step();
    movie = setInterval(step, 1000 / Number($("#fps").value));
  }
  $("#fps").onchange = run;
  $("#ping").onclick = (e) => {
    ping = !ping;
    e.target.textContent = ping ? "ذهاب وإياب" : "تكرار";
    run();
  };
  run();
  $("#gif").onclick = async (e) => {
    let btn = e.currentTarget,
      delay = Math.round(1000 / Number($("#fps").value));
    btn.disabled = true;
    try {
      const { GIFEncoder, quantize, applyPalette } = await import("./gif.mjs"),
        gif = GIFEncoder(),
        temp = document.createElement("canvas");
      for (const layers of seq()) {
        composite(temp, layers);
        const rgba = temp.getContext("2d").getImageData(0, 0, W, H).data,
          palette = quantize(rgba, 128);
        gif.writeFrame(applyPalette(rgba, palette), W, H, {
          palette,
          delay,
          repeat: 0,
        });
      }
      gif.finish();
      download(new Blob([gif.bytes()], { type: "image/gif" }), "gif");
    } catch {
      toast("تعذّر تصدير الحركة");
    } finally {
      btn.disabled = false;
    }
  };
}
function albumUI(s) {
  let index = 0,
    m = s.mode;
  app.innerHTML = `<section class="panel album"><div class="row spread"><h2>${ic("image")} ألبوم ${catalog[m][1]}</h2>${s.host ? '<button class="green" id="reset">العودة للغرفة</button>' : ""}</div>
${s.ranking ? s.ranking.map((x) => `<div class="score"><b>${1 + s.ranking.filter((y) => y.score > x.score).length} · ${esc(x.name)}</b><b>${x.score}</b></div>`).join("") : ""}
<div class="row spread"><button id="prev" aria-label="السابق">${ic("chevron-right")}</button><b id="page"></b><button id="after" aria-label="التالي">${ic("chevron-left")}</button></div><div id="album"></div></section>`;
  if (s.host) $("#reset").onclick = () => send({ type: "reset" });
  function show(n) {
    clearInterval(movie);
    index = (n + s.albums.length) % s.albums.length;
    $("#page").textContent = `المجموعة ${index + 1} / ${s.albums.length}`;
    let a = s.albums[index],
      target = $("#album");
    target.innerHTML = '<div id="player"></div><div class="gallery"></div>';
    let g = $(".gallery");
    function art(layers, caption, stack = false) {
      let box = document.createElement("article");
      box.innerHTML = `<canvas class="sheet"></canvas><div class="row spread"><b>${esc(caption)}</b><button class="secondary">${ic("download")} PNG</button></div>`;
      g.append(box);
      let c = box.querySelector("canvas");
      composite(c, layers, stack);
      box.querySelector("button").onclick = () =>
        c.toBlob((blob) => download(blob, "png"));
    }
    if (m === "body") {
      art(
        a.map((e) => e.ink),
        a.map((e) => e.author).join(" · "),
        true,
      );
      return;
    }
    function layersAt(k) {
      let previous = a
          .slice(0, k)
          .filter((x) => x.ink)
          .map((x) => x.ink),
        layers = [a[k].ink];
      if (s.settings.keep === "all") layers = previous.concat(layers);
      if (s.settings.keep === "last" && previous.length)
        layers.unshift(previous.at(-1));
      if (k && s.lockedFirst && !layers.includes(a[0].ink))
        layers.unshift(a[0].ink);
      return layers;
    }
    if (s.settings.animate) {
      const frames = a.flatMap((e, j) =>
        e.ink && (!s.lockedFirst || j) ? [layersAt(j)] : [],
      );
      if (frames.length) player(frames, s.settings.fps);
    }
    a.forEach((e, k) => {
      let title = `${k + 1} · ${e.author}`;
      if ("text" in e) {
        let el = document.createElement("blockquote");
        el.innerHTML = `<small>${esc(title)}</small> ${esc(e.text) || "بدون إجابة"}`;
        g.append(el);
        return;
      }
      let layers = layersAt(k);
      art(layers, title);
    });
  }
  $("#prev").onclick = () => {
    clearInterval(slides);
    show(index - 1);
  };
  $("#after").onclick = () => {
    clearInterval(slides);
    show(index + 1);
  };
  show(0);
  if (s.settings.autoAlbum && s.albums.length > 1)
    slides = setInterval(() => show(index + 1), 12000);
}
