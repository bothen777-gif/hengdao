'use strict';
const E = window.Engine, api = window.hengdao;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const icon = (n) => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const GROW = 44, FROW = 62; let ROW = GROW; // 流水施工一行要放高低两层细线
const HEAD = 56, uid = () => crypto.randomUUID().slice(0, 8);

let P = null, pid = null, sch = null, undo = [], redo = [], saveTimer = null;
let dayW = 26, fit = false, auto = true, showLinks = true;

/* ---------- 提示、菜单、确认框 ---------- */
let toastTimer;
function toast(msg, o = {}) {
  const t = $('toast');
  t.className = o.err ? 'err' : ''; t.textContent = msg; t.hidden = false;
  if (o.act) { const b = document.createElement('button'); b.textContent = o.act; b.onclick = () => { t.hidden = true; o.fn(); }; t.append(b); }
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, o.act ? 7000 : 4000);
}
const tryDo = async (fn) => { try { return await fn(); } catch (e) { toast(e.message, { err: true }); } };

let menuFrom = null;
function menu(anchor, items, at) {
  const m = $('menu'); m.replaceChildren(); menuFrom = anchor;
  for (const it of items) {
    const b = document.createElement('button');
    b.setAttribute('role', 'menuitem'); b.textContent = it.label; b.disabled = !!it.off; if (it.del) b.className = 'del';
    if (it.note) { const s = document.createElement('small'); s.textContent = it.note; b.append(s); }
    b.onclick = () => { closeMenu(); it.fn(); };
    m.append(b);
  }
  m.hidden = false;
  const r = at ? { left: at.x, bottom: at.y, top: at.y } : anchor.getBoundingClientRect();
  const y = r.bottom + 4 + m.offsetHeight > innerHeight ? r.top - 4 - m.offsetHeight : r.bottom + 4;
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px'; m.style.top = Math.max(8, y) + 'px';
  m.querySelector('button:not(:disabled)')?.focus();
}
function closeMenu(back) { if ($('menu').hidden) return; $('menu').hidden = true; if (back) menuFrom?.focus(); }
addEventListener('pointerdown', (e) => { if (!$('menu').contains(e.target)) closeMenu(); }, true);
$('menu').onkeydown = (e) => {
  const bs = [...$('menu').querySelectorAll('button:not(:disabled)')], i = bs.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') bs[(i + 1) % bs.length].focus();
  else if (e.key === 'ArrowUp') bs[(i - 1 + bs.length) % bs.length].focus();
  else if (e.key === 'Escape') closeMenu(true); else return;
  e.preventDefault();
};

function ask({ title, text, input, ok, danger, kinds }) {
  return new Promise((res) => {
    const d = $('ask'), i = $('ask-i');
    $('ask-h').textContent = title; $('ask-p').textContent = text || ''; $('ask-p').hidden = !text;
    $('ask-k').hidden = !kinds; $('ask-k').querySelector('input').checked = true;
    $('ask-l').hidden = input == null; i.value = input || ''; i.classList.remove('bad');
    $('ask-ok').textContent = ok; $('ask-ok').classList.toggle('danger', !!danger);
    let val = null;
    d.querySelector('form').onsubmit = (e) => {
      if (input != null && !i.value.trim()) { e.preventDefault(); i.classList.add('bad'); i.focus(); return; }
      val = input != null ? i.value.trim() : true;
    };
    $('ask-no').onclick = () => d.close();
    d.onclose = () => res(val);
    d.showModal(); (input != null ? i : $('ask-no')).focus();
  });
}

/* ---------- 免费期和注册 ---------- */
let L = { state: 'free', expired: false };
async function checkLic() {
  L = (await tryDo(() => api.license())) || L; // 没到期时什么都不弹
  for (const b of document.querySelectorAll('.reg')) b.classList.toggle('warn', L.expired);
}
function showLic() {
  const day = (L.until || '').replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1年$2月$3日');
  $('lic-h').textContent = !L.expired ? '注册' : L.state === 'free' ? '免费使用已满一年，请注册' : '注册已到期，请续期';
  $('lic-p').textContent = L.expired ? '已有的项目还能打开看，注册后才能继续编辑、新建和导出。' : L.state === 'forever' ? '这台电脑已经终身注册，可以一直使用。' : L.state === 'timed' ? `已注册，可以用到 ${day}。` : `现在免费使用，可以用到 ${day}。`;
  $('lic-m').value = L.machine || ''; $('lic-c').value = ''; $('lic-e').textContent = '';
  if (!$('lic').open) $('lic').showModal();
  (L.expired ? $('lic-c') : $('lic-no')).focus();
}
const locked = () => { if (L.expired) showLic(); return L.expired; };
for (const b of document.querySelectorAll('.reg')) b.onclick = async () => { await checkLic(); showLic(); };
$('lic-no').onclick = () => $('lic').close();
$('lic-copy').onclick = () => { $('lic-m').select(); document.execCommand('copy'); $('lic-copy').textContent = '已复制'; setTimeout(() => { $('lic-copy').textContent = '复制'; }, 1500); };
$('lic').querySelector('form').onsubmit = async (e) => {
  e.preventDefault();
  if (!$('lic-c').value.trim()) { $('lic-e').textContent = '请先粘贴注册码'; return; }
  try { L = await api.activate($('lic-c').value); await checkLic(); $('lic').close(); toast(L.state === 'forever' ? '注册成功，可以一直使用了' : `注册成功，可以用到 ${L.until}`); } catch (x) { $('lic-e').textContent = x.message; }
};

/* ---------- 选日期 ---------- */
let pickCb = null;
function pick(anchor, value, cb) {
  const p = $('picker'), r = anchor.getBoundingClientRect(), host = anchor.closest('dialog') || document.body;
  host.append(p);
  p.style.left = r.left + 'px'; p.style.top = r.bottom + 'px';
  p.value = E.toISO(value == null ? E.today() : value); pickCb = cb;
  try { p.showPicker(); } catch { /* 系统不支持就手输 */ }
}
$('picker').onchange = () => { const v = E.parseDate($('picker').value); if (v != null && pickCb) pickCb(v); };

