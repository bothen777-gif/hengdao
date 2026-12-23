/* 流水施工计算：施工段、施工过程、流水节拍、流水步距。纯函数，界面、测试共用。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Flow = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MAX_SEG = 50;
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const uniform = (t) => t.length > 0 && t.every((v) => v === t[0]);

  // 累加数列错位相减取大差（潘特考夫斯基法）
  function step(a, b) {
    let ca = 0, cb = 0, k = -Infinity;
    for (let j = 0; j < a.length; j++) { ca += a[j]; k = Math.max(k, ca - cb); cb += b[j]; }
    return Math.max(0, k);
  }

  // flow：{start,segs,mode:'single'|'multi',procs:[{id,name,t:[天],gap}]}
  // gap 是本过程与下一过程之间的间隔：正数=技术/组织间歇，负数=搭接
  function compute(flow) {
    const ps = flow.procs, m = flow.segs;
    const done = ps.length > 0 && ps.every((p) => p.t.length === m && p.t.every((v) => v != null) && sum(p.t) > 0);
    const allUni = done && ps.every((p) => uniform(p.t));
    const res = { done, type: '', K: [], teams: ps.map(() => 1), rows: [], total: null, k0: null, multiOk: allUni, terms: null };
    if (!done) return res;
    const multi = flow.mode === 'multi' && allUni;
    const same = allUni && ps.every((p) => p.t[0] === ps[0].t[0]);
    res.type = !allUni ? '无节奏流水' : same ? '全等节拍流水（等节奏）' : multi ? '成倍节拍流水（等步距异节奏）' : '异步距异节奏流水';
    const k0 = multi ? ps.map((p) => p.t[0]).reduce(gcd) : null;
    res.k0 = k0;
    let S = 0;
    ps.forEach((p, i) => {
      const teams = multi ? p.t[0] / k0 : 1, last = i === ps.length - 1, gap = last ? 0 : p.gap || 0;
      res.teams[i] = teams;
      for (let q = 0; q < Math.min(teams, m); q++) {
        const bars = [];
        let at = S;
        for (let j = 0; j < m; j++) {
          if (multi) { if (j % teams === q) bars.push({ s: S + j * k0, e: S + j * k0 + p.t[j] - 1, seg: j + 1 }); }
          else { if (p.t[j]) bars.push({ s: at, e: at + p.t[j] - 1, seg: j + 1 }); at += p.t[j]; }
        }
        // 步距标注：本行开工比上一行晚多少；间隔单列
        const prev = res.rows[res.rows.length - 1], z = q === 0 && i ? ps[i - 1].gap || 0 : 0, s = multi ? S + q * k0 : S;
        res.rows.push({ proc: i, team: teams > 1 ? q + 1 : 0, name: p.name + (teams > 1 ? ` ${q + 1}队` : ''), base: s, s: bars[0].s, e: bars[bars.length - 1].e, bars, from: prev ? prev.base : null, k: prev ? s - prev.base - z : null, gap: z });
      }
      const k = last ? null : multi ? k0 : step(p.t, ps[i + 1].t);
      res.K.push(k);
      if (!last) S += (multi ? teams * k0 : k) + gap;
    });
    // 有搭接时整体可能早于第 0 天，平移到从第 0 天开始
    const lo = Math.min(...res.rows.map((r) => r.s));
    for (const r of res.rows) { r.s -= lo; r.e -= lo; r.base -= lo; if (r.from != null) r.from -= lo; for (const b of r.bars) { b.s -= lo; b.e -= lo; } }
    res.total = Math.max(...res.rows.map((r) => r.e)) + 1;
    const gaps = sum(ps.slice(0, -1).map((p) => p.gap || 0));
    const n = sum(res.teams);
    const f = multi ? `(${m} + ${n} − 1) × ${k0}` : `(${res.K.slice(0, -1).join(' + ') || 0}) + ${sum(ps[ps.length - 1].t)}`;
    const v = (multi ? (m + n - 1) * k0 : sum(res.K.slice(0, -1)) + sum(ps[ps.length - 1].t)) + gaps;
    if (v === res.total) res.terms = (multi ? '(段数 + 总队数 − 1) × 步距' : '步距之和 + 最后过程节拍之和') + (gaps ? ' + 间隔' : '') + ` = ${f}${gaps ? (gaps > 0 ? ' + ' : ' − ') + Math.abs(gaps) : ''} = ${v} 天`;
    return res;
  }

  // 每个施工段（楼）一种颜色，都能配深色字；超过 8 个循环使用，横道上始终标名称
  const COLORS = ['#2FB9A8', '#F6A561', '#82B4F2', '#EBCB4B', '#BBA3EC', '#F2929F', '#A0CE6E', '#C9B49C'];
  const color = (j) => COLORS[j % COLORS.length];
  // 接着前面的叫法起名：A楼、B楼 → C楼；1段、2段 → 3段；1#楼 → 2#楼
  function nextName(names) {
    const last = names[names.length - 1] || '', n = names.length;
    let m = last.match(/^(.*?)([A-Ya-y])([^A-Za-z0-9]*)$/);
    if (m) return m[1] + String.fromCharCode(m[2].charCodeAt(0) + 1) + m[3];
    m = last.match(/^(.*?)(\d+)(\D*)$/);
    return m ? m[1] + (+m[2] + 1) + m[3] : n + 1 + '段';
  }

  function setSegs(flow, m) {
    const names = (flow.names || []).slice(0, m);
    while (names.length < m) names.push(nextName(names));
    flow.names = names;
    for (const p of flow.procs) {
      const u = p.t.every((v) => v != null) && uniform(p.t);
      p.t = Array.from({ length: m }, (_, j) => (j < p.t.length ? p.t[j] : u ? p.t[0] : null));
    }
    flow.segs = m;
  }

  const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
  function normalize(f, parseDate, today) {
    const src = f && typeof f === 'object' ? f : {}, segs = int(src.segs, 1, MAX_SEG, 4);
    return { start: parseDate(src.start) ?? today, segs, names: Array.from({ length: segs }, (_, j) => String((Array.isArray(src.names) && src.names[j]) || j + 1 + '段').slice(0, 12)), mode: src.mode === 'multi' ? 'multi' : 'single',
      procs: (Array.isArray(src.procs) ? src.procs : []).slice(0, 300).map((p, i) => ({ id: 'p' + i + '_' + String((p && p.id) || '').slice(-8), name: String((p && p.name) || '').slice(0, 100),
        t: Array.from({ length: segs }, (_, j) => int(p && Array.isArray(p.t) ? p.t[j] : null, 0, 999, null)), gap: int(p && p.gap, -999, 999, 0) })) };
  }
  return { MAX_SEG, color, nextName, compute, step, setSegs, normalize };
});
