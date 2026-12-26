import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync, createReadStream } from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyAction, ActionError, type Action } from '../src/actions.ts';
import { newTournament, parseTournament, PHOTO_URL, type Avatar, type Tournament } from '../src/engine.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = process.env.SHUFFLE_DATA_DIR ? path.resolve(process.env.SHUFFLE_DATA_DIR) : path.join(ROOT, 'data');
const PHOTOS = path.join(DATA, 'photos');
const STATE_FILE = path.join(DATA, 'tournament.json');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT ?? 8080);
const DEV = process.argv.includes('--dev');

await fs.mkdir(PHOTOS, { recursive: true });

let state: Tournament = await loadState();
let rev = 0;
const clients = new Set<http.ServerResponse>();

async function loadState(): Promise<Tournament> {
  if (!existsSync(STATE_FILE)) return newTournament();
  try {
    return parseTournament(JSON.parse(await fs.readFile(STATE_FILE, 'utf8')));
  } catch (error) {
    const aside = `${STATE_FILE}.unreadable-${Date.now()}`;
    await fs.rename(STATE_FILE, aside).catch(() => undefined);
    console.warn(`!  Saved tournament could not be read (${(error as Error).message}). Moved to ${aside}.`);
    return newTournament();
  }
}

// Serialized, atomic writes so a crash mid-save never corrupts the tournament.
let saving: Promise<void> = Promise.resolve();
function persist(snapshot: Tournament): Promise<void> {
  saving = saving.then(async () => {
    const json = JSON.stringify(snapshot, null, 2);
    const tmp = `${STATE_FILE}.tmp`;
    await fs.writeFile(tmp, json);
    if (existsSync(STATE_FILE)) await fs.copyFile(STATE_FILE, `${STATE_FILE}.previous`).catch(() => undefined);
    try { await fs.rename(tmp, STATE_FILE); }
    catch { await fs.writeFile(STATE_FILE, json); await fs.rm(tmp, { force: true }); }
  }).catch(error => console.error('x  Save failed:', error));
  return saving;
}

function localAddresses(): Set<string> {
  const set = new Set(['127.0.0.1', '::1']);
  for (const list of Object.values(os.networkInterfaces())) for (const info of list ?? []) set.add(info.address);
  return set;
}

// Host controls are only honoured for requests that originate from this computer.
function isHost(req: http.IncomingMessage): boolean {
  const address = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
  return localAddresses().has(address);
}

function joinUrls(): string[] {
  const urls: { url: string; score: number }[] = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const info of list ?? []) {
      if (info.family !== 'IPv4' || info.internal || info.address.startsWith('169.254.')) continue;
      const virtual = /vEthernet|VirtualBox|VMware|WSL|Hyper-V|docker|br-|veth|utun|tailscale|zerotier/i.test(name);
      const privateLan = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(info.address);
      urls.push({ url: `http://${info.address}:${PORT}`, score: (privateLan ? 2 : 0) + (virtual ? -3 : 0) + (/wi-?fi|wlan|wireless/i.test(name) ? 1 : 0) });
    }
  }
  return urls.sort((a, b) => b.score - a.score).map(u => u.url);
}

const MAGIC: Record<string, (b: Buffer) => boolean> = {
  jpg: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  png: b => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
  webp: b => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP',
};

async function storePhoto(avatar: Avatar): Promise<Avatar> {
  if (avatar?.kind !== 'photo' || typeof avatar.url !== 'string' || PHOTO_URL.test(avatar.url)) return avatar;
  const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+=*)$/.exec(avatar.url);
  if (!match) throw new ActionError('Photos must be JPEG, PNG or WebP.');
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > 1_000_000) throw new ActionError('That photo is too large.');
  if (!MAGIC[ext](bytes)) throw new ActionError('That file is not a valid image.');
  const file = `${crypto.randomUUID()}.${ext}`;
  await fs.writeFile(path.join(PHOTOS, file), bytes);
  return { kind: 'photo', url: `/api/photos/${file}` };
}

async function storePhotos(action: Action): Promise<Action> {
  if ((action?.type === 'join' || action?.type === 'addPlayer' || action?.type === 'updatePlayer') && action.avatar) {
    return { ...action, avatar: await storePhoto(action.avatar) };
  }
  if (action?.type === 'import') {
    const parsed = parseTournament(action.state);
    const players = [];
    for (const p of parsed.players) players.push({ ...p, avatar: await storePhoto(p.avatar) });
    return { ...action, state: { ...parsed, players } };
  }
  return action;
}

