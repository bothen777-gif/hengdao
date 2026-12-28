/* 双代号时标网络图：由流水施工的计算结果生成节点、箭线、时差，再排成图形。纯函数，界面、PDF、Excel、测试共用。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Net = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const RED = '#D21F1F', BLUE = '#28456B', GREY = '#5F7480';

  // calc 是 Flow.compute 的结果。时间单位是天，从 0 开始；箭线 kind：work 工作、step 流水步距、gap 技术间歇、dummy 虚工作
  function build(flow, calc) {
    if (!calc.done) return null;
    const rows = calc.rows, nodes = [], arrows = [], at = new Map(); // at：过程+段 → [行, 第几个]
    rows.forEach((r, i) => r.bars.forEach((b, k) => at.set(r.proc + '_' + b.seg, [i, k])));
    // 同一施工段里，上一过程做完才能做下一过程
    const links = [], out = new Map(), inn = new Set();
    rows.forEach((r, i) => r.bars.forEach((b, k) => {
      for (let p = r.proc - 1, g = 0; p >= 0; p--) {
        g += flow.procs[p].gap || 0;
        const src = at.get(p + '_' + b.seg); if (!src) continue; // 这一段没有这个过程，再往前找
        const q = rows[src[0]].bars[src[1]], cut = q.e + 1 + Math.min(0, g); // 搭接：从工作中间分出来
        if (cut < q.s || cut + Math.max(0, g) > b.s) return; // 搭接比整个工作还长，约束由步距表达
        const l = { src, dst: [i, k], gap: Math.max(0, g), cut: g < 0 ? cut : null };
        links.push(l); out.set(src.join('_'), l); inn.add(i + '_' + k); return;
      }
    }));
    const node = (t, row, low) => { nodes.push({ id: nodes.length, t, row, low: !!low }); return nodes.length - 1; };
    const arrow = (a, b, kind, dur, o) => {
      if (dur === 0) { const same = arrows.find((x) => x.a === a && x.b === b); if (same) return same; } // 两个节点之间只留一根
      const x = { a, b, kind, dur, ...o }; arrows.push(x); return x;
    };
    const S = rows.map(() => []), O = rows.map(() => []); // 每个工作的开始节点、引出后续工作的节点
    rows.forEach((r, i) => {
      let s = node(r.bars[0].s, i);
      r.bars.forEach((b, k) => {
        const l = out.get(i + '_' + k), end = b.e + 1, split = l && l.cut != null && l.cut > b.s ? l.cut : null, own = l && l.cut == null;
        const apart = own && inn.has(i + '_' + (k + 1)); // 又有引出又有引入：拆成两个节点，免得带出不存在的先后关系
        const lab = { proc: r.proc, seg: b.seg, row: i, total: b.e - b.s + 1 };
        S[i][k] = s; O[i][k] = s;
        if (split != null) { const m = node(split, i); arrow(s, m, 'work', split - b.s, { ...lab, part: 1 }); O[i][k] = m; const e = node(end, i); arrow(m, e, 'work', end - split, { ...lab, part: 2 }); s = e; }
        else {
          const e = node(end, i, apart); arrow(s, e, 'work', end - b.s, lab); if (own) O[i][k] = e;
          if (apart) { s = node(end, i); arrow(e, s, 'dummy', 0, { up: true }); } else s = e;
        }
      });
    });
    // 每一行（专业队）的开工由流水步距控制，保证班组连续
    const order = rows.map((_, i) => i).sort((a, b) => rows[a].s - rows[b].s || a - b);
    order.forEach((i, n) => {
      if (!n) return;
      const j = i && rows[i - 1].s <= rows[i].s ? i - 1 : order[n - 1], d = rows[i].s - rows[j].s, r = rows[i];
      arrow(S[j][0], S[i][0], d ? 'step' : 'dummy', d, d ? { text: j === i - 1 && r.k != null && r.k + r.gap === d ? `K=${r.k}` + (r.gap ? (r.gap > 0 ? ' 间歇' : ' 搭接') + Math.abs(r.gap) : '') : `${d}天`, short: String(d) } : { start: true });
    });
    for (const l of links) arrow(O[l.src[0]][l.src[1]], S[l.dst[0]][l.dst[1]], l.gap ? 'gap' : 'dummy', l.gap, { link: true, text: `间歇${l.gap}天`, short: String(l.gap) });
    const T = Math.max(...nodes.map((n) => n.t)), has = new Set(arrows.map((x) => x.a)), end = nodes.filter((n) => n.t === T && !has.has(n.id)).pop();
    for (const n of nodes) if (n !== end && !has.has(n.id)) arrow(n.id, end.id, 'dummy', 0, { fin: true });

    // 节点编号：箭尾小于箭头，先按时间、再按上下
    const outs = nodes.map(() => []), ins = nodes.map(() => []); arrows.forEach((x) => { outs[x.a].push(x); ins[x.b].push(x); });
    const left = ins.map((v) => v.length), ready = nodes.filter((n) => !left[n.id]), topo = [];
    while (ready.length) {
      let m = 0; for (let i = 1; i < ready.length; i++) { const a = ready[i], b = ready[m]; if ((a.t - b.t || a.row - b.row || b.low - a.low) < 0) m = i; }
      const n = ready.splice(m, 1)[0]; topo.push(n); n.no = topo.length;
      for (const x of outs[n.id]) if (!--left[x.b]) ready.push(nodes[x.b]);
    }
    if (topo.length !== nodes.length) throw new Error('网络图出现循环');
    // 时间参数：节点最早、最迟时间，总时差和自由时差
    for (const n of topo) n.et = Math.max(0, ...ins[n.id].map((x) => nodes[x.a].et + x.dur));
    for (const n of [...topo].reverse()) n.lt = outs[n.id].length ? Math.min(...outs[n.id].map((x) => nodes[x.b].lt - x.dur)) : end.et;
    for (const x of arrows) { x.ff = nodes[x.b].et - nodes[x.a].et - x.dur; x.tf = nodes[x.b].lt - nodes[x.a].et - x.dur; x.crit = x.tf === 0; }
    for (const n of nodes) n.crit = n.et === n.lt;

    // 行间的走线：每根占一条道，先出发的靠下，尽量不交叉
    const lanes = rows.map(() => ({ n: 0, gap: 14 }));
    rows.forEach((r, i) => {
      if (i && rows[i - 1].proc === r.proc) return; // 同一过程的几个队共用第一行上面的走线区
      const mine = arrows.filter((x) => x.link && rows[nodes[x.b].row].proc === r.proc && nodes[x.b].t > nodes[x.a].t).sort((p, q) => nodes[p.a].t - nodes[q.a].t || nodes[p.b].t - nodes[q.b].t);
      mine.forEach((x, k) => {
        const busy = mine.slice(0, k).filter((y) => nodes[y.b].t >= nodes[x.a].t).map((y) => y.lane);
        let l = Math.max(0, ...busy) + 1; if (l > 6) { l = 1; while (busy.includes(l)) l++; }
        x.lane = l; x.chan = i; lanes[i].n = Math.max(lanes[i].n, l); if (x.dur) { lanes[i].gap = 22; lanes[i].dur = true; }
      });
      if (lanes[i].n > 8) lanes[i].gap = Math.max(lanes[i].dur ? 14 : 7, 112 / lanes[i].n);
    });
    let y = 0;
    const box = rows.map((r, i) => {
      const chan = lanes[i].n * lanes[i].gap, up = chan + (chan ? 34 : 32), low = nodes.some((n) => n.row === i && n.low), h = Math.ceil(up + (low ? 42 : 0) + 26);
      const b = { y, h, chan: y + chan, gap: lanes[i].gap, up: y + up, low: y + up + 42 }; y += h; return b;
    });
    return { nodes, arrows, rows: rows.map((r) => ({ name: r.name })), box, height: y, total: end.et, names: flow.procs.map((p) => p.name), segs: flow.names, end: end.id };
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
  /* 排版：X(天) → 像素。返回图元：line 折线、node 节点、text 文字、chip 楼的颜色块 */
  function layout(net, X, colors, fs = 1) { // fs：字号倍数
    const { nodes, arrows, box } = net, out = [], R = Math.max(5, Math.min(10.5, shortest(net, X) * 0.31)), texts = [];
    const px = (n) => X(n.t), py = (n) => (n.low ? box[n.row].low : box[n.row].up);
    const line = (x, pts, o = {}) => out.push({ k: 'line', a: x, pts, color: x.crit ? RED : x.kind === 'step' ? GREY : BLUE, w: x.crit ? 2.2 : x.kind === 'step' ? 1.2 : 1.5, dash: x.kind === 'dummy', ...o });
    const put = (list, cx, y, room, size, color, bold) => { size *= fs; const t = list.find((s) => s && width(s) * size <= room); if (t) texts.push({ k: 'text', t, x: cx, y, size, color, bold }); return t ? width(t) * size : 0; };
    // 跨行的竖线：天数正好压在线上时往旁边挪一点
    const posts = arrows.filter((x) => x.link).map((x) => { const p = nodes[x.a], q = nodes[x.b]; return { x: px(p), a: py(p), b: x.lane ? box[x.chan].chan : py(q) }; });
    const clear = (c, y, room) => { const hit = (v) => posts.some((q) => q.a < y - 12 && q.b > y && Math.abs(q.x - v) < 16); return [0, -20, 20, -34, 34].map((d) => c + d).find((v) => !hit(v) && Math.abs(v - c) + 13 < room / 2) ?? c; };
    for (const x of arrows) {
      const p = nodes[x.a], q = nodes[x.b], x1 = px(p), y1 = py(p), x2 = px(q), y2 = py(q), ink = x.crit ? RED : '#12302E';
      if (x.kind === 'work') {
        const a = p.low === q.low ? x1 + R : Math.min(x1 + R + 9, x1 + (x2 - x1) * 0.6), room = x2 - R - a, c = (a + x2 - R) / 2;
        line(x, p.low === q.low ? [[a, y2], [x2 - R, y2]] : [[x1 + R * 0.75, y1 + R * 0.7], [a, y2], [x2 - R, y2]], { arrow: true, work: true });
        const seg = net.segs[x.seg - 1], tiny = seg.replace(/[#号]?[楼段栋区座幢]$/, ''), part = x.part ? (x.part === 1 ? '前' : '后') : '';
        const w = put([net.names[x.proc] + seg + part, seg + part, tiny + part, tiny], c + 4.5, y2 - 7, room - 5, 12, '#12302E', true);
        if (w && w + 11 < room + 6) out.push({ k: 'chip', x: c - w / 2 - 6, y: y2 - 15.5, color: colors[x.seg - 1] });
        put([x.dur + '天', String(x.dur)], clear(c, y2 + 15, room), y2 + 15, Math.max(room, 8), 11.5, ink);
      } else if (x.kind === 'step' || x.start) {
        const s = y2 > y1 ? 1 : -1;
        if (x1 === x2) line(x, [[x1, y1 + R * s], [x2, y2 - R * s]], { arrow: true });
        else { line(x, [[x1, y1 + R * s], [x1, y2], [x2 - R, y2]], { arrow: true }); put([x.text, x.short], (x1 + x2 - R) / 2, y2 - 6, x2 - R - x1 - 4, 11.5, x.crit ? RED : '#4A5F6A'); }
      } else if (x.up) line(x, [[x1, y1 - R], [x2, y2 + R]], { arrow: true });
      else if (x.fin) { // 收到终点节点
        const s = y2 > y1 ? 1 : -1;
        if (x2 > x1) { line(x, wave(x1 + R, x2, y1), { dash: false }); line(x, [[x2, y1], [x2, y2 - R * s]], { arrow: true }); } else line(x, [[x1, y1 + R * s], [x2, y2 - R * s]], { arrow: true });
      } else if (x1 === x2) line(x, [[x1, y1 + R], [x2, y2 - R]], { arrow: true });
      else {
        const b = box[x.chan], y = b.chan - (x.lane - 1) * b.gap, xm = X(p.t + x.dur);
        line(x, x.dur ? [[x1, y1 + R], [x1, y], [xm, y]] : [[x1, y1 + R], [x1, y]]);
        if (xm < x2) line(x, wave(xm, x2, y), { dash: false });
        line(x, [[x2, y], [x2, y2 - R]], { arrow: true, dash: true });
        if (x.dur) put([x.text, x.short], (x1 + xm) / 2, y - 5, xm - x1 - 2, 11, ink);
      }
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
        if (!tip) return body;
        return `<g class="na"${p.work ? ` data-seg="${p.a.seg - 1}"` : ''} data-kind="${p.a.kind}"${p.a.crit ? ' data-crit="1"' : ''}><title>${esc(tip(p.a))}</title><path d="${d}" fill="none" stroke="transparent" stroke-width="${p.work ? 16 : 8}"/>${body}</g>`;
      }
      if (p.k === 'chip') return `<rect x="${f(p.x)}" y="${f(p.y)}" width="8" height="8" rx="2" fill="${p.color}"/>`;
      if (p.k === 'text') return `<text x="${f(p.x)}" y="${f(p.y)}" font-size="${p.size}"${p.bold ? ' font-weight="600"' : ''} text-anchor="middle" fill="${p.color}" stroke="#fff" stroke-width="3" stroke-linejoin="round" paint-order="stroke">${esc(p.t)}</text>`;
      return `<g class="nn"><circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(p.r)}" fill="#fff" stroke="${p.crit ? RED : BLUE}" stroke-width="1.6"/><text x="${f(p.x)}" y="${f(p.y + p.r * 0.38)}" font-size="${f(p.r * (p.no > 99 ? 0.92 : 1.12))}" font-weight="600" text-anchor="middle" fill="${p.crit ? RED : '#12302E'}">${p.no}</text></g>`;
    }).join('');
  }
  return { build, layout, svg, shortest, RED, BLUE, GREY };
});
