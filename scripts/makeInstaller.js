// 用原生 makensis 编译 installer/installer.nsi（不依赖 wine），并打一个免安装 zip
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const root = path.join(__dirname, '..');
const { version } = require('../package.json');
const win7 = process.argv.includes('--win7'); // Win7 版用最后一个支持 Win7 的 Electron 22 打包
const dist = path.join(root, win7 ? 'dist-win7' : 'dist');
const src = path.join(dist, 'win-unpacked');
if (!fs.existsSync(src)) throw new Error('先运行 electron-builder --win --dir');
const out = path.join(dist, `HengDao-Setup-${win7 ? 'Win7-' : ''}${version}.exe`);
let makensis = 'makensis';
if (process.platform === 'win32') {
  const cands = ['C:\\Program Files (x86)\\NSIS\\makensis.exe', 'C:\\Program Files\\NSIS\\makensis.exe'];
  makensis = cands.find((c) => fs.existsSync(c)) || 'makensis.exe';
}
execFileSync(makensis, ['-V2', '-INPUTCHARSET', 'UTF8', `-DVERSION=${version}`, `-DSRCDIR=${src}`, `-DOUTFILE=${out}`, ...(win7 ? ['-DWIN7'] : []), 'installer.nsi'],
  { cwd: path.join(root, 'installer'), stdio: 'inherit' });
console.log('安装程序：', out);
