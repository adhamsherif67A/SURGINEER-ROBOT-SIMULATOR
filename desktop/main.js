// The Windows program: the built site in its own window. It needs no internet and sends nothing.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { BrowserWindow, Menu, app, dialog, protocol, shell } from 'electron';

const SITE = path.join(import.meta.dirname, 'site');
const HOME = 'app://precineer/';
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', mp4: 'video/mp4', woff2: 'font/woff2', woff: 'font/woff', txt: 'text/plain; charset=utf-8', glb: 'model/gltf-binary' };

app.commandLine.appendSwitch('force_high_performance_gpu'); // on laptops with two graphics chips a web page cannot choose the fast one. A program can
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

async function serve(request) {
  const name = decodeURIComponent(new URL(request.url).pathname);
  const file = path.join(SITE, name.endsWith('/') ? `${name}index.html` : name);
  if (!file.startsWith(SITE + path.sep)) return new Response(null, { status: 403 });
  let data;
  try { data = await readFile(file); } catch { return new Response(null, { status: 404 }); }
  const headers = { 'content-type': TYPES[path.extname(file).slice(1)] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'content-length': String(data.length) };
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') ?? ''); // videos ask for parts, and need the length to jump
  if (!range) return new Response(data, { headers });
  const [from, to] = [Number(range[1]), Math.min(data.length - 1, range[2] ? Number(range[2]) : Infinity)];
  if (from > to) return new Response(null, { status: 416 });
  return new Response(data.subarray(from, to + 1), { status: 206, headers: { ...headers, 'content-length': String(to + 1 - from), 'content-range': `bytes ${from}-${to}/${data.length}` } });
}

/** Sources open in the normal browser, never in this window. */
const outside = (url) => { if (url.startsWith('https://')) shell.openExternal(url); };

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(() => {
  protocol.handle('app', serve);
  Menu.setApplicationMenu(null);
  const window = new BrowserWindow({ width: 1440, height: 860, minWidth: 1000, minHeight: 640, show: false, backgroundColor: '#11131c' });
  const page = window.webContents;
  window.maximize();
  page.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  page.on('will-navigate', (event) => { if (!event.url.startsWith(HOME)) { event.preventDefault(); outside(event.url); } });
  page.on('before-input-event', (event, key) => { if (key.type === 'keyDown' && key.key === 'F11') window.setFullScreen(!window.isFullScreen()); });
  // the page asks before an open case is lost. Without this the window could not be closed then
  page.on('will-prevent-unload', (event) => { if (dialog.showMessageBoxSync(window, { type: 'question', buttons: ['Leave', 'Stay'], defaultId: 1, cancelId: 1, message: 'Leave this case?', detail: 'It is not finished, so it will not be saved.' }) === 0) event.preventDefault(); });
  app.on('second-instance', () => { if (window.isMinimized()) window.restore(); window.focus(); });
  window.loadURL(HOME);
});
app.on('window-all-closed', () => app.quit());