/* ---------- 项目列表 ---------- */
async function home() {
  await flush();
  P = null; pid = null;
  $('editor').hidden = true; $('home').hidden = false; document.title = '横道图 施工进度计划';
  await checkLic();
  const list = (await tryDo(() => api.list())) || [], ul = $('projects');
  ul.replaceChildren();
  if (!list.length) ul.innerHTML = '<li class="empty">还没有项目，点右上角“新建项目”开始。</li>';
  for (const it of list) {
    let p = null; try { p = E.normalize(it.project); } catch { /* 坏文件 */ }
    const s = p && (p.kind === 'flow' ? flowSummary(p.flow) : E.summary(p.tasks, E.schedule(p.tasks))), li = document.createElement('li');
    li.innerHTML = `<button class="go" ${p ? '' : 'disabled'}><b>${p ? `<i class="tag" style="font-style:normal">${p.kind === 'flow' ? '流水施工' : '横道图'}</i>` + esc(p.name) : '无法读取的项目文件'}</b><span>${p ? (p.kind === 'flow' ? p.flow.procs.length + ' 个过程' : p.tasks.length + ' 道工序') : ''}</span><span>${s && s.days ? E.toISO(s.s) + ' ~ ' + E.toISO(s.e) : ''}</span><span>${s && s.days ? s.days + ' 天' : ''}</span></button><button class="btn icon" aria-label="删除项目" title="删除项目">${icon('trash')}</button>`;
    const [go, del] = li.querySelectorAll('button');
    go.onclick = () => open(it.id, p);
    del.onclick = async () => {
      if (await ask({ title: `删除“${p ? p.name : '无法读取的项目'}”？`, text: '项目文件会移到回收站，可以从那里找回来。', ok: '删除', danger: true })) { await tryDo(() => api.remove(it.id)); home(); }
    };
    ul.append(li);
  }
}
$('new').onclick = async () => {
  if (locked()) return;
  const name = await ask({ title: '新建项目', input: '', ok: '创建', kinds: true });
  if (!name) return;
  const kind = document.querySelector('#ask-k input:checked').value;
  const b = Flow.buildings(name) || ['A楼', 'B楼', 'C楼'];
  const p = { name, kind, tasks: [], ...(kind === 'flow' ? { flow: { start: E.today(), segs: b.length, names: b, mode: 'single', procs: [] } } : {}) }, id = await tryDo(() => api.create(E.serialize(p)));
  if (id) open(id, p);
};
$('import').onclick = () => locked() || tryDo(async () => {
  const raw = await api.importFile(); if (!raw) return;
  const p = E.normalize(raw); open(await api.create(E.serialize(p)), p);
});
function open(id, p) {
  P = p; pid = id; ROW = p.kind === 'flow' ? FROW : GROW; document.documentElement.style.setProperty('--row', ROW + 'px'); undo = []; redo = []; fit = false; auto = true; rowEls.clear(); $('rows').replaceChildren();
  $('home').hidden = true; $('editor').hidden = false; $('flow').hidden = p.kind !== 'flow'; netView = false; syncTabs(); $('h-name').textContent = p.kind === 'flow' ? '施工过程' : '施工工序'; $('scroll').scrollTo(0, 0);
  render();
}

