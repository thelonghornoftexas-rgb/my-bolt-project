// Adds Subresource Integrity (SRI) hashes to the built index.html for every
// local JS/CSS asset, so browsers can verify the files were not tampered with.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const htmlPath = resolve('dist/index.html');
if (!existsSync(htmlPath)) {
  console.error('dist/index.html not found — run vite build first');
  process.exit(1);
}

let html = readFileSync(htmlPath, 'utf8');

const tags = [
  /<script\b[^>]*\bsrc="(\/assets\/[^"]+\.js)"[^>]*><\/script>/g,
  /<link\b[^>]*\bhref="(\/assets\/[^"]+\.css)"[^>]*>/g,
];

let patched = 0;
for (const pattern of tags) {
  html = html.replace(pattern, (match, src) => {
    if (match.includes('integrity=')) return match;
    const file = resolve('dist', '.' + src);
    if (!existsSync(file)) return match;
    const hash = createHash('sha384').update(readFileSync(file)).digest('base64');
    patched++;
    return match.replace(/(\s(?:src|href)=")/, ` integrity="sha384-${hash}" crossorigin="anonymous"$1`);
  });
}

writeFileSync(htmlPath, html);
console.log(`SRI: added integrity hashes to ${patched} asset tag(s)`);
