const test = require('node:test'); const assert = require('node:assert'); const crypto = require('crypto'); const fs = require('fs'); const os = require('os'); const path = require('path'); const L = require('../src/license');
const D = 86400000, kp = crypto.generateKeyPairSync('ed25519'), pub = kp.publicKey.export({ format: 'jwk' }).x, sign = (m) => crypto.sign(null, Buffer.from(L.message(m)), kp.privateKey).toString('base64url');
const setup = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'lic-')), o = { t: Date.UTC(2026, 0, 1), files: [path.join(d, 'a/t'), path.join(d, 'b/t')] }; o.l = L.create({ trialFiles: o.files, codeFile: path.join(d, 'code'), machine: 'AAAA-BBBB-CCCC-DDDD', now: () => o.t, publicKey: pub }); return o; };
test('试用 30 天，第 31 天到期', () => { const o = setup(), s = () => o.l.status(); assert.equal(s().left, 30); o.t += 29.9 * D; assert.equal(s().left, 1); assert.equal(s().expired, false); o.t += 0.2 * D; assert.equal(s().expired, true); });
test('回拨时间、删一份、改一份都不能延长', () => {
  const o = setup(); o.l.status(); o.t += 31 * D; assert.ok(o.l.status().expired); o.t -= 31 * D; assert.ok(o.l.status().expired); fs.rmSync(o.files[0]); assert.ok(o.l.status().expired); assert.ok(fs.existsSync(o.files[0]));
  const j = JSON.parse(fs.readFileSync(o.files[1])); j.first += 40 * D; fs.writeFileSync(o.files[1], JSON.stringify(j)); assert.ok(o.l.status().expired);
});
test('激活码只对本机有效', () => {
  const o = setup(); o.l.status(); o.t += 40 * D; for (const bad of ['', 'abc', sign('AAAA-BBBB-CCCC-DDDE'), sign('AAAA-BBBB-CCCC-DDDD').replace(/^./, (c) => (c === 'A' ? 'B' : 'A'))]) assert.throws(() => o.l.activate(bad));
  const c = sign('AAAA-BBBB-CCCC-DDDD'); assert.ok(o.l.activate(' ' + c.slice(0, 40) + '\n' + c.slice(40)).activated); assert.ok(o.l.status().activated);
});
test('机器码格式', () => { assert.match(L.machineCode('x'), /^([A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/); assert.equal(L.machineCode(), L.machineCode()); if (process.platform === 'win32') assert.match(L.rawMachineId(), /^[0-9a-f-]{36}$/); });
