'use strict';
// 第一年免费，之后凭注册码使用，离线验证。这里只有公钥，只能验证注册码；签发注册码要用作者自己保管的私钥。
// 注册码有两种：终身的只有签名（64 字节，早先发出去的都是这种）；按年的前面多 3 个字节：版本 2 + 到期日（1970 年起第几天，当天还能用）
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const DAY = 86400000;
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
const message = (machine, day) => (day == null ? 'hengdao-license:v1:' + machine : `hengdao-license:v2:${machine}:${day}`);
const dayOf = (t) => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); }; // 当地日期
const isoOf = (day) => new Date(day * DAY).toISOString().slice(0, 10);
const addYears = (day, n) => { const d = new Date(day * DAY); return Math.round(Date.UTC(d.getUTCFullYear() + n, d.getUTCMonth(), d.getUTCDate()) / DAY); };
const clean = (code) => String(code || '').replace(/[^A-Za-z0-9_-]/g, '');
// 返回 null（不对）、{day: Infinity}（终身）或 {day}（最后能用的一天）
function read(machine, code, publicKey = PUBLIC_KEY) {
  const b = Buffer.from(clean(code), 'base64url'), timed = b.length === 67 && b[0] === 2;
  if (b.length !== 64 && !timed) return null;
  const day = timed ? b.readUInt16BE(1) : null;
  try { return crypto.verify(null, Buffer.from(message(machine, day)), crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: publicKey }, format: 'jwk' }), timed ? b.subarray(3) : b) ? { day: timed ? day : Infinity } : null; } catch { return null; }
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
  const saved = () => { try { return read(machine, fs.readFileSync(codeFile, 'utf8'), publicKey); } catch { return null; } };
  // 见过的最晚时间和第一次使用的时间：把电脑时间往回调，不会延长免费期，也不会延长注册
  function clock() {
    const got = trialFiles.map((f) => readTrial(f, machine)).filter(Boolean), t = now();
    const first = Math.min(t, ...got.map((o) => o.first)), seen = Math.max(t, ...got.map((o) => o.seen));
    for (const f of trialFiles) writeTrial(f, machine, { first, seen });
    return { today: dayOf(seen), free: addYears(dayOf(first), 1) - 1 }; // free：免费期最后一天
  }
  function status() {
    const c = saved(), { today, free } = clock();
    if (c && c.day === Infinity) return { state: 'forever', expired: false, until: null, machine };
    const until = Math.max(free, c ? c.day : 0), left = until - today + 1;
    return { state: c && c.day >= free ? 'timed' : 'free', expired: left <= 0, until: isoOf(until), left: Math.max(0, left), machine };
  }
  function activate(code) {
    const c = read(machine, code, publicKey), old = saved();
    if (!c) throw new Error('注册码不对。请确认是用这台电脑的机器码生成的，并且复制完整');
    if (c.day < clock().today) throw new Error(`这个注册码在 ${isoOf(c.day)} 已经到期，请向作者索取新的`);
    if (old && old.day > c.day) throw new Error(old.day === Infinity ? '这台电脑已经是终身注册，不用再填了' : `现在的注册到 ${isoOf(old.day)}，比这个注册码还长，不用换`);
    fs.mkdirSync(path.dirname(codeFile), { recursive: true });
    fs.writeFileSync(codeFile, clean(code));
    return status();
  }
  return { status, activate };
}
module.exports = { create, read, rawMachineId, machineCode, message, writeTrial, dayOf, isoOf, addYears };
