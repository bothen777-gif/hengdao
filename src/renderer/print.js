/* PDF 版面：矢量 SVG，单位毫米，自动分页并重复表头 */
(function () {
  'use strict';
  const E = window.Engine;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const width = (s) => [...s].reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 1 : 0.56), 0);
  // 横道窄时依次试：全名、去掉“楼/段”等尾字；都放不下就不写（max 单位：汉字宽）
  window.segLabel = (n, max) => [n, n.replace(/[#号]?[楼段栋区]$/, '')].find((t) => t && width(t) <= max) || '';
  window.stepLabel = (r) => `K=${r.k}` + (r.gap ? (r.gap > 0 ? ' 间歇' : ' 搭接') + Math.abs(r.gap) : '');
  function clip(s, max) {
    if (width(s) <= max) return s;
    let out = '';
    for (const c of s) { if (width(out + c) > max - 1) break; out += c; }
    return out + '…';
  }
  window.buildPrintHTML = function ({ title, rows, s, e, paper, nameHead = '施工工序', legend = [] }) {
    const A3 = paper === 'A3';
    const W = A3 ? 420 : 297, H = A3 ? 297 : 210, M = 10, k = A3 ? 1 : 0.8;
    const cols = [11, 48, 23, 23, 12].map((x) => x * k);
    const left = cols.reduce((a, b) => a + b, 0);
    const rowH = 7.6 * k, headH = 6.5 * k, top = M + 19 * k;
    const per = Math.floor((H - M - 6 - top - headH * 2) / rowH);
    const days = s == null || e == null ? 0 : e - s + 1;
    const cw = W - M * 2 - left, dw = days ? cw / days : 0, x0 = M + left;
    const pages = Math.max(1, Math.ceil(rows.length / per));
    const step = dw >= 3 * k ? 1 : dw >= 0.75 * k ? 5 : 0;
    const f = (n) => +n.toFixed(3);
    const text = (x, y, t, size, o = '') => `<text x="${f(x)}" y="${f(y + size * 0.36)}" font-size="${f(size)}" ${o}>${esc(t)}</text>`;
    const C = 'text-anchor="middle"';
    const lines = (x1, y1, x2, y2, c = '#D5DEE2', w = 0.15) => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${c}" stroke-width="${w}"/>`;
    let html = '';
    for (let p = 0; p < pages; p++) {
      const part = rows.slice(p * per, p * per + per);
      const y1 = top + headH * 2, yb = y1 + part.length * rowH;
      let g = text(M, M + 6 * k, clip(title, 44), 7 * k, 'font-weight="700" fill="#12302E"');
      [['开始日期', E.toISO(s) || '—'], ['结束日期', E.toISO(e) || '—'], ['总工期', days ? days + ' 天' : '—']].forEach(([a, b], i) => {
        const x = W - M - (2 - i) * 34 * k - 15 * k;
        g += text(x, M + 4 * k, a, 3 * k, C + ' fill="#5B6B73"') + text(x, M + 10 * k, b, 4 * k, C + ' font-weight="600" fill="#12302E"');
      });
      g += `<rect x="${M}" y="${f(top)}" width="${W - M * 2}" height="${f(headH * 2)}" fill="#0F766E"/>`;
      let x = M;
      ['序号', nameHead, '开始日期', '结束日期', '工期'].forEach((h, i) => { g += text(x + cols[i] / 2, top + headH, h, 3.4 * k, C + ' fill="#fff" font-weight="600"'); x += cols[i]; });
      for (let i = 0; i < days; i++) {
        const d = E.parts(s + i), dx = x0 + i * dw;
        if (d.w === 0 || d.w === 6) g += `<rect x="${f(dx)}" y="${f(y1)}" width="${f(dw)}" height="${f(yb - y1)}" fill="#F1F5F6"/>`;
        if (step && (step === 1 || (d.d % 5 === 0 && d.d < 30))) g += text(dx + dw / 2, top + headH * 1.5, d.d, Math.min(2.7 * k, step === 1 ? dw * 0.7 : 9), C + ' fill="#fff"');
        if (step === 1 || d.d === 1) g += lines(dx, y1, dx, yb, d.d === 1 ? '#9FB1B8' : '#E1E8EB');
        if (i === 0 || d.d === 1) {
          let n = 1; while (i + n < days && E.parts(s + i + n).d !== 1) n++;
          const w = n * dw, long = `${d.y}年${d.m}月`, sz = 3.2 * k;
          const lab = [long, `${d.m}月`, String(d.m)].find((t) => width(t) * sz < w - 0.6);
          if (lab) g += text(dx + w / 2, top + headH / 2, lab, sz, C + ' fill="#fff" font-weight="600"');
          if (i) g += lines(dx, top, dx, y1, '#7FB8B2');
        }
      }
      part.forEach((r, i) => {
        const y = y1 + i * rowH, c = y + rowH / 2, z = 3.2 * k;
        let cx = M;
        [String(p * per + i + 1), r.name, E.toISO(r.s), E.toISO(r.e), r.d ? String(r.d) : ''].forEach((t, j) => {
          g += j === 1 ? text(cx + 1.5 * k, c, clip(t, (cols[1] - 3 * k) / z), z, 'fill="#1B2B30"') : text(cx + cols[j] / 2, c, t, z, C + ' fill="#1B2B30"');
          cx += cols[j];
        });
        if (r.bars) {
          for (const b of r.bars) {
            const bx = x0 + (b.s - s) * dw, bw = (b.e - b.s + 1) * dw, sz = 3 * k, lab = segLabel(b.label, (bw - 0.6) / sz);
            g += `<rect x="${f(bx)}" y="${f(y + rowH * 0.2)}" width="${f(bw)}" height="${f(rowH * 0.6)}" fill="${b.color}" stroke="#fff" stroke-width="0.2"/>` + (lab ? text(bx + bw / 2, c, lab, sz, C + ' font-weight="600" fill="#06302C"') : '');
          }
          if (r.from != null && r.s > r.from) {
            const a = x0 + (r.from - s) * dw, z = x0 + (r.s - s) * dw, lab = stepLabel(r), fs = 2.5 * k;
            g += lines(a, c + rowH * 0.18, z, c + rowH * 0.18, '#EA580C', 0.25) + lines(a, c, a, c + rowH * 0.36, '#EA580C', 0.25);
            if (width(lab) * fs < z - a - 0.5) g += text((a + z) / 2, c - rowH * 0.12, lab, fs, C + ' fill="#B93F06"');
          }
        } else if (r.s != null && r.e != null) g += `<rect x="${f(x0 + (r.s - s) * dw)}" y="${f(y + rowH * 0.24)}" width="${f((r.e - r.s + 1) * dw)}" height="${f(rowH * 0.52)}" rx="${f(Math.min(0.7 * k, dw / 3))}" fill="#14A394"/>`;
        g += lines(M, y + rowH, W - M, y + rowH);
      });
      let lx = M;
      for (const [n, col] of legend) {
        const w = 5.5 * k + width(n) * 3 * k + 4 * k;
        if (lx + w > W - M - 40 * k) break;
        g += `<rect x="${f(lx)}" y="${f(H - M - 0.6 * k)}" width="${f(4 * k)}" height="${f(3 * k)}" fill="${col}"/>` + text(lx + 5.5 * k, H - M + k, n, 3 * k, 'fill="#1B2B30"');
        lx += w;
      }
      x = M; for (const w of [0, ...cols]) { x += w; g += lines(x, y1, x, yb); }
      g += lines(W - M, y1, W - M, yb) + text(W - M, H - M + 1, `第 ${p + 1} 页，共 ${pages} 页`, 2.8 * k, 'text-anchor="end" fill="#5B6B73"');
      html += `<svg viewBox="0 0 ${W} ${H}">${g}</svg>`;
    }
    return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:${W}mm ${H}mm;margin:0}*{margin:0}svg{display:block;width:${W}mm;height:${H - 0.2}mm;break-after:page;font-family:"Microsoft YaHei","Noto Sans CJK SC",sans-serif}svg:last-child{break-after:auto}</style>${html}</html>`;
  };
})();
