import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'dist');
const MAX_ASSET = 25 * 1024 * 1024;
const legacyOrigin = 'https://onourimpram.github.io/yds-son-5-gun';
const redirects = [];
let copied = 0;
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

async function copy(relative) {
  const source = path.join(root, relative);
  const info = await stat(source);
  if (info.isDirectory()) {
    for (const entry of await readdir(source)) {
      if (entry === 'tests' || entry.startsWith('.')) continue;
      await copy(path.join(relative, entry));
    }
    return;
  }
  if (info.size > MAX_ASSET) {
    // Keep the existing PDF available without exceeding Cloudflare Pages' asset limit.
    const urlPath = '/' + relative.split(path.sep).join('/');
    redirects.push(`${urlPath} ${legacyOrigin}${urlPath} 302`);
    return;
  }
  const target = path.join(output, relative);
  await mkdir(path.dirname(target), { recursive: true });
  await cp(source, target);
  copied++;
}

for (const entry of ['index.html', 'kitap.html', '2026-yds-2.html', 'yds90', 'audio', 'images', 'kitap']) await copy(entry);
// Only the public teaching datasets required by the app are published.
for (const name of ['assessment.json', 'vocabulary.json', 'study.json', 'enrichment_v2.json', 'audio_manifest_v2.json', 'visual_catalog_v3.json']) {
  await copy(path.join('kaynak', name));
}
await writeFile(path.join(output, '.nojekyll'), '');
await writeFile(path.join(output, '_redirects'), redirects.join('\n') + '\n');
await cp(path.join(root, '_headers'), path.join(output, '_headers'));
await writeFile(path.join(output, 'release.json'), JSON.stringify({
  version: '5.0.0', generatedAt: new Date().toISOString(), assets: copied,
  platform: '/yds90/', legacyBook: '/kitap.html'
}, null, 2));
console.log(`Published build: ${copied} files; ${redirects.length} large-asset redirect(s).`);
