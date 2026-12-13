import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {PUBLIC_ASSETS,publicCacheKey,cacheNamespace,installPublicBundle} from '../../yds90/cache-policy.js';

const bases=['https://onourimpram.github.io/yds-son-5-gun/yds90/sw.js','https://example.invalid/yds90/sw.js'];
test('Çevrimdışı paket iki yayın yolunda yalnız açık eğitim dosyalarını kabul eder',()=>{
  for(const base of bases){
    for(const asset of PUBLIC_ASSETS){
      const url=new URL(asset,base).href;
      assert.equal(publicCacheKey(new Request(url),base),url);
    }
    assert.equal(publicCacheKey(new Request(new URL('./',base)),base),new URL('./index.html',base).href);
    for(const asset of ['./index.html?code=secret','./content/questions.json?v=1','./private.json',
      './export.json','./repair.html','./recover.js','../backend/yds_accounts_v1.sql']){
      assert.equal(publicCacheKey(new Request(new URL(asset,base)),base),null,asset);
    }
    for(const request of [
      new Request(new URL('./app.js',base),{method:'POST',body:'{}'}),
      new Request(new URL('./app.js',base),{method:'HEAD'}),
      new Request(new URL('./app.js',base),{headers:{Authorization:'Bearer test'}}),
      new Request(new URL('./app.js',base),{headers:{Range:'bytes=0-1'}}),
      new Request('https://jmxsbwtwyrzimeynsxzr.supabase.co/rest/v1/rpc/yds_load_v1'),
      new Request('https://different.invalid/yds90/app.js')
    ])assert.equal(publicCacheKey(request,base),null);
  }
});

test('Bir YDS kurulumunun önbellek temizliği aynı kökendeki diğer kurulumlara taşmaz',()=>{
  const a=cacheNamespace(bases[0]),b=cacheNamespace('https://onourimpram.github.io/other/yds90/sw.js');
  assert.notEqual(a,b);assert.equal(a,cacheNamespace(bases[0]));
  assert.ok(!(b+'new').startsWith(a));
});

function fixture(){
  const base=bases[0],content=Object.fromEntries(PUBLIC_ASSETS.map(asset=>[asset,asset+' public teaching content']));
  const digests=Object.fromEntries(PUBLIC_ASSETS.map(asset=>[asset,createHash('sha256').update(content[asset]).digest('hex')]));
  const writes=[],requests=[];
  const cache={put:async(url,response)=>writes.push([url,await response.text()])};
  const fetcher=async request=>{
    requests.push(request);
    const asset=PUBLIC_ASSETS.find(asset=>new URL(asset,base).href===request.url);
    return new Response(content[asset],{headers:{'Content-Type':'text/plain'}});
  };
  return {base,content,digests,writes,requests,cache,fetcher};
}
test('Eksik veya karışık sürüm çevrimdışı paketin yerine geçemez',async()=>{
  const f=fixture();
  f.content['./app.js']+=' different deployment';
  await assert.rejects(installPublicBundle(f.cache,f.base,f.digests,f.fetcher),/revision mismatch/);
  assert.equal(f.writes.length,0,'No partial bundle is accepted before all digests match');
  const good=fixture();
  await installPublicBundle(good.cache,good.base,good.digests,good.fetcher);
  assert.equal(good.writes.length,PUBLIC_ASSETS.length);
  assert.ok(good.requests.every(r=>r.credentials==='omit'&&r.cache==='reload'));
});

test('Yayın belgesi doğrulanmış kaynak paketinden kurulur; önizleme HTML ekleri pakete girmez',async()=>{
  const f=fixture(),canonical=f.content['./index.html'];
  const fetcher=async request=>{
    assert.notEqual(request.url,new URL('./index.html',f.base).href,'Canonical HTML does not require a potentially transformed host response');
    return f.fetcher(request);
  };
  await installPublicBundle(f.cache,f.base,f.digests,fetcher,canonical);
  assert.equal(f.requests.length,PUBLIC_ASSETS.length-1);
  assert.equal(f.writes.find(([url])=>url.endsWith('/index.html'))[1],canonical);
  const bad=fixture();
  await assert.rejects(installPublicBundle(bad.cache,bad.base,bad.digests,bad.fetcher,canonical+'changed'),/revision mismatch/);
  assert.equal(bad.writes.length,0);
});
