// Busca una versión nueva al abrir y cada 4 horas. Se cumple cuando ya está descargada y verificada.
// `updater` es el autoUpdater de electron-updater; llega de afuera para poder probarlo con Vitest.
export function updateReady(updater) {
  updater.autoInstallOnAppQuit = false; // se instala solo cuando la persona lo pide
  updater.on('error', () => {}); // sin internet, o una versión publicada sin instalador: se intenta en la próxima vuelta
  return new Promise((resolve) => {
    const check = () => void updater.checkForUpdates().then((found) => found?.downloadPromise).catch(() => {});
    const timer = setInterval(check, 4 * 60 * 60 * 1000);
    updater.once('update-downloaded', ({ version, downloadedFile }) => {
      clearInterval(timer);
      resolve({ version, downloadedFile });
    });
    check();
  });
}
