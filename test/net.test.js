const test = require('node:test'); const assert = require('node:assert'); const F = require('../src/flow'); const N = require('../src/net');
const mk = (rows, o = {}) => ({ start: 0, segs: rows[0].length, names: rows[0].map((_, j) => j + 1 + '段'), mode: o.mode || 'single', procs: rows.map((t, i) => ({ id: 'p' + i, name: 'P' + i, t, gap: (o.gaps || [])[i] || 0 })) });
const net = (f) => { const c = F.compute(f); return [N.build(f, c), c]; };
test('手算例：3、1、3 天各三段，总工期 17 天，班组连续', () => {
  const [n] = net(mk([[3, 3, 3], [1, 1, 1], [3, 3, 3]])); assert.equal(n.total, 17);
  assert.deepEqual(n.arrows.filter((x) => x.kind === 'step').map((x) => x.text), ['K=7', 'K=1']);
  const w = (p, s) => n.arrows.find((x) => x.kind === 'work' && x.proc === p && x.seg === s);
  assert.deepEqual([w(0, 1).tf, w(0, 3).tf, w(1, 1).tf, w(2, 3).tf], [4, 4, 0, 0]); // 关键线路：K=7 → P1 第一段 → P2 三段
});
// 从图上推出来的先后关系，必须和流水施工的关系完全一样，不多不少
const before = (n) => { // 每个工作经虚箭线、间歇直接连到哪些工作
  const res = new Set(), outs = n.nodes.map((q) => n.arrows.filter((x) => x.a === q.id));
  for (const x of n.arrows) if (x.kind === 'work' && x.part !== 1) { const go = (id) => { for (const y of outs[id]) if (y.kind === 'work') res.add([x.proc, x.seg, y.proc, y.seg].join()); else if (y.kind !== 'step') go(y.b); }; go(x.b); }
  return res;
};
test('随机核对：关系不多不少，时间和流水施工一致，编号、起点终点、走线合规', () => {
  let seed = 11; const rnd = (k) => (seed = (seed * 1103515245 + 12345) % 2147483648) % k;
  for (let c = 0; c < 4000; c++) {
    const m = 1 + rnd(6), k = 1 + rnd(5), multi = c % 4 === 0, zero = c % 5 === 1, neg = c % 3 === 0;
    const f = mk(Array.from({ length: k }, () => { const u = 1 + rnd(8), t = Array.from({ length: m }, () => (multi ? u : zero ? rnd(4) : 1 + rnd(8))); if (!t.some(Boolean)) t[0] = 2; return t; }), { gaps: Array.from({ length: k }, () => rnd(4) - (neg ? 2 : 0)), mode: multi ? 'multi' : 'single' });
    const [n, r] = net(f), msg = JSON.stringify(f);
    assert.equal(n.total, r.total, msg);
    for (const q of n.nodes) assert.equal(q.et, q.t, '最早时间就是画的位置 ' + msg);
    for (const x of n.arrows) { assert.ok(x.ff >= 0 && x.tf >= x.ff, msg); assert.ok(n.nodes[x.a].no < n.nodes[x.b].no, msg); }
    assert.equal(new Set(n.arrows.map((x) => x.a + '-' + x.b)).size, n.arrows.length, '两节点间只有一根箭线 ' + msg);
    assert.equal(n.nodes.filter((q) => !n.arrows.some((x) => x.b === q.id)).length, 1, msg); assert.equal(n.nodes.filter((q) => !n.arrows.some((x) => x.a === q.id)).length, 1, msg);
    // 每个工作都在，天数对得上；关键线路从头通到尾
    const days = {}; for (const x of n.arrows) if (x.kind === 'work') days[x.proc + '_' + x.seg] = (days[x.proc + '_' + x.seg] || 0) + x.dur;
    f.procs.forEach((p, i) => p.t.forEach((t, j) => assert.equal(days[i + '_' + (j + 1)] || 0, t, msg)));
    let at = n.nodes.find((q) => q.no === 1).id, len = 0; while (at !== n.end) { const x = n.arrows.find((y) => y.a === at && y.crit); assert.ok(x, msg); len += x.dur; at = x.b; } assert.equal(len, r.total);
    if (!neg) {
      const want = new Set(); for (const row of r.rows) row.bars.forEach((b, i) => { if (i) want.add([row.proc, row.bars[i - 1].seg, row.proc, b.seg].join()); for (let p = row.proc - 1; p >= 0; p--) if (f.procs[p].t[b.seg - 1]) { want.add([p, b.seg, row.proc, b.seg].join()); break; } });
      assert.deepEqual([...before(n)].sort(), [...want].sort(), msg);
    }
    const g = N.layout(n, (t) => t * 30, f.names.map(() => '#123456')); assert.ok(!/NaN|undefined/.test(N.svg(g, () => 'x')), msg);
    for (const a of g) if (a.k === 'node') for (const b of g) if (b.k === 'node' && a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.r * 2, '节点不重叠 ' + msg);
  }
});