/* ---------- 保存、撤销 ---------- */
function touch() { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 300); }
async function flush() {
  if (!saveTimer) return; clearTimeout(saveTimer); saveTimer = null;
  if (P) await tryDo(() => api.save(pid, E.serialize(P)));
}
addEventListener('beforeunload', () => {
  document.activeElement?.blur?.(); // 正在输入的内容也存上
  if (P) api.saveSync(pid, E.serialize(P));
});
const snap = () => JSON.stringify(P);
function change(fn) { // fn 返回错误文字则放弃
  if (locked()) { render(); return false; }
  const before = snap(), err = fn();
  if (err) { P = JSON.parse(before); render(); toast(err, { err: true }); return false; }
  if (snap() !== before) { undo.push(before); if (undo.length > 200) undo.shift(); redo = []; touch(); }
  render(); return true;
}
function step(from, to) { if (!from.length) return; to.push(snap()); P = JSON.parse(from.pop()); touch(); render(); }
$('undo').onclick = () => step(undo, redo); $('redo').onclick = () => step(redo, undo);
addEventListener('keydown', (e) => {
  if (!P || !(e.ctrlKey || e.metaKey) || document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase(), a = document.activeElement;
  if (k !== 'z' && k !== 'y') return;
  if (a.tagName === 'INPUT' && a.value !== a.defaultValue) return; // 输入到一半时撤销的是文字
  e.preventDefault(); (k === 'y' || e.shiftKey) ? step(redo, undo) : step(undo, redo);
});
$('title').onchange = () => change(() => {
  const old = P.kind === 'flow' && Flow.buildings(P.name), auto = P.kind === 'flow' && (/^(A楼(,B楼)?(,C楼)?|1段.*)$/.test(P.flow.names.join()) || (old && old.join() === P.flow.names.join()));
  P.name = $('title').value.trim() || P.name;
  if (auto) Flow.applyTitle(P.flow, P.name); // 楼名没手工改过，就跟着项目名走
});
$('title').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
$('back').onclick = home;

/* ---------- 左侧表格：按行复用元素，输入时焦点不会丢 ---------- */
const rowEls = new Map();
const setVal = (i, v) => { if (i.value !== v || i.defaultValue !== v) { i.value = v; i.defaultValue = v; } };
function makeRow(id) {
  const r = document.createElement('div'); r.className = 'r'; r.dataset.id = id;
  const cell = (f, l) => `<div class="c"><input data-f="${f}" aria-label="${l}" autocomplete="off">${f === 'duration' ? '' : `<button tabindex="-1" aria-label="选日期">${icon('cal')}</button>`}</div>`;
  r.innerHTML = `<button class="no" aria-label="行操作" title="行操作"><i></i>${icon('more')}</button><button class="nm"></button>` + cell('start', '开始日期') + cell('end', '结束日期') + cell('duration', '工期');
  return r;
}
const WAIT = { pred: '前置工序还没填日期', duration: '填上工期后才能推算', cycle: '前置关系形成了循环' };
function renderBar(sum) {
  document.title = P.name + ' - 横道图'; setVal($('title'), P.name);
  $('st-s').textContent = E.toISO(sum.s) || '—'; $('st-e').textContent = E.toISO(sum.e) || '—'; $('st-d').textContent = sum.days ? sum.days + ' 天' : '—';
  $('mauto').hidden = !P.months; $('undo').disabled = !undo.length; $('redo').disabled = !redo.length;
}
function render() {
  if (P.kind === 'flow') return renderFlow();
  sch = E.schedule(P.tasks);
  const sum = E.summary(P.tasks, sch), box = $('rows'), alive = new Set();
  renderBar(sum);
  P.tasks.forEach((t, i) => {
    alive.add(t.id);
    let el = rowEls.get(t.id); if (!el) rowEls.set(t.id, el = makeRow(t.id));
    if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null);
    const r = sch.get(t.id), pt = E.predText(t, P.tasks);
    el.querySelector('i').textContent = i + 1;
    const note = r.waiting ? `<small class="warn">${WAIT[r.waiting]}</small>` : pt ? `<small>前置 ${esc(pt)}</small>` : '';
    const nm = el.querySelector('.nm'), html = `<b>${esc(t.name)}</b>${note}`;
    if (nm._h !== html) { nm.innerHTML = nm._h = html; nm.title = t.name; }
    const [s, e, d] = el.querySelectorAll('input');
    setVal(s, E.toISO(r.s)); setVal(e, E.toISO(r.e)); setVal(d, r.d ? String(r.d) : '');
    s.readOnly = r.auto; s.title = r.auto ? '由前置工作自动计算' : '';
    const lockEnd = r.auto && (r.s == null || (r.driver && r.driver.type === 'FF'));
    e.readOnly = lockEnd; e.title = lockEnd ? '由前置工作自动计算' : '';
  });
  for (const [id, el] of rowEls) if (!alive.has(id)) { el.remove(); rowEls.delete(id); }
  let g = box.querySelector('.ghost');
  if (!g) { g = document.createElement('div'); g.className = 'r ghost'; g.innerHTML = `<span class="no"><i></i></span><button class="nm">${icon('plus')}添加施工工序</button><span></span><span></span><span></span>`; }
  g.querySelector('i').textContent = P.tasks.length + 1;
  if (box.lastChild !== g) box.append(g);
  drawChart(sum);
}
const taskOf = (el) => P.tasks.find((t) => t.id === el.closest('.r')?.dataset.id);
// 只写了月日时按哪一年算：先看本行日期，再看整个项目，最后用今年
const refYear = (r) => { if (r && (r.s ?? r.e) != null) return E.parts(r.s ?? r.e).y; const s = E.summary(P.tasks, E.schedule(P.tasks)); return s.s != null ? E.parts(s.s).y : new Date().getFullYear(); };
function parseField(f, text, r) {
  const year = refYear(r);
  const s = text.trim(); if (!s) return { v: null };
  if (f === 'duration') { const m = s.match(/^(\d+)\s*天?$/); return m ? { v: +m[1] } : { err: '工期请填整数天数' }; }
  let v = E.parseDate(s, year);
  if (f === 'end' && v != null && r.s != null && v < r.s && !/^\d{4}/.test(s)) v = E.parseDate(s, year + 1) ?? v; // 跨年：12-20 开始，1-5 结束
  return v == null ? { err: '日期看不懂，请写成 2026-6-1 或 6-1' } : { v };
}
function commit(t, f, text) {
  const { v, err } = parseField(f, text, sch.get(t.id));
  change(() => err || E.setField(t, f, v, sch.get(t.id)));
}
$('rows').addEventListener('change', (e) => { const t = taskOf(e.target); if (t && e.target.dataset.f) commit(t, e.target.dataset.f, e.target.value); });
$('rows').addEventListener('focusin', (e) => { if (e.target.dataset.f) e.target.select(); });
$('rows').addEventListener('keydown', (e) => {
  const f = e.target.dataset.f; if (!f) return;
  if (e.key === 'Escape') { e.target.value = e.target.defaultValue; e.target.select(); }
  const dir = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!dir) return;
  e.preventDefault();
  const row = e.target.closest('.r'), to = dir > 0 ? row.nextElementSibling : row.previousElementSibling;
  const n = to?.querySelector(`[data-f=${f}]`); n ? n.focus() : e.target.blur();
});
$('rows').addEventListener('click', (e) => {
  if (e.target.closest('.ghost')) return editTask(null);
  const t = taskOf(e.target); if (!t) return;
  if (e.target.closest('.nm')) return editTask(t.id);
  const no = e.target.closest('.no'); if (no) return rowMenu(t, no);
  if (e.target.closest('.c button')) {
    const inp = e.target.closest('.c').querySelector('input'), f = inp.dataset.f, r = sch.get(t.id);
    pick(inp, f === 'start' ? r.s : r.e ?? r.s, (v) => commit(taskOf(inp) || t, f, E.toISO(v)));
  }
});
$('rows').addEventListener('contextmenu', (e) => { const t = taskOf(e.target); if (t && e.target.tagName !== 'INPUT') { e.preventDefault(); rowMenu(t, e.target.closest('.r').querySelector('.no'), { x: e.clientX, y: e.clientY }); } });
function rowMenu(t, anchor, at) {
  const i = P.tasks.indexOf(t), mv = (d) => change(() => { const j = P.tasks.findIndex((x) => x.id === t.id); P.tasks.splice(j + d, 0, P.tasks.splice(j, 1)[0]); });
  menu(anchor, [
    { label: '编辑工序和前置', fn: () => editTask(t.id) },
    { label: '在上面插入一道工序', fn: () => editTask(null, i) },
    { label: '上移', off: i === 0, fn: () => mv(-1) }, { label: '下移', off: i === P.tasks.length - 1, fn: () => mv(1) },
    { label: '删除', del: true, fn: () => { change(() => { P.tasks = E.removeTask(P.tasks, t.id); }); toast(`已删除“${t.name}”`, { act: '撤销', fn: () => step(undo, redo) }); } }
  ], at);
}

