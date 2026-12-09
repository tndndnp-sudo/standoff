const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const out = path.join(root, 'www');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const name of ['index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'sw.js']) {
  fs.copyFileSync(path.join(root, name), path.join(out, name));
}
console.log('Copied the calculator app into www/.');
