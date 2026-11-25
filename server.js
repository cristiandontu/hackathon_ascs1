const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const url = require('url');

const ROOT = path.join(__dirname, 'pipes_map');
const PORT = parseInt(process.env.PORT || '8080', 10);
const HOST = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function serve(req, res) {
  let pathname = '/';
  try { pathname = decodeURIComponent(url.parse(req.url).pathname || '/'); }
  catch (e) { res.statusCode = 400; return res.end('Bad request'); }
  if (pathname === '/') pathname = '/ar-pipes.html';

  const filePath = path.normalize(path.join(ROOT, pathname));
  if (!filePath.startsWith(ROOT)) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.statusCode = 404;
      return res.end('Not found');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => { if (!res.headersSent) res.statusCode = 500; res.end(); });
    stream.pipe(res);
  });
}

const keyPath = path.join(__dirname, 'certs', 'key.pem');
const certPath = path.join(__dirname, 'certs', 'cert.pem');

function start(server, proto) {
  server.listen(PORT, HOST, () => {
    console.log(`${proto} server listening on ${HOST}:${PORT}`);
    console.log(`Open on phone: ${proto.toLowerCase()}://<your-pc-ip>:${PORT}/ar-pipes.html`);
    if (proto === 'HTTP') {
      console.log('NOTE: phone camera/motion need HTTPS. Run "npm run cert" or use Docker for a self-signed HTTPS server.');
    }
  });
}

if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
  const opts = { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) };
  start(https.createServer(opts, serve), 'HTTPS');
} else {
  start(http.createServer(serve), 'HTTP');
}
