/* 双代号时标网络图：由流水施工的计算结果生成节点、箭线、时差，再排成图形。纯函数，界面、PDF、Excel、测试共用。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Net = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const RED = '#D21F1F', BLUE = '#28456B', GREY = '#5F7480', FRONT = '#7C3AED';

  // calc 是 Flow.compute 的结果。时间单位是天，从 0 开始；箭线 kind：work 工作、step 流水步距、gap 技术间歇、dummy 虚工作
  // mode：'early' 按最早时间（教材画法，默认）；'flow' 班组连续，开工由流水步距控制，工期和流水施工一样
  function build(flow, calc, { mode = 'early', params = false } = {}) {
    if (!calc.done) return null;
    const multi = calc.k0 != null; if (multi) mode = 'flow'; // 成倍节拍本来就是靠步距组织的
    const rows = calc.rows, at = new Map();
    rows.forEach((r, i) => r.bars.forEach((b, k) => at.set(r.proc + '_' + b.seg, [i, k])));

    /* 1. 先画最啰嗦的图：每项工作各有自己的首尾节点，关系全用虚箭线 */
    const N = [], A = []; // N：{row, up?}；A：箭线
    const node = (row) => N.push({ row, id: N.length }) - 1, arrow = (a, b, kind, dur, o) => { const x = { a, b, kind, dur, ...o }; A.push(x); return x; };
    const S = rows.map(() => []), F = rows.map(() => []), cuts = new Map();
    const links = [];
    rows.forEach((r, i) => r.bars.forEach((b, k) => { // 同一施工段里，上一过程做完才能做下一过程
      for (let p = r.proc - 1, g = 0; p >= 0; p--) {
        g += flow.procs[p].gap || 0;
        const src = at.get(p + '_' + b.seg); if (!src) continue; // 这一段没有这个过程，再往前找
        const q = rows[src[0]].bars[src[1]], off = q.e + 1 - q.s + Math.min(0, g); // 搭接：做了 off 天后，后一过程就能开始
        if (mode === 'flow' && (off < 0 || q.s + off > b.s)) return; // 搭接比整个工作还长，约束由步距表达
        links.push({ src, dst: [i, k], gap: Math.max(0, g), off: g < 0 ? Math.max(0, off) : null }); if (g < 0 && off > 0) cuts.set(src.join('_'), off); return;
      }
    }));
    const mids = new Map(), chain = [];
    rows.forEach((r, i) => r.bars.forEach((b, k) => {
      const s = S[i][k] = node(i), dur = b.e + 1 - b.s, cut = cuts.get(i + '_' + k), lab = { proc: r.proc, seg: b.seg, row: i };
      let from = s;
      if (cut) { const m = node(i); mids.set(i + '_' + k, m); arrow(s, m, 'work', cut, { ...lab, part: 1 }); from = m; }
      const e = F[i][k] = node(i); arrow(from, e, 'work', dur - (cut || 0), { ...lab, ...(cut ? { part: 2 } : {}) });
      if (k) chain.push(arrow(F[i][k - 1], s, 'dummy', 0, { chain: true }));
    }));
    if (mode === 'flow') { // 每一行（专业队）的开工由流水步距控制，保证班组连续
      const order = rows.map((_, i) => i).sort((a, b) => rows[a].s - rows[b].s || a - b);
      order.forEach((i, n) => {
        if (!n) return;
        const j = i && rows[i - 1].s <= rows[i].s ? i - 1 : order[n - 1], d = rows[i].s - rows[j].s, r = rows[i];
        arrow(S[j][0], S[i][0], d ? 'step' : 'dummy', d, d ? { text: j === i - 1 && r.k != null && r.k + r.gap === d ? `K=${r.k}` + (r.gap ? (r.gap > 0 ? ' 间歇' : ' 搭接') + Math.abs(r.gap) : '') : `${d}天`, short: String(d) } : { start: true });
      });
    }
    for (const l of links) { const k = l.src.join('_'); arrow(l.off == null ? F[l.src[0]][l.src[1]] : l.off ? mids.get(k) : S[l.src[0]][l.src[1]], S[l.dst[0]][l.dst[1]], l.gap ? 'gap' : 'dummy', l.gap, { link: true, text: `间歇${l.gap}天`, short: String(l.gap) }); }
    // 只留一个起点、一个终点
    const srcs = N.filter((n) => !A.some((x) => x.b === n.id)), sinks = N.filter((n) => !A.some((x) => x.a === n.id)), last = sinks[sinks.length - 1].id;
    for (const n of srcs.slice(1)) arrow(srcs[0].id, n.id, 'dummy', 0, { start: true });
    for (const n of sinks) if (n.id !== last) arrow(n.id, last, 'dummy', 0, { fin: true });

    /* 2. 去掉多余的虚箭线：箭尾只有它一个去处，或箭头只有它一个来处，就把两头并成一个节点 */
    let live = A.slice();
    const outs = N.map(() => new Set()), ins = N.map(() => new Set()); for (const x of A) { outs[x.a].add(x); ins[x.b].add(x); }
    const drop = (x) => { outs[x.a].delete(x); ins[x.b].delete(x); x.dead = true; };
    const merge = (keep, gone) => { // gone 并入 keep
      for (const x of [...outs[gone]]) { outs[gone].delete(x); x.a = keep; outs[keep].add(x); }
      for (const x of [...ins[gone]]) { ins[gone].delete(x); x.b = keep; ins[keep].add(x); }
      N[gone].dead = true;
    };
    const tidy = (x) => {
      if (x.dead) return false;
      const { a: u, b: v } = x;
      if ([...outs[u]].some((y) => y !== x && y.b === v)) { drop(x); return true; } // 已经有别的箭线表达了同样的先后
      const one = ins[v].size === 1, two = outs[u].size === 1; if (!one && !two) return false;
      const hits = (P, Q, end) => { const t = new Set([...P].filter((y) => y !== x).map((y) => y[end])); return [...Q].some((y) => y !== x && t.has(y[end])); };
      if (hits(outs[u], outs[v], 'b') || hits(ins[u], ins[v], 'a')) return false; // 并了会出现两根箭线共用首尾
      drop(x); one ? merge(u, v) : merge(v, u); return true;
    };
    const dum = [...chain, ...A.filter((x) => x.kind === 'dummy' && !x.chain)];
    for (let again = true; again;) { again = false; for (const x of dum) if (tidy(x)) again = true; }
    live = live.filter((x) => !x.dead);
    const nodes = N.filter((n) => !n.dead), arrows = live;
    // 同一行里还分成两个的：做完的节点放下面一层，开工的放上面
    for (const n of nodes) n.low = false;
    for (const x of arrows) if (x.chain && N[x.a].row === N[x.b].row) N[x.a].low = true;
    for (const x of arrows) if (x.part === 1) { const y = arrows.find((z) => z.part === 2 && z.row === x.row && z.seg === x.seg); if (y && N[y.b].low && N[y.b].row === x.row) N[x.b].low = true; }

    /* 3. 编号和时间参数 */
    const O = N.map(() => []), I = N.map(() => []); arrows.forEach((x) => { O[x.a].push(x); I[x.b].push(x); });
    const topo = []; { const left = I.map((v) => v.length), q = nodes.filter((n) => !left[n.id]); while (q.length) { const n = q.pop(); topo.push(n); for (const x of O[n.id]) if (!--left[x.b]) q.push(N[x.b]); } }
    if (topo.length !== nodes.length) throw new Error('网络图出现循环');
    for (const n of topo) n.et = n.t = Math.max(0, ...I[n.id].map((x) => N[x.a].et + x.dur));
    const end = nodes.find((n) => !O[n.id].length);
    for (const n of [...topo].reverse()) n.lt = O[n.id].length ? Math.min(...O[n.id].map((x) => N[x.b].lt - x.dur)) : end.et;
    { // 箭尾编号小于箭头；先按时间、再按上下
      const left = I.map((v) => v.length), ready = nodes.filter((n) => !left[n.id]); let no = 0;
      while (ready.length) {
        let m = 0; for (let i = 1; i < ready.length; i++) { const a = ready[i], b = ready[m]; if ((a.t - b.t || a.row - b.row || b.low - a.low) < 0) m = i; }
        const n = ready.splice(m, 1)[0]; n.no = ++no; for (const x of O[n.id]) if (!--left[x.b]) ready.push(N[x.b]);
      }
    }
    for (const x of arrows) {
      x.es = N[x.a].et; x.ef = x.es + x.dur; x.lf = N[x.b].lt; x.ls = x.lf - x.dur; x.tf = x.ls - x.es; x.crit = x.tf === 0;
    }
    // 工作的自由时差 = 紧后工作最早开始的最小值 − 本工作最早完成（隔着虚箭线也算紧后）
    const next = (id, seen = new Set()) => { let m = Infinity; for (const y of O[id]) if (y.kind !== 'dummy') m = Math.min(m, y.es); else if (!seen.has(y.b)) { seen.add(y.b); m = Math.min(m, next(y.b, seen)); } return O[id].length ? m : end.et; };
    for (const x of arrows) { x.wait = N[x.b].et - x.ef; x.ff = x.kind === 'dummy' ? x.wait : next(x.b) - x.ef; if (x.ff === Infinity) x.ff = x.wait; }
    for (const n of nodes) n.crit = n.et === n.lt;

    /* 4. 行间走线：每根占一条道，先出发的靠下，尽量不交叉 */
    const lanes = rows.map(() => ({ n: 0, gap: 14 }));
    rows.forEach((r, i) => {
      if (i && rows[i - 1].proc === r.proc) return; // 同一过程的几个队共用第一行上面的走线区
      const mine = arrows.filter((x) => x.link && rows[N[x.b].row].proc === r.proc && N[x.b].t > N[x.a].t).sort((p, q) => N[p.a].t - N[q.a].t || N[p.b].t - N[q.b].t);
      mine.forEach((x, k) => {
        const busy = mine.slice(0, k).filter((y) => N[y.b].t >= N[x.a].t).map((y) => y.lane);
        let l = Math.max(0, ...busy) + 1; if (l > 6) { l = 1; while (busy.includes(l)) l++; }
        x.lane = l; x.chan = i; lanes[i].n = Math.max(lanes[i].n, l); if (x.dur) { lanes[i].gap = 22; lanes[i].dur = true; }
      });
      if (lanes[i].n > 8) lanes[i].gap = Math.max(lanes[i].dur ? 14 : 7, 112 / lanes[i].n);
    });
    let y = 0; const more = params ? 27 : 0;
    const box = rows.map((r, i) => {
      const chan = lanes[i].n * lanes[i].gap, up = chan + (chan ? 34 : 32) + more, low = nodes.some((n) => n.row === i && n.low), h = Math.ceil(up + (low ? 42 + more : 0) + 26);
      const b = { y, h, chan: y + chan, gap: lanes[i].gap, up: y + up, low: y + up + 42 + more }; y += h; return b;
    });
    nodes.forEach((n, i) => { n.id = i; }); const idx = new Map(nodes.map((n, i) => [n, i])); arrows.forEach((x) => { x.a = idx.get(N[x.a]); x.b = idx.get(N[x.b]); delete x.dead; });
    const net = { mode, params, nodes, arrows, box, height: y, total: end.et, names: flow.procs.map((p) => p.name), segs: flow.names, end: end.id };
    // 每一行（专业队）的工作，搭接时拆开的两段合起来
    net.rows = rows.map((r, i) => {
      const works = r.bars.map((b) => { const p = arrows.filter((x) => x.kind === 'work' && x.row === i && x.seg === b.seg); return { seg: b.seg, a: p[0].a, b: p[p.length - 1].b, dur: b.e + 1 - b.s, es: p[0].es, ef: p[p.length - 1].ef, ls: p[0].ls, lf: p[p.length - 1].lf, tf: Math.min(...p.map((x) => x.tf)), ff: p[p.length - 1].ff }; });
      return { name: r.name, proc: r.proc, team: r.team, works, s: works[0].es, e: works[works.length - 1].ef };
    });
    return net;
  }

  // 关键线路：最多列 max 条，返回 {paths:[[箭线…]], more}
  function critical(net, max = 20) {
    const out = net.nodes.map(() => []), paths = []; let more = false;
    net.arrows.forEach((x) => { if (x.crit) out[x.a].push(x); });
    const go = (id, p) => { if (more) return; if (id === net.end) { if (paths.length === max) more = true; else paths.push(p); return; } for (const x of out[id]) go(x.b, [...p, x]); };
    go(net.nodes.find((n) => n.no === 1).id, []);
    return { paths, more };
  }

  /* 前锋线：第 c 天末检查，late[行] 是比计划晚几天（负数是提前）。返回每行实际做到的位置和对工期的影响 */
  function front(net, c, late) {
    const list = net.rows.map((r, i) => {
      const n = late[i] || 0, a = c - n, ws = r.works;
      let w, pos;
      if (n >= 0) { w = ws.find((x) => x.ef > a); if (!w) return { row: i, state: 'done' }; if (w.es >= c) return { row: i, state: w === ws[0] ? 'not' : 'idle', w }; pos = Math.max(a, w.es); }
      else { w = [...ws].reverse().find((x) => x.es < a); if (!w) return { row: i, state: 'not', w: ws[0] }; pos = Math.min(a, w.ef); if (pos <= c) return { row: i, state: w === ws[ws.length - 1] ? 'done' : 'idle', w }; }
      const d = c - pos;
      return { row: i, state: 'work', w, pos, late: d, hit: Math.max(0, d - w.tf) };
    });
    return { c, list, hit: Math.max(0, ...list.map((x) => x.hit || 0)) };
  }

  const width = (s) => [...String(s)].reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 1 : 0.58), 0);
  // 波形线：等待的时间
  function wave(x1, x2, y) {
    const L = x2 - x1, n = Math.max(1, Math.round(L / 9)), p = [];
    for (let i = 0; i <= n * 6; i++) p.push([x1 + (L * i) / (n * 6), y + 2.6 * Math.sin((i / 6) * 2 * Math.PI)]);
    return p;
  }
  // 最短的工作在图上占几个单位宽，决定节点画多大
  const shortest = (net, X) => Math.min(...net.arrows.filter((a) => a.kind === 'work').map((a) => X(net.nodes[a.b].t) - X(net.nodes[a.a].t)));
  /* 排版：X(天) → 像素。返回图元：line 折线、node 节点、text 文字、chip 楼的颜色块、dot 前锋线上的点 */
  function layout(net, X, colors, { fs = 1, front: fr } = {}) { // fs：字号倍数
    const { nodes, arrows, box } = net, out = [], R = Math.max(5, Math.min(10.5, shortest(net, X) * 0.31)), texts = [];
    const px = (n) => X(n.t), py = (n) => (n.low ? box[n.row].low : box[n.row].up), under = new Set(nodes.filter((n) => n.low).map((n) => n.row + '_' + n.t));
    const line = (x, pts, o = {}) => out.push({ k: 'line', a: x, pts, color: x.crit ? RED : x.kind === 'step' ? GREY : BLUE, w: x.crit ? 2.2 : x.kind === 'step' ? 1.2 : 1.5, dash: x.kind === 'dummy', ...o });
    const put = (list, cx, y, room, size, color, bold) => { size *= fs; const t = list.find((s) => s && width(s) * size <= room); if (t) texts.push({ k: 'text', t, x: cx, y, size, color, bold }); return t ? width(t) * size : 0; };
    // 跨行的竖线：天数正好压在线上时往旁边挪一点
    const posts = arrows.filter((x) => x.link || (x.kind === 'work' && nodes[x.b].row !== x.row)).map((x) => { const p = nodes[x.a], q = nodes[x.b]; return x.link ? { x: px(p), a: py(p), b: x.lane ? box[x.chan].chan : py(q) } : { x: px(q), a: box[x.row].up, b: py(q) }; });
    const clear = (c, y, room) => { const hit = (v) => posts.some((q) => q.a < y - 12 && q.b > y && Math.abs(q.x - v) < 16); return [0, -20, 20, -34, 34].map((d) => c + d).find((v) => !hit(v) && Math.abs(v - c) + 13 < room / 2) ?? c; };
    // 横着走到箭头节点：先实线到 xm，剩下的时间画波形线；节点在别的行就再竖着拐过去
    const run = (x, pts, xm, y, q, o) => {
      const x2 = px(q), y2 = py(q), same = Math.abs(y2 - y) < 0.5, s = y2 > y ? 1 : -1, stop = same ? x2 - R : x2;
      if (xm >= stop - 0.5) return line(x, same ? [...pts, [stop, y]] : [...pts, [x2, y], [x2, y2 - R * s]], { arrow: true, ...o });
      line(x, [...pts, [xm, y]], o);
      const tip = same ? stop - 7 : stop; if (tip > xm + 2) line(x, wave(xm, tip, y), { ...o, dash: false });
      line(x, same ? [[Math.max(tip, xm), y], [stop, y]] : [[x2, y], [x2, y2 - R * s]], { arrow: true, ...o });
    };
    for (const x of arrows) {
      const p = nodes[x.a], q = nodes[x.b], x1 = px(p), y1 = py(p), x2 = px(q), y2 = py(q), ink = x.crit ? RED : '#12302E';
      if (x.kind === 'work') {
        const home = p.row === x.row, y = (q.row === x.row ? q.low : home && p.low) ? box[x.row].low : box[x.row].up, bend = home && Math.abs(y - y1) > 0.5, xe = X(x.ef);
        const a = !home ? x1 : bend ? Math.min(x1 + R + 9, x1 + (xe - x1) * 0.6) : x1 + R, stop = Math.min(xe, q.row === x.row ? x2 - R : x2), room = stop - Math.max(a, x1 + 3), c = (Math.max(a, x1 + 3) + stop) / 2;
        run(x, !home ? [[x1, y1 + R * (y > y1 ? 1 : -1)], [x1, y]] : bend ? [[x1 + R * 0.75, y1 + R * 0.7 * (y > y1 ? 1 : -1)], [a, y]] : [[a, y]], xe, y, q, { work: true });
        const seg = net.segs[x.seg - 1], tiny = seg.replace(/[#号]?[楼段栋区座幢]$/, ''), part = x.part ? (x.part === 1 ? '前' : '后') : '';
        const w = put([net.names[x.proc] + seg + part, seg + part, tiny + part, tiny], c + 4.5, y - 7, room - 5, 12, '#12302E', true);
        if (w && w + 11 < room + 6) out.push({ k: 'chip', x: c - w / 2 - 6, y: y - 15.5, color: net.colors ? net.colors[x.proc][x.seg - 1] : colors[x.seg - 1] });
        put([x.dur + '天', String(x.dur)], clear(c, y + 15, room), y + 15, Math.max(room, 8), 11.5, ink);
        if (net.params) { // 六时参数：上 ES EF TF，下 LS LF FF
          const cw = Math.min(22, (room + 6) / 3), z = Math.min(10.5, cw * 0.55), L = c - cw * 1.5, T = y - 47;
          if (z >= 6.5) {
            const g = { k: 'line', a: x, color: '#8FA3AC', w: 0.8, thin: true };
            out.push({ ...g, pts: [[L, T + 13], [L + cw * 3, T + 13]] }, { ...g, pts: [[L + cw, T], [L + cw, T + 26]] }, { ...g, pts: [[L + cw * 2, T], [L + cw * 2, T + 26]] });
            [[x.es, x.ef, x.tf], [x.ls, x.lf, x.ff]].forEach((v, r) => v.forEach((n, k) => { const t = String(n); texts.push({ k: 'text', t, x: L + cw * (k + 0.5), y: T + 10.5 + r * 13, size: Math.min(z, (cw - 2) / width(t)) * fs, color: k === 2 ? (r ? '#0F766E' : x.crit ? RED : '#0F766E') : '#34505A', bold: k === 2 }); }));
          }
        }
      } else if (x.kind === 'step' || x.start) {
        const s = y2 > y1 ? 1 : -1;
        if (x2 - x1 < 1) line(x, [[x1, y1 + R * s], [x2, y2 - R * s]], { arrow: true });
        else { line(x, [[x1, y1 + R * s], [x1, y2], [x2 - R, y2]], { arrow: true }); put([x.text, x.short], (x1 + x2 - R) / 2, y2 - 6, x2 - R - x1 - 4, 11.5, x.crit ? RED : '#4A5F6A'); }
      } else if (x.chain || x.fin || !x.link || x.lane == null) {
        const s = y2 > y1 ? 1 : -1;
        if (x2 - x1 >= 1) run(x, [], x1 + R, y1, q); // 同一行里等上一过程
        else if (x.link && !p.low && under.has(p.row + '_' + p.t)) { const v = x1 - R - 6, m = y2 - R - 9; line(x, [[x1 - R * 0.7, y1 + R * 0.7], [v, y1 + R + 5], [v, m], [x2, m], [x2, y2 - R]], { arrow: true }); }
        else line(x, [[x1, y1 + R * s], [x2, y2 - R * s]], { arrow: true });
      } else {
        const b = box[x.chan], y = b.chan - (x.lane - 1) * b.gap, xm = X(p.t + x.dur), jog = !p.low && under.has(p.row + '_' + p.t);
        const head = jog ? [[x1 - R * 0.7, y1 + R * 0.7], [x1 - R - 6, y1 + R + 5], [x1 - R - 6, y]] : [[x1, y1 + R], [x1, y]];
        line(x, x.dur ? [...head, [xm, y]] : head);
        if (xm < x2) line(x, wave(jog && !x.dur ? x1 - R - 6 : xm, x2, y), { dash: false });
        line(x, [[x2, y], [x2, y2 - R]], { arrow: true, dash: true });
        if (x.dur) put([x.text, x.short], (x1 + xm) / 2, y - 5, xm - x1 - 2, 11, ink);
      }
    }
    if (fr) { // 前锋线：从上到下连起各行实际做到的位置
      const xc = X(fr.c), dots = fr.list.filter((f) => f.pos != null).map((f) => { const w = arrows.filter((x) => x.kind === 'work' && x.row === f.row && x.seg === f.w.seg).pop(), q = nodes[w.b], p = nodes[w.a]; return { ...f, x: X(f.pos), y: (q.row === f.row ? q.low : p.row === f.row && p.low) ? box[f.row].low : box[f.row].up }; });
      out.push({ k: 'line', a: { kind: 'check' }, pts: [[xc, 0], [xc, net.height]], color: FRONT, w: 1, dash: true });
      out.push({ k: 'line', a: { kind: 'front' }, pts: [[xc, 0], ...dots.map((d) => [d.x, d.y]), [xc, net.height]], color: FRONT, w: 2.4 });
      for (const n of nodes) out.push({ k: 'node', x: px(n), y: py(n), r: R, no: n.no, crit: n.crit });
      out.push(...texts, ...dots.map((d) => ({ k: 'dot', x: d.x, y: d.y, row: d.row, hit: d.hit, ring: nodes.some((n) => Math.hypot(px(n) - d.x, py(n) - d.y) < R) ? R + 3 : 0 })));
      return out;
    }
    out.push(...texts); // 字压在线上面
    for (const n of nodes) out.push({ k: 'node', x: px(n), y: py(n), r: R, no: n.no, crit: n.crit });
    return out;
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), f = (v) => +v.toFixed(2);
  const head = (p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = (q[0] - p[0]) / L, v = (q[1] - p[1]) / L, l = Math.min(7, L), b = [q[0] - u * l, q[1] - v * l]; return { b, d: `M${f(q[0])} ${f(q[1])}L${f(b[0] - v * 3.2)} ${f(b[1] + u * 3.2)}L${f(b[0] + v * 3.2)} ${f(b[1] - u * 3.2)}Z` }; };
  function svg(prims, tip) {
    return prims.map((p) => {
      if (p.k === 'line') {
        const pts = p.pts.slice(); let tri = '';
        if (p.arrow) { const h = head(pts[pts.length - 2], pts[pts.length - 1]); pts[pts.length - 1] = h.b; tri = `<path d="${h.d}" fill="${p.color}"/>`; }
        const d = 'M' + pts.map((q) => f(q[0]) + ' ' + f(q[1])).join('L'), body = `<path d="${d}" fill="none" stroke="${p.color}" stroke-width="${p.w}"${p.dash ? ' stroke-dasharray="4 3"' : ''} stroke-linejoin="round"/>${tri}`;
        if (!tip || p.thin || !p.a.kind || p.a.kind === 'front' || p.a.kind === 'check') return body;
        return `<g class="na"${p.work ? ` data-seg="${p.a.seg - 1}" data-proc="${p.a.proc}"` : ''} data-kind="${p.a.kind}"${p.a.crit ? ' data-crit="1"' : ''}><title>${esc(tip(p.a))}</title><path d="${d}" fill="none" stroke="transparent" stroke-width="${p.work ? 16 : 8}"/>${body}</g>`;
      }
      if (p.k === 'dot') return `<circle class="fd" data-row="${p.row}" cx="${f(p.x)}" cy="${f(p.y)}" r="${p.ring ? f(p.ring) : 5.5}" ${p.ring ? `fill="transparent" stroke="${p.hit ? RED : FRONT}" stroke-width="3"` : `fill="${p.hit ? RED : FRONT}" stroke="#fff" stroke-width="1.8"`}>${tip ? '<title>左右拖动，标出实际做到哪里</title>' : ''}</circle>`;
      if (p.k === 'chip') return `<rect x="${f(p.x)}" y="${f(p.y)}" width="8" height="8" rx="2" fill="${p.color}"/>`;
      if (p.k === 'text') return `<text x="${f(p.x)}" y="${f(p.y)}" font-size="${p.size}"${p.bold ? ' font-weight="600"' : ''} text-anchor="middle" fill="${p.color}" stroke="#fff" stroke-width="3" stroke-linejoin="round" paint-order="stroke">${esc(p.t)}</text>`;
      return `<g class="nn"><circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(p.r)}" fill="#fff" stroke="${p.crit ? RED : BLUE}" stroke-width="1.6"/><text x="${f(p.x)}" y="${f(p.y + p.r * 0.38)}" font-size="${f(p.r * (p.no > 99 ? 0.92 : 1.12))}" font-weight="600" text-anchor="middle" fill="${p.crit ? RED : '#12302E'}">${p.no}</text></g>`;
    }).join('');
  }
  return { build, critical, front, layout, svg, shortest, RED, BLUE, GREY, FRONT };
});
