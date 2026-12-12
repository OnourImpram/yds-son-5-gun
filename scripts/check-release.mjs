import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const files = [];
async function walk(dir) {
  for (const name of await readdir(dir)) {
    const full = path.join(dir, name);
    if ((await stat(full)).isDirectory()) await walk(full); else files.push(full);
  }
}
await walk(dist);
assert(files.length < 20000, 'Cloudflare Free file count exceeded');
for (const file of files) assert((await stat(file)).size <= 25 * 1024 * 1024, 'Oversized asset: ' + file);
for (const required of ['index.html','kitap.html','yds90/index.html','yds90/app.js','yds90/engine.js','yds90/api.js','yds90/auth.js','yds90/config.js','yds90/content/questions.json','yds90/content/lessons.json','kaynak/assessment.json','kaynak/vocabulary.json']) {
  assert((await stat(path.join(dist, required))).isFile(), 'Missing ' + required);
}
assert(!(await readdir(dist)).includes('backend'), 'Server SQL must not be in the web build');
assert(!(await readdir(dist)).includes('private-inputs'), 'Private inputs must not be in the web build');
const home = await readFile(path.join(dist, 'index.html'),'utf8');
assert(home.includes('./yds90/'), 'Root must open the platform');
const redirect = await readFile(path.join(dist,'_redirects'),'utf8');
assert(redirect.includes('YDS_Son_5_Gun_Hazirlik_Kitabi.pdf'), 'Large legacy PDF must remain reachable');
for (const file of files.filter(f => /\.(?:js|html|json)$/.test(f) && !f.endsWith('kitap.html'))) {
  const content = await readFile(file,'utf8');
  assert(!content.includes('sb_secret_'), 'A secret key was included');
  assert(!content.includes('service_role_key'), 'A service-role key was included');
}
console.log(`Release verified: ${files.length} deployable files, private/server artifacts excluded.`);
