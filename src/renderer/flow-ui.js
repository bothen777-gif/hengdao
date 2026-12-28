'use strict';
/* ---------- 流水施工界面 ---------- */
const Flow = window.Flow;
let flowCalc = null, flowKey = '';
function flowSummary(fl) {
  const r = Flow.compute(fl);
  return r.done && fl.start != null ? { s: fl.start, e: fl.start + r.total - 1, days: r.total } : { s: fl.start, e: null, days: null };
}
function renderFlow() {
  const fl = P.flow, r = flowCalc = Flow.compute(fl), opt = netOpt(), net = flowNet = netView ? Net.build(fl, r, opt) : null;
  const sum = net ? { s: fl.start, e: fl.start + net.total - 1, days: net.total } : flowSummary(fl);
  netState = net && opt.front ? Net.front(net, checkDay(), net.rows.map(lateOf)) : null;
  renderBar(sum);
  setVal($('w-start'), E.toISO(fl.start)); setVal($('w-segs'), String(fl.segs));
  $('w-less').disabled = fl.segs <= 1; $('w-more').disabled = fl.segs >= Flow.MAX_SEG;
  const multi = fl.mode === 'multi';
  $('w-mode').value = fl.mode;
  const res = $('w-res'), cant = multi && r.done && !r.multiOk;
  res.className = cant ? 'warn' : '';
  res.querySelector('b').textContent = !fl.procs.length ? '先在下面添加施工过程' : !r.done ? '把流水节拍填完，就会自动算步距和工期' : cant ? '成倍节拍要求每个过程在各段的节拍相同，现在先按一般流水计算' : r.type;
  res.querySelector('span').textContent = r.done ? r.terms || `总工期 ${r.total} 天` : '一行都是空的时候，填一格会自动填满整行；也可以一次输入“2 3 2 1”依次填入';

  if (net) netInfo(net, r);
  syncTabs();

  const t = $('w-table'), key = [pid, fl.segs, ...fl.procs.map((p) => p.id)].join();
  if (key !== flowKey || !t.rows.length) {
    const had = document.activeElement?.dataset?.w; flowKey = key;
    const seg = Array.from({ length: fl.segs }, (_, j) => j);
    t.innerHTML = `<thead><tr><th class="n">序号</th><th class="nm2">施工过程</th>${seg.map((j) => `<th class="sg"><input data-w="seg:${j}" maxlength="12" autocomplete="off" title="点一下改名称，右键改颜色" aria-label="第 ${j + 1} 个施工段名称"></th>`).join('')}<th title="本过程和下一个过程之间。正数是技术或组织间歇，负数是搭接">间隔<small>负数为搭接</small></th><th title="和下一个过程开工的间隔，自动计算">流水步距</th><th>专业队</th></tr></thead><tbody>${fl.procs.map((p, i) => `<tr data-id="${esc(p.id)}"><td class="n"><button class="no" aria-label="行操作" title="行操作"><i>${i + 1}</i>${icon('more')}</button></td><td class="nm2"><input data-w="${esc(p.id)}:name" maxlength="100" autocomplete="off" aria-label="施工过程名称" placeholder="填名称，如 绑钢筋"></td>${seg.map((j) => `<td><input data-w="${esc(p.id)}:${j}" inputmode="numeric" autocomplete="off" aria-label="第 ${j + 1} 个施工段的流水节拍"></td>`).join('')}<td><input data-w="${esc(p.id)}:gap" autocomplete="off" aria-label="间隔天数"></td><td class="out"></td><td class="out"></td></tr>`).join('')}</tbody><tfoot><tr class="add"><td colspan="${fl.segs + 5}"><button class="addp">${icon('plus')}添加施工过程</button></td></tr></tfoot>`;
    if (had) t.querySelector(`[data-w="${CSS.escape(had)}"]`)?.focus();
  }
  t.tHead.querySelectorAll('input').forEach((x, j) => { setVal(x, fl.names[j]); x.parentElement.style.setProperty('--c', Flow.colorOf(fl, j)); });
  fl.procs.forEach((p, i) => {
    const tr = t.tBodies[0].rows[i], ins = tr.querySelectorAll('input'), out = tr.querySelectorAll('.out'), last = i === fl.procs.length - 1;
    setVal(ins[0], p.name);
    p.t.forEach((v, j) => { setVal(ins[j + 1], v == null ? '' : String(v)); ins[j + 1].parentElement.classList.toggle('miss', v == null && p.t.some((x) => x != null)); });
    const g = ins[ins.length - 1]; g.disabled = last; setVal(g, last ? '' : String(p.gap || 0));
    out[0].textContent = !r.done || last ? '—' : r.K[i] + ' 天'; out[1].textContent = r.done ? r.teams[i] + ' 队' : '—';
  });
  $('rows').innerHTML = r.rows.map((x, i) => {
    const st = netState && netState.list[i], note = st ? stateText(st) : null;
    return `<div class="r out"${net ? ` style="height:${net.box[i].h}px"` : ''}><span class="no">${i + 1}</span><span class="nm"><b>${esc(x.name || '未命名')}</b>${note ? `<small class="${st.hit ? 'warn' : ''}" title="${esc(note)}">${esc(note)}</small>` : ''}</span>${st ? `<span class="c lt"><input data-late="${i}" inputmode="numeric" autocomplete="off" aria-label="${esc(x.name)}比计划晚几天，提前填负数" value="${lateOf(net.rows[i])}"></span>` : `<span class="c">${E.toISO(fl.start + x.s)}</span>`}<span class="c">${E.toISO(fl.start + x.e)}</span><span class="c">${x.e - x.s + 1}</span></div>`;
  }).join('');
  drawChart(sum);
}
// 盖在各楼颜色上的玻璃光泽，颜色本身不变
const GLOSS = '<defs><linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset=".45" stop-color="#fff" stop-opacity=".04"/><stop offset=".55" stop-color="#000" stop-opacity=".2"/><stop offset="1" stop-color="#000" stop-opacity=".06"/></linearGradient></defs>';
let flowNet = null, netState = null;
const netOpt = () => ({ mode: 'early', params: false, front: false, check: null, ...(P && P.flow && P.flow.net) });
const setOpt = (o) => change(() => { P.flow.net = { ...netOpt(), ...o }; });
const lateOf = (row) => (P.flow.procs[row.proc].late || [])[Math.max(0, row.team - 1)] || 0;
const setLate = (row, v) => { const p = P.flow.procs[row.proc], a = (p.late || []).slice(), k = Math.max(0, row.team - 1); while (a.length <= k) a.push(0); a[k] = v; if (a.some(Boolean)) p.late = a; else delete p.late; };
const checkDay = () => { const c = netOpt().check; return Math.max(0, Math.min(flowNet.total, c == null ? E.today() - P.flow.start + 1 : c)); }; // 检查到第几天末
const KIND = { work: '工作', step: '流水步距', gap: '技术间歇', dummy: '虚工作' };
const circ = (n) => (n <= 20 ? String.fromCharCode(0x245F + n) : n <= 35 ? String.fromCharCode(0x3250 + n - 20) : n <= 50 ? String.fromCharCode(0x32B1 + n - 36) : `(${n})`);
const pathText = (net, p) => [net.nodes[p[0].a], ...p.map((x) => net.nodes[x.b])].map((n) => circ(n.no)).join('→');
const workName = (x) => `${flowNet.names[x.proc] || '未命名'}${flowNet.segs[x.seg - 1]}`;
function pathWorks(p) { const out = []; for (const x of p) if (x.kind === 'work') { const t = workName(x); if (out[out.length - 1] !== t) out.push(t); } else if (x.kind !== 'dummy') out.push(x.text); return out.join('→'); }
function stateText(x) {
  if (x.state === 'done') return '已经做完'; if (x.state === 'not') return '还没到开工时间'; if (x.state === 'idle') return '按计划，等着做下一段';
  const seg = flowNet.segs[x.w.seg - 1];
  return x.late > 0 ? `${seg}晚 ${x.late} 天，${x.hit ? `工期晚 ${x.hit} 天` : `时差 ${x.w.tf} 天，不影响工期`}` : x.late < 0 ? `${seg}提前 ${-x.late} 天` : `${seg}按计划进行`;
}
function netInfo(net, r) { // 上面那一栏写网络图的结论
  const c = Net.critical(net), res = $('w-res'), cut = r.total - net.total;
  res.className = netState && netState.hit ? 'warn' : '';
  res.querySelector('b').textContent = netState ? (netState.hit ? `照这样下去，总工期要晚 ${netState.hit} 天` : '现在的进度不影响总工期') : `计算工期 ${net.total} 天` + (cut ? `，比流水施工少 ${cut} 天（班组中间会停工）` : '，和流水施工一样');
  const t = c.paths.map((p) => pathText(net, p)), sp = res.querySelector('span');
  sp.textContent = `关键线路${t.length > 1 ? `有 ${t.length}${c.more ? ' 条以上' : ' 条'}` : ''}：` + t.slice(0, 2).join('；') + (t.length > 2 ? ' …' : '');
  sp.title = c.paths.map((p, i) => t[i] + '\n' + pathWorks(p)).join('\n\n');
}
function netTip(a) {
  const n = flowNet, p = n.nodes[a.a], q = n.nodes[a.b], day = (t) => E.toISO(P.flow.start + t), who = `${circ(p.no)}→${circ(q.no)}　`;
  if (a.kind === 'work') return `${who}${workName(a)}${a.part ? (a.part === 1 ? '（前半）' : '（后半）') : ''}，${a.dur} 天\n最早 ${day(a.es)} 开始，${day(a.ef - 1)} 完成\n最迟 ${day(a.ls)} 开始，${day(a.lf - 1)} 完成\n总时差 ${a.tf} 天，自由时差 ${a.ff} 天${a.crit ? '\n关键工作，拖一天总工期就晚一天' : ''}\n右键可以改颜色`;
  return who + KIND[a.kind] + (a.dur ? ` ${a.dur} 天` : '，只表示先后，不占时间') + (a.wait ? `\n时差 ${a.wait} 天` : '');
}
let netX = null;
function drawNet(sum) {
  const net = flowNet, b = P.flow.start, spans = net.rows.flatMap((r) => r.works.map((q) => ({ s: q.es + b, e: q.ef + b - 1 }))), need = net.params ? 74 : 32;
  const { X, show } = drawAxis(sum, net.rows.length, spans, { ys: net.box.map((q) => q.y + q.h), cell: (cols) => Math.max(9, Math.min(need + 12, need / Net.shortest(net, (t) => E.colPos(cols, b + t)))) });
  netX = (t) => X(b + t); net.colors = P.flow.procs.map((_, i) => P.flow.names.map((_n, j) => Flow.colorOf(P.flow, j, i)));
  show(Net.svg(Net.layout(net, netX, P.flow.names.map((_, j) => Flow.colorOf(P.flow, j)), { front: netState }), netTip));
}
const netFront = () => netOpt().front && !!(flowCalc && flowCalc.done);
function syncTabs() {
  const o = netOpt(), multi = !!flowCalc && flowCalc.k0 != null;
  $('tab-bar').setAttribute('aria-selected', !netView); $('tab-net').setAttribute('aria-selected', netView); $('tab-bar').tabIndex = netView ? -1 : 0; $('tab-net').tabIndex = netView ? 0 : -1;
  $('net-key').hidden = $('net-bar').hidden = !netView; $('links').hidden = netView; $('scroll').classList.toggle('net', netView); $('scroll').classList.toggle('chk', netView && netFront());
  $('chart').setAttribute('aria-label', netView ? '双代号网络图' : '横道图'); $('h-3').innerHTML = netView ? '晚几天<small>提前填负数</small>' : '开始日期';
  if (!netView) return;
  $('n-mode').value = multi ? 'flow' : o.mode; $('n-mode').disabled = multi; $('n-par').setAttribute('aria-pressed', o.params); $('n-front').setAttribute('aria-pressed', o.front);
  $('n-ck').hidden = !netState; if (netState) setVal($('n-date'), E.toISO(P.flow.start + netState.c - 1));
}
$('n-mode').onchange = (e) => setOpt({ mode: e.target.value });
$('n-par').onclick = () => { fit = false; auto = true; setOpt({ params: !netOpt().params }); };
$('n-front').onclick = () => { if (flowNet) setOpt(netOpt().front ? { front: false } : { front: true, check: checkDay() }); };
const setCheck = (text) => { const v = E.parseDate(text, E.parts(P.flow.start).y), c = v == null ? null : v - P.flow.start + 1; change(() => { if (c == null) return '日期看不懂，请写成 2026-6-1 或 6-1'; if (c < 0 || c > flowNet.total) return '检查日期要在开工和完工之间'; P.flow.net = { ...netOpt(), check: c }; }); };
$('n-date').onchange = (e) => setCheck(e.target.value); $('n-date').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
$('n-ck').querySelector('button').onclick = (e) => { e.preventDefault(); pick($('n-date'), P.flow.start + netState.c - 1, (v) => setCheck(E.toISO(v))); };
const typeLate = (el) => { const s = el.value.trim().replace(/^[−－]/, '-'), row = flowNet.rows[+el.dataset.late]; if (s === el.defaultValue) return; change(() => { if (!/^([+-]?\d{1,3})?$/.test(s)) return '请填整数天数：晚了填正数，提前填负数'; setLate(row, parseInt(s || '0', 10)); }); };
$('rows').addEventListener('change', (e) => { if (e.target.dataset.late) typeLate(e.target); });
$('rows').addEventListener('focusin', (e) => { if (e.target.dataset.late) e.target.select(); });
$('rows').addEventListener('keydown', (e) => {
  const i = e.target.dataset.late; if (!i) return;
  const d = e.key === 'Enter' || e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey) ? 1 : e.key === 'ArrowUp' || e.key === 'Tab' ? -1 : 0; if (!d) return;
  e.preventDefault(); typeLate(e.target); const n = $('rows').querySelector(`[data-late="${+i + d}"]`); n ? n.focus() : document.activeElement.blur();
});
// 直接拖前锋线上的点
let dotDrag = null;
$('chart').addEventListener('pointerdown', (e) => { const i = e.target.dataset?.row; if (!i || e.button !== 0 || !netState || locked()) return; e.preventDefault(); $('chart').setPointerCapture(e.pointerId); dotDrag = { row: flowNet.rows[+i], i: +i, was: netState, late: null }; });
$('chart').addEventListener('pointermove', (e) => {
  if (!dotDrag) return;
  const x = e.clientX - $('chart').getBoundingClientRect().left, tip = $('drag-tip'); let t = 0; for (let d = 1; d <= flowNet.total; d++) if (Math.abs(netX(d) - x) < Math.abs(netX(t) - x)) t = d;
  dotDrag.late = netState.c - t; const lates = flowNet.rows.map((r, k) => (k === dotDrag.i ? dotDrag.late : lateOf(r))); netState = Net.front(flowNet, netState.c, lates); drawNet(sumCache);
  tip.hidden = false; tip.textContent = stateText(netState.list[dotDrag.i]); tip.style.left = Math.min(e.clientX + 14, innerWidth - 250) + 'px'; tip.style.top = e.clientY + 18 + 'px';
});
const dotEnd = (e) => { if (!dotDrag) return; const { row, late, was } = dotDrag; dotDrag = null; $('drag-tip').hidden = true; if (late != null && e.type === 'pointerup') { netState = was; if (!change(() => setLate(row, late))) render(); } else { netState = was; drawNet(sumCache); } };
$('chart').addEventListener('pointerup', dotEnd); $('chart').addEventListener('pointercancel', dotEnd);
const setNet = (on) => { if (netView === on) return; netView = on; fit = false; auto = true; $('scroll').scrollTo(0, 0); render(); };
$('tab-bar').onclick = () => setNet(false); $('tab-net').onclick = () => setNet(true);
document.querySelector('.tabs').onkeydown = (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { setNet(!netView); $(netView ? 'tab-net' : 'tab-bar').focus(); } };
function drawFlow(sum) {
  if (flowNet) return drawNet(sum);
  const rows = flowCalc.rows, { X, f, show } = drawAxis(sum, rows.length, rows.flatMap((r) => r.bars.map((b) => ({ s: b.s + P.flow.start, e: b.e + P.flow.start })))), at = (d) => X(P.flow.start + d);
  let h = '';
  rows.forEach((r, i) => {
    const y = i * ROW;
    r.bars.forEach((b, n) => {
      const len = (q) => (q ? at(q.e + 1) - at(q.s) : 1e4), x = f(at(b.s)), w = f(len(b)), ly = y + (n % 2 ? 51 : 23), name = P.flow.names[b.seg - 1];
      h += `<g class="seg" data-seg="${b.seg - 1}" data-proc="${r.proc}"><title>${esc(r.name)}，${esc(name)}\n${E.toISO(P.flow.start + b.s)} ~ ${E.toISO(P.flow.start + b.e)}，${b.e - b.s + 1} 天\n右键可以改颜色</title><rect x="${x}" y="${ly - 17}" width="${w}" height="25" fill="transparent"/><rect class="ln" x="${x}" y="${ly}" width="${w}" height="8" rx="${Math.min(3, w / 3)}" fill="${Flow.colorOf(P.flow, b.seg - 1, r.proc)}"/><rect x="${x}" y="${ly}" width="${w}" height="8" rx="${Math.min(3, w / 3)}" fill="url(#gloss)"/><rect class="shine" x="${f(x + 1.5)}" y="${ly + 1}" width="${f(Math.max(0, w - 3))}" height="2.2" rx="1.1"/></g>`;
      const lab = segLabel(name, (w + Math.min(len(r.bars[n - 1]), len(r.bars[n + 1])) - 4) / 12); // 相邻段在另一层，字可以略宽出去
      if (lab) h += `<text x="${f(x + w / 2)}" y="${ly - 5}" font-size="12" font-weight="600" text-anchor="middle" fill="#12302E">${esc(lab)}</text>`;
    });
    if (showLinks && r.from != null && r.s > r.from) {
      const a = f(at(r.from)), z = f(at(r.s)), c = y + 38, lab = stepLabel(r), full = lab.length * 7.5 + (r.gap ? 14 : 0) < z - a, t = full ? lab : `${r.k}`;
      h += `<path class="k" d="M${a} ${c - 5}v10M${a} ${c}H${f(z - 2)}M${f(z - 6)} ${c - 3.5}l4 3.5l-4 3.5"/>`;
      if (full || z - a >= 16) h += `<text x="${f((a + z) / 2)}" y="${c - 5}" font-size="12" text-anchor="middle" fill="#B93F06">${t}</text>`;
    }
  });
  show(GLOSS + h);
}
const procOf = (id) => P.flow.procs.find((p) => p.id === id);
$('w-table').addEventListener('change', (e) => {
  const w = e.target.dataset.w; if (!w) return;
  const cut = w.lastIndexOf(':'), id = w.slice(0, cut), f = w.slice(cut + 1), s = e.target.value.trim().replace(/^[−－]/, '-');
  change(() => {
    if (id === 'seg') { if (!s) return '名称不能空着'; P.flow.names[+f] = s; return; }
    const p = procOf(id);
    if (f === 'name') { p.name = s; return; }
    if (f === 'gap') { if (!/^([+-]?\d{1,3})?$/.test(s)) return '间隔天数请填整数，最多 3 位'; p.gap = parseInt(s || '0', 10); return; }
    const j = +f, vs = s ? s.split(/[\s,，、]+/).filter(Boolean) : [];
    if (vs.some((v) => !/^\d{1,3}$/.test(v))) return '流水节拍请填整数天数，最多 3 位';
    if (!vs.length) p.t[j] = null;
    else if (vs.length === 1) { if (p.t.every((v) => v == null)) p.t.fill(+vs[0]); else p.t[j] = +vs[0]; }
    else vs.slice(0, p.t.length - j).forEach((v, k) => { p.t[j + k] = +v; });
  });
});
$('w-table').addEventListener('focusin', (e) => { if (e.target.dataset.w) e.target.select(); });
$('w-table').addEventListener('keydown', (e) => {
  const el = e.target; if (!el.dataset.w) return;
  if (e.key === 'Escape') { el.value = el.defaultValue; el.select(); return; }
  const dir = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!dir) return;
  e.preventDefault();
  if (el.closest('th')) return el.blur(); // 表头的楼名
  const td = el.closest('td'), tr = td.parentElement, to = dir > 0 ? tr.nextElementSibling : tr.previousElementSibling, n = to?.cells[td.cellIndex]?.querySelector('input:not(:disabled)');
  n ? n.focus() : el.blur();
});
function addProc(at) {
  const p = { id: uid(), name: '', t: Array(P.flow.segs).fill(null), gap: 0 };
  change(() => { P.flow.procs.splice(at, 0, p); });
  $('w-table').querySelector(`[data-w="${CSS.escape(p.id)}:name"]`)?.focus();
}
$('w-table').addEventListener('click', (e) => {
  if (e.target.closest('.addp')) return addProc(P.flow.procs.length);
  const no = e.target.closest('.no'); if (!no) return;
  const id = no.closest('tr').dataset.id, i = P.flow.procs.findIndex((p) => p.id === id), n = P.flow.procs.length;
  const mv = (d) => change(() => { const a = P.flow.procs, j = a.findIndex((p) => p.id === id); a.splice(j + d, 0, a.splice(j, 1)[0]); });
  menu(no, [{ label: '在上面插入一个过程', fn: () => addProc(i) }, { label: '上移', off: i === 0, fn: () => mv(-1) }, { label: '下移', off: i === n - 1, fn: () => mv(1) },
    { label: '删除', del: true, fn: () => { const name = P.flow.procs[i].name || '施工过程'; change(() => { P.flow.procs = P.flow.procs.filter((p) => p.id !== id); }); toast(`已删除“${name}”`, { act: '撤销', fn: () => step(undo, redo) }); } }]);
});
const setStart = (text) => change(() => { const v = E.parseDate(text, E.parts(P.flow.start).y); if (v == null) return '日期看不懂，请写成 2026-6-1 或 6-1'; P.flow.start = v; });
$('w-start').onchange = (e) => setStart(e.target.value);
$('w-start').parentElement.querySelector('button').onclick = (e) => { e.preventDefault(); pick($('w-start'), P.flow.start, (v) => setStart(E.toISO(v))); };
const segs = (n) => change(() => { if (!Number.isInteger(n) || n < 1 || n > Flow.MAX_SEG) return `施工段数请填 1 到 ${Flow.MAX_SEG}`; Flow.setSegs(P.flow, n); });
$('w-segs').onchange = (e) => segs(/^\d+$/.test(e.target.value.trim()) ? +e.target.value : NaN);
$('w-less').onclick = (e) => { e.preventDefault(); segs(P.flow.segs - 1); }; $('w-more').onclick = (e) => { e.preventDefault(); segs(P.flow.segs + 1); };
for (const id of ['w-start', 'w-segs']) $(id).onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
$('w-mode').onchange = (e) => change(() => { P.flow.mode = e.target.value; });
function netSheet(net) { // 导出用的文字和六时参数表
  const c = Net.critical(net), day = (t) => E.toISO(P.flow.start + t);
  return { total: `计算工期 ${net.total} 天`, paths: c.paths.map((p) => pathText(net, p)), works: c.paths.map((p) => pathWorks(p)), more: c.more, check: netState && { day: day(netState.c - 1), hit: netState.hit, rows: netState.list.map((x, i) => `${net.rows[i].name}：${stateText(x)}`) },
    table: net.rows.flatMap((r) => r.works.map((w) => [`${circ(net.nodes[w.a].no)}→${circ(net.nodes[w.b].no)}`, workName({ proc: r.proc, seg: w.seg }), w.dur, w.es, w.ef, w.ls, w.lf, w.tf, w.ff, w.tf ? '' : '是', day(w.es), day(w.ef - 1)])) };
}
function flowSheet() {
  const fl = P.flow, r = flowCalc, net = flowNet, sum = net ? { s: fl.start, e: fl.start + net.total - 1 } : flowSummary(fl), b = fl.start, seg = fl.names;
  return { net, front: netState, netInfo: net && netSheet(net), months: P.months, title: flowNet ? (/网络/.test(P.name) ? P.name : P.name + '双代号网络图') : /流水|进度/.test(P.name) ? P.name : P.name + '流水施工进度图', s: sum.s, e: sum.e, nameHead: '施工过程', legend: fl.names.map((n, j) => [n, Flow.colorOf(fl, j)]),
    rows: net ? net.rows.map((x) => ({ name: x.name, s: b + x.s, e: b + x.e - 1, d: x.e - x.s, bars: x.works.map((q) => ({ s: b + q.es, e: b + q.ef - 1 })) })) : r.rows.map((x) => ({ name: x.name, s: b + x.s, e: b + x.e, d: x.e - x.s + 1, k: x.k, gap: x.gap, from: x.from == null ? null : b + x.from, bars: x.bars.map((q) => ({ s: b + q.s, e: b + q.e, label: fl.names[q.seg - 1], color: Flow.colorOf(fl, q.seg - 1, x.proc) })) })),
    params: { notes: [`组织方式：${r.type}`, `总工期：${r.terms || r.total + ' 天'}`], head: ['序号', '施工过程', ...seg, '间隔', '流水步距', '专业队'],
      body: fl.procs.map((p, i) => [i + 1, p.name, ...p.t, i < fl.procs.length - 1 ? p.gap || 0 : null, r.K[i], r.teams[i]]) } };
}
home().then(() => { if (L.expired) showLic(); });