async function backupWithPhotos(): Promise<Tournament> {
  const players = [];
  for (const p of state.players) {
    if (p.avatar.kind === 'photo' && PHOTO_URL.test(p.avatar.url)) {
      const file = path.join(PHOTOS, path.basename(p.avatar.url));
      const ext = path.extname(file).slice(1);
      const data = await fs.readFile(file).catch(() => null);
      players.push(data
        ? { ...p, avatar: { kind: 'photo' as const, url: `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${data.toString('base64')}` } }
        : { ...p, avatar: { kind: 'preset' as const, index: 0 } });
    } else players.push(p);
  }
  return { ...state, players };
}

function broadcast() {
  const message = `data: ${JSON.stringify({ state, rev })}\n\n`;
  for (const res of clients) res.write(message);
}

function send(res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

async function readBody(req: http.IncomingMessage, limit: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new ActionError('Upload too large.', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new ActionError('Invalid request.'); }
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.woff': 'font/woff',
};

async function serveFile(res: http.ServerResponse, file: string, cache: string) {
  const stat = await fs.stat(file).catch(() => null);
  if (!stat?.isFile()) return false;
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': cache });
  createReadStream(file).pipe(res);
  return true;
}

async function handleApi(req: http.IncomingMessage, res: http.ServerResponse, url: URL) {
  const host = isHost(req);
  if (req.method === 'GET' && url.pathname === '/api/state') {
    return send(res, 200, { state, rev, isHost: host, joinUrls: joinUrls() });
  }
  if (req.method === 'GET' && url.pathname === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(`retry: 1500\ndata: ${JSON.stringify({ state, rev })}\n\n`);
    clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 20_000);
    req.on('close', () => { clearInterval(ping); clients.delete(res); });
    return;
  }
  if (req.method === 'GET' && url.pathname.startsWith('/api/photos/')) {
    if (!PHOTO_URL.test(url.pathname) || !(await serveFile(res, path.join(PHOTOS, path.basename(url.pathname)), 'public, max-age=31536000, immutable'))) {
      send(res, 404, { error: 'Not found' });
    }
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/backup') {
    if (!host) return send(res, 403, { error: 'Only the host screen can export backups.' });
    return send(res, 200, await backupWithPhotos(), { 'Content-Disposition': `attachment; filename="shuffle-club-${new Date().toISOString().slice(0, 10)}.json"` });
  }
  if (req.method === 'POST' && url.pathname === '/api/action') {
    try {
      const body = await readBody(req, host ? 40_000_000 : 2_000_000) as { action: Action };
      const action = await storePhotos(body?.action);
      const result = applyAction(state, action, host);
      state = { ...result.state, updatedAt: new Date().toISOString() };
      rev++;
      await persist(state);
      broadcast();
      return send(res, 200, { ok: true, playerId: result.playerId, rev });
    } catch (error) {
      const status = error instanceof ActionError ? error.status : 500;
      if (status === 500) console.error(error);
      return send(res, status, { error: error instanceof Error ? error.message : 'Something went wrong.' });
    }
  }
  send(res, 404, { error: 'Not found' });
}

const server = http.createServer();
let vite: import('vite').ViteDevServer | undefined;
if (DEV) {
  const { createServer } = await import('vite');
  vite = await createServer({ root: ROOT, server: { middlewareMode: true, hmr: { server } }, appType: 'spa' });
}

server.on('request', async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (vite) return vite.middlewares(req, res);
    const target = path.resolve(DIST, `.${decodeURIComponent(url.pathname)}`);
    const cache = url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    if (target.startsWith(DIST + path.sep) && await serveFile(res, target, cache)) return;
    if (!(await serveFile(res, path.join(DIST, 'index.html'), 'no-cache'))) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('App not built yet. Run "npm start".');
    }
  } catch (error) {
    console.error(error);
    if (!res.headersSent) send(res, 500, { error: 'Server error' });
  }
});

server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') console.error(`x  Port ${PORT} is busy. Try: $env:PORT=8090; npm start`);
  else console.error(error);
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  const urls = joinUrls();
  console.log('\n  SHUFFLE CLUB is live\n');
  console.log(`  Main stage (this computer):  http://localhost:${PORT}`);
  for (const url of urls) console.log(`  Players join on Wi-Fi at:    ${url}`);
  if (!urls.length) console.log('  !  No network found. Connect this computer to Wi-Fi so phones can join.');
  console.log(`\n  Autosaving to ${STATE_FILE}\n`);
  if (process.argv.includes('--open')) openBrowser(`http://localhost:${PORT}`);
});

function openBrowser(url: string) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true, windowsVerbatimArguments: process.platform === 'win32' })
    .on('error', () => console.log(`  Open ${url} in your browser.`)).unref();
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => { await saving; process.exit(0); });
}
