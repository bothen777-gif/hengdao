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
  window.buildPrintHTML = function ({ title, rows, s, e, paper, nameHead = '施工工序', legend = [], months, net, front, netInfo }) {
    const A3 = paper === 'A3';
    const W = A3 ? 420 : 297, H = A3 ? 297 : 210, M = 10, k = A3 ? 1 : 0.8;
    const cols = (net ? [11, 40] : [11, 48, 23, 23, 12]).map((x) => x * k);
    const left = cols.reduce((a, b) => a + b, 0);
    const rowH = (rows.some((r) => r.bars) ? 12.5 : 7.6) * k, headH = 6.5 * k, top = M + 19 * k;
    const per = Math.floor((H - M - 6 - top - headH * 2) / rowH);
    const days = s == null || e == null ? 0 : e - s + 1;
    const cw = W - M * 2 - left, cs = days ? E.timeline(rows.flatMap((r) => r.bars || (r.s != null && r.e != null ? [r] : [])), net ? s - 1 : s, net ? e + 2 : e, months) : [], dw = days ? cw / cs.length : 0, X = (d) => x0 + E.colPos(cs, d) * dw, x0 = M + left;
    const pages = net ? 1 : Math.max(1, Math.ceil(rows.length / per));
    // 网络图不分页：整张缩到一页里，最短的工作也要放得下节点
    const room = H - M - (17 + (front ? 5 : 0)) * k - top - headH * 2, z0 = 0.36 * k, X1 = (d) => (X(s + d) - x0), nz = net ? Math.min(z0, room / net.height, Net.shortest(net, X1) / (net.params ? 72 : 34)) : 1;
    const yAt = (i) => (net ? (i < net.box.length ? net.box[i].y : net.height) * nz : i * rowH);
    const steps = E.STEPS.filter((n) => cs.some((c) => c.n === n && !c.rest && !c.man)), man = cs.some((c) => c.man && c.n > 1), rest = cs.some((c) => c.rest), mon = (i) => E.newMonth(cs, i);
    const f = (n) => +n.toFixed(3);
    const text = (x, y, t, size, o = '') => `<text x="${f(x)}" y="${f(y + size * 0.36)}" font-size="${f(size)}" ${o}>${esc(t)}</text>`;
    const C = 'text-anchor="middle"';
    const lines = (x1, y1, x2, y2, c = '#D5DEE2', w = 0.15) => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${c}" stroke-width="${w}"/>`;
    let html = '';
    for (let p = 0; p < pages; p++) {
      const part = net ? rows : rows.slice(p * per, p * per + per);
      const y1 = top + headH * 2, yb = y1 + yAt(part.length);
      let g = text(M, M + 6 * k, clip(title, 44), 7 * k, 'font-weight="700" fill="#12302E"');
      [['开始日期', E.toISO(s) || '—'], ['结束日期', E.toISO(e) || '—'], ['总工期', days ? days + ' 天' : '—']].forEach(([a, b], i) => {
        const x = W - M - (2 - i) * 34 * k - 15 * k;
        g += text(x, M + 4 * k, a, 3 * k, C + ' fill="#5B6B73"') + text(x, M + 10 * k, b, 4 * k, C + ' font-weight="600" fill="#12302E"');
      });
      g += `<rect x="${M}" y="${f(top)}" width="${W - M * 2}" height="${f(headH * 2)}" fill="#0F766E"/>`;
      let x = M;
      ['序号', nameHead, '开始日期', '结束日期', '工期'].slice(0, cols.length).forEach((h, i) => { g += text(x + cols[i] / 2, top + headH, h, 3.4 * k, C + ' fill="#fff" font-weight="600"'); x += cols[i]; });
      let lastNum = -99;
      cs.forEach((q, i) => {
        const d = E.parts(q.d), dx = x0 + i * dw, big = q.n > 1;
        if (big) g += `<rect x="${f(dx)}" y="${f(top + headH)}" width="${f(dw + 0.05)}" height="${f(headH)}" fill="${q.man ? E.MANUAL : q.rest ? E.REST : E.shade(q.n)}"/><rect x="${f(dx)}" y="${f(y1)}" width="${f(dw + 0.05)}" height="${f(yb - y1)}" fill="#EEF6F5"/>`;
        else if (d.w === 0 || d.w === 6) g += `<rect x="${f(dx)}" y="${f(y1)}" width="${f(dw)}" height="${f(yb - y1)}" fill="#F1F5F6"/>`;
        const sz = Math.max(1.9 * k, Math.min(2.7 * k, dw * 0.7)), mid = dx + dw / 2;
        if (q.grp) { const t = `${d.m}/${d.d}`, z = Math.min(sz, Math.max(1.7 * k, (dw * 0.95) / width('10/31'))); if (mid - lastNum >= width(t) * z * 0.75) { lastNum = mid + width(t) * z * 0.25; g += text(mid, top + headH * 1.5, t, z, C + ' fill="#fff"'); } }
        else if (q.rest) { const t = [q.n + '天', String(q.n)].find((x) => width(x) * sz < dw - 0.2) || String(q.n); lastNum = mid; g += text(mid, top + headH * 1.5, t, Math.min(sz, (dw * 0.95) / width(t)), C + ' font-weight="600" fill="#FFE2BF"'); }
        else if ((big || dw >= 2.6 * k || (d.d % 5 === 0 && d.d < 30)) && mid - lastNum >= sz * 1.4) { lastNum = mid; g += text(mid, top + headH * 1.5, d.d, sz, C + ' fill="#fff"'); }
        if (dw >= 2 * k || mon(i)) g += lines(dx, y1, dx, yb, mon(i) ? '#9FB1B8' : '#E1E8EB');
        if (mon(i)) {
          let n = 1; while (i + n < cs.length && !mon(i + n)) n++;
          const w = n * dw, names = E.monthNames(E.colKey(q)), sz = 3.2 * k;
          const lab = names.find((t) => width(t) * sz < w - 0.6) || (q.grp ? names[3] : '');
          if (lab) g += text(dx + w / 2, top + headH / 2, lab, Math.min(sz, (w - 0.4) / width(lab)), C + ' fill="#fff" font-weight="600"');
          if (i) g += lines(dx, top, dx, y1, '#7FB8B2');
        }
      });
      part.forEach((r, i) => {
        const y = y1 + yAt(i), rh = yAt(i + 1) - yAt(i), c = y + rh / 2, z = 3.2 * k;
        let cx = M;
        [String(p * per + i + 1), r.name, E.toISO(r.s), E.toISO(r.e), r.d ? String(r.d) : ''].slice(0, cols.length).forEach((t, j) => {
          g += j === 1 ? text(cx + 1.5 * k, c, clip(t, (cols[1] - 3 * k) / z), z, 'fill="#1B2B30"') : text(cx + cols[j] / 2, c, t, z, C + ' fill="#1B2B30"');
          cx += cols[j];
        });
        if (net) { /* 整张图最后一起画 */ } else if (r.bars) {
          r.bars.forEach((b, n) => {
            const len = (q) => (q ? X(q.e + 1) - X(q.s) : 1e4), bx = X(b.s), bw = len(b), sz = 3 * k, ly = y + rowH * (n % 2 ? 0.86 : 0.4);
            const lab = segLabel(b.label, (bw + Math.min(len(r.bars[n - 1]), len(r.bars[n + 1])) - 1) / sz);
            g += `<rect x="${f(bx)}" y="${f(ly)}" width="${f(bw)}" height="${f(0.9 * k)}" fill="${b.color}"/>` + (lab ? text(bx + bw / 2, ly - 2 * k, lab, sz, C + ' font-weight="600" fill="#12302E"') : '');
          });
          if (r.from != null && r.s > r.from) {
            const a = X(r.from), z = X(r.s), lab = stepLabel(r), fs = 2.5 * k;
            g += lines(a, c + 1.2 * k, z, c + 1.2 * k, '#EA580C', 0.25) + lines(a, c + 0.2 * k, a, c + 2.2 * k, '#EA580C', 0.25);
            if (width(lab) * fs < z - a - 0.5) g += text((a + z) / 2, c - 0.9 * k, lab, fs, C + ' fill="#B93F06"');
          }
        } else if (r.s != null && r.e != null) g += `<rect x="${f(X(r.s))}" y="${f(y + rowH * 0.6)}" width="${f(X(r.e + 1) - X(r.s))}" height="${f(1.6 * k)}" rx="${f(Math.min(0.5 * k, dw / 3))}" fill="${r.color || '#2850B8'}"/>` + (dw >= 0.75 * k ? text((X(r.s) + X(r.e + 1)) / 2, y + rowH * 0.35, r.d + '天', 2.7 * k, C + ' font-weight="600" fill="#12302E"') : '');
        g += lines(M, y + rh, W - M, y + rh);
      });
      if (net) g += `<g transform="translate(${f(x0)} ${f(y1)}) scale(${+nz.toFixed(5)})">${Net.svg(Net.layout(net, (d) => X1(d) / nz, legend.map((q) => q[1]), { front }))}</g>` + [`${netInfo.total}；关键线路${netInfo.paths.length > 1 ? `有 ${netInfo.paths.length}${netInfo.more ? ' 条以上' : ' 条'}` : ''}：${netInfo.paths.slice(0, 3).join('；')}${netInfo.paths.length > 3 ? ' …' : ''}`, ...(front ? [`检查到 ${netInfo.check.day}：${netInfo.check.rows.join('；')}。${netInfo.check.hit ? `总工期会晚 ${netInfo.check.hit} 天` : '不影响总工期'}`] : [])].map((t, i) => text(M, yb + (5 + i * 5) * k, clip(t, (W - M * 2) / (3.2 * k)), 3.2 * k, `fill="${i && front.hit ? Net.RED : '#12302E'}"`)).join('');
      let lx = M;
      for (const n of steps) { const t = `每格 ${n} 天`; g += `<rect x="${f(lx)}" y="${f(H - M - 0.6 * k)}" width="${f(4 * k)}" height="${f(3 * k)}" fill="${E.shade(n)}"/>` + text(lx + 5.5 * k, H - M + k, t, 3 * k, 'fill="#1B2B30"'); lx += (n > 9 ? 25 : 23) * k; }
      if (rest) { g += `<rect x="${f(lx)}" y="${f(H - M - 0.6 * k)}" width="${f(4 * k)}" height="${f(3 * k)}" fill="${E.REST}"/>` + text(lx + 5.5 * k, H - M + k, '零头，格里写的是天数', 3 * k, 'fill="#1B2B30"'); lx += 42 * k; }
      if (man) { g += `<rect x="${f(lx)}" y="${f(H - M - 0.6 * k)}" width="${f(4 * k)}" height="${f(3 * k)}" fill="${E.MANUAL}"/>` + text(lx + 5.5 * k, H - M + k, '自己调的月份', 3 * k, 'fill="#1B2B30"'); lx += 29 * k; }
      if (steps.length || man) { g += text(lx, H - M + k, '（其他格写的是第一天）', 3 * k, 'fill="#5B6B73"'); lx += 40 * k; }
      if (net) for (const [t, w, c, d] of [['关键线路', 0.6, Net.RED, ''], ['虚工作', 0.4, Net.BLUE, '1 .8'], ['时差', 0.4, Net.BLUE, '~'], ...(net.mode === 'flow' ? [['K 流水步距', 0.3, Net.GREY, '']] : []), ...(front ? [['前锋线', 0.6, Net.FRONT, '']] : [])]) {
        const y = H - M + k; g += (d === '~' ? `<path d="M${f(lx)} ${f(y)}q${k} ${-1.6 * k} ${2 * k} 0t${2 * k} 0t${2 * k} 0" fill="none" stroke="${c}" stroke-width="${w * k}"/>` : `<path d="M${f(lx)} ${f(y)}h${6 * k}" stroke="${c}" stroke-width="${w * k}"${d ? ` stroke-dasharray="${d}"` : ''}/>`) + text(lx + 7.5 * k, y, t, 3 * k, 'fill="#1B2B30"'); lx += (11 + width(t) * 3) * k;
      }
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
