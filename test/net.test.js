const test = require('node:test'); const assert = require('node:assert'); const F = require('../src/flow'); const N = require('../src/net');
const mk = (rows, o = {}) => ({ start: 0, segs: rows[0].length, names: rows[0].map((_, j) => j + 1 + '段'), mode: o.mode || 'single', procs: rows.map((t, i) => ({ id: 'p' + i, name: 'P' + i, t, gap: (o.gaps || [])[i] || 0 })) });
const net = (f, mode, params) => { const c = F.compute(f); return [N.build(f, c, { mode, params }), c]; };
const work = (n, p, s) => n.rows.find((r) => r.proc === p && r.works.some((w) => w.seg === s)).works.find((w) => w.seg === s);
const path = (n) => N.critical(n).paths.map((p) => p.filter((x) => x.kind === 'work').map((x) => 'P' + x.proc + '-' + x.seg).join());
test('2023 年真题：四个过程、两栋楼，8 个节点、2 根虚箭线，画法和教材一样', () => {
  const [n] = net(mk([[3, 3], [3, 3], [6, 6], [3, 3]])); assert.equal(n.nodes.length, 8); assert.equal(n.arrows.filter((x) => x.kind === 'dummy').length, 2); assert.equal(n.arrows.filter((x) => x.kind === 'step').length, 0);
  assert.equal(n.total, 21); assert.deepEqual(path(n), ['P0-1,P1-1,P2-1,P2-2,P3-2']);
});
test('3、1、3 天各三段：教材画法 13 天，班组连续 17 天', () => {
  const [a] = net(mk([[3, 3, 3], [1, 1, 1], [3, 3, 3]])); assert.equal(a.total, 13); assert.deepEqual([work(a, 1, 1).tf, work(a, 1, 1).ff, work(a, 1, 2).es], [0, 0, 6]);
  const [b] = net(mk([[3, 3, 3], [1, 1, 1], [3, 3, 3]]), 'flow'); assert.equal(b.total, 17); assert.deepEqual(b.arrows.filter((x) => x.kind === 'step').map((x) => x.text), ['K=7', 'K=1']);
});
test('前锋线：晚的天数减总时差，才是对工期的影响', () => {
  const [n] = net(mk([[3, 3, 3], [1, 1, 1], [3, 3, 3]])), g = (c, l) => N.front(n, c, l);
  assert.equal(work(n, 0, 3).tf, 0); let r = g(8, [2, 0, 0]); assert.deepEqual([r.list[0].w.seg, r.list[0].pos, r.list[0].late, r.hit], [3, 6, 2, 2]);
  assert.equal(r.list[1].state, 'idle'); assert.equal(g(1, []).list[1].state, 'not'); assert.equal(g(12, [0, 0, 0]).list[0].state, 'done');
  r = g(4, [0, 0, -2]); assert.deepEqual([r.list[2].late, r.hit], [-2, 0]);
  const [m] = net(mk([[2, 2], [5, 5]])); assert.equal(work(m, 0, 2).tf, 3); r = N.front(m, 4, [1, 0]); assert.deepEqual([r.list[0].late, r.hit], [1, 0]);
});
// 从图上推出来的先后关系，必须和要求的完全一样，不多不少
const before = (n) => {
  const res = new Set(), outs = n.nodes.map((q) => n.arrows.filter((x) => x.a === q.id));
  for (const x of n.arrows) if (x.kind === 'work' && x.part !== 1) { const go = (id) => { for (const y of outs[id]) if (y.kind === 'work') res.add([x.proc, x.seg, y.proc, y.seg].join()); else if (y.kind !== 'step') go(y.b); }; go(x.b); }
  return res;
};
test('随机核对：两种画法的关系、时间、编号、起点终点、时差、关键线路都对', () => {
  let seed = 11; const rnd = (k) => (seed = (seed * 1103515245 + 12345) % 2147483648) % k;
  for (let c = 0; c < 5000; c++) {
    const m = 1 + rnd(6), k = 1 + rnd(5), multi = c % 4 === 0, zero = c % 5 === 1, neg = c % 3 === 0, mode = c % 2 ? 'early' : 'flow';
    const f = mk(Array.from({ length: k }, () => { const u = 1 + rnd(8), t = Array.from({ length: m }, () => (multi ? u : zero ? rnd(4) : 1 + rnd(8))); if (!t.some(Boolean)) t[0] = 2; return t; }), { gaps: Array.from({ length: k }, () => rnd(4) - (neg ? 2 : 0)), mode: multi ? 'multi' : 'single' });
    const [n, r] = net(f, mode, c % 7 === 0), msg = mode + JSON.stringify(f);
    if (n.mode === 'flow') { assert.equal(n.total, r.total, msg); r.rows.forEach((row, i) => row.bars.forEach((b, j) => assert.equal(n.rows[i].works[j].es, b.s, msg))); }
    else { // 另写一遍最早时间
      assert.ok(n.total <= r.total, msg); const end = {}, want = (p, j) => { let t = 0; for (let q = j - 1; q >= 0; q--) if (f.procs[p].t[q]) { t = end[p + '_' + q]; break; } for (let q = p - 1, g = 0; q >= 0; q--) { g += f.procs[q].gap; if (!f.procs[q].t[j]) continue; const e = end[q + '_' + j]; t = Math.max(t, g >= 0 ? e + g : e - Math.min(f.procs[q].t[j], -g)); break; } return t; };
      f.procs.forEach((p, i) => p.t.forEach((d, j) => { if (d) { const s = want(i, j); end[i + '_' + j] = s + d; assert.equal(work(n, i, j + 1).es, s, msg); } })); assert.equal(n.total, Math.max(...Object.values(end)), msg);
    }
    for (const x of n.arrows) { assert.ok(x.ff >= 0 && x.tf >= x.ff && x.wait >= 0, msg); assert.ok(n.nodes[x.a].no < n.nodes[x.b].no, msg); if (x.wait) assert.ok(!x.crit, '有波形线的不是关键 ' + msg); }
    assert.equal(new Set(n.arrows.map((x) => x.a + '-' + x.b)).size, n.arrows.length, '两节点间只有一根箭线 ' + msg);
    assert.equal(n.nodes.filter((q) => !n.arrows.some((x) => x.b === q.id)).length, 1, msg); assert.equal(n.nodes.filter((q) => !n.arrows.some((x) => x.a === q.id)).length, 1, msg);
    f.procs.forEach((p, i) => p.t.forEach((t, j) => { if (t) assert.equal(work(n, i, j + 1).dur, t); else assert.ok(!n.arrows.some((x) => x.kind === 'work' && x.proc === i && x.seg === j + 1)); }));
    for (const p of N.critical(n).paths) assert.equal(p.reduce((q, x) => q + x.dur, 0), n.total, msg);
    if (!neg) {
      const want = new Set(); for (const row of r.rows) row.bars.forEach((b, i) => { if (i) want.add([row.proc, row.bars[i - 1].seg, row.proc, b.seg].join()); for (let p = row.proc - 1; p >= 0; p--) if (f.procs[p].t[b.seg - 1]) { want.add([p, b.seg, row.proc, b.seg].join()); break; } });
      assert.deepEqual([...before(n)].sort(), [...want].sort(), msg);
    }
    const fr = N.front(n, rnd(n.total + 1), n.rows.map(() => rnd(7) - 3)); for (const x of fr.list) if (x.pos != null) assert.ok(x.pos >= x.w.es && x.pos <= x.w.ef, msg);
    const g = N.layout(n, (t) => t * 30, f.names.map(() => '#123456'), { front: c % 2 ? fr : null }); assert.ok(!/NaN|undefined/.test(N.svg(g, () => 'x')), msg);
    for (const a of g) if (a.k === 'node') for (const b of g) if (b.k === 'node' && a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.r * 2, '节点不重叠 ' + msg);
  }
});
