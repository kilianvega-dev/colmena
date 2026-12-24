import { app, BrowserWindow, dialog, ipcMain, Menu, screen, shell } from 'electron';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { resolveOnPath, start } from '../lib/start.js';
import electronUpdater from './build/electron-updater.cjs';
import { allowPermission, fitsScreen, isExternal, isOwn } from './policy.mjs';
import { updateReady } from './updates.mjs';

// Los mismos datos y el mismo puerto que `npx claude-colmena`; lo propio de Electron va en su carpeta.
const dataDir = join(process.env.APPDATA ?? homedir(), 'colmena');
const port = Number(process.env.COLMENA_PORT) || 4777;
const userData = join(dataDir, 'electron');
const windowFile = join(userData, 'ventana.json');
mkdirSync(userData, { recursive: true });
app.setPath('userData', userData);
app.setAppUserModelId('dev.kilianvega.colmena'); // así las notificaciones dicen Colmena
Menu.setApplicationMenu(null); // el menú de Electron se queda con Ctrl+R y Ctrl+W, que son de la terminal

const { autoUpdater } = electronUpdater;
let win;

function savedWindow() {
  try {
    const saved = JSON.parse(readFileSync(windowFile, 'utf8'));
    if (fitsScreen(saved, screen.getAllDisplays().map((d) => d.workArea))) return saved;
  } catch { /* primera vez, o archivo roto */ }
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  return { width: Math.min(1280, width), height: Math.min(800, height) };
}

function openWindow(colmena, update) {
  const { x, y, width, height, maximized } = savedWindow();
  win = new BrowserWindow({
    x, y, width, height,
    show: false,
    title: 'Colmena',
    backgroundColor: '#100e0d',
    icon: join(import.meta.dirname, 'icon.png'),
    // sin corrector: descargaría diccionarios de internet
    webPreferences: { preload: join(import.meta.dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  const opened = win.getNormalBounds();
  const { webContents } = win;

  webContents.session.setPermissionRequestHandler((_wc, name, done, { requestingUrl }) =>
    done(allowPermission(name) && isOwn(requestingUrl, port)));
  webContents.session.setPermissionCheckHandler((_wc, name, origin) => allowPermission(name) && isOwn(origin, port));

  const openOutside = (url) => { if (isExternal(url)) void shell.openExternal(url); };
  webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (e) => {
    if (isOwn(e.url, port)) return;
    e.preventDefault();
    openOutside(e.url);
  });

  // El navegador trae menú de clic derecho y Electron no: sin él no hay cómo copiar de la terminal con el mouse.
  webContents.on('context-menu', (_e, { editFlags }) => Menu.buildFromTemplate([
    { label: 'Copiar', enabled: editFlags.canCopy, click: () => webContents.copy() },
    { label: 'Pegar', enabled: editFlags.canPaste, click: () => webContents.paste() },
    { type: 'separator' },
    // sin barra ni F5, es la única forma de recuperar una ventana trabada sin detener a los agentes
    { label: 'Recargar la ventana', click: () => webContents.reload() },
  ]).popup({ window: win }));
  webContents.on('render-process-gone', (_e, { reason }) => { if (reason !== 'clean-exit') webContents.reload(); });

  const saveWindow = () => {
    // Con la pantalla al 125 % Electron abre la ventana unos px más grande de lo pedido: sin descontarlo, crecería en cada arranque.
    const now = win.getNormalBounds();
    now.width -= opened.width - width;
    now.height -= opened.height - height;
    try {
      writeFileSync(windowFile, JSON.stringify({ ...now, maximized: win.isMaximized() }));
    } catch { /* solo se pierde el tamaño */ }
  };
  win.on('session-end', saveWindow); // al apagar o cerrar sesión, Windows no pasa por 'close'

  let busy = false; // preguntando o cerrando: otro clic en la X no debe saltarse el apagado
  let closed = false;
  const leave = async (install) => {
    if (busy) return;
    busy = true;
    const n = colmena.live();
    if (n > 0) {
      const verb = install ? 'actualizas' : 'sales';
      // no la versión Sync: detendría el servidor, que vive en este mismo proceso, mientras preguntas
      const { response } = await dialog.showMessageBox(win, {
        type: 'warning',
        title: 'Colmena',
        message: n === 1
          ? `Hay 1 sesión abierta. Si ${verb}, se detiene; podrás reanudarla después.`
          : `Hay ${n} sesiones abiertas. Si ${verb}, se detienen; podrás reanudarlas después.`,
        buttons: ['Cancelar', install ? 'Reiniciar y actualizar' : 'Salir'],
        defaultId: 0,
        cancelId: 0,
        noLink: true,
      });
      if (response === 0) {
        busy = false;
        return;
      }
    }
    saveWindow();
    await colmena.close().finally(() => {
      closed = true;
      if (!install) return app.quit();
      // Si el instalador no arranca, vuelve la versión que ya estaba: el servidor de esta ventana ya se detuvo.
      autoUpdater.once('error', () => { app.relaunch(); app.quit(); });
      autoUpdater.quitAndInstall(); // sin modo silencioso: muestra el avance y al final abre la app
    });
  };
  win.on('close', (e) => {
    if (closed) return;
    e.preventDefault();
    void leave(false);
  });
  ipcMain.handle('update-ready', async () => (await update).version);
  ipcMain.on('update', async () => {
    if (existsSync((await update).downloadedFile)) return leave(true);
    // antes de cerrar nada: sin instalador, la app se cerraría y no volvería
    await dialog.showMessageBox(win, {
      type: 'warning',
      title: 'Colmena',
      message: 'El instalador descargado ya no está; puede que el antivirus lo haya quitado. Colmena sigue como estaba y lo descarga de nuevo la próxima vez que la abras.',
      buttons: ['Entendido'],
    });
  });

  win.once('ready-to-show', () => {
    if (maximized) win.maximize();
    else win.show();
    // Los hooks y la memoria los corre el `node` del equipo, no Electron.
    if (!resolveOnPath('node')) {
      void dialog.showMessageBox(win, {
        type: 'warning',
        title: 'Colmena',
        message: 'Colmena necesita Node.js para mostrar el estado en vivo y la memoria compartida. Puedes seguir sin eso.',
        buttons: ['Continuar'],
      });
    }
  });
  void win.loadURL(`http://127.0.0.1:${port}`);
}

async function open() {
  try {
    openWindow(await start({ port, dataDir }), updateReady(autoUpdater));
  } catch (e) {
    dialog.showErrorBox('Colmena', e.code === 'EADDRINUSE'
      ? `Colmena ya está abierta en otra ventana o en el navegador, o el puerto ${port} lo usa otro programa. Ciérralo y vuelve a intentarlo.`
      : `Colmena no pudo abrir: ${e.message}`);
    app.exit(1);
  }
}

const show = () => {
  if (win?.isMinimized()) win.restore();
  win?.focus();
};
app.on('second-instance', show);
ipcMain.on('show', show); // clic en una notificación

// Con otra ventana abierta (el candado va por carpeta de datos), esta solo le avisa y sale.
// exit y no quit: quit alcanza a abrir la caché que la otra está usando.
if (app.requestSingleInstanceLock()) void app.whenReady().then(open);
else app.exit();
