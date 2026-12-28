'use strict';
// 导出两张表：第一张和软件里看到的一样，横道、天数、连线是图形；第二张能改日期，后面的工序和横道自动联动
const ExcelJS = require('exceljs');
const JSZip = require('jszip');
const { STEPS, REST, MANUAL, timeline, colPos, colKey, newMonth, monthNames, shade } = require('./engine');
const Net = require('./net');
const DAY = 86400000;
const FONT = '微软雅黑';
const date = (n) => (n == null ? null : new Date(n * DAY));

const LIVE = '改日期用（自动联动）';
const PX = 9525; // 1 像素 = 9525 EMU
const LINE = { style: 'thin', color: { argb: 'FFDCE4E7' } };
const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const mid = { horizontal: 'center', vertical: 'middle' };
const box = { top: LINE, left: LINE, bottom: LINE, right: LINE };
const spansOf = (rows) => rows.flatMap((r) => r.bars || (r.s != null && r.e != null ? [r] : []));

// 两张表共用的标题和表头
function drawHead(ws, { title, s, e, nameHead, cs, live, last, net }) {
  const days = s == null || e == null ? 0 : e - s + 1;
  [6, 28, 13, 13, 8].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  cs.forEach((q, i) => { ws.getColumn(6 + i).width = q.rest || q.grp ? 5.2 : net ? (net.params ? 7.8 : 5) : 3.6; });
  ws.mergeCells(1, 1, 2, 2);
  Object.assign(ws.getCell(1, 1), { value: title, font: { name: FONT, size: 14, bold: true, color: { argb: 'FF12302E' } }, alignment: { vertical: 'middle', wrapText: true } });
  ws.getRow(1).height = 24; ws.getRow(2).height = 20; ws.getRow(3).height = 6; ws.getRow(4).height = 21; ws.getRow(5).height = 21;
  const v = (formula, result) => (live ? { formula, result } : result);
  for (const [c, label, val, fmt] of [[3, '开始日期', v(`MIN(C6:C${last})`, date(s)), 'yyyy-mm-dd'], [4, '结束日期', v(`MAX(D6:D${last})`, date(e)), 'yyyy-mm-dd'], [5, '总工期', v('D2-C2+1', days), '0"天"']]) {
    Object.assign(ws.getCell(1, c), { value: label, font: { name: FONT, size: 9, color: { argb: 'FF5B6B73' } }, alignment: mid });
    if (days) Object.assign(ws.getCell(2, c), { value: val, numFmt: fmt, font: { name: FONT, size: 10, bold: true, color: { argb: c === 5 ? 'FFB93F06' : 'FF12302E' } }, alignment: mid });
  }
  const head = (r, c, val, fmt) => {
    const cell = ws.getCell(r, c);
    cell.value = val; if (fmt) cell.numFmt = fmt;
    const edge = { style: 'thin', color: { argb: 'FF5FA8A1' } };
    Object.assign(cell, { font: { name: FONT, size: c > 5 && r === 5 ? 9 : 10, bold: r === 4 || c <= 5, color: { argb: 'FFFFFFFF' } }, fill: fill('FF0F766E'), alignment: { ...mid, shrinkToFit: true }, border: c > 5 && r === 4 ? { left: edge } : {} });
  };
  ['序号', nameHead, '开始日期', '结束日期', '工期'].forEach((h, i) => { head(4, i + 1, h); head(5, i + 1, null); ws.mergeCells(4, i + 1, 5, i + 1); });
  let from = 0;
  cs.forEach((q, i) => {
    const c = 6 + i;
    head(4, c, null); head(5, c, date(q.d), q.grp ? 'm/d' : 'd');
    if (q.n > 1) ws.getCell(5, c).fill = fill('FF' + (q.man ? MANUAL : q.rest ? REST : shade(q.n)).slice(1));
    if (q.rest) ws.getCell(5, c).numFmt = `"${q.n}天"`; // 值还是日期，条件格式要用；显示成天数
    if (live) Object.assign(ws.getCell(3, c), { value: date(q.d + q.n - 1), numFmt: ';;;' }); // 这一格的最后一天，给条件格式用，不显示
    if (i + 1 === cs.length || newMonth(cs, i + 1)) {
      const names = monthNames(colKey(q)), w = cs.slice(from, i + 1).reduce((n, x) => n + (x.rest || x.grp ? 5.2 : net ? (net.params ? 7.8 : 5) : 3.6), 0), len = (t) => [...t].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 2.1 : 1.15), 0);
      ws.getCell(4, 6 + from).value = names.find((t) => len(t) < w) || names[names.length - 1];
      if (i > from) ws.mergeCells(4, 6 + from, 4, c);
      from = i + 1;
    }
  });
  const steps = STEPS.filter((n) => cs.some((c) => c.n === n && !c.rest && !c.man)), notes = [];
  if (live) notes.push('这张表里改开始日期或工期，后面的工序和横道会跟着变。');
  if (cs.some((c) => c.rest)) notes.push('棕色格是零头，写的是天数。');
  if (cs.some((c) => c.man && c.n > 1)) notes.push('蓝色格是自己调过的月份，写的是每格的第一天。');
  if (steps.length) notes.push(`深色表头一格是 ${steps.join('、')} 天${steps.length > 1 ? '（颜色越深天数越多）' : ''}，写的是每格的第一天。`);
  if (notes.length) Object.assign(ws.getCell(2, 6), { value: notes.join(''), font: { name: FONT, size: 9, color: { argb: 'FF5B6B73' } }, alignment: { vertical: 'middle' } });
  ws.pageSetup = { paperSize: 8, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true,
    printTitlesRow: '4:5', margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } };
  ws.headerFooter.oddFooter = '第 &P 页，共 &N 页';
}

