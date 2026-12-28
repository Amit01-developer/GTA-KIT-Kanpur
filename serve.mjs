/**
 * Minimal static HTTP server for KIT GTA.
 * Usage: node serve.mjs [port]
 */
import { createServer } from 'http';
import { readFile } from 'fs/promises';
import { extname, isAbsolute, join, relative, resolve, sep } from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.argv[2]) || 8080;

const MIME = {
  '.html': 'text/html;charset=utf-8',
  '.js':   'application/javascript;charset=utf-8',
  '.mjs':  'application/javascript;charset=utf-8',
  '.css':  'text/css;charset=utf-8',
  '.json': 'application/json',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.webp': 'image/webp',
  '.glb':  'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.md':   'text/markdown',
};

createServer(async (req, res) => {
  let url;
  try {
    url = decodeURIComponent(req.url.split('?')[0]);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain' });
    res.end('400 Bad Request');
    return;
  }
  if (url === '/' || url === '') url = '/index.html';
  const filePath = resolve(join(__dirname, '.' + url));

  // Basic security: stay within __dirname
  const relativePath = relative(__dirname, filePath);
  if (relativePath === '..' || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }

  try {
    const data = await readFile(filePath);
    const ext = extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('404 Not Found: ' + url);
  }
}).listen(PORT, () => {
  console.log(`\n  KIT GTA server running at http://localhost:${PORT}\n`);
  // Auto-open browser on Windows/Mac/Linux
  const url = `http://localhost:${PORT}`;
  const open = process.platform === 'win32' ? `start ${url}` :
               process.platform === 'darwin' ? `open ${url}` : `xdg-open ${url}`;
  import('child_process').then(({ exec }) => exec(open));
});
