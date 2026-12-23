const { contextBridge, ipcRenderer } = require('electron');
const call = (ch) => async (...a) => { const r = await ipcRenderer.invoke(ch, ...a); if (!r.ok) throw new Error(r.error); return r.data; };
contextBridge.exposeInMainWorld('hengdao', {
  list: call('list'), license: call('license'), activate: call('activate'), create: call('create'), save: call('save'), remove: call('remove'),
  exportFile: call('export-file'), importFile: call('import-file'), exportExcel: call('export-excel'), exportPdf: call('export-pdf'), reveal: call('reveal'),
  saveSync: (id, p) => ipcRenderer.sendSync('save-sync', id, p)
});
