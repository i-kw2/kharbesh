// Four-neighbour scanline fill. A compact bit plane is sent when runs are too fragmented.
function region(data, w, h, x, y) {
  const seed = y * w + x,
    at = 4 * seed,
    r = data[at],
    g = data[at + 1],
    b = data[at + 2],
    seen = new Uint8Array(w * h),
    stack = [seed];
  function ok(i) {
    let a = 4 * i;
    return (
      !seen[i] &&
      Math.abs(data[a] - r) <= 12 &&
      Math.abs(data[a + 1] - g) <= 12 &&
      Math.abs(data[a + 2] - b) <= 12
    );
  }
  while (stack.length) {
    let i = stack.pop();
    if (!ok(i)) continue;
    let left = i - (i % w),
      right = left + w;
    while (i > left && ok(i - 1)) i--;
    let up = false,
      down = false;
    for (; i < right && ok(i); i++) {
      seen[i] = 1;
      let u = i >= w && ok(i - w),
        d = i + w < seen.length && ok(i + w);
      if (u && !up) stack.push(i - w);
      if (d && !down) stack.push(i + w);
      up = u;
      down = d;
    }
  }
  let runs = [];
  for (let i = 0; i < seen.length;) {
    if (!seen[i]) {
      i++;
      continue;
    }
    let a = i;
    while (seen[i]) i++;
    runs.push(a, i);
    if (runs.length > seen.length / 32) break;
  }
  let compact = runs.length <= seen.length / 32,
    bytes;
  if (compact) {
    bytes = new Uint8Array(runs.length * 4);
    let dv = new DataView(bytes.buffer);
    runs.forEach((x, i) => dv.setUint32(i * 4, x, true));
  } else {
    bytes = new Uint8Array(Math.ceil(seen.length / 8));
    for (let i = 0; i < seen.length; i++)
      if (seen[i]) bytes[i >> 3] |= 1 << (i & 7);
  }
  let s = "";
  for (let j = 0; j < bytes.length; j += 8192)
    s += String.fromCharCode(...bytes.subarray(j, j + 8192));
  return (compact ? "R" : "B") + btoa(s);
}
if (typeof document === "undefined")
  self.onmessage = (e) => self.postMessage(region(...e.data));