/* ---------- 图形：横道、天数、连线，和软件里一个样子 ---------- */
const xml = (t) => String(t).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mix = (hex, to, k) => [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - k) + to * k).toString(16).padStart(2, '0')).join('').toUpperCase();
const glass = (hex) => `<a:gradFill rotWithShape="1"><a:gsLst>${[[0, 255, 0.45], [20, 255, 0.62], [42, 255, 0.12], [55, 0, 0.18], [100, 0, 0.03]].map(([p, to, k]) => `<a:gs pos="${p * 1000}"><a:srgbClr val="${mix(hex, to, k)}"/></a:gs>`).join('')}</a:gsLst><a:lin ang="5400000" scaled="0"/></a:gradFill>`;

function drawingXml(rows, cs, ROW, net, start, colors, front) {
  const cum = [0]; cs.forEach((q) => cum.push(cum[cum.length - 1] + (q.rest || q.grp ? 41 : net ? (net.params ? 60 : 40) : 30))); // 列宽折成像素；锚在格子上，实际列宽略有出入也不会错位
  const X = (d) => { const p = colPos(cs, d), i = Math.min(Math.floor(p), cs.length - 1); return cum[i] + (p - i) * (cum[i + 1] - cum[i]); };
  const pt = (x, y) => {
    x = Math.max(0, Math.min(x, cum[cum.length - 1] - 0.5)); y = Math.max(0, y);
    let c = cum.findIndex((v, i) => x < cum[i + 1] - 0.01); if (c < 0) c = cs.length - 1;
    let r = Math.floor(y / ROW), y0 = r * ROW;
    if (net) { r = net.box.findIndex((b) => y < b.y + b.h); if (r < 0) r = net.box.length - 1; y0 = net.box[r].y; }
    return `<xdr:col>${5 + c}</xdr:col><xdr:colOff>${Math.round((x - cum[c]) * PX)}</xdr:colOff><xdr:row>${5 + r}</xdr:row><xdr:rowOff>${Math.round((y - y0) * PX)}</xdr:rowOff>`;
  };
  let id = 1, out = '';
  const shape = (name, x, y, w, h, body, text = '', tb = '') => {
    id++;
    out += `<xdr:twoCellAnchor editAs="twoCell"><xdr:from>${pt(x, y)}</xdr:from><xdr:to>${pt(x + w, y + h)}</xdr:to><xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="${id}" name="${xml(name)} ${id}"/><xdr:cNvSpPr${tb}/></xdr:nvSpPr><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${Math.round(w * PX)}" cy="${Math.round(h * PX)}"/></a:xfrm>${body}</xdr:spPr>${text}</xdr:sp><xdr:clientData/></xdr:twoCellAnchor>`;
  };
  const bar = (name, x, y, w, color) => shape(name, x, y, w, 8, `<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 36000"/></a:avLst></a:prstGeom>${glass(color)}<a:ln><a:noFill/></a:ln>`);
  const label = (t, cx, y, color = '12302E', sz = 900) => { const w = Math.max(20, [...t].length * 11); shape('文字', Math.max(0, cx - w / 2), y, w, 16, '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln>',
    `<xdr:txBody><a:bodyPr vertOverflow="overflow" horzOverflow="overflow" wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="b"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="zh-CN" sz="${sz}" b="1"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="${FONT}"/><a:ea typeface="${FONT}"/></a:rPr><a:t>${xml(t)}</a:t></a:r></a:p></xdr:txBody>`, ' txBox="1"'); };
  const poly = (name, pts, arrow = true, { color = 'EA580C', lw, dash } = {}) => {
    const max = cum[cum.length - 1] - 0.5, P = pts.map(([x, y]) => [Math.max(0, Math.min(x, max)), y]), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y, W = Math.max(1, Math.round(w * PX)), H = Math.max(1, Math.round(h * PX));
    const ln = `<a:ln w="${lw || (arrow ? 14288 : 12700)}"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill>${dash ? '<a:prstDash val="dash"/>' : ''}<a:miter lim="800000"/>${arrow ? '<a:tailEnd type="triangle" w="med" len="sm"/>' : ''}</a:ln>`;
    shape(name, x, y, w, h, `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${W}" h="${H}" fill="none">${P.map((p, i) => { const q = `<a:pt x="${Math.round((p[0] - x) * PX)}" y="${Math.round((p[1] - y) * PX)}"/>`; return i ? `<a:lnTo>${q}</a:lnTo>` : `<a:moveTo>${q}</a:moveTo>`; }).join('')}</a:path></a:pathLst></a:custGeom><a:noFill/>${ln}`);
  };
  if (net) for (const p of Net.layout(net, (t) => X(start + t), colors, { fs: 0.92, front })) {
    const c = (p.color || '').slice(1);
    if (p.k === 'line') poly(p.a.kind === 'work' ? '工作' : p.a.kind === 'front' ? '前锋线' : p.a.kind === 'step' ? '步距' : '虚工作', p.pts, !!p.arrow, { color: c, lw: Math.round(p.w * 9525), dash: p.dash });
    else if (p.k === 'dot') { const q = p.ring || 5, c1 = `<a:solidFill><a:srgbClr val="${(p.hit ? Net.RED : Net.FRONT).slice(1)}"/></a:solidFill>`; shape('检查点', p.x - q, p.y - q, q * 2, q * 2, `<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom>${p.ring ? `<a:noFill/><a:ln w="28575">${c1}</a:ln>` : `${c1}<a:ln><a:noFill/></a:ln>`}`); }
    else if (p.k === 'chip') shape('颜色', p.x - 4, p.y, 8, 8, `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="${c}"/></a:solidFill><a:ln><a:noFill/></a:ln>`);
    else if (p.k === 'text') label(p.t, p.x, p.y - 13, c, Math.round(p.size * 75 / 50) * 50);
    else shape('节点', p.x - p.r, p.y - p.r, p.r * 2, p.r * 2, `<a:prstGeom prst="ellipse"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="15240"><a:solidFill><a:srgbClr val="${(p.crit ? Net.RED : Net.BLUE).slice(1)}"/></a:solidFill></a:ln>`,
      `<xdr:txBody><a:bodyPr vertOverflow="overflow" horzOverflow="overflow" wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"/><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="zh-CN" sz="${Math.max(500, Math.round(p.r * 8) * 10)}" b="1"><a:solidFill><a:srgbClr val="${p.crit ? Net.RED.slice(1) : '12302E'}"/></a:solidFill><a:latin typeface="${FONT}"/><a:ea typeface="${FONT}"/></a:rPr><a:t>${p.no}</a:t></a:r></a:p></xdr:txBody>`);
  }
  if (!net) rows.forEach((r, i) => {
    const y = i * ROW;
    if (r.bars) {
      r.bars.forEach((b, n) => { const x = X(b.s), w = X(b.e + 1) - x, ly = y + (n % 2 ? 51 : 23); bar(b.label, x, ly, w, b.color); label(b.label, x + w / 2, ly - 17); });
      if (r.from != null && r.s > r.from) { const a = X(r.from), z = X(r.s), c = y + 38; poly('步距', [[a, c], [z, c]]); poly('步距', [[a, c - 5], [a, c + 5]], false); label(`K=${r.k}${r.gap ? (r.gap > 0 ? ' 间歇' : ' 搭接') + Math.abs(r.gap) : ''}`, (a + z) / 2, c - 17, 'B93F06'); }
      return;
    }
    if (r.s == null || r.e == null) return;
    const x = X(r.s), w = X(r.e + 1) - x;
    bar(r.name || '横道', x, y + 24, w, r.color || '#2C56C2'); label(r.d + '天', x + w / 2, y + 6);
    for (const p of r.links || []) {
      const q = rows[p.row]; if (!q || q.s == null || q.e == null) continue;
      const y1 = p.row * ROW + 28, y2 = y + 28, mid2 = i > p.row ? y : y + ROW, g = p.type === 'FS' ? 7 : 13, sx = p.type === 'SS' ? X(q.s) : X(q.e + 1), ex = p.type === 'FF' ? X(r.e + 1) : X(r.s);
      const via = p.type === 'SS' ? Math.min(sx, ex) - g : p.type === 'FF' ? Math.max(sx, ex) + g : ex - g;
      poly('前置', p.type !== 'FS' || ex - sx >= g * 2 ? [[sx, y1], [via, y1], [via, y2], [ex, y2]] : [[sx, y1], [sx + g, y1], [sx + g, mid2], [via, mid2], [via, y2], [ex, y2]]);
    }
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${out}</xdr:wsDr>`;
}

function buildWorkbook({ title, rows, s, e, nameHead = '施工工序', params, months, net, legend = [], front, netInfo }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = '横道图';
  const has = s != null && e != null, flow = rows.some((r) => r.bars), ROW = flow ? 62 : 44;
  const view = [{ state: 'frozen', xSplit: 5, ySplit: 5, showGridLines: false }];
  const cs = has ? timeline(spansOf(rows), s - 1, e + (net ? 2 : 1), months) : [];
  if (cs.length > 3000) throw new Error('时间太长，Excel 放不下这么多列');

  /* 第一张：和软件里看到的一样 */
  const ws = wb.addWorksheet(net ? '双代号网络图' : flow ? '流水施工进度图' : '横道图', { views: view });
  drawHead(ws, { title, s, e, nameHead, cs, net, last: 5 + Math.max(rows.length, 1) });
  rows.forEach((r, i) => {
    const n = 6 + i;
    ws.getRow(n).height = (net ? net.box[i].h : ROW) * 0.75;
    const name = r.pre ? { richText: [{ text: r.name, font: { name: FONT, size: 10, color: { argb: 'FF12302E' } } }, { text: '\n前置 ' + r.pre, font: { name: FONT, size: 8, color: { argb: 'FF52646C' } } }] } : r.name;
    [i + 1, name, date(r.s), date(r.e), r.d].forEach((v, k) => {
      const c = ws.getCell(n, k + 1);
      c.value = v; if (k === 2 || k === 3) c.numFmt = 'yyyy-mm-dd';
      Object.assign(c, { font: { name: FONT, size: 10, color: { argb: 'FF12302E' } }, alignment: k === 1 ? { horizontal: 'left', vertical: 'middle', indent: 1, wrapText: true } : mid, border: box });
    });
    cs.forEach((q, j) => {
      const c = ws.getCell(n, 6 + j), w = new Date(q.d * DAY).getUTCDay();
      c.border = { bottom: LINE, left: { style: 'thin', color: { argb: newMonth(cs, j) ? 'FFB9C7CC' : 'FFE9EFF1' } }, ...(j === cs.length - 1 ? { right: LINE } : {}) };
      if (q.n > 1) c.fill = fill(q.man ? 'FFEDF3FA' : 'FFEEF6F5'); else if (w === 0 || w === 6) c.fill = fill('FFF3F7F8');
    });
  });
  if (has) wb.look = drawingXml(rows, cs, ROW, net, s, legend.map((q) => q[1]), front);

  /* 第二张：能改日期、会联动的表。结束日期是公式，横道是条件格式 */
  if (!flow && !params) {
    const cl = has ? timeline(spansOf(rows), s, e, months) : [], w2 = wb.addWorksheet(LIVE, { views: view }), last = 5 + Math.max(rows.length, 1);
    drawHead(w2, { title, s, e, nameHead, cs: cl, live: true, last });
    rows.forEach((r, i) => {
      const n = 6 + i;
      w2.getRow(n).height = 22;
      const end = r.s != null && r.d ? { formula: `C${n}+E${n}-1`, result: date(r.e) } : date(r.e);
      // 有前置的工序，开始日期也写成公式，改前面的工序，后面的跟着联动
      const links = (r.links || []).map(({ row, type, lag }) => {
        const q = 6 + row, k = (v) => (v ? (v > 0 ? '+' : '') + v : '');
        return type === 'SS' ? `C${q}${k(lag)}` : type === 'FF' ? `D${q}-E${n}${k(lag + 1)}` : `D${q}${k(lag + 1)}`;
      });
      const start = links.length && r.s != null ? { formula: links.length > 1 ? `MAX(${links.join(',')})` : links[0], result: date(r.s) } : date(r.s);
      [i + 1, r.name, start, end, r.d].forEach((v, k) => {
        const c = w2.getCell(n, k + 1);
        c.value = v; if (k === 2 || k === 3) c.numFmt = 'yyyy-mm-dd';
        Object.assign(c, { font: { name: FONT, size: 10 }, alignment: k === 1 ? { horizontal: 'left', vertical: 'middle', indent: 1, shrinkToFit: true } : mid, border: box });
      });
      for (let c = 6; c < 6 + cl.length; c++) w2.getCell(n, c).border = box;
    });
    if (cl.length && rows.length) {
      const end = w2.getColumn(5 + cl.length).letter, rule = (n, ref, argb, priority) => w2.addConditionalFormatting({ ref, rules: [{ type: 'expression', priority, stopIfTrue: true, formulae: [`AND($C${n}<>"",$D${n}<>"",F$3>=$C${n},F$5<=$D${n})`], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb } } } }] });
      rows.forEach((r, i) => { if (r.color) rule(6 + i, `F${6 + i}:${end}${6 + i}`, 'FF' + r.color.slice(1), i + 1); }); // 单独改过颜色的
      rule(6, `F6:${end}${last}`, 'FF2850B8', rows.length + 1);
    }
  }
  if (netInfo) { // 六时参数表
    const w3 = wb.addWorksheet('时间参数', { views: [{ showGridLines: false }] }), put = (t, o = {}) => { w3.addRow([t]).font = { name: FONT, size: 10, ...o }; };
    put(title, { size: 14, bold: true }); put(netInfo.total, { bold: true });
    netInfo.paths.forEach((p, i) => put(`关键线路${netInfo.paths.length > 1 ? i + 1 : ''}：${p}　（${netInfo.works[i]}）`)); if (netInfo.more) put('关键线路还有更多，这里只列一部分');
    if (netInfo.check) { put(''); put(`检查到 ${netInfo.check.day}，${netInfo.check.hit ? `总工期会晚 ${netInfo.check.hit} 天` : '不影响总工期'}`, { bold: true }); netInfo.check.rows.forEach((t) => put(t)); }
    put('时间按第几天末算，开工那天早上是 0。'); put('');
    const head = ['代号', '工作', '持续天数', '最早开始 ES', '最早完成 EF', '最迟开始 LS', '最迟完成 LF', '总时差 TF', '自由时差 FF', '关键工作', '最早开始日期', '最早完成日期'];
    [head, ...netInfo.table].forEach((row, i) => {
      const x = w3.addRow(row), key = i && row[9]; x.height = 21;
      row.forEach((_, k) => Object.assign(x.getCell(k + 1), { font: { name: FONT, size: 10, bold: !i, color: { argb: !i ? 'FFFFFFFF' : key ? 'FFD21F1F' : 'FF1B2B30' } }, alignment: k === 1 && i ? { vertical: 'middle', indent: 1 } : mid, border: box, ...(i ? {} : { fill: fill('FF0F766E') }) }));
    });
    [12, 24, 10, 13, 13, 13, 13, 11, 13, 10, 14, 14].forEach((w, k) => { w3.getColumn(k + 1).width = w; });
    w3.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  }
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
  return wb;
}

// ExcelJS 不会画图形，写好工作簿后把图形部件补进第一张表
async function buildExcel(sheet) {
  const wb = buildWorkbook(sheet), buf = await wb.xlsx.writeBuffer();
  if (!wb.look) return Buffer.from(buf);
  const zip = await JSZip.loadAsync(buf), R = 'http://schemas.openxmlformats.org/', at = 'xl/worksheets/sheet1.xml', rels = 'xl/worksheets/_rels/sheet1.xml.rels';
  const src = await zip.file(at).async('string'), types = await zip.file('[Content_Types].xml').async('string');
  if (zip.file(rels) || !src.endsWith('</worksheet>') || /<drawing |<legacyDrawing|<tableParts|<extLst/.test(src)) throw new Error('Excel 图形写入失败');
  zip.file(at, src.replace(/<\/worksheet>$/, '<drawing r:id="rId1"/></worksheet>'));
  zip.file(rels, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${R}package/2006/relationships"><Relationship Id="rId1" Type="${R}officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>`);
  zip.file('xl/drawings/drawing1.xml', wb.look);
  zip.file('[Content_Types].xml', types.replace('</Types>', '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>'));
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
module.exports = { buildWorkbook, buildExcel, LIVE };
