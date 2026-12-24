// Lo único que la página puede pedirle a la app: que muestre su ventana.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('colmenaApp', { show: () => ipcRenderer.send('show') });
