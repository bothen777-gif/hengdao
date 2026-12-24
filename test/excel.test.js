// 导出的 Excel 重新计算后，结果必须和软件一致（需要 LibreOffice，没有就跳过）
const test = require('node:test'); const assert = require('node:assert'); const { execFileSync, spawnSync } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path');
const E = require('../src/engine'); const { buildWorkbook, buildExcel, LIVE } = require('../src/excel'); const ExcelJS = require('exceljs');
test('Excel 公式联动与软件一致', { skip: spawnSync('soffice', ['--version']).status !== 0 }, async () => {
  const L = (id, type, lag) => ({ id, type, lag });
  const T = (id, d, preds, start) => ({ id, name: id, start: start || null, end: null, duration: d, preds: preds || [] });
  const make = (d) => [T('a', d, [], E.parseDate('2023-12-28')), T('b', 3, [L('a', 'FS', 0)]), T('c', 4, [L('a', 'SS', 2), L('b', 'FF', -1)]), T('e', 2, [L('a', 'FF', 3)]), T('f', 2, [L('c', 'FS', -1), L('e', 'FS', 2)])];
  const ts = make(5), sch = E.schedule(ts), sum = E.summary(ts, sch);
  const wb = buildWorkbook({ title: 't', s: sum.s, e: sum.e, rows: ts.map((t) => ({ name: t.name, ...(({ s, e, d }) => ({ s, e, d }))(sch.get(t.id)), links: t.preds.map((p) => ({ ...p, row: ts.findIndex((x) => x.id === p.id) })) })) });
  wb.getWorksheet(LIVE).getCell('E6').value = 9; // 模拟用户把第一道的工期从 5 改成 9
  for (const c of ['C', 'D']) for (let r = 6; r <= 10; r++) { const x = wb.getWorksheet(LIVE).getCell(c + r); if (x.formula) x.value = { formula: x.formula }; }
  wb.removeWorksheet(wb.worksheets[0].id); // 只留联动表，转 csv 时取的是第一张
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hd-'));
  await wb.xlsx.writeFile(path.join(dir, 'a.xlsx'));
  execFileSync('soffice', ['--headless', '--convert-to', 'csv', '--outdir', dir, path.join(dir, 'a.xlsx')], { stdio: 'ignore' });
  const got = fs.readFileSync(path.join(dir, 'a.csv'), 'utf8').split(/\r?\n/).slice(5, 10).map((l) => l.split(',').slice(2, 4));
  const t2 = make(9), s2 = E.schedule(t2);
  assert.deepEqual(got, t2.map((t) => [E.toISO(s2.get(t.id).s), E.toISO(s2.get(t.id).e)]));
});
test('第一张表：图形齐全，锚点在表内', async () => {
  const b = (s, e, d, o) => ({ name: 'a<&"', s, e, d, ...o }), JSZip = require('jszip');
  const zip = await JSZip.loadAsync(await buildExcel({ title: 't', s: 20000, e: 20169, rows: [b(20000, 20007, 8), b(20008, 20169, 162, { color: '#DC2626', links: [{ row: 0, type: 'FS', lag: 0 }] }), b(null, null, null)], months: {} }));
  const x = await zip.file('xl/drawings/drawing1.xml').async('string'); assert.equal((x.match(/roundRect/g) || []).length, 2); assert.equal((x.match(/<a:t>/g) || []).length, 2); assert.equal((x.match(/custGeom>/g) || []).length, 2); assert.ok(!/NaN|undefined|Infinity|>-/.test(x));
  assert.match(await zip.file('[Content_Types].xml').async('string'), /drawing1/); assert.match(await zip.file('xl/worksheets/sheet1.xml').async('string'), /<drawing r:id="rId1"\/>/);
});
