// KDP Book Studio server: static file + cross-device project sync (tailnet-only via Tailscale Serve).
// Data lives in ./data/projects.json on this Mac. API keys are never stored here.
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const PORT = process.env.PORT || 8093;
const HOST = process.env.HOST || '127.0.0.1';
const DATA_DIR = path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'projects.json');

function readState() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const data = JSON.parse(raw);
    return { projects: Array.isArray(data.projects) ? data.projects : [] };
  } catch (e) { return { projects: [] }; }
}
function writeState(projects) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ projects, updatedAt: new Date().toISOString() }, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}
function cleanProjects(list) {
  if (!Array.isArray(list)) throw new Error('projects must be an array');
  return list.filter(p => p && typeof p === 'object' && typeof p.id === 'string' && typeof p.title === 'string')
    .slice(0, 200)
    .map(p => {
      const copy = Object.assign({}, p);
      delete copy.apiKey; // settings/keys never sync
      return copy;
    });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.cjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.md': 'text/markdown' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/state' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(readState()));
  }
  if (url.pathname === '/api/state' && req.method === 'PUT') {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 20 * 1024 * 1024) req.destroy(); });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        const projects = cleanProjects(parsed.projects);
        writeState(projects);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, count: projects.length }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: String(e.message || e) }));
      }
    });
    return;
  }
  if (url.pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, app: 'kdp-book-studio', projects: readState().projects.length }));
  }
  // static: only index.html and tests-free assets from app root; everything else 404
  const rel = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
  if (rel.startsWith('data/') || rel.startsWith('tests/') || rel.includes('..')) {
    res.writeHead(403); return res.end('Forbidden');
  }
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    return res.end('Not found — KDP Book Studio');
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
});

if (require.main === module) {
  server.listen(PORT, HOST, () => console.log('KDP Book Studio on http://' + HOST + ':' + PORT + '/ (share via: tailscale --socket=~/.tailscale-apphub/tailscaled.sock serve --bg http://127.0.0.1:' + PORT + ')'));
}
module.exports = { server, readState, writeState, cleanProjects };