/* ---------- 右侧横道 ---------- */
let sumCache;
let netView = false; // 流水施工：正在看双代号网络图
const leftW = () => (P && P.kind === 'flow' && netView ? (netFront() ? 316 : 232) : 520);
const roomW = () => Math.max(200, $('scroll').clientWidth - leftW());
// 横道的玻璃质感：上亮下深，顶上一道高光
const GLASS = '<defs><linearGradient id="glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6F97F2"/><stop offset=".45" stop-color="#2C56C2"/><stop offset=".55" stop-color="#1E40A0"/><stop offset="1" stop-color="#2B4FB3"/></linearGradient></defs>';
function drawAxis(sum, n, spans, opt) { // opt（网络图）：ys 每行下边线，cell(列) 一格最少多宽
  // 先把旧图收起来再量窗口，否则旧图撑出的滚动条会让新图一直多出一截
  const box = $('scroll'), left = box.scrollLeft, top = box.scrollTop;
  for (const el of [$('axis'), $('chart')]) { el.setAttribute('width', 0); el.setAttribute('height', 0); }
  const has = sum.days != null, start = (has ? sum.s : sum.s ?? E.today()) - 1, end = has ? sum.e + (opt ? 2 : 1) : start + 2, cols = E.timeline(spans, start, end, P.months), need = cols.length, room = roomW();
  if (fit) dayW = Math.max(2, Math.min(60, room / need));
  else if (auto) dayW = Math.max(opt ? opt.cell(cols) : 9, Math.min(opt ? 76 : 26, room / need)); // 打开时尽量让整张图在窗口里看全
  while (cols.length * dayW < room - 0.01) { const l = cols[cols.length - 1]; cols.push({ d: l.d + l.n, n: 1 }); }
  const N = cols.length, W = Math.max(grip ? grip.W : 0, need * dayW <= room + 0.01 ? room : N * dayW), H = Math.max(opt ? opt.ys[opt.ys.length - 1] : (n + 1) * ROW, $('scroll').clientHeight - HEAD - (W > room + 0.01 ? 18 : 0)); // 要左右拖时给底部滚动条留位置
  const X = (d) => E.colPos(cols, d) * dayW, f = (v) => +v.toFixed(2);
  const newMonth = (i) => E.newMonth(cols, i);
  let ax = '', bg = '', tint = '', lastNum = -99;
  const rests = cols.flatMap((c, i) => (c.rest ? [(i + 0.5) * dayW] : [])); // 零头格的天数一定要写出来，旁边的日期让位
  const labels = []; // 月份字占的位置，“每格5天”避开它们
  cols.forEach((c, i) => {
    const d = E.parts(c.d), x = f(i * dayW), five = c.n > 1;
    if (newMonth(i)) {
      let j = i + 1; while (j < N && !newMonth(j)) j++;
      const len = (j - i) * dayW, label = len > 84 ? `${d.y}年${d.m}月` : len > 34 ? `${d.m}月` : len > 24 ? `${d.m}月` : len >= 10 ? `${d.m}` : '', small = len <= 34;
      if (c.grp) { // 合并的月份：放得下写全名，窄了分两行，再窄写 7-10月
        const est = (t, z) => [...t].reduce((q, ch) => q + (ch.charCodeAt(0) > 255 ? z : z * 0.56), 0), names = E.monthNames(c.grp), tx = (t, y, z, o = '') => `<text x="${f(x + len / 2)}" y="${y}" font-size="${z}" font-weight="600" text-anchor="middle" fill="#fff"${o}>${t}</text>`;
        const one = names.find((t) => est(t, 13) < len - 10), two = names[0].split('年').length === 2 && est(names[1], 11) < len - 4;
        if (one === names[0]) ax += tx(one, 19, 13);
        else if (two) ax += tx(names[0].split('年')[0] + '年', 11, 10) + tx(names[1], 24, 11);
        else { const t = [names[2], names[3]].find((q) => est(q, 11) < len - 2); ax += t ? tx(t, 19, 11) : tx(names[3], 19, 10, len > 8 ? ` textLength="${f(len - 3)}" lengthAdjust="spacingAndGlyphs"` : ''); }
        labels.push([x, x + len]);
      } else if (label) { ax += small ? `<text x="${f(x + len / 2)}" y="19" font-size="${len > 24 ? 11.5 : 11}" font-weight="600" text-anchor="middle" fill="#fff">${label}</text>` : `<text x="${f(x + 6)}" y="19" font-size="13" font-weight="600" fill="#fff">${label}</text>`; labels.push(small ? [x, x + len] : [x, x + 10 + label.length * 9.5]); }
      if (i) { ax += `<path d="M${x} 0V${HEAD}" stroke="#5FA8A1"/>`; bg += `<path d="M${x} 0V${H}" stroke="#B9C7CC"/>`; }
    } else if (dayW >= 9) bg += `<path d="M${x} 0V${H}" stroke="#E3EAED"/>`;
    if (five) { tint += `<rect data-n="${c.man ? 'man' + c.n : c.rest ? 'rest' : c.n}" x="${x}" y="28" width="${f(dayW + 0.5)}" height="28" fill="${c.man ? E.MANUAL : c.rest ? E.REST : E.shade(c.n)}"/>`; bg = `<rect x="${x}" width="${f(dayW + 0.5)}" height="${H}" fill="${c.man ? '#EDF3FA' : '#EEF6F5'}"/>` + bg; }
    else if ((d.w === 0 || d.w === 6) && dayW >= 5) bg = `<rect x="${x}" width="${f(dayW)}" height="${H}" fill="#F3F7F8"/>` + bg;
    const mid = (i + 0.5) * dayW, daily = five || dayW >= 18 || dayW >= 14 || (d.d % 5 === 0 && d.d < 30);
    if (c.grp) { if (mid - lastNum >= 22) { lastNum = mid + 8; ax += `<text x="${f(mid)}" y="46" font-size="${dayW >= 24 ? 10 : 9}" text-anchor="middle" fill="#fff">${d.m}/${d.d}</text>`; } }
    else if (c.rest) { if (dayW >= 8) { lastNum = mid; ax += `<text x="${f(mid)}" y="46" font-size="${dayW >= 24 ? 11 : dayW >= 12 ? 10.5 : 9}" font-weight="600" text-anchor="middle" fill="#FFE2BF">${c.n}${dayW >= 24 ? '天' : ''}</text>`; } }
    else if (dayW >= 4 && !rests.some((q) => Math.abs(q - mid) < 13) && daily && mid - lastNum >= (dayW >= 14 ? 13 : 20)) { lastNum = mid; ax += `<text x="${f(mid)}" y="46" font-size="${dayW >= 18 ? 12 : 10.5}" text-anchor="middle" fill="${!five && (d.w === 0 || d.w === 6) ? '#B5DDD8' : '#fff'}">${d.d}</text>`; }
  });
  for (let i = 0; i < N; i++) if (cols[i].n > 1 && !cols[i].rest && (i === 0 || cols[i - 1].n !== cols[i].n || cols[i - 1].rest || cols[i - 1].man !== cols[i].man || (cols[i].man && newMonth(i))) && !(cols[i].man && !newMonth(i))) {
    let j = i; while (j < N && cols[j].n === cols[i].n && !cols[j].rest && cols[j].man === cols[i].man && !(cols[i].man && j > i && newMonth(j))) j++;
    const put = (t, w) => { for (let x = i * dayW + 4; x + w <= j * dayW; x += 4) if (!labels.some(([a, z]) => x < z + 6 && x + w > a - 6)) { ax += `<text x="${f(x)}" y="19" font-size="11.5" fill="#FFD9B0">${t}</text>`; labels.push([x, x + w]); return true; } };
    put(`每格${cols[i].n}天`, cols[i].n > 9 ? 54 : 46) || put(`${cols[i].n}天`, cols[i].n > 9 ? 26 : 20);
  }
  const keys = E.STEPS.filter((k) => cols.some((c) => c.n === k && !c.rest && !c.man)).map((k) => [E.shade(k), k + '天']);
  if (rests.length) keys.push([E.REST, '零头']);
  if (cols.some((c) => c.man && c.n > 1)) keys.push([E.MANUAL, '自己调的']);
  $('h-step').innerHTML = keys.map(([c, t], i) => `<em><i style="background:${c}"></i>${keys.length > 4 && keys[i + 1] && /天$/.test(keys[i + 1][1]) ? t.slice(0, -1) : (i || keys.length > 3 || !/天$/.test(t) ? '' : '每格') + t}</em>`).join(' ');
  // 每个月右边的分格线都能拖
  axisInfo = { X, cols: (m) => E.timeline(spans, start, end, m), months: E.monthsOf(spans, start, has ? sum.e : start, P.months) };
  // 月份里面天与天之间的线也能拖，作用在它所在的那个月（只占下面日期那一行）
  if (dayW >= 5) for (let i = 1, q = 0; i < N; i++) {
    while (q < axisInfo.months.length && axisInfo.months[q].z <= cols[i].d) q++;
    const m = axisInfo.months[q]; if (!m) break;
    if (cols[i].d > m.a) { const g = Math.min(8, dayW * 0.6); ax += `<rect class="dgrip" data-m="${m.key}" data-x="${f(i * dayW)}" x="${f(i * dayW - g / 2)}" y="28" width="${f(g)}" height="28" fill="transparent"><title>左右拖动，调整${blockName(m.key)}的疏密；双击恢复自动</title></rect>`; }
  }
  for (const m of axisInfo.months) ax += `<rect class="grip" data-m="${m.key}" x="${f(X(m.z) - 5)}" y="0" width="10" height="${HEAD}" fill="transparent"><title>左右拖动，调整${blockName(m.key)}的疏密；一直往左拖，会和前面的月份合并；双击恢复自动</title></rect>`;
  for (const y of opt ? opt.ys : Array.from({ length: n + 1 }, (_, i) => (i + 1) * ROW)) bg += `<path d="M0 ${y - 0.5}H${f(W)}" stroke="#DCE4E7"/>`;
  const set = (el, h, html) => { el.setAttribute('width', f(W)); el.setAttribute('height', h); el.innerHTML = html; };
  return { X, f, show: (html) => { set($('axis'), HEAD, tint + ax); set($('chart'), H, bg + html); box.scrollLeft = left; box.scrollTop = top; keepLabels(); } };
}
// 横道有一截在窗口外时，天数挪到看得见的那一截上
function keepLabels() {
  const a = $('scroll').scrollLeft, z = a + roomW();
  for (const t of $('chart').querySelectorAll('text[data-x]')) {
    const x = +t.dataset.x, e = x + +t.dataset.w, l = Math.max(x, a), r = Math.min(e, z);
    t.setAttribute('x', r - l >= 44 ? (l + r) / 2 : r > l && l > x ? Math.min(e - 22, l + 22) : r > l && r < e ? Math.max(x + 22, r - 22) : (x + e) / 2);
  }
}
/* 拖月份的分格线：越窄，一格的天数越多 */
let axisInfo = null, grip = null, lastGrip = {};
const blockName = (key) => E.monthNames(key)[1];
const setMonth = (key, n) => { const m = E.setMonths(P.months, key, n); if (m) P.months = m; else delete P.months; };
$('axis').onpointerdown = (e) => {
  const key = e.target.dataset.m; if (!key || e.button !== 0) return;
  if (locked()) return;
  e.preventDefault();
  // 点一下图就重画，浏览器认不出双击，自己记时间
  const twice = lastGrip.key === key && e.timeStamp - lastGrip.t < 450; lastGrip = { key: twice ? '' : key, t: e.timeStamp };
  if (twice) return autoMonth(key);
  $('axis').setPointerCapture(e.pointerId);
  const at = axisInfo.months.findIndex((q) => q.key === key), last = axisInfo.months[at], zx = axisInfo.X(last.z);
  // 从哪个月并起，那个月的左边线会落在哪里
  const blocks = axisInfo.months.slice(0, at + 1).map((q) => ({ ...q, x: E.colPos(axisInfo.cols(E.setMonths(P.months, E.joinKeys(q.key, key), 1)), q.a) * dayW }));
  fit = auto = false; // 拖的时候别的月份宽窄不能跟着变
  const line = e.target.dataset.x == null ? zx : +e.target.dataset.x; // 拖的是哪条线
  grip = { line, W: $('axis').width.baseVal.value, blocks, at, zx, off: e.clientX - $('axis').getBoundingClientRect().left - line, before: P.months, key, n: null };
};
$('axis').onpointermove = (e) => {
  if (!grip) return;
  let x = e.clientX - $('axis').getBoundingClientRect().left - grip.off;
  const { blocks, at } = grip, tip = $('drag-tip'), x0 = blocks[at].x;
  if (grip.n === null && Math.abs(x - grip.line) < 3) return;
  if (x > x0) x = x0 + (x - x0) * (grip.zx - x0) / Math.max(1, grip.line - x0); // 拖中间的线：整个月按同样的比例变
  let k = at; while (k > 0 && x < blocks[k].x - 6) k--; // 拖过了哪个月的左边，就把前一个月也并进来
  const key = E.joinKeys(blocks[k].key, blocks[at].key), days = blocks[at].z - blocks[k].a, least = k < at || key.includes('~') ? Math.min(96, [...blockName(key)].reduce((q, ch) => q + (ch.charCodeAt(0) > 255 ? 11 : 6.2), 8)) : 0; // 合并后至少留够写“7、8、9、10月”的宽度
  const n = E.stepFor(days, Math.max((x - blocks[k].x) / dayW, Math.ceil(least / dayW)));
  tip.hidden = false; tip.textContent = `${blockName(key)}${k < at ? '合并' : ''}：每格 ${Math.min(n, days)} 天`; tip.style.left = Math.min(e.clientX + 14, innerWidth - 250) + 'px'; tip.style.top = e.clientY + 18 + 'px';
  if (n === grip.n && key === grip.key) return;
  grip.n = n; grip.key = key;
  if (grip.before) P.months = grip.before; else delete P.months;
  setMonth(key, n); drawChart(sumCache);
};
$('axis').onpointerup = $('axis').onpointercancel = (e) => {
  if (!grip) return;
  const { key, n, before } = grip; grip = null; $('drag-tip').hidden = true;
  if (before) P.months = before; else delete P.months;
  if (n && e.type === 'pointerup') change(() => setMonth(key, n)); else drawChart(sumCache);
};
const autoMonth = (key) => { if (P.months && P.months[key]) change(() => setMonth(key, 0)); };
const autoAll = () => change(() => { delete P.months; });
$('mauto').onclick = autoAll;
$('axis').oncontextmenu = (e) => {
  e.preventDefault(); if (!axisInfo) return;
  const x = e.clientX - $('axis').getBoundingClientRect().left, key = e.target.dataset.m, m = axisInfo.months.find((q) => (key ? q.key === key : x < axisInfo.X(q.z))); if (!m) return;
  const at = axisInfo.months.indexOf(m), prev = axisInfo.months[at - 1], name = blockName(m.key), set = (n) => () => change(() => setMonth(m.key, n));
  menu($('scroll'), [{ label: `${name}恢复自动`, off: !(P.months && P.months[m.key]), fn: () => autoMonth(m.key) }, { label: '所有月份恢复自动', off: !P.months, fn: autoAll },
    { label: prev ? `和前面的${blockName(prev.key)}合并` : '和前一个月合并', off: !prev, fn: () => change(() => { const w = Math.max(1, Math.round((axisInfo.X(m.z) - axisInfo.X(prev.a)) / dayW / 2)); setMonth(E.joinKeys(prev.key, m.key), E.stepFor(m.z - prev.a, w)); }) },
    ...[1, 2, 3, 5, 10].map((n) => ({ label: `${name}改成每格 ${n} 天`, fn: set(n) }))], { x: e.clientX, y: e.clientY });
};
function drawChart(sum) {
  sumCache = sum;
  if (P.kind === 'flow') return drawFlow(sum);
  const { X, f, show } = drawAxis(sum, P.tasks.length, [...sch.values()].filter((q) => q.s != null && q.e != null));
  let bars = '', deps = '';
  const idx = new Map(P.tasks.map((t, i) => [t.id, i]));
  P.tasks.forEach((t, i) => {
    const r = sch.get(t.id); if (r.s == null || r.e == null) return;
    const x = f(X(r.s)), w = f(X(r.e + 1) - X(r.s)), y = i * ROW + 24;
    const rx = Math.min(3, w / 3), box = `x="${x}" y="${y}" width="${w}" height="8" rx="${rx}"`;
    bars += `<g data-id="${esc(t.id)}"><title>${esc(t.name)}\n${E.toISO(r.s)} ~ ${E.toISO(r.e)}，${r.d} 天\n右键可以改颜色</title><rect x="${x}" y="${y - 18}" width="${w}" height="32" fill="transparent"/><rect class="bar" ${box}${t.color ? ` style="fill:${t.color}"` : ''}/>${t.color ? `<rect ${box} fill="url(#gloss)"/>` : ''}<rect class="shine" x="${f(x + 1.5)}" y="${y + 1}" width="${f(Math.max(0, w - 3))}" height="2.2" rx="1.1"/></g>`;
    if (dayW >= 4) bars += `<text data-x="${x}" data-w="${w}" x="${f(x + w / 2)}" y="${y - 5}" font-size="12" font-weight="600" text-anchor="middle" fill="#12302E">${r.d}天</text>`;
    if (showLinks) for (const p of t.preds) {
      const q = sch.get(p.id), j = idx.get(p.id); if (!q || q.s == null || q.e == null) continue;
      const down = i > j, y1 = j * ROW + 28, y2 = i * ROW + 28, mid = down ? i * ROW : (i + 1) * ROW; // 横穿时走行间线
      const sx = p.type === 'SS' ? X(q.s) : X(q.e + 1), ex = p.type === 'FF' ? X(r.e + 1) : X(r.s), g = p.type === 'FS' ? 7 : 13; // 不同关系的竖线错开，免得叠成一条
      let path;
      if (p.type === 'SS') path = `M${f(sx)} ${y1}H${f(Math.min(sx, ex) - g)}V${y2}H${f(ex - 5)}`;
      else if (p.type === 'FF') path = `M${f(sx)} ${y1}H${f(Math.max(sx, ex) + g)}V${y2}H${f(ex + 5)}`;
      else if (ex - sx >= g * 2) path = `M${f(sx)} ${y1}H${f(ex - g)}V${y2}H${f(ex - 5)}`;
      else path = `M${f(sx)} ${y1}H${f(sx + g)}V${mid}H${f(ex - g)}V${y2}H${f(ex - 5)}`;
      const o = p.type === 'FF' ? 6 : -6;
      deps += `<path class="dep" d="${path}"/><path class="tip" d="M${f(ex)} ${y2}l${o} -4v8z"/>`;
    }
  });
  show(GLASS + GLOSS + bars + deps);
}
$('chart').onclick = (e) => { const id = e.target.closest('g[data-id]')?.dataset.id; if (id) editTask(id); };
function zoom(k) { fit = auto = false; const s = $('scroll'), at = (s.scrollLeft + roomW() / 2) / dayW; dayW = Math.max(2, Math.min(60, dayW * k)); drawChart(sumCache); s.scrollLeft = at * dayW - roomW() / 2; }
$('zin').onclick = () => zoom(1.25); $('zout').onclick = () => zoom(0.8);
$('zfit').onclick = () => { fit = true; drawChart(sumCache); $('scroll').scrollLeft = 0; };
$('links').onclick = () => { showLinks = !showLinks; $('links').setAttribute('aria-pressed', showLinks); drawChart(sumCache); };
$('scroll').addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.12 : 0.89); } }, { passive: false });
$('scroll').addEventListener('scroll', keepLabels);
addEventListener('resize', () => { if (P) drawChart(sumCache); });

