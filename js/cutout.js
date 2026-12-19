/* Friday Looks cut-outs: turns a piece of clothing in a fit photo into a clean,
   product-style picture on a plain background, right in the browser.

   It uses Google's MediaPipe image segmenter with the "selfie multiclass" model,
   which labels every pixel of a photo of a person as background, hair, skin,
   clothes or accessories. Within the box the AI drew around one piece, the clothes
   and accessory pixels are kept, stray specks are dropped, and the piece is placed
   centered on a light tile with a soft shadow.

   For a piece photographed on its own (laid flat, on a hanger), with no person in
   the picture, it uses MediaPipe's interactive segmenter instead ("magic touch"),
   which outlines whatever object a few marked points sit on. The points go in the
   middle of the box the AI drew, and the box's surroundings are marked as background.

   Nothing is uploaded for this: the photo never leaves the device. The model
   (about 16 MB) and the runtime (about 14 MB) download once, on first use, and the
   service worker keeps them for next time. The object model (about 30 MB) downloads
   only the first time someone adds a piece that isn't being worn. If anything fails, callers fall back to
   a plain square crop. */
(() => {
'use strict';
const VER = '1.5.0';
const LIB = new URL('js/vendor/mediapipe-tasks-vision-' + VER + '.mjs', document.baseURI).href;
const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + VER + '/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';
const OBJ_MODEL = 'https://storage.googleapis.com/mediapipe-models/interactive_segmenter_v2/magic_touch/int8/1/interactive_segmentation.task';
const OUT = 600, BG = '#EFEFEF';

let segP = null;
function segmenter() {
  if (!segP) segP = (async () => {
    const {FilesetResolver, ImageSegmenter} = await import(LIB);
    const files = await FilesetResolver.forVisionTasks(WASM);
    return ImageSegmenter.createFromOptions(files, {
      baseOptions: {modelAssetPath: MODEL, delegate: 'CPU'},
      runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true
    });
  })().catch(e => { segP = null; throw e; });
  return segP;
}

let objP = null;
function objSegmenter() {
  if (!objP) objP = (async () => {
    const {FilesetResolver, InteractiveSegmenter} = await import(LIB);
    const files = await FilesetResolver.forVisionTasks(WASM);
    return InteractiveSegmenter.createFromOptions(files, {baseOptions: {modelAssetPath: OBJ_MODEL, delegate: 'CPU'}});
  })().catch(e => { objP = null; throw e; });
  return objP;
}

// The outline of the object inside the box, as a 0..1 mask the size of the photo.
async function objectMask(blob, box) {
  const bmp = await createImageBitmap(blob);
  const w = bmp.width, h = bmp.height;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0);
  const seg = await objSegmenter();
  seg.setImage(c);
  const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, rx = (box.x1 - box.x0) * .12, ry = (box.y1 - box.y0) * .12;
  const strokes = [
    {brushMode: 1, isCompleted: true, point: [{x: cx - rx, y: cy}, {x: cx, y: cy}, {x: cx + rx, y: cy}]},
    {brushMode: 1, isCompleted: true, point: [{x: cx, y: cy - ry}, {x: cx, y: cy}, {x: cx, y: cy + ry}]}
  ];
  // The photo's edge, where it's clear of the box, is background.
  const m = .02, ring = [];
  if (box.y0 > .06) ring.push({x: m, y: m}, {x: 1 - m, y: m});
  if (box.x1 < .94) ring.push({x: 1 - m, y: m}, {x: 1 - m, y: 1 - m});
  if (box.y1 < .94) ring.push({x: 1 - m, y: 1 - m}, {x: m, y: 1 - m});
  if (box.x0 > .06) ring.push({x: m, y: 1 - m}, {x: m, y: m});
  if (ring.length) strokes.push({brushMode: 2, isCompleted: true, point: ring});
  const mask = seg.segment(strokes);
  try {
    const mw = mask.width, mh = mask.height, src = mask.getAsFloat32Array(), fg = new Float32Array(w * h);
    // bilinear, so the edge comes out soft
    for (let y = 0; y < h; y++) {
      const fy = Math.min(mh - 1, Math.max(0, (y + .5) * mh / h - .5)), y0 = Math.floor(fy), y1 = Math.min(mh - 1, y0 + 1), ty = fy - y0;
      for (let x = 0; x < w; x++) {
        const fx = Math.min(mw - 1, Math.max(0, (x + .5) * mw / w - .5)), x0 = Math.floor(fx), x1 = Math.min(mw - 1, x0 + 1), tx = fx - x0;
        const a = src[y0 * mw + x0] * (1 - tx) + src[y0 * mw + x1] * tx, b = src[y1 * mw + x0] * (1 - tx) + src[y1 * mw + x1] * tx;
        fg[y * w + x] = a * (1 - ty) + b * ty;
      }
    }
    return {w, h, fg, canvas: c};
  } finally { mask.close?.(); }
}

// One segmentation per photo, shared by every piece cut from it.
const done = new WeakMap();
async function analyze(blob) {
  if (done.has(blob)) return done.get(blob);
  const p = (async () => {
    const bmp = await createImageBitmap(blob);
    const w = bmp.width, h = bmp.height;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0);
    const seg = await segmenter();
    const r = seg.segment(c);
    try {
      const m = r.confidenceMasks || [];
      if (m.length < 6) throw new Error('Unexpected segmentation model');
      // copies, since the masks are freed below
      const clothes = new Float32Array(m[4].getAsFloat32Array()), acc = new Float32Array(m[5].getAsFloat32Array());
      const both = new Float32Array(w * h);
      for (let i = 0; i < both.length; i++) both[i] = Math.min(1, clothes[i] + acc[i]);
      return {w, h, both, acc, canvas: c};
    } finally { r.close?.(); }
  })();
  done.set(blob, p);
  p.catch(() => done.delete(blob));
  return p;
}

