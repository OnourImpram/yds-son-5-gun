import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {PUBLIC_ASSETS} from '../yds90/cache-policy.js';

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
const packageInfo = JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
const releaseInfo = JSON.parse(await readFile(path.join(dist,'release.json'),'utf8'));
assert.equal(releaseInfo.version,packageInfo.version,'Release version must match package.json');
const hash = createHash('sha256').update(packageInfo.version);
for (const asset of [...PUBLIC_ASSETS,'./sw.js']) {
  const publicFile = path.resolve(dist,'yds90',asset);
  assert(publicFile.startsWith(dist+path.sep),'Offline asset outside release');
  hash.update(asset).update(await readFile(publicFile));
}
const revision = hash.digest('hex').slice(0,24);
const offlineManifest = await import(path.join(dist,'yds90/offline-manifest.js'));
assert.equal(offlineManifest.ASSET_REVISION,revision,'Offline bundle revision is stale');
for (const asset of PUBLIC_ASSETS) {
  const digest = createHash('sha256').update(await readFile(path.resolve(dist,'yds90',asset))).digest('hex');
  assert.equal(offlineManifest.ASSET_DIGESTS[asset],digest,'Offline content checksum mismatch: '+asset);
}
const appIndex = await readFile(path.join(dist,'yds90/index.html'),'utf8');
assert.equal(offlineManifest.INDEX_DOCUMENT,appIndex,'Canonical offline document must equal the release document');
assert(appIndex.includes('Content-Security-Policy'),'GitHub Pages needs a document-level policy');
assert(appIndex.includes('./repair.html'),'Initial loader must provide a recovery path');
const manifest = JSON.parse(await readFile(path.join(dist,'yds90/manifest.webmanifest'),'utf8'));
assert.equal(manifest.scope,'./','App installation must respect a GitHub project path');
for (const icon of manifest.icons) {
  const bytes = await readFile(path.resolve(dist,'yds90',icon.src));
  assert(bytes.length > 0,'Missing install icon');
  if (icon.type === 'image/png') {
    assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a','Invalid PNG signature');
    const size=Number(icon.sizes.split('x')[0]);
    assert.equal(bytes.readUInt32BE(16),size);assert.equal(bytes.readUInt32BE(20),size);
    const chunks=[];
    for(let pos=8;pos<bytes.length;){
      const length=bytes.readUInt32BE(pos),type=bytes.subarray(pos+4,pos+8).toString();
      if(type==='IDAT')chunks.push(bytes.subarray(pos+8,pos+8+length));
      pos+=12+length;
    }
    assert.equal(inflateSync(Buffer.concat(chunks)).length,size*(size+1),'Indexed icon scanlines must decode');
  }
}
for(const file of ['repair.html','recover.js'])assert((await stat(path.join(dist,'yds90',file))).isFile(),'Missing recovery file');
for (const file of files.filter(f => /\.(?:js|html|json)$/.test(f) && !f.endsWith('kitap.html'))) {
  const content = await readFile(file,'utf8');
  assert(!content.includes('sb_secret_'), 'A secret key was included');
  assert(!content.includes('service_role_key'), 'A service-role key was included');
}
console.log(`Release verified: ${files.length} deployable files, private/server artifacts excluded.`);