/* ---------- 前置工作列表 ---------- */
let D = null; // {t 草稿, isNew, at, blocked}
const draftTasks = () => { if (!D.isNew) return P.tasks.map((x) => (x.id === D.t.id ? D.t : x)); const a = [...P.tasks]; a.splice(D.at, 0, D.t); return a; };
const draftR = () => E.schedule(draftTasks()).get(D.t.id);
function editTask(id, at) {
  if (locked()) return;
  const src = id && P.tasks.find((t) => t.id === id);
  D = src ? { t: structuredClone(src), isNew: false, at: P.tasks.indexOf(src) } : { t: { id: uid(), name: '', start: null, end: null, duration: null, preds: [] }, isNew: true, at: at ?? P.tasks.length };
  D.blocked = E.dependents(P.tasks, D.t.id); D.err = null;
  $('dlg-no').textContent = `序号 ${D.at + 1}`; $('f-name').value = D.t.name; $('f-name').classList.remove('bad');
  $('f-find').value = ''; $('f-find').hidden = P.tasks.length < 9;
  $('dlg-next').hidden = !D.isNew;
  drawPreds(); syncDlg();
  if (!$('dlg').open) $('dlg').showModal();
  $('preds').scrollTop = 0; $('f-name').focus();
}
function drawPreds() {
  const q = $('f-find').value.trim(), box = $('preds'), others = P.tasks.map((t, i) => ({ t, i })).filter(({ t }) => t.id !== D.t.id);
  const hit = others.filter(({ t }) => !q || t.name.includes(q));
  if (!hit.length) { box.innerHTML = `<p class="none">${others.length ? '没有找到这个名字的工序' : '还没有别的工序。这是第一道，直接填开始日期就行。'}</p>`; return; }
  const names = { FS: 'FS 完成后开始', SS: 'SS 同时开始', FF: 'FF 同时结束' };
  box.innerHTML = hit.map(({ t, i }) => {
    const p = D.t.preds.find((x) => x.id === t.id), off = D.blocked.has(t.id), r = sch.get(t.id), dis = p ? '' : 'disabled';
    const when = off ? '它依赖本工序，不能当前置' : r.s != null && r.e != null ? `${E.toISO(r.s).slice(5)} ~ ${E.toISO(r.e).slice(5)}` : '未填日期';
    return `<div class="p ${p ? 'on' : ''} ${off ? 'off' : ''}" data-id="${esc(t.id)}"><input type="checkbox" aria-label="${esc(t.name)}" ${p ? 'checked' : ''} ${off ? 'disabled' : ''}><span>${i + 1}</span><span class="pn">${esc(t.name)}<small>${when}</small></span><select aria-label="关系" ${dis}>${E.TYPES.map((k) => `<option value="${k}" ${p && p.type === k ? 'selected' : ''}>${names[k]}</option>`).join('')}</select><span class="lag"><input aria-label="间隔天数" ${dis} value="${p ? p.lag : 0}">天</span></div>`;
  }).join('');
}
function syncDlg() {
  const r = draftR(), msg = $('dlg-msg');
  setVal($('f-dur'), r.d ? String(r.d) : ''); setVal($('f-start'), E.toISO(r.s)); setVal($('f-end'), E.toISO(r.e));
  $('f-start').disabled = r.auto; $('f-end').disabled = r.auto && (r.s == null || (r.driver && r.driver.type === 'FF'));
  let m = '结束日期和持续时间填一个就行，另一个自动算。';
  if (r.waiting) m = WAIT[r.waiting] + '。';
  else if (r.auto && r.driver) { const i = P.tasks.findIndex((t) => t.id === r.driver.id); m = `开始日期已按前置自动算出${D.t.preds.length > 1 ? `，由第 ${i + 1} 道“${P.tasks[i].name}”决定` : ''}。`; }
  msg.textContent = D.err || m; msg.className = D.err ? 'err' : '';
}
function dlgField(f, inp) {
  const { v, err } = parseField(f, inp.value, draftR());
  D.err = err || E.setField(D.t, f, v, draftR());
  if (D.err) { const e = D.err; syncDlg(); D.err = e; } else syncDlg();
}
for (const [id, f] of [['f-dur', 'duration'], ['f-start', 'start'], ['f-end', 'end']]) {
  $(id).onchange = (e) => dlgField(f, e.target);
  const b = $(id).parentElement.querySelector('button');
  if (b) b.onclick = (e) => { e.preventDefault(); const r = draftR(); pick($(id), f === 'start' ? r.s : r.e ?? r.s, (v) => { $(id).value = E.toISO(v); dlgField(f, $(id)); }); };
}
$('f-name').oninput = () => { D.t.name = $('f-name').value; $('f-name').classList.remove('bad'); };
$('f-find').oninput = drawPreds;
function togglePred(row, on) {
  const id = row.dataset.id, before = draftR();
  D.t.preds = D.t.preds.filter((p) => p.id !== id);
  if (on) D.t.preds.push({ id, type: row.querySelector('select').value, lag: 0 });
  else if (!D.t.preds.length && before.s != null) D.t.start = before.s;
  if (on) D.t.end = null;
  row.classList.toggle('on', on); row.querySelector('[type=checkbox]').checked = on;
  row.querySelector('select').disabled = !on; const l = row.querySelector('.lag input'); l.disabled = !on; l.value = '0';
  D.err = null; syncDlg();
}
$('preds').addEventListener('click', (e) => {
  const row = e.target.closest('.p'); if (!row || row.classList.contains('off')) return;
  if (e.target.type === 'checkbox') return togglePred(row, e.target.checked);
  if (e.target.closest('select,.lag') && row.classList.contains('on')) return;
  togglePred(row, !row.classList.contains('on'));
});
$('preds').addEventListener('change', (e) => {
  const row = e.target.closest('.p'), p = row && D.t.preds.find((x) => x.id === row.dataset.id); if (!p) return;
  D.err = null;
  if (e.target.tagName === 'SELECT') p.type = e.target.value;
  else if (e.target.closest('.lag')) {
    const s = e.target.value.trim().replace(/^[−－]/, '-') || '0';
    if (/^[+-]?\d{1,3}$/.test(s)) p.lag = parseInt(s, 10); else D.err = '间隔天数请填整数，最多 3 位';
    e.target.value = p.lag;
  } else return;
  const er = D.err; syncDlg(); D.err = er;
});
$('preds').addEventListener('focusin', (e) => { if (e.target.closest('.lag input')) e.target.select(); });
$('dlg').addEventListener('focusin', (e) => { if (D && e.target.matches('input,select')) D.err = null; });
function saveDlg() {
  const a = document.activeElement?.matches('#dlg input') ? document.activeElement : null;
  a?.blur();
  if (D.err) { D.err = null; a?.focus(); return false; } // 刚输入的内容有错：提示已显示，先不保存
  const name = D.t.name.trim();
  if (!name) { $('f-name').classList.add('bad'); $('f-name').focus(); D.err = '请先填施工工序名称'; syncDlg(); D.err = null; return false; }
  D.t.name = name;
  change(() => { P.tasks = draftTasks(); });
  return true;
}
$('dlg').querySelector('form').onsubmit = (e) => { e.preventDefault(); if (saveDlg()) $('dlg').close(); };
$('dlg-next').onclick = () => { const at = D.at + 1; if (saveDlg()) editTask(null, at); };
$('dlg-x').onclick = $('dlg-cancel').onclick = () => $('dlg').close();

