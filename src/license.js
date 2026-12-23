'use strict';
// 30 天试用和离线激活。这里只有公钥，只能验证激活码；签发激活码要用作者自己保管的私钥。
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const TRIAL_DAYS = 30, DAY = 86400000;
const PUBLIC_KEY = 'kxpIotbjukKrzfKUlpSf96nPMTnnZf3ifyEp3fV8JH0';
const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 不含易混的 I O 0 1

function rawMachineId() {
  try {
    if (process.platform === 'win32') {
      const reg = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
      const m = execFileSync(reg, ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'], { windowsHide: true, encoding: 'utf8', timeout: 8000 }).match(/MachineGuid\s+REG_SZ\s+(\S+)/);
      if (m) return m[1].toLowerCase();
    } else if (fs.existsSync('/etc/machine-id')) return fs.readFileSync('/etc/machine-id', 'utf8').trim();
  } catch { /* 用下面的后备 */ }
  const os = require('os');
  return os.hostname() + '|' + (os.cpus()[0] || {}).model;
}
function machineCode(raw = rawMachineId()) {
  const h = crypto.createHash('sha256').update('hengdao:' + raw).digest();
  return Array.from({ length: 16 }, (_, i) => A[h[i] % 32]).join('').replace(/(.{4})(?=.)/g, '$1-');
}
const message = (machine) => 'hengdao-license:v1:' + machine;
function verify(machine, code, publicKey = PUBLIC_KEY) {
  const sig = Buffer.from(String(code || '').replace(/[^A-Za-z0-9_-]/g, ''), 'base64url');
  if (sig.length !== 64) return false;
  try { return crypto.verify(null, Buffer.from(message(machine)), crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: publicKey }, format: 'jwk' }), sig); } catch { return false; }
}

// 试用记录存两份，取最早的开始时间；带校验，手工改过的那份作废
const seal = (machine, o) => crypto.createHmac('sha256', 'hd-trial:' + machine).update(o.first + ':' + o.seen).digest('hex');
function readTrial(file, machine) {
  try { const o = JSON.parse(fs.readFileSync(file, 'utf8')); return Number.isFinite(o.first) && Number.isFinite(o.seen) && o.mac === seal(machine, o) ? o : null; } catch { return null; }
}
function writeTrial(file, machine, o) {
  try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ first: o.first, seen: o.seen, mac: seal(machine, o) })); } catch { /* 另一份还在 */ }
}
function create({ trialFiles, codeFile, machine = machineCode(), now = Date.now, publicKey = PUBLIC_KEY }) {
  function status() {
    let code = ''; try { code = fs.readFileSync(codeFile, 'utf8'); } catch { /* 还没激活 */ }
    if (verify(machine, code, publicKey)) return { activated: true, expired: false, left: null, machine };
    const got = trialFiles.map((f) => readTrial(f, machine)).filter(Boolean), t = now();
    const first = Math.min(t, ...got.map((o) => o.first)), seen = Math.max(t, ...got.map((o) => o.seen)); // 把电脑时间往回调不会延长试用
    for (const f of trialFiles) writeTrial(f, machine, { first, seen });
    const left = Math.max(0, TRIAL_DAYS - Math.floor((seen - first) / DAY));
    return { activated: false, expired: left === 0, left, machine };
  }
  function activate(code) {
    if (!verify(machine, code, publicKey)) throw new Error('激活码不对。请确认是用这台电脑的机器码生成的，并且复制完整');
    fs.mkdirSync(path.dirname(codeFile), { recursive: true });
    fs.writeFileSync(codeFile, String(code).replace(/[^A-Za-z0-9_-]/g, ''));
    return status();
  }
  return { status, activate };
}
module.exports = { create, verify, rawMachineId, machineCode, message, writeTrial, TRIAL_DAYS };
