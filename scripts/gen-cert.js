const fs = require('fs');
const path = require('path');
const selfsigned = require('selfsigned');
const attrs = [{ name: 'commonName', value: 'ar-pipes' }];
(async () => {
  const pems = await selfsigned.generate(attrs, {
    keySize: 2048,
    days: 365,
    algorithm: 'sha256',
    extensions: [{ name: 'subjectAltName', altNames: [
      { type: 2, value: 'localhost' },
      { type: 7, ip: '127.0.0.1' },
    ]}],
  });
  const dir = path.join(__dirname, '..', 'certs');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'cert.pem'), pems.cert);
  fs.writeFileSync(path.join(dir, 'key.pem'), pems.private);
  console.log('Generated certs/cert.pem and certs/key.pem');
})();
