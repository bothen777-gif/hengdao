const test = require('node:test'); const assert = require('node:assert');
const E = require('../src/engine');
const D = (s) => E.parseDate(s);
const T = (id, o = {}) => ({ id, name: id, start: null, end: null, duration: null, preds: [], ...o });
const run = (ts, id) => { const r = E.schedule(ts).get(id); return [E.toISO(r.s), E.toISO(r.e), r.d]; };
const link = (type, lag = 0, id = 'a') => ({ id, type, lag });

test('日期写法', () => {
  for (const s of ['2023-6-1', '2023/06/01', '2023.6.1', '20230601', '2023年6月1日']) assert.equal(E.toISO(D(s)), '2023-06-01');
  assert.equal(E.toISO(E.parseDate('6/1', 2023)), '2023-06-01');
  assert.equal(D('2023-2-30'), null); assert.equal(D('abc'), null);
});
test('结束日期与工期互算，开始当天算一天', () => {
  const t = T('a', { start: D('2023-06-01') });
  const r = () => E.schedule([t]).get('a');
  assert.equal(E.setField(t, 'end', D('2023-06-03'), r()), null); assert.equal(t.duration, 3);
  E.setField(t, 'duration', 5, r()); assert.deepEqual(run([t], 'a'), ['2023-06-01', '2023-06-05', 5]);
  E.setField(t, 'start', D('2023-06-10'), r()); assert.deepEqual(run([t], 'a'), ['2023-06-10', '2023-06-14', 5]);
  assert.ok(E.setField(t, 'end', D('2023-06-09'), r())); assert.equal(t.duration, 5);
});
test('先填结束日期也行', () => {
  let t = T('a'); const r = () => E.schedule([t]).get('a');
  E.setField(t, 'end', D('2023-06-10'), r()); E.setField(t, 'duration', 3, r());
  assert.deepEqual(run([t], 'a'), ['2023-06-08', '2023-06-10', 3]);
  t = T('a'); E.setField(t, 'end', D('2023-06-10'), r()); E.setField(t, 'start', D('2023-06-01'), r());
  assert.deepEqual(run([t], 'a'), ['2023-06-01', '2023-06-10', 10]);
});
const a = T('a', { start: D('2023-06-01'), duration: 5 }); // 1~5 日
test('FS / SS / FF 与间隔', () => {
  const b = (...p) => [a, T('b', { duration: 3, preds: p })];
  assert.deepEqual(run(b(link('FS')), 'b'), ['2023-06-06', '2023-06-08', 3]);
  assert.deepEqual(run(b(link('FS', 2)), 'b'), ['2023-06-08', '2023-06-10', 3]);
  assert.deepEqual(run(b(link('FS', -2)), 'b'), ['2023-06-04', '2023-06-06', 3]);
  assert.deepEqual(run(b(link('SS')), 'b'), ['2023-06-01', '2023-06-03', 3]);
  assert.deepEqual(run(b(link('SS', 1)), 'b'), ['2023-06-02', '2023-06-04', 3]);
  assert.deepEqual(run(b(link('FF')), 'b'), ['2023-06-03', '2023-06-05', 3]);
  assert.deepEqual(run(b(link('FF', 2)), 'b'), ['2023-06-05', '2023-06-07', 3]);
});
test('多个前置取最晚；前置在后面的行也能算；连锁更新', () => {
  const c = T('c', { start: D('2023-06-04'), duration: 6 });
  const ts = [T('d', { duration: 1, preds: [link('FS', 0, 'b')] }), a, T('b', { duration: 2, preds: [link('FS'), link('FS', 0, 'c')] }), c];
  assert.deepEqual(run(ts, 'b'), ['2023-06-10', '2023-06-11', 2]);
  assert.deepEqual(run(ts, 'd'), ['2023-06-12', '2023-06-12', 1]);
});
test('前置缺日期则等待；循环不死机；循环候选被识别', () => {
  assert.equal(E.schedule([T('a'), T('b', { duration: 1, preds: [link('FS')] })]).get('b').waiting, 'pred');
  const loop = [T('a', { duration: 1, preds: [link('FS', 0, 'b')] }), T('b', { duration: 1, preds: [link('FS')] })];
  assert.equal(E.schedule(loop).get('a').s, null);
  const chain = [a, T('b', { preds: [link('FS')] }), T('c', { preds: [link('SS', 0, 'b')] })];
  assert.deepEqual([...E.dependents(chain, 'a')], ['b', 'c']);
});
test('分格：20 天以内按天；以上头尾各三天按天，中间 5 天、10 天一格，零头放尾巴', () => {
  const s = D('2027-01-01'), one = (d) => { const c = E.timeline([{ s, e: s + d - 1 }], s, s + d - 1), out = []; assert.equal(c.reduce((n, x) => n + x.n, 0), d); for (const x of c) { const l = out[out.length - 1]; if (l && l[1] === x.n) l[0]++; else out.push([1, x.n]); } return out.map((x) => x.join('×')).join(' '); };
  assert.equal(one(9), '9×1'); assert.equal(one(20), '20×1'); assert.equal(one(21), '3×1 3×5 3×1'); assert.equal(one(22), '3×1 3×5 4×1'); assert.equal(one(36), '3×1 6×5 3×1');
  assert.equal(one(50), '3×1 8×5 7×1'); assert.equal(one(100), '3×1 18×5 7×1'); assert.equal(one(106), '3×1 10×10 3×1'); assert.equal(one(124), '3×1 11×10 1×5 1×3 3×1'); assert.equal(one(200), '3×1 19×10 1×3 4×1'); assert.equal(one(201), '3×1 9×20 3×5 3×1'); assert.equal(one(260), '3×1 12×20 2×5 1×3 4×1');
  const two = E.timeline([{ s, e: s + 249 }, { s: s + 23, e: s + 72 }], s, s + 249); // 搭接：250 天和 50 天的，重叠处按 50 天那道的 5 天一格
  assert.deepEqual(two.map((x) => x.n), [1, 1, 1, 20, 1, 1, 1, ...Array(8).fill(5), ...Array(7).fill(1), ...Array(8).fill(20), 5, 5, 3, ...Array(4).fill(1)]);
  const c = E.timeline([{ s, e: s + 119 }, { s: s + 23, e: s + 32 }], s, s + 119); // 长工序中间插了一道 10 天的
  assert.deepEqual(c.map((x) => x.n), [1, 1, 1, 10, 10, ...Array(10).fill(1), ...Array(8).fill(10), 3, ...Array(4).fill(1)]);
});
test('照用户的例子：横道两端落在格子边上', () => {
  const b = (s, e) => ({ s: D(s), e: D(e) }), sp = [b('2026-12-27', '2026-12-29'), b('2026-12-30', '2027-01-03'), b('2027-01-02', '2027-04-11'), b('2027-04-12', '2027-04-17')];
  const c = E.timeline(sp, sp[0].s, sp[3].e), big = c.filter((x) => x.n === 5);
  assert.equal(big.length, 18); assert.equal(c.length, 6 + 3 + 18 + 7 + 6); assert.equal(E.toISO(big[0].d), '2027-01-05'); assert.equal(c.reduce((n, x) => n + x.n, 0), 112);
  for (const x of sp) { assert.ok(Number.isInteger(E.colPos(c, x.s))); assert.ok(Number.isInteger(E.colPos(c, x.e + 1))); }
  assert.equal(E.colPos(c, sp[0].s - 2), -2); assert.equal(E.colPos(c, sp[3].e + 3), 40 + 2);
});
test('删除前置后保留算出的日期', () => {
  const ts = E.removeTask([a, T('b', { duration: 2, preds: [link('FS')] })], 'a');
  assert.deepEqual(run(ts, 'b'), ['2023-06-06', '2023-06-07', 2]);
});
test('保存再读回一致；坏文件报错', () => {
  const p = { name: 'x', kind: 'gantt', tasks: [a, T('b', { duration: 2, preds: [link('FF', 3)] })] };
  assert.deepEqual(E.normalize(JSON.parse(JSON.stringify(E.serialize(p)))), p);
  assert.throws(() => E.normalize({})); assert.throws(() => E.normalize(null));
});
