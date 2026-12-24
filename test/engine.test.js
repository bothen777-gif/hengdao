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
test('分格六档：头尾单天，中间并格，零头在后边并成一格', () => {
  const s = D('2027-01-01'), one = (d) => { const c = E.timeline([{ s, e: s + d - 1 }], s, s + d - 1), out = []; assert.equal(c.reduce((n, x) => n + x.n, 0), d); for (const x of c) { const l = out[out.length - 1]; if (l && l[1] === x.n) l[0]++; else out.push([1, x.n]); } return out.map((x) => x.join('×')).join(' '); };
  const want = { 1: '1×1', 5: '5×1', 6: '1×1 2×2 1×1', 7: '1×1 2×2 2×1', 10: '1×1 4×2 1×1', 11: '2×1 1×4 1×3 2×1', 20: '2×1 4×4 2×1', 21: '3×1 1×8 1×7 3×1', 50: '3×1 5×8 1×4 3×1', 51: '4×1 2×15 2×5 7×1', 80: '4×1 4×15 2×5 6×1', 100: '4×1 6×15 6×1', 101: '5×1 4×20 2×5 6×1', 150: '5×1 7×20 5×1', 170: '5×1 8×20 5×1', 178: '5×1 8×20 1×5 8×1', 260: '5×1 12×20 2×5 5×1' };
  for (const [d, w] of Object.entries(want)) assert.equal(one(+d), w, d + ' 天');
  const c = E.timeline([{ s, e: s + 249 }, { s: s + 40, e: s + 79 }], s, s + 249); // 搭接：250 天和 40 天的，重叠处按 40 天那道的 8 天一格
  assert.deepEqual(c.map((x) => x.n), [...Array(5).fill(1), 20, 5, 5, 5, 1, 1, 1, 8, 8, 8, 8, ...Array(5).fill(1), ...Array(8).fill(20), 5, ...Array(5).fill(1)]);
});
test('拖月份分格线：越窄一格天数越多；只动这个月；能保存读回', () => {
  assert.deepEqual([31, 16, 11, 8, 7, 6, 5, 4, 3, 2, 1, 0].map((w) => E.stepFor(31, w)), [1, 2, 3, 4, 5, 6, 7, 8, 11, 16, 31, 31]);
  const s = D('2027-01-01'), sp = [{ s, e: s + 119 }], base = E.timeline(sp, s - 1, s + 120), t = E.timeline(sp, s - 1, s + 120, { '2027-02': 3 }), feb = t.filter((c) => c.man);
  assert.deepEqual(feb.map((c) => c.n), [...Array(9).fill(3), 1]); assert.equal(E.toISO(feb[0].d), '2027-02-01'); assert.equal(t.reduce((n, c) => n + c.n, 0), 122); assert.equal(base.reduce((n, c) => n + c.n, 0), 122);
  for (let i = 1; i < t.length; i++) assert.equal(t[i].d, t[i - 1].d + t[i - 1].n);
  const jan = (l) => l.filter((c) => c.d + c.n <= D('2027-02-01')).map((c) => c.d + ':' + c.n).join(), apr = (l) => l.filter((c) => c.d >= D('2027-04-01')).map((c) => c.d + ':' + c.n).join(); assert.ok(jan(t).startsWith(jan(base))); assert.equal(apr(t), apr(base)); // 别的月份不动
  assert.equal(E.monthsOf(sp, s - 1, s + 120).map((m) => m.key).join(), '2027-01,2027-02,2027-03,2027-04');
  const q = E.normalize({ name: 'x', tasks: [], months: { '2027-02': 3, 'x': 2, '2027-13': 1, '2027-03': 99 } }); assert.deepEqual(q.months, { '2027-02': 3 }); assert.deepEqual(E.normalize(JSON.parse(JSON.stringify(E.serialize(q)))), q);
});
test('合并月份：并一块、改名、拆开、保存读回', () => {
  const s = D('2027-06-06'), sp = [{ s, e: s + 169 }], key = '2027-07~2027-10';
  assert.equal(E.joinKeys('2027-09', '2027-10'), '2027-09~2027-10'); assert.equal(E.joinKeys('2027-07', '2027-08~2027-10'), key);
  assert.deepEqual(E.monthNames(key), ['2027年7、8、9、10月', '7、8、9、10月', '7-10月', '7-10']); assert.equal(E.monthNames('2027-12~2028-02')[0], '2027年12月、2028年1、2月');
  assert.deepEqual(E.setMonths({ '2027-06': 2, '2027-08': 3, '2027-09~2027-10': 9 }, key, 40), { '2027-06': 2, [key]: 40 }); assert.equal(E.setMonths({ [key]: 40 }, key, 0), null); assert.deepEqual(E.setMonths({ [key]: 40 }, '2027-09', 3), { '2027-09': 3 });
  assert.deepEqual(E.monthsOf(sp, s - 1, s + 170, { [key]: 40 }).map((m) => m.key), ['2027-06', key, '2027-11']);
  const c = E.timeline(sp, s - 1, s + 170, { [key]: 40 }), g = c.filter((x) => x.grp); assert.deepEqual(g.map((x) => x.n), [40, 40, 40, 3]); assert.equal(c.reduce((n, x) => n + x.n, 0), 172);
  assert.equal(c.filter((_, i) => E.newMonth(c, i)).length, 3);
  const q = E.normalize({ name: 'x', tasks: [], months: { [key]: 40, '2027-10~2027-07': 5, '2027-08~x': 3 } }); assert.deepEqual(q.months, { [key]: 40 }); assert.deepEqual(E.normalize(JSON.parse(JSON.stringify(E.serialize(q)))), q);
});
test('照用户的例子：横道两端落在格子边上', () => {
  const b = (s, e) => ({ s: D(s), e: D(e) }), sp = [b('2026-12-27', '2026-12-29'), b('2026-12-30', '2027-01-03'), b('2027-01-02', '2027-04-11'), b('2027-04-12', '2027-04-17')];
  const c = E.timeline(sp, sp[0].s, sp[3].e), big = c.filter((x) => x.n === 15);
  assert.equal(big.length, 6); assert.equal(c.length, 6 + 4 + 6 + 6 + 4); assert.equal(E.toISO(big[0].d), '2027-01-06'); assert.equal(c.reduce((n, x) => n + x.n, 0), 112);
  for (const x of sp) { assert.ok(Number.isInteger(E.colPos(c, x.s))); assert.ok(Number.isInteger(E.colPos(c, x.e + 1))); }
  assert.equal(E.colPos(c, sp[0].s - 2), -2); assert.equal(E.colPos(c, sp[3].e + 3), 26 + 2);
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
