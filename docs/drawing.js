let W = 1200,
  H = 800,
  tool = "pen",
  lastTool = "pen",
  recent = [],
  pendingInk = [],
  disposeInk = () => {},
  inkWorker;
const dims = {
  classic: [1200, 800],
  standard: [1200, 900],
  square: [1024, 1024],
  wide: [1280, 720],
  tall: [720, 1280],
};
function sizeBoard(s) {
  [W, H] = dims[s.settings.shape] || dims.classic;
  document.documentElement.style.setProperty("--ratio", W + "/" + H);
  document.documentElement.style.setProperty("--fit", (W / H) * 71 + "vh");
  document.documentElement.style.setProperty("--strip", W + "/" + H / 10);
}
function raster() {
  let c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  return c;
}
function flattened(c, base) {
  let a = raster().getContext("2d", { willReadFrequently: true });
  a.fillStyle = "#fff";
  a.fillRect(0, 0, W, H);
  if (base) a.drawImage(base, 0, 0, W, H);
  a.drawImage(c, 0, 0);
  return a;
}
function pixel(q) {
  return [
    Math.min(W - 1, Math.floor(q[0] * W)),
    Math.min(H - 1, Math.floor(q[1] * H)),
  ];
}
function maskBits(code) {
  let bits = new Uint8Array(W * H),
    bytes = Uint8Array.from(atob(code.slice(1)), (x) => x.charCodeAt(0));
  if (code[0] === "R") {
    let dv = new DataView(bytes.buffer);
    for (let i = 0; i < bytes.length; i += 8)
      bits.fill(1, dv.getUint32(i, true), dv.getUint32(i + 4, true));
  } else
    for (let i = 0; i < bits.length; i++)
      bits[i] = (bytes[i >> 3] >> (i & 7)) & 1;
  return bits;
}
function bucket(ctx, p, base) {
  if (!p.alpha) return;
  let mask =
    p.mask ||
    region(
      flattened(ctx.canvas, base).getImageData(0, 0, W, H).data,
      W,
      H,
      ...pixel(p.points[0]),
    );
  // Most fills consist of a few hundred horizontal runs. Render them directly.
  if (mask[0] === "R" && mask.length < 65000) {
    const bytes = Uint8Array.from(atob(mask.slice(1)), (x) => x.charCodeAt(0)),
      dv = new DataView(bytes.buffer),
      fringe = new Path2D();
    ctx.beginPath();
    for (let j = 0; j < bytes.length; j += 8) {
      let start = dv.getUint32(j, true),
        stop = dv.getUint32(j + 4, true);
      while (start < stop) {
        let x = start % W,
          y = Math.floor(start / W),
          count = Math.min(stop - start, W - x);
        ctx.rect(x, y, count, 1);
        if (!p.locked && p.alpha === 1) fringe.rect(x - 1, y - 1, count + 2, 3);
        start += count;
      }
    }
    ctx.fill();
    if (!p.locked && p.alpha === 1) {
      ctx.globalCompositeOperation = "destination-over";
      ctx.fill(fringe);
    }
    return;
  }
  const bits = maskBits(mask),
    layer = raster(),
    a = layer.getContext("2d"),
    im = a.createImageData(W, H),
    data = new Uint32Array(im.data.buffer);
  let rgb = parseInt(p.color.slice(1), 16),
    value = (255 << 24) | ((rgb & 255) << 16) | (rgb & 65280) | (rgb >> 16);
  for (let i = 0; i < bits.length; i++) if (bits[i]) data[i] = value;
  a.putImageData(im, 0, 0);
  ctx.drawImage(layer, 0, 0);
  // Bleed one pixel under the partially covered outline, never across it.
  if (!p.locked && (!base || !state?.task?.layers?.length)) {
    data.fill(0);
    for (let i = 0; i < bits.length; i++)
      if (
        !bits[i] &&
        ((i % W && bits[i - 1]) ||
          (i % W !== W - 1 && bits[i + 1]) ||
          bits[i - W] ||
          bits[i + W])
      )
        data[i] = value;
    a.putImageData(im, 0, 0);
    ctx.globalCompositeOperation = "destination-over";
    ctx.drawImage(layer, 0, 0);
  }
}
function drawOp(c, p, base) {
  const k = p.tool || (p.erase ? "eraser" : "pen"),
    pts = p.points.map(([x, y]) => [x * W, y * H]),
    [x, y] = pts[0],
    [u, v] = pts.at(-1);
  c.save();
  c.lineCap = c.lineJoin = "round";
  c.fillStyle = c.strokeStyle = p.color;
  c.globalAlpha = p.erase ? 1 : p.alpha;
  c.lineWidth = p.size * 2;
  if (p.erase) c.globalCompositeOperation = "destination-out";
  c.beginPath();
  if (k === "fill") bucket(c, p, base);
  else if (k === "rect" || k === "solidRect") {
    c.rect(x, y, u - x, v - y);
    k === "rect" ? c.stroke() : c.fill();
  } else if (k === "ellipse" || k === "solidEllipse") {
    c.ellipse(
      (x + u) / 2,
      (y + v) / 2,
      Math.abs(u - x) / 2,
      Math.abs(v - y) / 2,
      0,
      0,
      Math.PI * 2,
    );
    k === "ellipse" ? c.stroke() : c.fill();
  } else if (pts.length === 1) {
    c.arc(x, y, p.size, 0, Math.PI * 2);
    c.fill();
  } else {
    c.moveTo(x, y);
    for (let i = 1; i < pts.length - 1; i++) {
      let [a, b] = pts[i],
        [d, e] = pts[i + 1];
      if (k === "poly") c.lineTo(a, b);
      else c.quadraticCurveTo(a, b, (a + d) / 2, (b + e) / 2);
    }
    c.lineTo(u, v);
    if (k === "poly" && u === x && v === y) c.closePath();
    c.stroke();
  }
  c.restore();
}
function paint(canvas, strokes, base = null) {
  canvas.width = W;
  canvas.height = H;
  let c = canvas.getContext("2d");
  for (const p of strokes) drawOp(c, p, base);
}
function paintBoards() {
  document.querySelectorAll("canvas[data-board]").forEach((c) => {
    let b = state.boards[c.dataset.board] || [];
    if (state.settings.secrecy && state.phase === "task") b = [];
    else if (state.canDraw) {
      pendingInk = pendingInk.filter((x) => !b.some((y) => y.id === x.id));
      b = b.concat(pendingInk);
    }
    const base = $("#base"),
      signature = JSON.stringify(b);
    if (c.key !== signature) {
      let saved = (c.saved ??= raster()),
        ctx = saved.getContext("2d");
      if (
        c.prefix &&
        b.length >= c.count &&
        JSON.stringify(b.slice(0, c.count)) === c.prefix
      ) {
        for (let i = c.count; i < b.length; i++) drawOp(ctx, b[i], base);
      } else paint(saved, b, base);
      c.prefix = c.key = signature;
      c.count = b.length;
    }
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    let ctx = c.getContext("2d");
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(c.saved, 0, 0);
    if (c === activeCanvas && activeStroke && !state.settings.secrecy)
      drawOp(ctx, activeStroke, base);
  });
}
const kit = {
  pen: ["pencil", "قلم"],
  eraser: ["eraser", "ممحاة"],
  fill: ["paint-bucket", "تعبئة"],
  drop: ["pipette", "قطارة"],
  line: ["minus", "خط"],
  rect: ["rectangle-horizontal", "مستطيل"],
  solidRect: ["rectangle-horizontal", "مستطيل ممتلئ"],
  ellipse: ["circle", "بيضاوي"],
  solidEllipse: ["circle", "بيضاوي ممتلئ"],
  poly: ["waypoints", "خطوط متصلة"],
  undo: ["undo-2", "تراجع"],
  redo: ["redo-2", "إعادة"],
  out: ["zoom-out", "تصغير"],
  zoom: ["zoom-in", "تكبير"],
  pan: ["hand", "تحريك"],
  resetView: ["refresh-cw", "إعادة العرض"],
};
const entries = Object.entries(kit);
function toolBtn([key, [ico, name]]) {
  return `<button type="button" id="${key}" data-tool="${key}" aria-label="${name}" title="${name}" ${key === "drop" && state.settings.secrecy ? "disabled" : ""}>${ic(ico)}</button>`;
}
function swatches(list) {
  return list
    .map(
      (c, i) =>
        `<button class="swatch" title="${list === colors ? ["أحمر", "برتقالي", "أصفر", "أخضر", "سماوي", "أزرق", "بنفسجي", "أبيض", "رمادي", "أسود"][i] : c}" aria-label="${c}" data-color="${c}" style="background:${c}"></button>`,
    )
    .join("");
}
function toolsHTML() {
  return `<div class="studio"><div class="toolset">${entries.slice(0, 12).map(toolBtn).join("")}</div><div class="inkrow"><b id="toolname"></b><button id="finishPoly" hidden>إنهاء الخطوط</button><span id="busy"></span><div class="navigation">${entries.slice(12).map(toolBtn).join("")}<small id="scale">100%</small></div></div>
<div class="inkrow"><div class="paints">${swatches(colors)}<label class="custompaint" title="لون مخصص">${ic("palette")}<input type="color" id="customColor" aria-label="لون مخصص" value="${brush.color}"></label></div><div id="recent"></div></div>
<div class="controls"><span id="sample"></span><label>الحجم <b id="sizeVal"></b><input id="size" type="range" min="1" max="50" value="${brush.size}"></label><label>الشفافية <b id="alphaVal"></b><input id="alpha" type="range" min="0" max="100" value="${Math.round((1 - brush.alpha) * 100)}"></label></div>
<button id="done" class="wide green">${ic("check")} خلصت الرسم</button></div>`;
}
function bindDraw() {
  const c = app.querySelector("canvas[data-board]"),
    box = c.closest(".board"),
    plane = document.createElement("div"),
    touches = new Map(),
    secret = state.settings.secrecy;
  plane.className = "plane";
  box.classList.add("editable");
  box.querySelectorAll("canvas").forEach((el) => plane.append(el));
  box.prepend(plane);
  let z = 1,
    dx = 0,
    dy = 0,
    gesture = null,
    poly = null,
    prior = 0,
    owner = null,
    busy = false,
    touchStart = 0;
  if (secret && tool === "drop") tool = "pen";
  try {
    recent = JSON.parse(localStorage.kharbeshColors || "[]")
      .filter((x) => /^#[0-9a-f]{6}$/i.test(x))
      .slice(0, 6);
  } catch {}
  function display() {
    $("#toolname").textContent = kit[tool][1];
    $("#finishPoly").hidden = !poly;
    document
      .querySelectorAll("[data-tool]")
      .forEach((b) => b.setAttribute("aria-pressed", b.id === tool));
    $("#sizeVal").textContent = brush.size;
    $("#alphaVal").textContent = $("#alpha").value + "%";
    $("#customColor").value = brush.color;
    $("#sample").style.cssText =
      "--paint:" +
      brush.color +
      ";--thick:" +
      Math.max(2, brush.size * 0.78) +
      "px;--alpha:" +
      brush.alpha;
    $("#recent").innerHTML = swatches(recent);
    document.querySelectorAll("[data-color]").forEach((b) => {
      b.classList.toggle("selected", b.dataset.color === brush.color);
      b.onclick = () => color(b.dataset.color);
    });
    c.style.cursor = tool === "pan" ? "grab" : "crosshair";
  }
  function color(v) {
    brush.color = v;
    if (tool === "eraser" || tool === "drop") tool = "pen";
    display();
  }
  function remember(v) {
    if (colors.includes(v)) return;
    recent = [v, ...recent.filter((x) => x !== v)].slice(0, 6);
    try {
      localStorage.kharbeshColors = JSON.stringify(recent);
    } catch {}
  }
  $("#customColor").oninput = (e) => color(e.target.value);
  $("#size").oninput = (e) => {
    brush.size = +e.target.value;
    display();
  };
  $("#alpha").oninput = (e) => {
    brush.alpha = 1 - e.target.value / 100;
    display();
  };
  function transform() {
    dx = Math.max(-(z - 1) * box.clientWidth, Math.min(0, dx));
    dy = Math.max(-(z - 1) * box.clientHeight, Math.min(0, dy));
    plane.style.transform = `translate(${dx}px,${dy}px) scale(${z})`;
    $("#scale").textContent = Math.round(z * 100) + "%";
  }
  function zoom(n, x = box.clientWidth / 2, y = box.clientHeight / 2) {
    let old = z;
    z = Math.max(1, Math.min(6, n));
    dx = x - ((x - dx) * z) / old;
    dy = y - ((y - dy) * z) / old;
    transform();
  }
  function pos(e) {
    let r = c.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    ];
  }
  function fresh(q) {
    return {
      tool,
      color: brush.color,
      alpha: brush.alpha,
      size: brush.size,
      erase: tool === "eraser",
      points: [q],
      id: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2),
    };
  }
  function cancel() {
    owner = null;
    activeStroke = activeCanvas = poly = null;
    paintAll();
    display();
  }
  function commit(p) {
    if (p.tool === "fill") p.locked = !!state.task?.layers?.length;
    if (send({ type: "stroke", stroke: p }) && !secret) pendingInk.push(p);
    if (!p.erase) remember(p.color);
    cancel();
  }
  function finish() {
    if (poly && poly.points.length >= 2) commit(poly);
    else cancel();
  }
  function filling(p) {
    if (secret) {
      commit(p);
      return;
    }
    paintBoards();
    const data = flattened(c, $("#base")).getImageData(0, 0, W, H).data,
      args = [data, W, H, ...pixel(p.points[0])];
    busy = true;
    $("#busy").textContent = "جارٍ التلوين";
    $("#done").disabled = true;
    const end = (mask) => {
      if (!c.isConnected) return;
      busy = false;
      $("#busy").textContent = "";
      $("#done").disabled = false;
      commit({ ...p, mask });
    };
    try {
      inkWorker ??= new Worker("fill.js");
      inkWorker.onmessage = (e) => end(e.data);
      inkWorker.onerror = () => {
        inkWorker.terminate();
        inkWorker = null;
        end(
          region(
            flattened(c, $("#base")).getImageData(0, 0, W, H).data,
            W,
            H,
            ...pixel(p.points[0]),
          ),
        );
      };
      inkWorker.postMessage(args, [data.buffer]);
    } catch {
      end(region(...args));
    }
  }
  function choose(k) {
    if (busy) return;
    if (k === "zoom") return zoom(z * 1.35);
    if (k === "out") return zoom(z / 1.35);
    if (k === "resetView") return zoom(1);
    if (k === "undo" && poly) {
      poly.points.pop();
      if (!poly.points.length) cancel();
      else {
        activeStroke = poly;
        paintAll();
      }
      return;
    }
    if (k === "undo" || k === "redo") {
      send({ type: k });
      return;
    }
    if (poly) finish();
    if (k === "drop") lastTool = tool;
    tool = k;
    display();
  }
  document
    .querySelectorAll("[data-tool]")
    .forEach((b) => (b.onclick = () => choose(b.id)));
  $("#finishPoly").onclick = finish;
  $("#done").onclick = () => {
    if (busy) return;
    if (poly) finish();
    send({ type: "done" });
  };
  const dist = (a, b) =>
    Math.hypot(
      (a[0] - b[0]) * c.getBoundingClientRect().width,
      (a[1] - b[1]) * c.getBoundingClientRect().height,
    );
  function pinch() {
    let [a, b] = touches.values();
    return {
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
      d: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
    };
  }
  function clickPoint(q) {
    if (tool === "fill") return filling(fresh(q));
    if (tool === "drop") {
      if (secret) return;
      paintBoards();
      let rgb = flattened(c, $("#base")).getImageData(...pixel(q), 1, 1).data;
      tool = ["eraser", "drop", "pan"].includes(lastTool) ? "pen" : lastTool;
      color(
        "#" +
          Array.from(rgb.slice(0, 3), (x) =>
            x.toString(16).padStart(2, "0"),
          ).join(""),
      );
      remember(brush.color);
      display();
      return;
    }
    if (!poly) poly = fresh(q);
    else if (poly.points.length >= 3 && dist(q, poly.points[0]) < 11) {
      poly.points.push(poly.points[0]);
      finish();
      return;
    } else if (Date.now() - prior < 400 && dist(q, poly.points.at(-1)) < 7) {
      finish();
      return;
    } else if (poly.points.length < 1999) poly.points.push(q);
    prior = Date.now();
    activeCanvas = c;
    activeStroke = poly;
    paintAll();
    display();
  }
  c.onpointerdown = (e) => {
    if (busy || e.button !== 0 || !state.canDraw) return;
    c.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, e);
    if (touches.size >= 2) {
      gesture = pinch();
      owner = null;
      activeStroke = poly;
      paintAll();
      return;
    }
    owner = e.pointerId;
    touchStart = Date.now();
    if (["pan", "drop", "fill", "poly"].includes(tool)) return;
    activeCanvas = c;
    activeStroke = fresh(pos(e));
    lastSend = touchStart;
    paintAll();
  };
  function update(e) {
    let p = activeStroke;
    if (!p || poly) return;
    let q = pos(e),
      [a, b] = p.points[0],
      x = (q[0] - a) * W,
      y = (q[1] - b) * H;
    if (tool === "pen" || tool === "eraser") {
      if (p.points.length < 2000 && dist(q, p.points.at(-1)) > 0.2)
        p.points.push(q);
      if (e.type === "pointermove" && Date.now() - lastSend > 120) {
        send({ type: "stroke", stroke: p });
        lastSend = Date.now();
      }
    } else {
      if (e.shiftKey) {
        if (tool === "line") {
          let t = (Math.round((Math.atan2(y, x) * 4) / Math.PI) * Math.PI) / 4,
            r = Math.hypot(x, y);
          x = r * Math.cos(t);
          y = r * Math.sin(t);
        } else {
          let l = Math.max(Math.abs(x), Math.abs(y));
          x = (Math.sign(x) || 1) * l;
          y = (Math.sign(y) || 1) * l;
        }
        let f = Math.min(
          1,
          x ? (((x > 0 ? 1 : 0) - a) * W) / x : 1,
          y ? (((y > 0 ? 1 : 0) - b) * H) / y : 1,
        );
        q = [
          Math.min(1, Math.max(0, a + (x * f) / W)),
          Math.min(1, Math.max(0, b + (y * f) / H)),
        ];
      }
      p.points[1] = q;
    }
    paintAll();
  }
  c.onpointermove = (e) => {
    if (!touches.has(e.pointerId)) {
      if (poly && e.pointerType === "mouse") {
        activeStroke = { ...poly, points: [...poly.points, pos(e)] };
        paintAll();
      }
      return;
    }
    let prev = touches.get(e.pointerId);
    touches.set(e.pointerId, e);
    if (gesture && touches.size >= 2) {
      let next = pinch(),
        r = box.getBoundingClientRect();
      dx += next.x - gesture.x;
      dy += next.y - gesture.y;
      zoom((z * next.d) / gesture.d, next.x - r.left, next.y - r.top);
      gesture = next;
      return;
    }
    if (owner !== e.pointerId) return;
    if (tool === "pan") {
      dx += e.clientX - prev.clientX;
      dy += e.clientY - prev.clientY;
      transform();
      return;
    }
    update(e);
  };
  function release(e) {
    if (!touches.delete(e.pointerId)) return;
    if (gesture) {
      if (!touches.size) gesture = null;
      return;
    }
    if (owner !== e.pointerId) return;
    owner = null;
    if (e.type !== "pointerup") {
      if (!poly) cancel();
      return;
    }
    if (["fill", "drop", "poly"].includes(tool)) return clickPoint(pos(e));
    if (!activeStroke) return;
    update(e);
    if (activeStroke.points.length > 1 || tool === "pen" || tool === "eraser")
      commit(activeStroke);
    else cancel();
  }
  c.onpointerleave = () => {
    if (poly) {
      activeStroke = poly;
      paintAll();
    }
  };
  c.onpointerup = c.onpointercancel = c.onlostpointercapture = release;
  c.onwheel = (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      let r = box.getBoundingClientRect();
      zoom(
        z * (e.deltaY < 0 ? 1.2 : 0.83),
        e.clientX - r.left,
        e.clientY - r.top,
      );
    }
  };
  const keys = (e) => {
    if (e.target.matches("input,textarea,select")) return;
    if (e.key === "Escape") cancel();
    if (e.key === "Enter" && poly) finish();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      choose(e.shiftKey ? "redo" : "undo");
    }
  };
  window.addEventListener("keydown", keys);
  disposeInk = () => {
    window.removeEventListener("keydown", keys);
    if (busy) {
      inkWorker?.terminate();
      inkWorker = null;
    }
    pendingInk = [];
    activeCanvas = activeStroke = null;
  };
  display();
}
