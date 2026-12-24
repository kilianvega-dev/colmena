// Lo único que la página puede pedirle a la app: que muestre su ventana, si hay una versión nueva y que la instale.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('colmenaApp', {
  show: () => ipcRenderer.send('show'),
  updateReady: () => ipcRenderer.invoke('update-ready'), // se cumple cuando ya está descargada
  update: () => ipcRenderer.send('update'),
});
