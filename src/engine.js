/* 进度计算核心：纯函数，界面、测试共用。日期内部用“天序号”（1970-01-01 起的整数天）。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./flow'));
  else root.Engine = factory(root.Flow);
})(typeof self !== 'undefined' ? self : this, function (Flow) {
  'use strict';
  const DAY = 86400000;
  const MAX_DURATION = 3650;
  const TYPES = ['FS', 'SS', 'FF'];

  function ymd(y, m, d) {
    const t = new Date(Date.UTC(y, m - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
    if (y < 1990 || y > 2199) return null;
    return Math.round(t.getTime() / DAY);
  }
  function parts(n) {
    const t = new Date(n * DAY);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), w: t.getUTCDay() };
  }
  function toISO(n) {
    if (n == null) return '';
    const p = parts(n);
    return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
  }
  function today() { const t = new Date(); return ymd(t.getFullYear(), t.getMonth() + 1, t.getDate()); }

  // 接受 2026-6-1、2026/6/1、2026.6.1、2026年6月1日、20260601、6-1、6/1、6月1日
  function parseDate(text, refYear) {
    const s = String(text == null ? '' : text).trim().replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 65248));
    let m = s.match(/^(\d{4})(\d{2})(\d{2})$/) || s.match(/^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?$/);
    if (m) return ymd(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?$/);
    if (m) return ymd(refYear || new Date().getFullYear(), +m[1], +m[2]);
    return null;
  }

  // 工序：{id,name,start,duration,end,preds:[{id,type,lag}]}，start/end 是天序号；end 只在开始日期和工期都没定时暂存
  function schedule(tasks) {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const out = new Map();
    const visiting = new Set();
    function visit(t) {
      if (out.has(t.id)) return out.get(t.id);
      if (visiting.has(t.id)) return { s: null, e: null, d: null, auto: true, cycle: true };
      visiting.add(t.id);
      const d = t.duration || null;
      const preds = (t.preds || []).filter((p) => byId.has(p.id));
      const r = { s: null, e: null, d, auto: preds.length > 0, driver: null, waiting: null };
      if (!preds.length) {
        r.s = t.start == null ? null : t.start;
        if (r.s != null && d) r.e = r.s + d - 1;
        else if (r.s == null && t.end != null) r.e = t.end;
      } else {
        for (const p of preds) {
          const q = visit(byId.get(p.id));
          const lag = p.lag || 0;
          let s = null;
          if (q.cycle) r.waiting = 'cycle';
          else if (p.type === 'SS') { if (q.s != null) s = q.s + lag; }
          else if (p.type === 'FF') {
            if (q.s != null && q.e != null && d) s = q.e + lag - d + 1;
            else if (q.s != null && q.e != null && !r.waiting) r.waiting = 'duration';
          } else if (q.s != null && q.e != null) s = q.e + 1 + lag;
          if (s == null) { if (!r.waiting) r.waiting = 'pred'; continue; }
          if (r.s == null || s > r.s) { r.s = s; r.driver = p; }
        }
        if (r.waiting) { r.s = null; r.driver = null; }
        if (r.s != null && d) r.e = r.s + d - 1;
      }
      visiting.delete(t.id);
      out.set(t.id, r);
      return r;
    }
    tasks.forEach(visit);
    return out;
  }

  // 会（直接或间接）依赖 id 的工序；它们不能再当 id 的前置，否则成环
  function dependents(tasks, id) {
    const res = new Set();
    let grew = true;
    while (grew) {
      grew = false;
      for (const t of tasks) {
        if (res.has(t.id)) continue;
        if ((t.preds || []).some((p) => p.id === id || res.has(p.id))) { res.add(t.id); grew = true; }
      }
    }
    return res;
  }

  // 修改 start / end / duration 中的一个，另一个自动算。r 是当前计算结果。返回错误文字或 null
  function setField(t, field, val, r) {
    if (field === 'start') {
      if (r.auto) return '开始日期由前置工作自动计算';
      if (val != null && t.end != null && !t.duration) {
        if (t.end < val) return '开始日期不能晚于结束日期';
        if (t.end - val + 1 > MAX_DURATION) return `工期不能超过 ${MAX_DURATION} 天`;
        t.duration = t.end - val + 1;
        t.end = null;
      }
      t.start = val;
      return null;
    }
    if (field === 'duration') {
      if (val != null && (!Number.isInteger(val) || val < 1 || val > MAX_DURATION)) return `工期请填 1 到 ${MAX_DURATION} 的整数`;
      t.duration = val;
      if (val && !r.auto && t.start == null && t.end != null) { t.start = t.end - val + 1; t.end = null; }
      return null;
    }
    if (val == null) { t.end = null; if (r.s != null) t.duration = null; return null; }
    if (r.s != null) {
      if (val < r.s) return '结束日期不能早于开始日期';
      if (val - r.s + 1 > MAX_DURATION) return `工期不能超过 ${MAX_DURATION} 天`;
      t.duration = val - r.s + 1; t.end = null;
      return null;
    }
    if (r.auto) return '要先算出开始日期，才能填结束日期';
    if (t.duration) { t.start = val - t.duration + 1; t.end = null; } else t.end = val;
    return null;
  }

  function removeTask(tasks, id) {
    const sch = schedule(tasks);
    return tasks.filter((t) => t.id !== id).map((t) => {
      if (!(t.preds || []).some((p) => p.id === id)) return t;
      const preds = t.preds.filter((p) => p.id !== id);
      const n = { ...t, preds };
      if (!preds.length) n.start = sch.get(t.id).s; // 没有前置了：保留原来算出的日期
      return n;
    });
  }

  function summary(tasks, sch) {
    let s = null, e = null;
    for (const t of tasks) {
      const r = sch.get(t.id);
      if (r.s != null && (s == null || r.s < s)) s = r.s;
      if (r.s != null && r.e != null && (e == null || r.e > e)) e = r.e;
    }
    return { s, e, days: s != null && e != null ? e - s + 1 : null };
  }

  // 时间轴的格子，按工期分档：头尾各留几天按单天，中间几天一格；中间凑不满一格的零头放在后边：
  // 超过 50 天的工序先按 5 天一格排，不够 5 天的按单天；50 天以内的并成一格（只剩一两天就按单天）。
  // 几道工序同时在干时，谁的格小按谁的；有工序开工、完工的地方断开，横道两端因此总是落在格子边上。
  const TIERS = [ // [工期不超过, 头尾各几天, 中间几天一格]
    [5, 0, 1], [10, 1, 2], [20, 2, 4], [50, 3, 8], [100, 4, 15], [Infinity, 5, 20]
  ];
  const STEPS = [2, 4, 5, 8, 15, 20]; // 可能出现的格子天数，图例用
  const tierOf = (b) => TIERS.find((t) => b.e - b.s + 1 <= t[0]);
  const REST = '#8A4B12'; // 零头那一格的底色，格里写天数
  const MANUAL = '#2C5C8F'; // 用户拖过分格线的月份
  const SHADES = { 2: '#0E6A62', 4: '#0D635C', 5: '#0C5B54', 8: '#0A4D47', 15: '#083B37', 20: '#042725' };
  const shade = (n) => SHADES[Object.keys(SHADES).find((k) => +k >= n)] || SHADES[20]; // 被切开的格子按最接近的深浅 // 表头底色，一格天数越多越深
  const monthKey = (d) => { const p = parts(d); return `${p.y}-${String(p.m).padStart(2, '0')}`; };
  const nextMonth = (d) => { const p = parts(d); return p.m === 12 ? ymd(p.y + 1, 1, 1) : ymd(p.y, p.m + 1, 1); };
  // 月份块的键：单月 '2027-10'；几个月合并 '2027-07~2027-10'
  const keyEnds = (key) => { const [a, b = a] = key.split('~'); return [a, b]; };
  const joinKeys = (k1, k2) => (k1 === k2 ? k1 : `${keyEnds(k1)[0]}~${keyEnds(k2)[1]}`);
  // 改一块的疏密（n=0 恢复自动）；和它重叠的旧设置去掉。返回新表，空了返回 null
  function setMonths(months, key, n) {
    const [a, b] = keyEnds(key), out = {};
    for (const [k, v] of Object.entries(months || {})) { const [c, d] = keyEnds(k); if (d < a || c > b) out[k] = v; }
    if (n) out[key] = n;
    return Object.keys(out).length ? out : null;
  }
  // 表头上的叫法，从长到短：2027年7、8、9、10月 → 7、8、9、10月 → 7-10月 → 7-10
  function monthNames(key) {
    const [a, b] = keyEnds(key); let [y, m] = a.split('-').map(Number); const [y2, m2] = b.split('-').map(Number);
    if (a === b) return [`${y}年${m}月`, `${m}月`, `${m}`];
    const years = [], y1 = y, m1 = m;
    while (y < y2 || (y === y2 && m <= m2)) { if (!years.length || years[years.length - 1][0] !== y) years.push([y, []]); years[years.length - 1][1].push(m); if (++m > 12) { m = 1; y++; } }
    const all = years.map(([yy, ms]) => `${yy}年${ms.join('、')}月`).join('、');
    return y1 === y2 ? [all, `${years[0][1].join('、')}月`, `${m1}-${m2}月`, `${m1}-${m2}`] : [all, `${y1}年${m1}月-${y2}年${m2}月`, `${m1}-${m2}月`, `${m1}-${m2}`];
  }
  const colKey = (c) => c.grp || monthKey(c.d);
  const newMonth = (cols, i) => i === 0 || colKey(cols[i]) !== colKey(cols[i - 1]);
  // 图上有横道的各个月（合并的算一块）：[{key, a, z}]，a 是第一天，z 是最后一天的后一天
  function monthsOf(spans, from, to, months) {
    if (!spans.length) return [];
    let a = Math.max(from, Math.min(...spans.map((b) => b.s)));
    const end = Math.min(to, Math.max(...spans.map((b) => b.e))) + 1, out = [];
    const groups = Object.keys(months || {}).filter((k) => k.includes('~'));
    while (a < end) {
      const mk = monthKey(a), g = groups.find((k) => { const [c, d] = keyEnds(k); return c <= mk && mk <= d; });
      let z = nextMonth(a); if (g) while (monthKey(z) <= keyEnds(g)[1]) z = nextMonth(z);
      z = Math.min(z, end); out.push({ key: g || mk, a, z }); a = z;
    }
    return out;
  }
  // 把一个月拖成 width 宽（单位：格）时，几天一格最接近
  function stepFor(days, width) {
    let best = 1;
    for (let n = 2; n <= days; n++) if (Math.abs(Math.ceil(days / n) - width) < Math.abs(Math.ceil(days / best) - width)) best = n;
    return best;
  }
  // months：{'2027-01': 3} 表示用户把 1 月拖成了 3 天一格，这个月不再按规矩分
  // 自己调过的月份嵌进自动排的格子里：别的月份原样不动，只把跨进来的那一格切开
  function timeline(spans, from, to, months) {
    const base = autoLine(spans, from, to), mine = months ? monthsOf(spans, from, to, months).filter((m) => months[m.key]) : [];
    if (!mine.length) return base;
    const cols = [];
    let i = 0;
    for (const c of base) {
      let d = c.d; const z = c.d + c.n;
      while (d < z) {
        while (i < mine.length && mine[i].z <= d) i++;
        const m = mine[i];
        if (!m || m.a >= z) { cols.push(d === c.d ? c : { ...c, d, n: z - d }); break; }
        if (d < m.a) { cols.push({ ...c, d, n: m.a - d }); d = m.a; }
        if (d === m.a) for (let q = m.a, n = months[m.key]; q < m.z; q += n) cols.push({ d: q, n: Math.min(n, m.z - q), man: true, ...(m.key.includes('~') ? { grp: m.key } : {}) });
        d = m.z;
      }
    }
    return cols;
  }
  function autoLine(spans, from, to) {
    const cuts = new Set([from, to + 1]);
    for (const b of spans) for (const c of [b.s, b.e + 1]) if (c > from && c <= to) cuts.add(c);
    const at = [...cuts].sort((a, b) => a - b), cols = [];
    for (let i = 0; i + 1 < at.length; i++) {
      const a = at[i], z = at[i + 1], on = spans.filter((b) => b.s <= a && b.e >= z - 1);
      let d = a;
      const n = on.length ? Math.min(...on.map((b) => tierOf(b)[2])) : 1;
      if (n > 1) {
        const lo = Math.max(a, ...on.map((b) => b.s + tierOf(b)[1])), hi = Math.min(z, ...on.map((b) => b.e + 1 - tierOf(b)[1]));
        if (lo < hi) {
          for (; d < lo; d++) cols.push({ d, n: 1 });
          for (; d + n <= hi; d += n) cols.push({ d, n });
          if (n > 8) for (; d + 5 <= hi; d += 5) cols.push({ d, n: 5 });
          else if (hi - d > 2) { cols.push({ d, n: hi - d, rest: true }); d = hi; }
        }
      }
      for (; d < z; d++) cols.push({ d, n: 1 });
    }
    return cols;
  }
  // 日期 → 第几格（可以是小数）；超出范围按一天一格外推
  function colPos(cols, d) {
    const n = cols.length, end = cols[n - 1].d + cols[n - 1].n;
    if (d <= cols[0].d) return d - cols[0].d;
    if (d >= end) return n + d - end;
    let lo = 0, hi = n - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (cols[m].d <= d) lo = m; else hi = m - 1; }
    return lo + (d - cols[lo].d) / cols[lo].n;
  }

  function predText(t, tasks) {
    return (t.preds || []).map((p) => {
      const i = tasks.findIndex((x) => x.id === p.id);
      return i < 0 ? '' : `${i + 1}${p.type}${p.lag ? (p.lag > 0 ? '+' : '−') + Math.abs(p.lag) + '天' : ''}`;
    }).filter(Boolean).join('，');
  }

  // 清洗读入的项目文件
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tasks)) throw new Error('这不是横道图项目文件');
    const num = (v) => (Number.isInteger(v) ? v : null);
    const seen = new Set();
    const tasks = raw.tasks.slice(0, 5000).map((t, i) => {
      let id = String((t && t.id) || 't' + i);
      while (seen.has(id)) id += '_';
      seen.add(id);
      const d = num(t && t.duration);
      return {
        id, name: String((t && t.name) || '').slice(0, 100),
        start: parseDate(t && t.start), end: parseDate(t && t.end),
        duration: d && d > 0 && d <= MAX_DURATION ? d : null,
        ...(t && Flow.isColor(t.color) ? { color: t.color } : {}),
        preds: Array.isArray(t && t.preds) ? t.preds.filter((p) => p && typeof p === 'object').map((p) => ({
          id: String(p.id), type: TYPES.includes(p.type) ? p.type : 'FS',
          lag: Math.max(-999, Math.min(999, num(p.lag) || 0))
        })) : []
      };
    });
    for (const t of tasks) t.preds = t.preds.filter((p, i, a) => p.id !== t.id && seen.has(p.id) && a.findIndex((x) => x.id === p.id) === i);
    let months = null;
    for (const [k, v] of Object.entries(raw.months && typeof raw.months === 'object' ? raw.months : {})) {
      const [a, b] = keyEnds(k), one = a === b;
      if (/^\d{4}-(0[1-9]|1[0-2])(~\d{4}-(0[1-9]|1[0-2]))?$/.test(k) && a <= b && Number.isInteger(v) && v >= 1 && v <= (one ? 31 : 9999)) months = setMonths(months, one ? a : k, v);
    }
    const kind = raw.kind === 'flow' ? 'flow' : 'gantt';
    return { name: String(raw.name || '未命名项目').slice(0, 100), kind, tasks, ...(months ? { months } : {}), ...(kind === 'flow' ? { flow: Flow.normalize(raw.flow, parseDate, today(), raw.name) } : {}) };
  }
  function serialize(p) {
    return { format: 'hengdao', version: 1, name: p.name, kind: p.kind || 'gantt', ...(p.months && Object.keys(p.months).length ? { months: p.months } : {}),
      ...(p.kind === 'flow' ? { flow: { ...p.flow, start: toISO(p.flow.start) } } : {}),
      tasks: p.tasks.map((t) => ({ id: t.id, name: t.name, start: toISO(t.start) || null, end: toISO(t.end) || null, duration: t.duration || null, ...(t.color ? { color: t.color } : {}), preds: t.preds })) };
  }

  return { DAY, TYPES, MAX_DURATION, ymd, parts, toISO, today, parseDate, STEPS, REST, MANUAL, joinKeys, setMonths, monthNames, colKey, newMonth, monthsOf, stepFor, timeline, colPos, shade, schedule, dependents, setField, removeTask, summary, predText, normalize, serialize };
});