/* ---------- 导出 ---------- */
function sheet() {
  if (P.kind === 'flow') return flowSheet();
  const sum = E.summary(P.tasks, sch);
  return { months: P.months, title: /横道图|进度/.test(P.name) ? P.name : P.name + '施工进度横道图', s: sum.s, e: sum.days ? sum.e : null,
    rows: P.tasks.map((t) => { const r = sch.get(t.id); return { name: t.name, s: r.s, e: r.e, d: r.d, color: t.color, pre: E.predText(t, P.tasks), links: t.preds.map((p) => ({ row: P.tasks.findIndex((x) => x.id === p.id), type: p.type, lag: p.lag })) }; }) };
}
async function doExport(fn) { if (locked()) return; const f = await tryDo(fn); if (f) toast('导出好了', { act: '打开所在文件夹', fn: () => tryDo(() => api.reveal(f)) }); }
const pdf = (paper) => { const s = sheet(); return doExport(() => api.exportPdf(s.title, buildPrintHTML({ ...s, paper }))); };
$('export').onclick = () => {
  const isFlow = P.kind === 'flow', off = isFlow ? !flowCalc.done : !P.tasks.length;
  menu($('export'), [
    { label: 'Excel 表格', note: isFlow ? (netView ? '网络图' : '进度图') + '和流水参数各一张表' : '和软件里一样；另附一张能改日期的联动表', off, fn: () => doExport(() => api.exportExcel(sheet())) },
    { label: 'PDF，A3 横向', off, fn: () => pdf('A3') }, { label: 'PDF，A4 横向', off, fn: () => pdf('A4') },
    { label: '项目文件', note: '备份，或发给别人用本软件打开', fn: () => doExport(() => api.exportFile(E.serialize(P))) }
  ]);
};
