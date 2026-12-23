'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { buildWorkbook } = require('./excel');

app.commandLine.appendSwitch('lang', 'zh-CN');
const DEV_DATA = !app.isPackaged && process.env.HENGDAO_DATA;
if (DEV_DATA) app.setPath('userData', DEV_DATA); // 仅开发测试用
if (!app.requestSingleInstanceLock()) app.quit();

let win = null, license = null;
const lic = () => license || (license = require('./license').create({
  codeFile: path.join(app.getPath('userData'), 'license.key'),
  trialFiles: [path.join(app.getPath('userData'), 'trial.dat'), path.join(DEV_DATA || process.env.LOCALAPPDATA || app.getPath('appData'), 'HengDaoState', 'trial.dat')]
}));
const unlocked = () => { if (lic().status().expired) throw new Error('试用期已到，激活后才能继续编辑和导出'); };
const dir = () => { const d = path.join(app.getPath('userData'), 'projects'); fs.mkdirSync(d, { recursive: true }); return d; };
const fileOf = (id) => {
  if (!/^[0-9a-f-]{36}$/.test(String(id))) throw new Error('项目编号无效');
  return path.join(dir(), id + '.json');
};
// 先写临时文件再改名，断电也不会留下半个文件
function writeAtomic(file, data) { const tmp = file + '.tmp'; fs.writeFileSync(tmp, data); fs.renameSync(tmp, file); }
const safeName = (s) => String(s || '横道图').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/[. ]+$/, '').slice(0, 80) || '横道图';

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 880, minWidth: 1024, minHeight: 620, show: false,
    title: '横道图 施工进度计划', backgroundColor: '#F4F7F8',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => { win = null; });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

const handle = (ch, fn) => ipcMain.handle(ch, async (_e, ...a) => {
  try { return { ok: true, data: await fn(...a) }; } catch (err) {
    const busy = ['EBUSY', 'EPERM', 'EACCES'].includes(err.code);
    return { ok: false, error: busy ? '文件写不进去：可能正在被 Excel 或其他软件打开，请关掉后再试' : err.message };
  }
});

handle('list', () => dir() && fs.readdirSync(dir()).filter((f) => f.endsWith('.json')).map((f) => {
  const full = path.join(dir(), f);
  const id = f.slice(0, -5);
  try { return { id, mtime: fs.statSync(full).mtimeMs, project: JSON.parse(fs.readFileSync(full, 'utf8')) }; }
  catch { return { id, mtime: 0, project: null }; }
}).sort((a, b) => b.mtime - a.mtime));
handle('license', () => lic().status());
handle('activate', (code) => lic().activate(code));
handle('create', (p) => { unlocked(); const id = crypto.randomUUID(); writeAtomic(fileOf(id), JSON.stringify(p, null, 1)); return id; });
handle('save', (id, p) => { unlocked(); writeAtomic(fileOf(id), JSON.stringify(p, null, 1)); });
ipcMain.on('save-sync', (e, id, p) => { try { unlocked(); writeAtomic(fileOf(id), JSON.stringify(p, null, 1)); e.returnValue = true; } catch { e.returnValue = false; } });
handle('remove', (id) => shell.trashItem(fileOf(id)));

async function ask(name, ext, label) {
  const r = await dialog.showSaveDialog(win, {
    defaultPath: path.join(app.getPath('documents'), safeName(name) + '.' + ext), filters: [{ name: label, extensions: [ext] }]
  });
  return r.canceled ? null : r.filePath;
}
handle('export-file', async (p) => {
  unlocked();
  const f = await ask(p.name, 'hdt', '横道图项目文件');
  if (f) writeAtomic(f, JSON.stringify(p, null, 1));
  return f;
});
handle('import-file', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: '横道图项目文件', extensions: ['hdt', 'json'] }] });
  if (r.canceled) return null;
  if (fs.statSync(r.filePaths[0]).size > 20e6) throw new Error('文件太大，不像横道图项目文件');
  try { return JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')); } catch { throw new Error('这个文件读不出来，不是横道图项目文件'); }
});
handle('export-excel', async (sheet) => {
  unlocked();
  const f = await ask(sheet.title, 'xlsx', 'Excel 工作簿');
  if (!f) return null;
  fs.writeFileSync(f, Buffer.from(await buildWorkbook(sheet).xlsx.writeBuffer()));
  return f;
});
handle('export-pdf', async (title, html) => {
  unlocked();
  const f = await ask(title, 'pdf', 'PDF 文件');
  if (!f) return null;
  const tmp = path.join(app.getPath('temp'), `hengdao-${crypto.randomUUID()}.html`);
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  try {
    fs.writeFileSync(tmp, html);
    await w.loadFile(tmp);
    fs.writeFileSync(f, await w.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } }));
  } finally { w.destroy(); fs.rmSync(tmp, { force: true }); }
  return f;
});
handle('reveal', (f) => shell.showItemInFolder(f));

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
