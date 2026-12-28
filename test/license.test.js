const test = require('node:test'); const assert = require('node:assert'); const crypto = require('crypto'); const fs = require('fs'); const os = require('os'); const path = require('path'); const L = require('../src/license');
const D = 86400000, kp = crypto.generateKeyPairSync('ed25519'), pub = kp.publicKey.export({ format: 'jwk' }).x, sign = (m) => crypto.sign(null, Buffer.from(L.message(m)), kp.privateKey).toString('base64url');
const setup = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lic-')), o = { t: Date.UTC(2026, 0, 1), files: [path.join(d, 'a/t'), path.join(d, 'b/t')] }; o.l = L.create({ trialFiles: o.files, codeFile: path.join(d, 'code'), machine: 'AAAA-BBBB-CCCC-DDDD', now: () => o.t, publicKey: pub }); return o; };
const M = 'AAAA-BBBB-CCCC-DDDD', signTo = (m, day) => { const h = Buffer.alloc(3); h[0] = 2; h.writeUInt16BE(day, 1); return Buffer.concat([h, crypto.sign(null, Buffer.from(L.message(m, day)), kp.privateKey)]).toString('base64url'); }, noon = (iso) => new Date(iso + 'T12:00:00').getTime(), day = (iso) => Date.parse(iso) / D;
test('第一年免费，满一年那天要注册', () => { const o = setup(), s = () => o.l.status(); o.t = noon('2026-03-05'); assert.deepEqual([s().state, s().until, s().left], ['free', '2027-03-04', 365]); o.t = noon('2027-03-04'); assert.equal(s().expired, false); o.t = noon('2027-03-05'); assert.equal(s().expired, true); });
test('老版本用过 30 天试用的，自动按一年算', () => { const o = setup(); for (const f of o.files) L.writeTrial(f, M, { first: noon('2026-01-01'), seen: noon('2026-02-20') }); o.t = noon('2026-02-21'); assert.deepEqual([o.l.status().expired, o.l.status().until], [false, '2026-12-31']); });
test('回拨时间、删一份、改一份都不能延长', () => {
  const o = setup(); o.l.status(); o.t += 367 * D; assert.ok(o.l.status().expired); o.t -= 367 * D; assert.ok(o.l.status().expired); fs.rmSync(o.files[0]); assert.ok(o.l.status().expired); assert.ok(fs.existsSync(o.files[0]));
  const j = JSON.parse(fs.readFileSync(o.files[1])); j.first += 400 * D; fs.writeFileSync(o.files[1], JSON.stringify(j)); assert.ok(o.l.status().expired);
});
test('终身注册码只对本机有效，以前发的也认', () => {
  const o = setup(); o.l.status(); o.t += 400 * D; for (const bad of ['', 'abc', sign('AAAA-BBBB-CCCC-DDDE'), sign(M).replace(/^./, (c) => (c === 'A' ? 'B' : 'A'))]) assert.throws(() => o.l.activate(bad), /不对/);
  const c = sign(M); assert.equal(o.l.activate(' ' + c.slice(0, 40) + '\n' + c.slice(40)).state, 'forever'); o.t += 9999 * D; assert.equal(o.l.status().expired, false); assert.throws(() => o.l.activate(signTo(M, 40000)), /终身/);
});
test('按年的注册码：到期、续期、回拨、改日期', () => {
  const o = setup(); o.t = noon('2026-01-01'); o.l.status(); o.t = noon('2027-02-01'); assert.ok(o.l.status().expired);
  const a = signTo(M, day('2028-02-01')); let s = o.l.activate(a); assert.deepEqual([s.state, s.until, s.expired], ['timed', '2028-02-01', false]);
  const b = Buffer.from(a, 'base64url'); b[2]++; assert.throws(() => o.l.activate(b.toString('base64url')), /不对/); assert.throws(() => o.l.activate(signTo('AAAA-BBBB-CCCC-DDDE', 30000)), /不对/);
  o.t = noon('2028-02-01'); assert.equal(o.l.status().expired, false); o.t = noon('2028-02-02'); s = o.l.status(); assert.deepEqual([s.expired, s.state], [true, 'timed']); assert.throws(() => o.l.activate(a), /到期/);
  o.t = noon('2027-06-01'); assert.ok(o.l.status().expired, '往回调时间没用');
  o.t = noon('2028-02-03'); assert.equal(o.l.activate(signTo(M, day('2030-02-01'))).until, '2030-02-01'); assert.throws(() => o.l.activate(signTo(M, day('2029-02-01'))), /还长/); assert.equal(o.l.activate(sign(M)).state, 'forever');
});
test('机器码格式', () => { assert.match(L.machineCode('x'), /^([A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/); assert.equal(L.machineCode(), L.machineCode()); if (process.platform === 'win32') assert.match(L.rawMachineId(), /^[0-9a-f-]{36}$/); });
