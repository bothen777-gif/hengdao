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

  // 每个施工段（楼）一种颜色，前四种是常用的黄、绿、红、蓝；超过 8 个循环使用，横道上始终标名称
  const COLORS = ['#E3A600', '#16A34A', '#DC2626', '#2563EB', '#9333EA', '#0D9488', '#DB2777', '#78716C'];
  const color = (j) => COLORS[j % COLORS.length];
  const isColor = (c) => /^#[0-9a-f]{6}$/i.test(c);
  // 用户改过的优先：先看这一道工序的这一段（proc 的 colors），再看整栋楼
  const colorOf = (flow, j, i) => (i != null && flow.procs[i].colors && flow.procs[i].colors[j]) || (flow.colors && flow.colors[j]) || color(j);
  // 接着前面的叫法起名：A楼、B楼 → C楼；1段、2段 → 3段；1#楼 → 2#楼
  function nextName(names) {
    const last = names[names.length - 1] || '', n = names.length;
    let m = last.match(/^(.*?)([A-Ya-y])([^A-Za-z0-9]*)$/);
    if (m) return m[1] + String.fromCharCode(m[2].charCodeAt(0) + 1) + m[3];
    m = last.match(/^(.*?)(\d+)(\D*)$/);
    return m ? m[1] + (+m[2] + 1) + m[3] : n + 1 + '段';
  }

  // 从项目名里认出楼号：万科1号2号4号楼 → 1号楼、2号楼、4号楼；也认 1、2、4号楼，一号楼二号楼，1#-3#楼，A、B、C座
  const CN = '零一二三四五六七八九';
  const cnNum = (s) => { const [a, b] = s.includes('十') ? s.split('十') : ['', s]; return s.includes('十') ? (a ? CN.indexOf(a) : 1) * 10 + (b ? CN.indexOf(b) : 0) : CN.indexOf(s); };
  const toCn = (n) => (n < 10 ? CN[n] : (n >= 20 ? CN[Math.floor(n / 10)] : '') + '十' + (n % 10 ? CN[n % 10] : ''));
  function buildings(title) {
    const N = '(?:(?<!\\d)\\d{1,3}(?!\\d)|[一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九]+|(?<![A-Za-z])[A-Za-z](?![A-Za-z]))', U = '(?:[号#＃]?[楼栋幢座]|[号#＃])', S = '[、,，;；和及与/\\s~～至到—-]';
    const runs = String(title).match(new RegExp(`${N}\\s*(?:(?:${U}${S}*|${S}+)${N}\\s*)*${U}`, 'g')) || [];
    let best = [];
    for (const run of runs) {
      const unit = run.match(new RegExp(`${U}$`))[0], out = [];
      const re = new RegExp(`(${N})|([~～至到—-])`, 'g');
      let m, range = false;
      while ((m = re.exec(run))) {
        if (m[2]) { range = out.length > 0; continue; }
        const v = m[1], prev = out[out.length - 1];
        if (/^[一二三四五六七八九]{2,}$/.test(v)) { out.push(...v); range = false; continue; } // 一二三号楼
        if (range && /^\d+$/.test(v) && /^\d+$/.test(prev)) for (let i = +prev + 1; i < +v && out.length < MAX_SEG; i++) out.push(String(i));
        else if (range && /^[A-Za-z]$/.test(v) && /^[A-Za-z]$/.test(prev)) for (let i = prev.charCodeAt(0) + 1; i < v.charCodeAt(0); i++) out.push(String.fromCharCode(i));
        else if (range && !/[\dA-Za-z]/.test(v + prev)) for (let i = cnNum(prev) + 1; i < cnNum(v); i++) out.push(toCn(i));
        out.push(v); range = false;
      }
      const names = [...new Set(out)].map((v) => v + unit);
      if (names.length > best.length) best = names;
    }
    return best.length > 1 && best.length <= MAX_SEG ? best : null; // 只有一栋楼时，段由用户自己分
  }
  // 按项目名给施工段命名。已经填了节拍且段数对不上，就不动用户的数据
  function applyTitle(flow, title) {
    const b = buildings(title); if (!b) return false;
    if (b.length !== flow.segs) { if (flow.procs.some((p) => p.t.some((v) => v != null))) return false; setSegs(flow, b.length); }
    flow.names = b; return true;
  }

  function setSegs(flow, m) {
    const names = (flow.names || []).slice(0, m);
    while (names.length < m) names.push(nextName(names));
    flow.names = names;
    if (flow.colors) flow.colors = Array.from({ length: m }, (_, j) => flow.colors[j] || null);
    for (const p of flow.procs) {
      if (p.colors) p.colors = Array.from({ length: m }, (_, j) => p.colors[j] || null);
      const u = p.t.every((v) => v != null) && uniform(p.t);
      p.t = Array.from({ length: m }, (_, j) => (j < p.t.length ? p.t[j] : u ? p.t[0] : null));
    }
    flow.segs = m;
  }

  const int = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
  function normalize(f, parseDate, today, title) {
    const src = f && typeof f === 'object' ? f : {}, segs = int(src.segs, 1, MAX_SEG, 4);
    const flow = { start: parseDate(src.start) ?? today, segs, names: Array.from({ length: segs }, (_, j) => String((Array.isArray(src.names) && src.names[j]) || j + 1 + '段').slice(0, 12)), mode: src.mode === 'multi' ? 'multi' : 'single',
      procs: (Array.isArray(src.procs) ? src.procs : []).slice(0, 300).map((p, i) => ({ id: 'p' + i + '_' + String((p && p.id) || '').slice(-8), name: String((p && p.name) || '').slice(0, 100),
        t: Array.from({ length: segs }, (_, j) => int(p && Array.isArray(p.t) ? p.t[j] : null, 0, 999, null)), gap: int(p && p.gap, -999, 999, 0), ...(p && Array.isArray(p.colors) && p.colors.slice(0, segs).some(isColor) ? { colors: Array.from({ length: segs }, (_, j) => (isColor(p.colors[j]) ? p.colors[j] : null)) } : {}), ...(Array.isArray(p && p.late) && p.late.some(Boolean) ? { late: p.late.slice(0, 50).map((v) => int(v, -999, 999, 0)) } : {}) })) };
    if (src.net && typeof src.net === 'object') flow.net = { mode: src.net.mode === 'flow' ? 'flow' : 'early', params: !!src.net.params, front: !!src.net.front, check: int(src.net.check, 0, 99999, null) }; // 网络图的画法和检查日
    if (Array.isArray(src.colors) && src.colors.slice(0, segs).some(isColor)) flow.colors = Array.from({ length: segs }, (_, j) => (isColor(src.colors[j]) ? src.colors[j] : null));
    if (!Array.isArray(src.names)) applyTitle(flow, title); // 旧版项目没有段名
    return flow;
  }
  return { MAX_SEG, color, colorOf, isColor, nextName, buildings, applyTitle, compute, step, setSegs, normalize };
});