// The model files shoes, hats and bags under "accessories", apart from other clothes.
const ACC = /^(Shoes|Hats|Bags|Accessories)$/;

// box: {x0, y0, x1, y1} as fractions of the photo (0..1); category: the closet category,
// if known. Returns a JPEG blob, or null when no clear piece of clothing is found there.
async function cut(blob, box = {x0: 0, y0: 0, x1: 1, y1: 1}, category = '') {
  const a = await analyze(blob);
  // For shoes and the like, first try accessories alone, so trouser hems stay out of the picture.
  return (ACC.test(category) && place(a, a.acc, box, .012, .35)) || place(a, a.both, box, .03, .5);
}
// least: smallest share of the box the piece must fill; thr: confidence that counts as solid.
function place({w, h, canvas}, fg, box, least, thr) {
  const pad = .03;
  const X0 = Math.max(0, Math.floor((box.x0 - pad) * w)), Y0 = Math.max(0, Math.floor((box.y0 - pad) * h));
  const X1 = Math.min(w, Math.ceil((box.x1 + pad) * w)), Y1 = Math.min(h, Math.ceil((box.y1 + pad) * h));
  const bw = X1 - X0, bh = Y1 - Y0, n = bw * bh;
  if (bw < 8 || bh < 8) return null;

  // Solid pixels inside the box, then their connected regions.
  const on = new Uint8Array(n);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) on[y * bw + x] = fg[(y + Y0) * w + x + X0] > thr ? 1 : 0;
  const lab = new Int32Array(n), sizes = [0], q = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if (!on[i] || lab[i]) continue;
    const id = sizes.length; let head = 0, tail = 0, size = 0;
    q[tail++] = i; lab[i] = id;
    while (head < tail) {
      const j = q[head++], x = j % bw; size++;
      if (x > 0 && on[j - 1] && !lab[j - 1]) { lab[j - 1] = id; q[tail++] = j - 1; }
      if (x < bw - 1 && on[j + 1] && !lab[j + 1]) { lab[j + 1] = id; q[tail++] = j + 1; }
      if (j >= bw && on[j - bw] && !lab[j - bw]) { lab[j - bw] = id; q[tail++] = j - bw; }
      if (j + bw < n && on[j + bw] && !lab[j + bw]) { lab[j + bw] = id; q[tail++] = j + bw; }
    }
    sizes.push(size);
  }
  const big = Math.max(0, ...sizes);
  // Keep the main piece plus any sizable second part (like the other shoe), drop specks.
  const keep = sizes.map(s => s >= Math.max(big * .12, n * .002));
  let kept = 0; sizes.forEach((s, i) => { if (i && keep[i]) kept += s; });
  if (kept < n * least) return null;

  // Soft alpha: the model's confidence, near kept regions only, faded at the box edge.
  const near = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (lab[i] && keep[lab[i]]) near[i] = 1;
  for (let pass = 0; pass < 2; pass++) {
    const src = near.slice();
    for (let i = 0; i < n; i++) if (!src[i]) { const x = i % bw; if ((x > 0 && src[i - 1]) || (x < bw - 1 && src[i + 1]) || (i >= bw && src[i - bw]) || (i + bw < n && src[i + bw])) near[i] = 1; }
  }
  const piece = document.createElement('canvas'); piece.width = bw; piece.height = bh;
  const px = piece.getContext('2d');
  px.drawImage(canvas, X0, Y0, bw, bh, 0, 0, bw, bh);
  const img = px.getImageData(0, 0, bw, bh), d = img.data, edge = Math.max(3, Math.round(Math.min(bw, bh) * .02));
  let minX = bw, minY = bh, maxX = -1, maxY = -1;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const i = y * bw + x;
    let a = near[i] ? Math.min(1, Math.max(0, (fg[(y + Y0) * w + x + X0] - thr + .2) / .4)) : 0;
    if (a > 0) {
      // fade only where the box cuts through the photo, not at the photo's own edge
      const dx = Math.min(X0 > 0 ? x : edge, X1 < w ? bw - 1 - x : edge), dy = Math.min(Y0 > 0 ? y : edge, Y1 < h ? bh - 1 - y : edge);
      a *= Math.min(1, Math.min(dx, dy) / edge);
    }
    d[i * 4 + 3] = Math.round(a * 255);
    if (a > .1) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  if (maxX < minX) return null;
  px.putImageData(img, 0, 0);

  // Center it on a plain tile with a soft shadow, like a product photo.
  const cw = maxX - minX + 1, ch = maxY - minY + 1, k = Math.min(OUT * .8 / cw, OUT * .8 / ch, 3);
  const dw = cw * k, dh = ch * k;
  const out = document.createElement('canvas'); out.width = out.height = OUT;
  const o = out.getContext('2d');
  o.fillStyle = BG; o.fillRect(0, 0, OUT, OUT);
  o.imageSmoothingQuality = 'high';
  o.save();
  o.shadowColor = 'rgba(0,0,0,.22)'; o.shadowBlur = 28; o.shadowOffsetY = 12;
  o.drawImage(piece, minX, minY, cw, ch, (OUT - dw) / 2, (OUT - dh) / 2, dw, dh);
  o.restore();
  return out;
}
const jpeg = c => c && new Promise(res => c.toBlob(res, 'image/jpeg', .9));

// A piece photographed on its own. worn: true when someone is wearing it, so the
// clothes model goes first; otherwise (or if that finds nothing) the object model.
async function cutPiece(blob, box = {x0: 0, y0: 0, x1: 1, y1: 1}, category = '', worn = false) {
  if (worn) { try { const c = await cut(blob, box, category); if (c) return c; } catch (e) { console.warn('Friday Looks cut-out', e); } }
  const a = await objectMask(blob, box);
  return place(a, a.fg, box, .03, .5);
}

window.FLCutout = {
  cut: async (blob, box, category) => jpeg(await cut(blob, box, category)),
  piece: async (blob, box, category, worn) => jpeg(await cutPiece(blob, box, category, worn)),
  // Start downloading the model early, for example while the AI reads a photo.
  warm: (piece) => { (piece ? objSegmenter : segmenter)().catch(() => {}); }
};
})();
