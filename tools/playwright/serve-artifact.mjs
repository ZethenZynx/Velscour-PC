import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(process.env.VELSCOUR_TEST_ARTIFACT || '');
if (!process.env.VELSCOUR_TEST_ARTIFACT || !fs.existsSync(path.join(root, 'index.html'))) throw new Error('VELSCOUR_TEST_ARTIFACT must point to a built site containing index.html.');
const prefix = '/Velscour-PC';
const types = new Map([['.html','text/html; charset=utf-8'],['.js','text/javascript; charset=utf-8'],['.mjs','text/javascript; charset=utf-8'],['.css','text/css; charset=utf-8'],['.json','application/json'],['.png','image/png'],['.webp','image/webp'],['.jpg','image/jpeg'],['.jpeg','image/jpeg'],['.svg','image/svg+xml'],['.mp3','audio/mpeg'],['.ogg','audio/ogg'],['.woff2','font/woff2']]);
http.createServer((req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (!pathname.startsWith(`${prefix}/`)) return res.writeHead(404).end('Not found');
    let target = path.resolve(root, `.${pathname.slice(prefix.length) || '/'}`);
    if (target !== root && !target.startsWith(`${root}${path.sep}`)) return res.writeHead(400).end('Bad path');
    if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, 'index.html');
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return res.writeHead(404).end('Not found');
    res.writeHead(200, { 'Content-Type': types.get(path.extname(target).toLowerCase()) || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(target).pipe(res);
  } catch (error) { res.writeHead(400).end(String(error)); }
}).listen(4173, '127.0.0.1', () => console.log(`Serving stamped artifact ${root} at ${prefix}/`));
