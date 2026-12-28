// 端到端：用真实界面录入示例图的数据，核对日期、横道和导出。运行：node test/ui.js <输出目录>
let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); } const { _electron } = pw; const assert = require('assert'); const fs = require('fs'); const path = require('path');
const out = process.argv[2] || 'test-out'; fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const S = [['土方开挖','6-1','6-3',3],['基础处理','6-2','6-4',3],['基础垫层','6-4','6-8',5],['垫层清理','6-9','6-10',2],['筏板基础钢筋绑扎','6-11','6-15',5],['基础钢筋绑扎','6-12','6-18',7],['筏板基础模板支护','6-19','6-20',2],['基础模板支护','6-20','6-22',3],['基础混凝土浇筑','6-23','6-28',6],['二层柱子钢筋绑扎','6-29','6-30',2],['基础二层钢筋绑扎','6-30','7-1',2],['二层柱支模板送梁底','7-1','7-4',4],['合梁邦','7-2','7-6',5],['基础二层支模板','7-5','7-12',8],['二层混凝土浇筑','7-12','7-15',4],['二层混凝土养护','7-15','7-17',3],['零星项目施工','7-15','7-18',4],['现场清扫','7-18','7-18',1],['竣工验收','7-18','7-20',3]];
(async () => {
  const launch = async () => { const app = await _electron.launch({ executablePath: process.env.APP || process.env.ELECTRON || require('electron'), args: process.env.APP ? ['--no-sandbox'] : ['--no-sandbox', path.join(__dirname, '..')], env: { ...process.env, HENGDAO_DATA: path.resolve(out, 'data') } });
    const w = await app.firstWindow(); if (process.env.WIN) { await app.evaluate(({ BrowserWindow }, s) => { const b = BrowserWindow.getAllWindows()[0]; b.setMinimumSize(400, 300); b.setContentSize(...s); }, process.env.WIN.split('x').map(Number)); await w.waitForTimeout(300); } w.on('pageerror', (e) => { console.log('PAGEERROR', e); process.exitCode = 1; }); w.on('console', (m) => { if (m.type() === 'error') { console.log('CONSOLE', m.text()); process.exitCode = 1; } }); return [app, w]; };
  let [app, w] = await launch(); const shot = (n) => w.screenshot({ path: path.join(out, n + '.png') });
  await w.waitForSelector('.empty'); await shot('1-home');
  await w.click('#new'); await w.fill('#ask-i', '某某项目'); await w.keyboard.press('Enter'); await w.waitForSelector('.ghost'); await shot('2-empty');
  const val = (i, f) => w.inputValue(`.r:nth-child(${i}) [data-f=${f}]`);
  await w.click('.ghost .nm');
  for (let i = 0; i < S.length; i++) {
    const [n, s, e, d] = S[i];
    await w.fill('#f-name', n); await w.fill('#f-start', i ? s : '2023-' + s);
    if (i % 2) await w.fill('#f-dur', String(d)); else await w.fill('#f-end', e);
    await w.click(i < S.length - 1 ? '#dlg-next' : '#dlg-ok');
  }
  const iso = (x) => '2023-' + x.split('-').map((a) => a.padStart(2, '0')).join('-');
  for (let i = 0; i < S.length; i++) assert.deepEqual([await val(i + 1, 'start'), await val(i + 1, 'end'), await val(i + 1, 'duration')], [iso(S[i][1]), iso(S[i][2]), String(S[i][3])], S[i][0]);
  assert.equal(await w.textContent('#st-d'), '50 天'); await shot('3-sample');
  await app.evaluate(({ dialog }, d) => { dialog.showSaveDialog = async (_w, o) => ({ canceled: false, filePath: d + '/out-' + (global.n = (global.n || 0) + 1) + '.' + o.filters[0].extensions[0] }); }, path.resolve(out));
  for (const k of [1, 2, 3, 4]) { await w.click('#export'); if (k === 1) await shot('4-menu'); await w.click(`#menu button:nth-child(${k})`); await w.waitForSelector('#toast button'); assert.match(await w.textContent('#toast'), /导出好了/); await w.evaluate(() => { document.getElementById('toast').hidden = true; }); }
  // 表格内直接改，然后立刻点别处
  await w.fill('.r:nth-child(1) [data-f=duration]', '5'); await w.click('.r:nth-child(2) .nm');
  assert.equal(await val(1, 'end'), '2023-06-05'); assert.equal(await w.inputValue('#f-name'), '基础处理');
  // 前置：多选 + SS + 间隔
  await w.click('#preds .p[data-id]:nth-child(1)'); assert.equal(await w.inputValue('#f-start'), '2023-06-06');
  await w.selectOption('#preds .p:nth-child(1) select', 'SS'); assert.equal(await w.inputValue('#f-start'), '2023-06-01');
  await w.fill('#preds .p:nth-child(1) .lag input', '2'); await w.keyboard.press('Tab'); assert.equal(await w.inputValue('#f-start'), '2023-06-03');
  await w.selectOption('#preds .p:nth-child(1) select', 'FF'); assert.equal(await w.inputValue('#f-end'), '2023-06-07'); await shot('5-dialog');
  await w.click('#dlg-ok'); assert.equal(await val(2, 'end'), '2023-06-07');
  await w.click('.r:nth-child(3) .nm'); await w.click('#preds .p:nth-child(1)'); await w.click('#preds .p:nth-child(2)'); await w.fill('#preds .p:nth-child(2) .lag input', '1'); await w.keyboard.press('Enter');
  assert.equal(await w.isVisible('#dlg'), false); assert.equal(await val(3, 'start'), '2023-06-09');
  await w.click('.r:nth-child(4) .nm'); await w.click('#preds .p:nth-child(3)'); await w.selectOption('#preds .p:nth-child(3) select', 'SS'); await w.fill('#preds .p:nth-child(3) .lag input', '-2'); await w.click('#dlg-ok');
  assert.equal(await val(4, 'start'), '2023-06-07');
  // 连锁：改第 1 道，后面都跟着走；循环候选不可选
  await w.fill('.r:nth-child(1) [data-f=duration]', '6'); await w.keyboard.press('Enter'); assert.equal(await val(3, 'start'), '2023-06-10'); assert.equal(await val(4, 'start'), '2023-06-08');
  await w.click('.r:nth-child(1) .nm'); assert.equal(await w.isDisabled('#preds .p:nth-child(1) [type=checkbox]'), true); await shot('6-blocked'); await w.keyboard.press('Escape');
  await shot('7-links');
  // 错误输入：提示并恢复；弹框里错误输入不保存
  await w.fill('.r:nth-child(1) [data-f=start]', 'abc'); await w.keyboard.press('Enter'); assert.equal(await val(1, 'start'), '2023-06-01'); assert.match(await w.textContent('#toast'), /看不懂/);
  await w.click('.r:nth-child(1) .nm'); await w.fill('#f-dur', '0'); await w.click('#dlg-ok'); assert.equal(await w.isVisible('#dlg'), true); await w.click('#dlg-cancel');
  await w.click('.ghost .nm'); await w.click('#dlg-ok'); assert.match(await w.textContent('#dlg-msg'), /名称/); await w.click('#dlg-cancel');
  // 删除 + 撤销
  await w.hover('.r:nth-child(1)'); await w.click('.r:nth-child(1) .no'); await shot('8-rowmenu'); await w.click('#menu .del'); assert.equal(await w.locator('.r').count(), 19);
  assert.equal(await val(1, 'end'), '2023-06-08'); await w.click('#toast button'); assert.equal(await w.locator('.r').count(), 20); assert.equal(await val(1, 'start'), '2023-06-01');
  await w.click('#zfit'); await w.setViewportSize({ width: 1040, height: 640 }).catch(() => {}); await shot('9-small');
  // 没失焦就关窗口，重开后数据还在
  await w.fill('.r:nth-child(1) [data-f=duration]', '7'); await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()).catch(() => {}); await new Promise((r) => setTimeout(r, 1500)); await app.close().catch(() => {});
  [app, w] = await launch(); await w.waitForSelector('.go'); await shot('10-home'); await w.click('.go'); assert.equal(await val(1, 'duration'), '7'); assert.match(await w.textContent('.r:nth-child(3) small'), /1FS，2FS\+1天/);
  // 流水施工
  await w.click('#back'); await w.click('#new'); await w.fill('#ask-i', '一号楼基础'); await w.click('#ask-k label:nth-of-type(2)'); await shot('11-new'); await w.click('#ask-ok');
  await w.waitForSelector('#w-table'); assert.equal(await w.inputValue('[data-w="seg:2"]'), 'C楼'); await w.click('#w-more'); assert.equal(await w.inputValue('[data-w="seg:3"]'), 'D楼'); await w.fill('[data-w="seg:3"]', '地下车库'); await w.fill('#w-start', '2026-3-2'); await w.keyboard.press('Enter');
  const names = ['挖土方', '做垫层', '砌基础', '回填土'], rh = ['2 3 2 1', '3 2 4 2', '3 4 2 3', '2'];
  for (let i = 0; i < 4; i++) { await w.click('.addp'); await w.keyboard.type(names[i]); await w.keyboard.press('Tab'); await w.keyboard.type(rh[i]); await w.keyboard.press('Tab'); }
  const res = () => w.textContent('#w-res'); assert.match(await res(), /无节奏.*2 \+ 3 \+ 6\) \+ 8 = 19 天/);
  assert.equal(await w.textContent('#st-e'), '2026-03-20'); assert.equal(await w.locator('#chart .seg').count(), 16); assert.equal(new Set(await w.locator('#chart .seg').evaluateAll((a) => a.slice(0, 4).map((x) => x.querySelector('.ln').getAttribute('fill')))).size, 4); assert.match(await w.textContent('#chart'), /A楼[\s\S]*地下车库/); await shot('12-flow');
  await w.fill('#w-table tbody tr:nth-child(2) td:nth-last-child(3) input', '2'); await w.keyboard.press('Enter'); assert.equal(await w.textContent('#st-d'), '21 天');
  await app.evaluate(({ dialog }, d) => { dialog.showSaveDialog = async (_w, o) => ({ canceled: false, filePath: d + '/flow-' + (global.n = (global.n || 0) + 1) + '.' + o.filters[0].extensions[0] }); }, path.resolve(out));
  for (const k of [1, 2, 4]) { await w.click('#export'); await w.click(`#menu button:nth-child(${k})`); await w.waitForSelector('#toast button'); assert.match(await w.textContent('#toast'), /导出好了/); await w.evaluate(() => { document.getElementById('toast').hidden = true; }); }
  await w.selectOption('#w-mode', 'multi'); assert.match(await res(), /先按一般流水/);
  const row = (i, v) => w.fill(`#w-table tbody tr:nth-child(${i}) td:nth-child(3) input`, v);
  await w.fill('#w-table tbody tr:nth-child(2) td:nth-last-child(3) input', '0'); await w.click('#w-table tbody tr:nth-child(4) .no'); await w.click('#menu .del');
  await w.click('#w-more'); await w.click('#w-more'); assert.equal(await w.inputValue('#w-segs'), '6');
  await row(1, '6 6 6 6 6 6'); await row(2, '4 4 4 4 4 4'); await row(3, '2 2 2 2 2 2'); await w.keyboard.press('Enter');
  assert.match(await res(), /成倍节拍.*22 天/); assert.equal(await w.locator('.r.out').count(), 6); await shot('13-multi');
  await w.click('#undo'); assert.match(await res(), /先按|填完/); await w.click('#redo'); assert.match(await res(), /22 天/);
  await w.click('#back'); await w.waitForSelector('.go'); await shot('14-home'); await w.click('.go >> text=一号楼基础'); assert.match(await res(), /22 天/); assert.equal(await w.textContent('#st-s'), '2026-03-02');
  // 照片上的例子 + 从项目名认楼号
  await w.click('#back'); await w.click('#new'); await w.fill('#ask-i', '万科1号2号4号5号楼'); await w.click('#ask-k label:nth-of-type(2)'); await w.click('#ask-ok'); await w.waitForSelector('#w-table'); assert.equal(await w.inputValue('#w-segs'), '4'); assert.equal(await w.inputValue('[data-w="seg:2"]'), '4号楼');
  for (const [n, t] of [['土方', '4 4 1 2'], ['主体', '3 2 2 2'], ['装修', '2 2 3 2']]) { await w.click('.addp'); await w.keyboard.type(n); await w.keyboard.press('Tab'); await w.keyboard.type(t); await w.keyboard.press('Tab'); }
  await w.evaluate(() => document.activeElement.blur()); assert.match(await res(), /17 天/); assert.equal(await w.locator('#chart text', { hasText: '号楼' }).count(), 12); await shot('15-photo');
  // 流水施工：改 2号楼，所有工序的 2号楼一起变，别的楼不变
  const ln = (j) => w.locator(`#chart g[data-seg="${j}"] .ln`).evaluateAll((a) => [...new Set(a.map((e) => e.getAttribute('fill')))].join()), was = [await ln(0), await ln(2), await ln(3)];
  await w.locator('#chart g[data-seg="1"]').first().click({ button: 'right' }); await w.click('#pal-sw [data-c="#9333EA"]'); assert.equal(await ln(1), '#9333EA'); assert.deepEqual([await ln(0), await ln(2), await ln(3)], was); await w.evaluate(() => { document.getElementById('toast').hidden = true; }); await shot('21-flowcolor'); await w.click('#pal-ok');
  // 只改这一段；再选“全部”又统一回来
  const seg1 = () => w.locator('#chart g[data-seg="1"] .ln').evaluateAll((a) => a.map((e) => e.getAttribute('fill'))); await w.locator('#chart g[data-seg="1"]').nth(1).click({ button: 'right' }); assert.equal(await w.getAttribute('#pal-r [data-all="1"]', 'aria-pressed'), 'true'); await w.click('#pal-r button:first-child'); assert.match(await w.textContent('#pal-t'), /^主体 2号楼/); await w.click('#pal-sw [data-c="#111827"]'); assert.deepEqual(await seg1(), ['#9333EA', '#111827', '#9333EA']); await w.evaluate(() => { document.getElementById('toast').hidden = true; }); await shot('21-one');
  await w.click('#pal-r button:last-child'); const hb = await w.locator('#pal-sv').boundingBox(); await w.mouse.move(hb.x + 200, hb.y + 20); await w.mouse.down(); await w.mouse.move(hb.x + 220, hb.y + 30); assert.equal(new Set(await seg1()).size, 1, '拖动时预览全部'); await w.mouse.up(); assert.equal(new Set(await seg1()).size, 1); await w.click('#undo'); assert.deepEqual(await seg1(), ['#9333EA', '#111827', '#9333EA']);
  await w.click('#tab-net'); await w.locator('#chart g[data-seg="0"][data-proc="0"]').first().click({ button: 'right' }); await w.click('#pal-r button:first-child'); await w.click('#pal-sw [data-c="#DB2777"]'); await w.click('#pal-ok'); assert.equal(await w.locator('#chart rect[fill="#DB2777"]').count(), 1); assert.equal(await w.locator('#chart rect[fill="#111827"]').count(), 1); await w.click('#undo'); await w.click('#tab-bar'); await w.locator('#chart g[data-seg="1"]').first().click({ button: 'right' }); await w.click('#pal-def'); await w.click('#pal-sw [data-c="#9333EA"]'); assert.deepEqual(await seg1(), ['#9333EA', '#9333EA', '#9333EA']); await w.click('#pal-ok');
  for (const k of [1, 2]) { await w.click('#export'); await w.click(`#menu button:nth-child(${k})`); await w.waitForSelector('#toast button'); await w.evaluate(() => { document.getElementById('toast').hidden = true; }); }
  // 双代号网络图：切过去、看关键线路、改颜色、导出、切回来
  await w.click('#tab-net'); assert.equal(await w.evaluate(() => flowNet.arrows.filter((x) => x.kind === 'work').length), 12); assert.ok(await w.locator('#chart [data-kind="work"]').count() >= 12); assert.ok(await w.locator('#chart [data-crit]').count() > 3); assert.equal(await w.locator('#rows .r').first().evaluate((r) => r.offsetHeight), await w.evaluate(() => flowNet.box[0].h)); assert.equal(await w.evaluate(() => flowNet.arrows.filter((x) => x.kind === 'step').length), 0); assert.match(await res(), /计算工期[\s\S]*关键线路[\s\S]*①→②/); assert.ok(await w.locator('#chart rect[fill="#9333EA"]').count() >= 3); await shot('22-net'); await w.click('#n-par'); assert.ok(await w.evaluate(() => flowNet.params)); await shot('23-params'); await w.click('#n-front'); const iso2 = await w.evaluate(() => E.toISO(P.flow.start + 7)); await w.fill('#n-date', iso2); await w.keyboard.press('Enter'); await w.fill('[data-late="0"]', '2'); await w.keyboard.press('Enter'); assert.match(await w.textContent('.r.out:nth-child(1) small'), /晚 2 天/); assert.match(await res(), /总工期要晚 2 天/); const dot = await w.locator('.fd[data-row="0"]').boundingBox(), one = await w.evaluate(() => netX(6) - netX(5)); await w.locator('.fd[data-row="0"]').hover(); await w.mouse.down(); await w.mouse.move(dot.x + dot.width / 2 - one, dot.y + 8, { steps: 4 }); await w.mouse.up(); assert.equal(await w.inputValue('[data-late="0"]'), '3'); await shot('24-front'); await w.click('#back'); await w.click('.go >> text=万科1号2号4号5号楼'); await w.click('#tab-net'); assert.equal(await w.inputValue('[data-late="0"]'), '3'); assert.equal(await w.inputValue('#n-date'), iso2);
  for (const k of [1, 2, 3]) { await w.click('#export'); await w.click(`#menu button:nth-child(${k})`); await w.waitForSelector('#toast button'); assert.match(await w.textContent('#toast'), /导出好了/); await w.evaluate(() => { document.getElementById('toast').hidden = true; }); }
  await w.selectOption('#n-mode', 'flow'); assert.equal(await w.evaluate(() => flowNet.total), 17); await w.press('th [data-w="seg:0"]', 'Enter'); await w.fill('#w-table tbody tr:nth-child(1) td:nth-child(3) input', '6'); await w.keyboard.press('Enter'); assert.equal(await w.evaluate(() => flowNet.total + ' 天'), await w.textContent('#st-d')); assert.notEqual(await w.textContent('#st-d'), '17 天'); await w.click('#undo'); await w.click('#tab-bar'); assert.equal(await w.locator('#chart .ln').count(), 12);
  // 长工序：照用户的“万科1号楼”，不用滚动就能看全
  await w.click('#back'); await w.click('#new'); await w.fill('#ask-i', '万科1号楼'); await w.click('#ask-ok'); await w.waitForSelector('.ghost'); await w.click('.ghost .nm');
  for (const [i, [n, d, type, lag]] of [['土方开挖', 3], ['基础处理', 5, 'FS', 0], ['基础垫层', 100, 'SS', 3], ['垫层清理', 6, 'FS', 0]].entries()) {
    await w.fill('#f-name', n); await w.fill('#f-dur', String(d));
    if (!i) await w.fill('#f-start', '2026-12-27'); else { const p = `#preds .p:nth-child(${i})`; await w.click(p); await w.selectOption(p + ' select', type); await w.fill(p + ' .lag input', String(lag)); }
    await w.click(i < 3 ? '#dlg-next' : '#dlg-ok');
  }
  assert.equal(await w.textContent('#st-d'), '112 天'); assert.equal(await val(4, 'end'), '2027-04-17'); assert.match(await w.textContent('#h-step'), /15天/); assert.ok(await w.evaluate(() => document.getElementById('scroll').scrollWidth <= document.getElementById('scroll').clientWidth + 1)); await w.evaluate(() => { document.activeElement.blur(); document.getElementById('toast').hidden = true; }); await shot('18-long');
  for (const [i, d, n] of [[3, 124, 20], [4, 21, 8]]) { await w.fill(`.r:nth-child(${i}) [data-f=duration]`, String(d)); await w.keyboard.press('Enter'); assert.ok(await w.locator(`#axis rect[data-n="${n}"]`).count(), n + ' 天一格'); }
  // 拖月份分格线
  const grip = async (m) => { const b = await w.locator(`.grip[data-m="${m}"]`).boundingBox(); return [b.x + 5, b.y + 20]; }, manual = () => w.evaluate(() => JSON.stringify(P.months || {}));
  let [gx, gy] = await grip('2027-04'); await w.mouse.move(gx, gy); await w.mouse.down(); await w.mouse.move(gx - 40, gy, { steps: 6 }); const bx = (m) => w.evaluate((q) => axisInfo.X(axisInfo.months.find((z) => z.key === q).a) + document.getElementById('axis').getBoundingClientRect().left, m), [x4, x3, x2] = await w.evaluate(() => ['2027-04', '2027-03', '2027-02'].map((k) => grip.blocks.find((b) => b.key === k).x + document.getElementById('axis').getBoundingClientRect().left)); assert.ok(Math.abs(x4 - await bx('2027-04')) < 1);
  await w.mouse.move(x4 + 3, gy, { steps: 4 }); assert.match(await w.textContent('#drag-tip'), /^4月：每格 30 天/); await w.mouse.move(x4 - 9, gy); assert.match(await w.textContent('#drag-tip'), /^3、4月合并/); await w.mouse.move(x3 - 9, gy); assert.match(await w.textContent('#drag-tip'), /^2、3、4月合并/); await w.mouse.move(x2 - 9, gy); assert.match(await w.textContent('#drag-tip'), /^1、2、3、4月合并/); await w.mouse.move(gx + 2000, gy, { steps: 4 }); assert.match(await w.textContent('#drag-tip'), /每格 1 天/);
  const mid = await w.evaluate(() => axisInfo.X(axisInfo.months.find((q) => q.key === '2027-04').a) + 10 * dayW + document.getElementById('axis').getBoundingClientRect().left); await w.mouse.move(mid, gy, { steps: 3 }); await shot('23-drag'); await w.mouse.up();
  assert.equal(await manual(), '{"2027-04":3}'); assert.ok(await w.locator('#axis rect[data-n="man3"]').count()); assert.equal(await w.isVisible('#drag-tip'), false); assert.equal(await val(3, 'duration'), '124');
  await w.click('#undo'); assert.equal(await manual(), '{}'); await w.click('#redo'); assert.equal(await manual(), '{"2027-04":3}');
  await w.waitForTimeout(600); [gx, gy] = await grip('2027-04'); await w.evaluate(() => { document.getElementById('scroll').scrollLeft = 0; }); await w.locator('.grip[data-m="2027-04"]').dblclick(); assert.equal(await manual(), '{}');
  await w.locator('.grip[data-m="2027-01"]').click({ button: 'right' }); assert.match(await w.textContent('#menu'), /1月恢复自动/); await w.click('#menu button:has-text("每格 5 天")'); assert.equal(await manual(), '{"2027-01":5}'); assert.ok(await w.evaluate(() => document.querySelector('.head .left').scrollHeight <= 57), '表头说明溢出'); await shot('24-manual'); await w.click('#mauto'); assert.equal(await w.isVisible('#mauto'), false); assert.equal(await manual(), '{}');
  // 天与天之间的线：任意一条都能拖，变的是它所在的月；双击恢复
  const day = w.locator('.dgrip[data-m="2027-05"]'), nd = await day.count(); assert.ok(nd > 5); const before = await w.evaluate(() => axisInfo.X(axisInfo.months.find((q) => q.key === '2027-05').z));
  for (const i of [0, Math.floor(nd / 2)]) {
    let b = await day.nth(i).boundingBox(); assert.equal(await day.nth(i).evaluate((e) => getComputedStyle(e).cursor), 'ew-resize'); const cx = b.x + b.width / 2, left = await bx('2027-05');
    await w.mouse.move(cx, b.y + 15); await w.mouse.down(); await w.mouse.move(left + (cx - left) * 0.4, b.y + 15, { steps: 5 }); assert.match(await w.textContent('#drag-tip'), /^5月：每格 \d+ 天/); if (i) await shot('26-daydrag'); await w.mouse.up();
    assert.match(await manual(), /^\{"2027-05":([2-9]|\d\d)\}$/); assert.ok(await w.evaluate(() => axisInfo.X(axisInfo.months.find((q) => q.key === '2027-05').z)) < before);
    await w.waitForTimeout(500); await day.first().dblclick(); assert.equal(await manual(), '{}');
  }
  await w.locator('.grip[data-m="2027-04"]').click({ button: 'right' }); await w.click('#menu button:has-text("和前面的3月合并")'); assert.match(await manual(), /"2027-03~2027-04":/); await w.locator('.grip[data-m="2027-03~2027-04"]').click({ button: 'right' }); await w.click('#menu button:has-text("和前面的2月合并")'); assert.match(await manual(), /^\{"2027-02~2027-04":\d+\}$/); await shot('25-merge'); await w.click('#mauto'); assert.equal(await manual(), '{}');
  await w.click('#zfit');
  // 右键改颜色：只变这一条
  const barFill = (i) => w.locator('#chart .bar').nth(i).evaluate((e) => getComputedStyle(e).fill);
  await w.locator('#chart g[data-id]').nth(1).click({ button: 'right' }); await w.click('#pal-sw [data-c="#DC2626"]'); assert.equal(await barFill(1), 'rgb(220, 38, 38)'); assert.match(await barFill(0), /glass/);
  await w.fill('#pal-x', '#zzz'); await w.keyboard.press('Tab'); assert.equal(await barFill(1), 'rgb(220, 38, 38)'); await w.fill('#pal-x', '#7a3'); await w.keyboard.press('Enter'); await w.evaluate(() => document.activeElement.blur()); assert.equal(await barFill(1), 'rgb(119, 170, 51)');
  const sv = await w.locator('#pal-sv').boundingBox(); await w.mouse.move(sv.x + 20, sv.y + 20); await w.mouse.down(); await w.mouse.move(sv.x + 230, sv.y + 40, { steps: 5 }); await w.mouse.up(); const dragged = await barFill(1); assert.notEqual(dragged, 'rgb(119, 170, 51)'); await w.locator('#pal-h').fill('300'); assert.notEqual(await barFill(1), dragged); await shot('20-color'); assert.deepEqual(await w.evaluate(() => { const s = document.getElementById('scroll'); return [s.scrollWidth <= s.clientWidth, s.scrollHeight <= s.clientHeight]; }), [true, true], '不该有滚动条');
  await w.click('#pal-ok'); await w.click('#undo'); assert.equal(await barFill(1), dragged); await w.click('#undo'); assert.equal(await barFill(1), 'rgb(119, 170, 51)');
  await w.locator('#chart g[data-id]').nth(2).click({ button: 'right' }); await w.click('#pal-sw [data-c="#EA580C"]'); await w.click('#pal-def'); assert.match(await barFill(2), /glass/); await w.click('#pal-sw [data-c="#EA580C"]'); await w.keyboard.press('Escape'); assert.equal(await w.isVisible('#pal'), false);
  await w.locator('#chart g[data-id]').nth(0).click({ button: 'right' }); await w.click('#pal-r button:last-child'); await w.click('#pal-sw [data-c="#16A34A"]'); assert.deepEqual(new Set([await barFill(0), await barFill(1), await barFill(2), await barFill(3)]), new Set(['rgb(22, 163, 74)'])); await shot('21-all'); await w.click('#pal-ok'); await w.click('#undo'); assert.match(await barFill(0), /glass/);
  await w.click('.ghost .nm'); await w.fill('#f-name', '主体结构'); await w.fill('#f-dur', '50'); await w.click('#preds .p:nth-child(4)'); await w.click('#dlg-ok'); await w.evaluate(() => document.activeElement.blur()); await shot('19-steps'); await w.fill('.r:nth-child(3) [data-f=duration]', '260'); await w.keyboard.press('Enter'); await w.evaluate(() => document.activeElement.blur()); assert.match(await w.textContent('#h-step'), /8天.*20天/); await shot('22-twenty');
  for (const k of [1, 2]) { await w.click('#export'); await w.click(`#menu button:nth-child(${k})`); await w.waitForSelector('#toast button'); await w.evaluate(() => { document.getElementById('toast').hidden = true; }); }
  await w.click('#back'); await w.waitForSelector('.go'); assert.equal(await w.isVisible('#lic'), false); // 免费期内不弹窗
  await w.click('#home .reg'); assert.match(await w.textContent('#lic-p'), /现在免费使用，可以用到 \d+年/); assert.match(await w.textContent('#lic figcaption'), /^加作者好友索取注册码$/); assert.ok(await w.evaluate(() => document.querySelector('#lic img').naturalWidth > 400)); await shot('15-reg'); await w.click('#lic-no'); await w.click('.go >> text=某某项目'); await w.click('#editor .reg'); assert.equal(await w.isVisible('#lic img'), true); assert.ok(await w.evaluate(() => { const b = document.querySelector('#editor .reg').getBoundingClientRect(); return b.right <= innerWidth; })); await w.click('#lic-no'); await shot('15-editor');
  await app.close();
  const win = process.env.APP && process.env.CI && process.platform === 'win32'; // 安装版只在 CI 的一次性 Windows 里测到期
  if (!process.env.APP || win) {
    const Lic = require('../src/license'), m = Lic.machineCode(), t = Date.now() - 367 * 864e5;
    const files = win ? [path.join(process.env.APPDATA, 'HengDao', 'trial.dat'), path.join(process.env.LOCALAPPDATA, 'HengDaoState', 'trial.dat')] : ['trial.dat', 'HengDaoState/trial.dat'].map((f) => path.join(out, 'data', f));
    if (win) for (const f of files) assert.ok(fs.existsSync(f), '试用记录没写到 ' + f);
    for (const f of files) Lic.writeTrial(f, m, { first: t, seen: t });
    [app, w] = await launch(); await w.waitForSelector('#lic[open]'); assert.match(await w.textContent('#lic-h'), /满一年/); await shot('16-expired'); assert.equal(await w.inputValue('#lic-m'), m); fs.writeFileSync(path.join(out, 'machine.txt'), m);
    await w.fill('#lic-c', 'abcd'); await w.click('#lic-ok'); await w.waitForFunction(() => /不对/.test(document.getElementById('lic-e').textContent)); await w.click('#lic-no');
    await w.click('#new'); assert.equal(await w.isVisible('#lic'), true); await w.click('#lic-no');
    await w.click('.go >> text=某某项目'); await w.fill('.r:nth-child(1) [data-f=duration]', '9'); await w.keyboard.press('Enter'); await w.waitForSelector('#lic[open]'); await w.click('#lic-no'); assert.equal(await val(1, 'duration'), '7');
    if (process.env.KEYGEN) { // 作者本机：用真正的生成器页面签发并激活
      const b = await require('playwright').chromium.launch(), g = await b.newPage(); await g.goto('file://' + process.env.KEYGEN); const y = new Date().getFullYear();
      const make = async (v) => { await g.fill('#m', m.toLowerCase()); await g.fill('#n', '测试'); await g.check(`[name=y][value="${v}"]`); await g.click('#go'); return g.inputValue('#c'); };
      const enter = async (code, ok) => { await w.click('.reg:visible'); await w.fill('#lic-c', code); await w.click('#lic-ok'); await w.waitForFunction((t) => document.getElementById('toast').textContent.includes(t), ok); assert.equal(await w.isVisible('#lic'), false); };
      const one = await make(1); await g.screenshot({ path: path.join(out, '17-keygen.png') }); assert.equal(one.length, 90);
      await w.click('#back'); await enter(one, `可以用到 ${y + 1}-`); await enter(await make(2), `可以用到 ${y + 3}-`); // 第二次从上次到期那天接着算
      await app.close(); [app, w] = await launch(); await w.waitForSelector('.go'); assert.equal(await w.isVisible('#lic'), false); await w.click('.go >> text=某某项目'); await w.fill('.r:nth-child(1) [data-f=duration]', '9'); await w.keyboard.press('Enter'); assert.equal(await val(1, 'duration'), '9');
      await enter(await make(0), '一直使用'); await b.close(); console.log('KEYGEN OK');
    }
    await app.close(); console.log('EXPIRED OK');
  }
  console.log('UI OK');
})().catch((e) => { console.error(e); process.exit(1); });
