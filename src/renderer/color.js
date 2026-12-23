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
let C = null; // {title,get,set,def,hsv}
function openPal(at, o) {
  if (locked()) return;
  closeMenu(); C = { ...o };
  $('pal-t').textContent = o.title;
  $('pal').hidden = false; syncPal();
  $('pal').style.left = Math.max(8, Math.min(at.x + 6, innerWidth - $('pal').offsetWidth - 8)) + 'px';
  $('pal').style.top = Math.max(8, Math.min(at.y + 10, innerHeight - $('pal').offsetHeight - 8)) + 'px';
  $('pal-x').focus();
}
const closePal = () => { $('pal').hidden = true; C = null; };
function syncPal(hex = C.get() || C.def, keep) {
  if (!keep) { const n = hex2hsv(hex); if (n[1] === 0 && C.hsv) n[0] = C.hsv[0]; C.hsv = n; }
  const [h, s, v] = C.hsv;
  $('pal-sv').style.background = `linear-gradient(to top,#000,#0000),linear-gradient(to right,#fff,#fff0),hsl(${h} 100% 50%)`;
  $('pal-dot').style.cssText = `left:${s * 100}%;top:${(1 - v) * 100}%;background:${hex}`;
  $('pal-h').value = h; $('pal-now').style.background = hex; $('pal-x').classList.remove('bad');
  if (document.activeElement !== $('pal-x') || !keep) $('pal-x').value = hex;
  $('pal-sw').querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.c === hex));
  $('pal-def').disabled = !C.get();
}
function preview(hex) { const old = C.get(); C.set(hex); drawChart(sumCache); C.set(old); syncPal(hex, true); } // 拖动时只预览，松手才算一步
function applyColor(hex, keep) { change(() => { C.set(hex); }); if (C) syncPal(hex || C.def, keep); }
$('pal-sw').innerHTML = SWATCH.map((c) => `<button type="button" data-c="${c}" style="background:${c}" aria-label="颜色 ${c}"></button>`).join('');
$('pal-sw').onclick = (e) => { const c = e.target.dataset.c; if (c) applyColor(c); };
const svAt = (e) => { const r = $('pal-sv').getBoundingClientRect(), k = (v) => Math.max(0, Math.min(1, v)); C.hsv = [C.hsv[0], k((e.clientX - r.left) / r.width), 1 - k((e.clientY - r.top) / r.height)]; return hsv2hex(...C.hsv); };
$('pal-sv').onpointerdown = (e) => { $('pal-sv').setPointerCapture(e.pointerId); preview(svAt(e)); };
$('pal-sv').onpointermove = (e) => { if ($('pal-sv').hasPointerCapture(e.pointerId)) preview(svAt(e)); };
$('pal-sv').onpointerup = (e) => applyColor(svAt(e), true);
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

const palSeg = (at, j) => openPal(at, { title: P.flow.names[j] + ' 的颜色', def: Flow.color(j), get: () => (P.flow.colors || [])[j] || null,
  set: (c) => { const a = Array.from({ length: P.flow.segs }, (_, i) => (P.flow.colors || [])[i] || null); a[j] = c; if (a.some(Boolean)) P.flow.colors = a; else delete P.flow.colors; } });
$('chart').oncontextmenu = (e) => {
  e.preventDefault();
  const g = e.target.closest('g[data-id],g[data-seg]'); if (!g) return;
  if (g.dataset.seg) return palSeg({ x: e.clientX, y: e.clientY }, +g.dataset.seg);
  const id = g.dataset.id, task = () => P.tasks.find((t) => t.id === id);
  openPal({ x: e.clientX, y: e.clientY }, { title: task().name + ' 的颜色', def: '#1E40A0', get: () => task().color || null, set: (c) => { if (c) task().color = c; else delete task().color; } });
};
$('w-table').addEventListener('contextmenu', (e) => { const th = e.target.closest('th.sg'); if (th) { e.preventDefault(); palSeg({ x: e.clientX, y: e.clientY }, th.cellIndex - 2); } });
