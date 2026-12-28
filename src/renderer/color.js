'use strict';
/* ---------- 右键改颜色 ---------- */
const SWATCH = ['#1E40A0', '#2563EB', '#0891B2', '#0F766E', '#16A34A', '#84CC16', '#E3A600', '#EA580C', '#DC2626', '#DB2777', '#9333EA', '#6366F1', '#92400E', '#78716C', '#475569', '#111827'];
const toRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (a) => '#' + a.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
function hsv2hex(h, s, v) { const f = (n) => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); }; return toHex([f(5), f(3), f(1)]); }
function hex2hsv(hex) {
  const [r, g, b] = toRgb(hex).map((x) => x / 255), v = Math.max(r, g, b), c = v - Math.min(r, g, b);
  const h = !c ? 0 : v === r ? 60 * (((g - b) / c + 6) % 6) : v === g ? 60 * ((b - r) / c + 2) : 60 * ((r - g) / c + 4);
  return [h, v ? c / v : 0, v];
}
let C = null; // {title,get,set,def,hsv}；能选范围的还有 one、all 两套，all 为真时用后一套
function openPal(at, o) {
  if (locked()) return;
  closeMenu(); C = { ...o };
  $('pal-r').hidden = !o.one; if (o.one) { const [a, b] = $('pal-r').children; a.textContent = o.one.label; b.textContent = o.all.label; scope(o.whole, true); }
  $('pal-t').textContent = C.title;
  $('pal').hidden = false; syncPal();
  $('pal').style.left = Math.max(8, Math.min(at.x + 6, innerWidth - $('pal').offsetWidth - 8)) + 'px';
  $('pal').style.top = Math.max(8, Math.min(at.y + 10, innerHeight - $('pal').offsetHeight - 8)) + 'px';
  $('pal-x').focus();
}
// 只改这一段，还是全部一起改
function scope(whole, first) {
  Object.assign(C, whole ? C.all : C.one); C.hsv = null;
  for (const b of $('pal-r').children) b.setAttribute('aria-pressed', !!b.dataset.all === !!whole);
  $('pal-t').textContent = C.title; if (!first) syncPal();
}
$('pal-r').onclick = (e) => { if (e.target.dataset.all != null) scope(!!e.target.dataset.all); };
const closePal = () => { $('pal').hidden = true; C = null; };
function syncPal(hex = C.get() || C.def, keep) {
  if (!keep) { const n = hex2hsv(hex); if (n[1] === 0 && C.hsv) n[0] = C.hsv[0]; C.hsv = n; }
  const [h, s, v] = C.hsv;
  $('pal-sv').style.background = `linear-gradient(to top,#000,#0000),linear-gradient(to right,#fff,#fff0),hsl(${h} 100% 50%)`;
  $('pal-dot').style.cssText = `left:${s * 100}%;top:${(1 - v) * 100}%;background:${hex}`;
  $('pal-h').value = h; $('pal-now').style.background = hex; $('pal-x').classList.remove('bad');
  if (document.activeElement !== $('pal-x') || !keep) $('pal-x').value = hex;
  $('pal-sw').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.c === hex));
  $('pal-def').disabled = !(C.has ? C.has() : C.get());
}
function preview(hex) { const keep = P; P = JSON.parse(snap()); C.set(hex); drawChart(sumCache); P = keep; syncPal(hex, true); } // 拖动时只预览，松手才算一步
function applyColor(hex, keep) { change(() => { C.set(hex); }); if (C) syncPal(hex || C.def, keep); }
$('pal-sw').innerHTML = SWATCH.map((c) => `<button type="button" data-c="${c}" style="background:${c}" aria-label="颜色 ${c}"></button>`).join('');
$('pal-sw').onclick = (e) => { const c = e.target.dataset.c; if (c) applyColor(c); };
const svAt = (e) => { const r = $('pal-sv').getBoundingClientRect(), k = (v) => Math.max(0, Math.min(1, v)); C.hsv = [C.hsv[0], k((e.clientX - r.left) / r.width), 1 - k((e.clientY - r.top) / r.height)]; return hsv2hex(...C.hsv); };
$('pal-sv').onpointerdown = (e) => { if (e.button !== 0) return; $('pal-sv').setPointerCapture(e.pointerId); preview(svAt(e)); };
$('pal-sv').onpointermove = (e) => { if ($('pal-sv').hasPointerCapture(e.pointerId)) preview(svAt(e)); };
$('pal-sv').onpointerup = (e) => { if ($('pal-sv').hasPointerCapture(e.pointerId)) applyColor(svAt(e), true); }; // 右键弹出时松手不算
const hueHex = () => { const [, s, v] = C.hsv; C.hsv = s < 0.05 || v < 0.05 ? [+$('pal-h').value, 0.85, 0.8] : [+$('pal-h').value, s, v]; return hsv2hex(...C.hsv); }; // 灰、黑、白没有色相，给个能看出来的
$('pal-h').oninput = () => preview(hueHex()); $('pal-h').onchange = () => applyColor(hueHex(), true);
$('pal-x').onchange = () => {
  let s = $('pal-x').value.trim().replace(/^#?/, '#'); if (/^#[0-9a-f]{3}$/i.test(s)) s = '#' + [...s.slice(1)].map((c) => c + c).join('');
  /^#[0-9a-f]{6}$/i.test(s) ? applyColor(s.toUpperCase()) : $('pal-x').classList.add('bad');
};
$('pal-x').onfocus = (e) => e.target.select();
$('pal-def').onclick = () => applyColor(null); $('pal-ok').onclick = closePal;
$('pal').onkeydown = (e) => { if (e.key === 'Escape') closePal(); };
addEventListener('pointerdown', (e) => { if (C && !$('pal').contains(e.target)) closePal(); }, true);

const put = (o, n, j, c) => { const a = Array.from({ length: n }, (_, i) => (o.colors || [])[i] || null); a[j] = c; if (a.some(Boolean)) o.colors = a; else delete o.colors; };
// i 是哪道工序；从表头点进来没有，只能改整栋楼
function palSeg(at, j, i) {
  const n = P.flow.names[j], all = { label: `${n}全部`, title: `${n} 的颜色（所有工序）`, def: Flow.color(j), get: () => (P.flow.colors || [])[j] || null,
    has: () => !!((P.flow.colors || [])[j] || P.flow.procs.some((p) => p.colors && p.colors[j])), set: (c) => { put(P.flow, P.flow.segs, j, c); for (const p of P.flow.procs) if (p.colors) put(p, P.flow.segs, j, null); } };
  if (i == null) return openPal(at, all);
  openPal(at, { all, whole: true, one: { label: '只改这一段', title: `${P.flow.procs[i].name || '未命名'} ${n} 的颜色`, has: null, get def() { return Flow.colorOf(P.flow, j); }, get: () => (P.flow.procs[i].colors || [])[j] || null, set: (c) => put(P.flow.procs[i], P.flow.segs, j, c) } });
}
$('chart').oncontextmenu = (e) => {
  e.preventDefault();
  const g = e.target.closest('g[data-id],g[data-seg]'), at = { x: e.clientX, y: e.clientY }; if (!g) return;
  if (g.dataset.seg) return palSeg(at, +g.dataset.seg, +g.dataset.proc);
  const id = g.dataset.id, task = () => P.tasks.find((t) => t.id === id), paint = (t, c) => { if (c) t.color = c; else delete t.color; };
  openPal(at, { one: { label: '只改这一道', title: task().name + ' 的颜色', def: '#1E40A0', has: null, get: () => task().color || null, set: (c) => paint(task(), c) },
    all: { label: '全部工序', title: '全部工序的颜色', def: '#1E40A0', has: () => P.tasks.some((t) => t.color), get: () => (P.tasks.every((t) => t.color === P.tasks[0].color) && P.tasks[0].color) || null, set: (c) => { for (const t of P.tasks) paint(t, c); } } });
};
$('w-table').addEventListener('contextmenu', (e) => { const th = e.target.closest('th.sg'); if (th) { e.preventDefault(); palSeg({ x: e.clientX, y: e.clientY }, th.cellIndex - 2); } });
