const test = require('node:test'); const assert = require('node:assert'); const F = require('../src/flow'); const E = require('../src/engine');
const mk = (rows, o = {}) => ({ start: 0, segs: rows[0].length, mode: 'single', ...o, procs: rows.map((t, i) => ({ id: 'p' + i, name: 'P' + i, t, gap: (o.gaps || [])[i] || 0 })) });
test('全等节拍：T=(m+n-1)K', () => { const r = F.compute(mk([[3, 3, 3, 3], [3, 3, 3, 3], [3, 3, 3, 3]])); assert.equal(r.total, (4 + 3 - 1) * 3); assert.match(r.type, /全等/); });
test('成倍节拍教材例：6、4、2 天，6 段 → K=2，6 个队，22 天', () => {
  const r = F.compute(mk([6, 4, 2].map((t) => Array(6).fill(t)), { mode: 'multi' }));
  assert.equal(r.k0, 2); assert.deepEqual(r.teams, [3, 2, 1]); assert.equal(r.total, 22); assert.equal(r.rows.length, 6); assert.match(r.terms, /22 天/);
});
test('无节奏手算例：大差法', () => { // 累加 2,5,7,8 与 3,5,9,11 错位相减：2,2,2,-1,-11 → 2；3,5,9,11 与 3,7,9,12：3,2,2,2 → 3
  const r = F.compute(mk([[2, 3, 2, 1], [3, 2, 4, 2], [3, 4, 2, 3]])); assert.deepEqual(r.K, [2, 3, null]); assert.equal(r.total, 2 + 3 + 12); assert.match(r.type, /无节奏/);
});
test('间歇和搭接计入工期', () => {
  assert.equal(F.compute(mk([[3, 3, 3], [3, 3, 3]], { gaps: [2] })).total, 14); assert.equal(F.compute(mk([[3, 3, 3], [3, 3, 3]], { gaps: [-1] })).total, 11);
  assert.equal(F.compute(mk([[4, 4, 4], [2, 2, 2]], { gaps: [1], mode: 'multi' })).total, (3 + 3 - 1) * 2 + 1);
});
test('随机核对：各段不抢工作面，队伍连续，步距已最小', () => {
  let seed = 7; const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let c = 0; c < 3000; c++) {
    const m = 1 + rnd(6), n = 1 + rnd(5), multi = c % 3 === 0, gaps = Array.from({ length: n }, () => rnd(3));
    const f = mk(Array.from({ length: n }, () => { const u = 1 + rnd(8); return Array.from({ length: m }, () => (multi ? u : 1 + rnd(8))); }), { gaps, mode: multi ? 'multi' : 'single' });
    const r = F.compute(f), at = Array.from({ length: n }, () => []);
    for (const row of r.rows) { row.bars.forEach((b, i) => { at[row.proc][b.seg - 1] = b; if (i) assert.equal(b.s, row.bars[i - 1].e + 1); }); }
    for (let i = 1; i < n; i++) { let slack = Infinity; for (let j = 0; j < m; j++) slack = Math.min(slack, at[i][j].s - at[i - 1][j].e - 1 - gaps[i - 1]); assert.equal(slack, 0, JSON.stringify(f)); }
    assert.ok(r.terms, '公式与图一致 ' + JSON.stringify(f));
  }
});
test('施工段名称', () => {
  assert.equal(F.nextName(['A楼', 'B楼']), 'C楼'); assert.equal(F.nextName(['1#楼']), '2#楼'); assert.equal(F.nextName(['1段', '2段']), '3段'); assert.equal(F.nextName(['主楼']), '2段');
  const f = { ...mk([[3, 3, 3]]), names: ['A楼', 'B楼', 'C楼'] }; F.setSegs(f, 5); assert.deepEqual(f.names, ['A楼', 'B楼', 'C楼', 'D楼', 'E楼']); F.setSegs(f, 2); assert.deepEqual(f.names, ['A楼', 'B楼']);
  assert.deepEqual(E.normalize({ kind: 'flow', name: 'x', tasks: [], flow: { segs: 2, procs: [] } }).flow.names, ['1段', '2段']);
});
test('从项目名认楼号', () => {
  const B = (s) => (F.buildings(s) || []).join(' ');
  assert.equal(B('万科1号2号4号楼'), '1号楼 2号楼 4号楼'); assert.equal(B('万科一号楼、二号楼、三号楼'), '一号楼 二号楼 三号楼'); assert.equal(B('万科1号楼5号楼6号楼'), '1号楼 5号楼 6号楼');
  assert.equal(B('1、2、4号楼'), '1号楼 2号楼 4号楼'); assert.equal(B('绿地1#-4#楼'), '1#楼 2#楼 3#楼 4#楼'); assert.equal(B('A、B、C座'), 'A座 B座 C座'); assert.equal(B('A3地块九号楼至十二号楼'), '九号楼 十号楼 十一号楼 十二号楼');
  assert.equal(B('2026年二期11号12号楼主体'), '11号楼 12号楼'); assert.equal(B('一二三号楼'), '一号楼 二号楼 三号楼'); assert.equal(B('一号楼基础'), ''); assert.equal(B('某某项目'), ''); assert.equal(B('2026-2027年计划'), ''); assert.equal(B('三一重工厂房'), '');
  const old = (t, names) => E.normalize({ kind: 'flow', name: '万科1号2号4号楼', tasks: [], flow: { segs: 4, names, procs: [{ name: '绑钢筋', t }] } }).flow;
  assert.deepEqual(old([null, null, null, null]).names, ['1号楼', '2号楼', '4号楼']); assert.equal(old([1, 2, 3, 4]).segs, 4); assert.deepEqual(old([null, null, null, null], ['甲', '乙', '丙', '丁']).names, ['甲', '乙', '丙', '丁']);
});
test('改过的颜色：只影响那一段，能保存读回，坏颜色丢弃', () => {
  const p = { name: 'x', kind: 'flow', tasks: [], flow: { ...mk([[1, 2, 3]]), start: 20000, names: ['a', 'b', 'c'], colors: [null, '#123456', null] } }, q = E.normalize(JSON.parse(JSON.stringify(E.serialize(p)))).flow;
  assert.deepEqual([0, 1, 2].map((j) => F.colorOf(q, j)), [F.color(0), '#123456', F.color(2)]); F.setSegs(q, 4); assert.equal(q.colors.length, 4);
  const g = (color) => E.normalize({ name: 'x', tasks: [{ id: 'a', name: 'a', color }] }).tasks[0].color; assert.equal(g('#ABCDEF'), '#ABCDEF'); assert.equal(g('red"><script>'), undefined);
});
test('改段数、保存读回', () => {
  const f = mk([[3, 3], [2, 4]]); F.setSegs(f, 4); assert.deepEqual(f.procs.map((p) => p.t), [[3, 3, 3, 3], [2, 4, null, null]]); assert.equal(F.compute(f).done, false);
  const p = { name: 'x', kind: 'flow', tasks: [], flow: { ...mk([[1, 2]], { mode: 'multi' }), start: E.parseDate('2026-3-1') } };
  const q = E.normalize(JSON.parse(JSON.stringify(E.serialize(p)))); assert.equal(q.kind, 'flow'); assert.deepEqual(q.flow.procs[0].t, [1, 2]); assert.equal(E.toISO(q.flow.start), '2026-03-01'); assert.equal(q.flow.mode, 'multi');
  assert.equal(E.normalize({ name: 'old', tasks: [] }).kind, 'gantt');
});
test('单独改一段的颜色：优先于整栋楼，能保存读回，跟着段数走', () => {
  const p = { name: 'x', kind: 'flow', tasks: [], flow: { ...mk([[1, 2, 3], [1, 2, 3]]), start: 20000, names: ['a', 'b', 'c'], colors: [null, '#123456', null] } }; p.flow.procs[1].colors = [null, '#ABCDEF', 'bad'];
  const q = E.normalize(JSON.parse(JSON.stringify(E.serialize(p)))).flow; assert.deepEqual([F.colorOf(q, 1), F.colorOf(q, 1, 0), F.colorOf(q, 1, 1), F.colorOf(q, 2, 1)], ['#123456', '#123456', '#ABCDEF', F.color(2)]); F.setSegs(q, 2); assert.equal(q.procs[1].colors.length, 2); F.setSegs(q, 1); assert.equal(F.colorOf(q, 0, 1), F.color(0));
});
