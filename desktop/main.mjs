import { app, BrowserWindow, dialog, ipcMain, Menu, screen, shell } from 'electron';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { resolveOnPath, start } from '../lib/start.js';
import { allowPermission, fitsScreen, isExternal, isOwn } from './policy.mjs';

// Los mismos datos y el mismo puerto que `npx claude-colmena`; lo propio de Electron va en su carpeta.
const dataDir = join(process.env.APPDATA ?? homedir(), 'colmena');
const port = Number(process.env.COLMENA_PORT) || 4777;
const userData = join(dataDir, 'electron');
const windowFile = join(userData, 'ventana.json');
mkdirSync(userData, { recursive: true });
app.setPath('userData', userData);
app.setAppUserModelId('dev.kilianvega.colmena'); // así las notificaciones dicen Colmena
Menu.setApplicationMenu(null); // el menú de Electron se queda con Ctrl+R y Ctrl+W, que son de la terminal

let win;

function savedWindow() {
  try {
    const saved = JSON.parse(readFileSync(windowFile, 'utf8'));
    if (fitsScreen(saved, screen.getAllDisplays().map((d) => d.workArea))) return saved;
  } catch { /* primera vez, o archivo roto */ }
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  return { width: Math.min(1280, width), height: Math.min(800, height) };
}

function openWindow(colmena) {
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
  win.on('close', async (e) => {
    if (closed) return;
    e.preventDefault();
    if (busy) return;
    busy = true;
    const n = colmena.live();
    if (n > 0) {
      // no la versión Sync: detendría el servidor, que vive en este mismo proceso, mientras preguntas
      const { response } = await dialog.showMessageBox(win, {
        type: 'warning',
        title: 'Colmena',
        message: n === 1
          ? 'Hay 1 sesión abierta. Si sales, se detiene; podrás reanudarla después.'
          : `Hay ${n} sesiones abiertas. Si sales, se detienen; podrás reanudarlas después.`,
        buttons: ['Cancelar', 'Salir'],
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
      app.quit();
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
    openWindow(await start({ port, dataDir }));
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
