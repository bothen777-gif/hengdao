'use strict';
// 导出的表是“活的”：结束日期是公式，横道是条件格式，在 Excel/WPS 里改开始日期或工期，横道会跟着变
const ExcelJS = require('exceljs');
const { STEPS, REST, MANUAL, timeline, colPos, shade } = require('./engine');
const DAY = 86400000;
const FONT = '微软雅黑';
const date = (n) => (n == null ? null : new Date(n * DAY));

function buildWorkbook({ title, rows, s, e, nameHead = '施工工序', params, months }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = '横道图';
  const ws = wb.addWorksheet('横道图', { views: [{ state: 'frozen', xSplit: 5, ySplit: 5, showGridLines: false }] });
  const days = s == null || e == null ? 0 : e - s + 1;
  const cs = days ? timeline(rows.flatMap((r) => r.bars || (r.s != null && r.e != null ? [r] : [])), s, e, months) : [], col = (d) => 6 + colPos(cs, d), steps = STEPS.filter((n) => cs.some((c) => c.n === n && !c.rest && !c.man));
  if (cs.length > 3000) throw new Error('时间太长，Excel 放不下这么多列');
  const lastCol = 5 + Math.max(cs.length, 1);
  const first = 6, per = rows.some((r) => r.bars) ? 2 : 1, last = 5 + Math.max(rows.length * per, 1); // 流水施工每个过程占两行，细线高低错开
  const line = { style: 'thin', color: { argb: 'FFD5DEE2' } };
  const box = { top: line, left: line, bottom: line, right: line };
  const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const mid = { horizontal: 'center', vertical: 'middle' };

  [6, 28, 13, 13, 7].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  for (let c = 6; c <= lastCol; c++) ws.getColumn(c).width = per === 2 ? 5 : cs.length > 120 ? 2.4 : 3.3;

  ws.mergeCells(1, 1, 2, 2);
  Object.assign(ws.getCell(1, 1), { value: title, font: { name: FONT, size: 14, bold: true, color: { argb: 'FF12302E' } }, alignment: { vertical: 'middle', wrapText: true } });
  ws.getRow(1).height = 24; ws.getRow(2).height = 20; ws.getRow(3).height = 6;
  const info = [[3, '开始日期', { formula: `MIN(C${first}:C${last})`, result: date(s) }, 'yyyy-mm-dd'],
    [4, '结束日期', { formula: `MAX(D${first}:D${last})`, result: date(e) }, 'yyyy-mm-dd'], [5, '总工期', { formula: 'D2-C2+1', result: days }, '0"天"']];
  for (const [c, label, v, fmt] of info) {
    Object.assign(ws.getCell(1, c), { value: label, font: { name: FONT, size: 9, color: { argb: 'FF5B6B73' } }, alignment: mid });
    if (days) Object.assign(ws.getCell(2, c), { value: v, numFmt: fmt, font: { name: FONT, size: 10, bold: true }, alignment: mid });
  }
  ws.getColumn(5).width = 8;

  const head = (r, c, v, fmt) => {
    const cell = ws.getCell(r, c);
    cell.value = v; if (fmt) cell.numFmt = fmt;
    Object.assign(cell, { font: { name: FONT, size: c > 5 && r === 5 ? 8 : 10, bold: r === 4 || c <= 5, color: { argb: 'FFFFFFFF' } }, fill: fill('FF0F766E'), alignment: mid, border: box });
  };
  ['序号', nameHead, '开始日期', '结束日期', '工期'].forEach((h, i) => { head(4, i + 1, h); head(5, i + 1, null); ws.mergeCells(4, i + 1, 5, i + 1); });
  let from = 6;
  cs.forEach((q, i) => {
    const d = date(q.d), c = 6 + i, next = i + 1 < cs.length ? date(cs[i + 1].d) : null;
    head(4, c, null); head(5, c, d, 'd');
    if (q.n > 1) ws.getCell(5, c).fill = fill('FF' + (q.man ? MANUAL : q.rest ? REST : shade(q.n)).slice(1));
    if (q.rest) ws.getColumn(c).width = Math.max(ws.getColumn(c).width, 5.2);
    if (q.rest) ws.getCell(5, c).numFmt = `"${q.n}天"`; // 值还是日期，横道的条件格式要用；显示成天数
    Object.assign(ws.getCell(3, c), { value: date(q.d + q.n - 1), numFmt: ';;;' }); // 这一格的最后一天，给条件格式用，不显示
    if (!next || next.getUTCMonth() !== d.getUTCMonth()) {
      ws.getCell(4, from).value = c - from >= 3 ? `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月` : c > from ? `${d.getUTCMonth() + 1}月` : d.getUTCMonth() + 1;
      if (c > from) ws.mergeCells(4, from, 4, c);
      from = c + 1;
    }
  });
  if (cs.some((c) => c.n > 1)) Object.assign(ws.getCell(2, 6), { value: (cs.some((c) => c.rest) ? '棕色格是零头，写的是天数。' : '') + (cs.some((c) => c.man && c.n > 1) ? '蓝色格是自己调过的月份，写的是每格的第一天。' : '') + (!steps.length ? '' : `深色表头一格是 ${steps.join('、')} 天${steps.length > 1 ? '（颜色越深天数越多）' : ''}，写的是每格的第一天`), font: { name: FONT, size: 9, color: { argb: 'FF5B6B73' } }, alignment: { vertical: 'middle' } });
  rows.forEach((r, i) => {
    const n = first + i * per;
    for (let q = 0; q < per; q++) ws.getRow(n + q).height = per === 2 ? 20 : 22;
    const end = r.s != null && r.d && !r.bars ? { formula: `C${n}+E${n}-1`, result: date(r.e) } : date(r.e);
    // 有前置的工序，开始日期也写成公式，在 Excel 里改前面的工序，后面的跟着联动
    const links = (r.links || []).map(({ row, type, lag }) => {
      const q = first + row, k = (v) => (v ? (v > 0 ? '+' : '') + v : '');
      return type === 'SS' ? `C${q}${k(lag)}` : type === 'FF' ? `D${q}-E${n}${k(lag + 1)}` : `D${q}${k(lag + 1)}`;
    });
    const start = links.length && r.s != null ? { formula: links.length > 1 ? `MAX(${links.join(',')})` : links[0], result: date(r.s) } : date(r.s);
    [i + 1, r.name, start, end, r.d].forEach((v, k) => {
      const c = ws.getCell(n, k + 1);
      c.value = v;
      if (k === 2 || k === 3) c.numFmt = 'yyyy-mm-dd';
      Object.assign(c, { font: { name: FONT, size: 10 }, alignment: k === 1 ? { vertical: 'middle', indent: 1, shrinkToFit: true } : mid, border: box });
    });
    if (per === 2) for (let c = 1; c <= 5; c++) { ws.getCell(n + 1, c).border = box; ws.mergeCells(n, c, n + 1, c); }
    for (let q = 0; q < per; q++) for (let c = 6; c < 6 + cs.length; c++) ws.getCell(n + q, c).border = per === 2 ? { left: line, right: line, ...(q ? { bottom: line } : { top: line }) } : box;
  });
  // 细线 = 单元格的粗下边框，楼名写在线上方
  for (const r of rows) {
    const used = [0, 0];
    (r.bars || []).forEach((b, j) => { b.c1 = Math.max(Math.floor(col(b.s) + 1e-9), used[j % 2] + 1); b.c2 = Math.ceil(col(b.e + 1) - 1e-9) - 1; if (b.c2 >= b.c1) used[j % 2] = b.c2; });
  }
  rows.forEach((r, i) => (r.bars || []).forEach((b, j) => {
    const n = first + i * per + (j % 2), { c1, c2 } = b, thick = { style: 'thick', color: { argb: 'FF' + b.color.slice(1) } };
    for (let c = c1; c <= c2; c++) {
      ws.getCell(n, c).border = { ...ws.getCell(n, c).border, bottom: thick };
      if (n < last) ws.getCell(n + 1, c).border = { ...ws.getCell(n + 1, c).border, top: thick };
    }
  }));
  rows.forEach((r, i) => (r.bars || []).forEach((b, j) => {
    if (b.c2 < b.c1) return;
    const n = first + i * per + (j % 2), { c1, c2 } = b, keep = [];
    for (let c = c1; c <= c2; c++) keep.push(ws.getCell(n, c).border); // 合并会把第一格的边框带给整段，合并后逐格还原
    if (c2 > c1) { ws.mergeCells(n, c1, n, c2); keep.forEach((x, q) => { ws.getCell(n, c1 + q).style = { ...ws.getCell(n, c1 + q).style, border: x }; }); }
    Object.assign(ws.getCell(n, c1), { value: b.label, font: { name: FONT, size: 9, bold: true, color: { argb: 'FF12302E' } }, alignment: { horizontal: 'center', vertical: 'bottom', shrinkToFit: true } });
  }));
  if (params) {
    const w2 = wb.addWorksheet('流水参数', { views: [{ showGridLines: false }] });
    w2.addRow([title]).font = { name: FONT, size: 14, bold: true };
    for (const n of params.notes) w2.addRow([n]).font = { name: FONT, size: 10 };
    w2.addRow([]);
    [params.head, ...params.body].forEach((row, i) => {
      const x = w2.addRow(row);
      x.height = 21;
      row.forEach((_, k) => Object.assign(x.getCell(k + 1), { font: { name: FONT, size: 10, bold: !i, color: { argb: i ? 'FF1B2B30' : 'FFFFFFFF' } }, alignment: k === 1 && i ? { vertical: 'middle', indent: 1 } : mid, border: box, ...(i ? {} : { fill: fill('FF0F766E') }) }));
    });
    params.head.forEach((h, k) => { w2.getColumn(k + 1).width = k === 1 ? 26 : k > 1 && k < params.head.length - 3 ? 8 : k ? 13 : 7; });
    w2.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  }
  if (days && rows.length && !params) {
    rows.forEach((r, i) => { // 单独改过颜色的横道
      if (!r.color) return;
      const n = first + i, c = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF' + r.color.slice(1) }, bgColor: { argb: 'FF' + r.color.slice(1) } };
      ws.addConditionalFormatting({ ref: `F${n}:${ws.getColumn(lastCol).letter}${n}`, rules: [{ type: 'expression', priority: 1, stopIfTrue: true, formulae: [`AND($C${n}<>"",$D${n}<>"",F$3>=$C${n},F$5<=$D${n})`], style: { fill: c } }] });
    });
    ws.addConditionalFormatting({
      ref: `F${first}:${ws.getColumn(lastCol).letter}${last}`,
      rules: [{ type: 'expression', priority: 2, formulae: [`AND($C${first}<>"",$D${first}<>"",F$3>=$C${first},F$5<=$D${first})`],
        style: { fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2850B8' }, bgColor: { argb: 'FF2850B8' } } } }]
    });
  }
  ws.pageSetup = { paperSize: 8, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
    printTitlesRow: '4:5', margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
  ws.headerFooter.oddFooter = '第 &P 页，共 &N 页';
  return wb;
}
module.exports = { buildWorkbook };
