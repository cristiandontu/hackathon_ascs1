// Self-signed HTTPS certificate for phone testing (camera / motion / GPS need a secure origin).
// Includes localhost, 127.0.0.1 and every LAN IPv4 address of this PC, plus anything in CERT_HOSTS="1.2.3.4,my.host".
const fs = require('fs');
const os = require('os');
const path = require('path');
const selfsigned = require('selfsigned');

const ips = new Set(['127.0.0.1']);
const dns = new Set(['localhost']);
for (const list of Object.values(os.networkInterfaces()))
  for (const a of list || []) if (a.family === 'IPv4' && !a.internal) ips.add(a.address);
for (const h of (process.env.CERT_HOSTS || '').split(',').map(s => s.trim()).filter(Boolean))
  (/^\d+\.\d+\.\d+\.\d+$/.test(h) ? ips : dns).add(h);

const altNames = [...[...dns].map(value => ({ type: 2, value })), ...[...ips].map(ip => ({ type: 7, ip }))];
(async () => {
  const pems = await selfsigned.generate([{ name: 'commonName', value: 'ar-pipes' }], {
    keySize: 2048, days: 365, algorithm: 'sha256',
    extensions: [{ name: 'subjectAltName', altNames }],
  });
  const dir = path.join(__dirname, '..', 'certs');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'cert.pem'), pems.cert);
  fs.writeFileSync(path.join(dir, 'key.pem'), pems.private, { mode: 0o600 });
  console.log('Generated certs/cert.pem and certs/key.pem for:', [...dns, ...ips].join(', '));
})().catch(e => { console.error('Certificate generation failed:', e.message); process.exit(1); });
