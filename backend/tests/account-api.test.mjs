import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import * as api from '../../yds90/api.js';
import { authError } from '../../yds90/auth.js';

const originalFetch = globalThis.fetch;
after(() => { globalThis.fetch = originalFetch; });

const uid = 'c17959b4-7b2e-4359-8127-611275d13609';
const user = {id:uid, email:'test@example.invalid', aud:'authenticated', role:'authenticated',
  app_metadata:{provider:'email',providers:['email']}, user_metadata:{},
  created_at:'2025-01-01T00:00:00Z', updated_at:'2025-01-01T00:00:00Z'};

function json(data,status = 200) {
  return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
}

test('Hesap istemcisi oturumsuz istekleri kapatır, doğrulama bekler ve kullanıcı verisini revizyonuyla gönderir',async () => {
  const requests = [];
  const accessToken = ['{"alg":"HS256","typ":"JWT"}',JSON.stringify({sub:uid,exp:Math.floor(Date.now()/1000)+3600}),'test']
    .map(value => Buffer.from(value).toString('base64url')).join('.');
  globalThis.fetch = async (url,options) => {
    const path = new URL(url).pathname;
    const body = options.body ? JSON.parse(options.body) : {};
    requests.push({path,body,headers:new Headers(options.headers)});
    switch(path) {
      case '/auth/v1/signup': return json(user);
      case '/auth/v1/token': return json({access_token:accessToken,refresh_token:'test-refresh',expires_in:3600,token_type:'bearer',user});
      case '/auth/v1/user': return json(user);
      case '/auth/v1/logout': return new Response(null,{status:204});
      case '/rest/v1/rpc/yds_session_v1': return json({id:uid,email:user.email,isAdmin:false});
      case '/rest/v1/rpc/yds_load_v1': return json({data:{},revision:0});
      case '/rest/v1/rpc/yds_save_v1':
        return body.p_revision === 0 ? json({data:body.p_data,revision:1}) : json({code:'40001',message:'CONFLICT'},409);
      case '/rest/v1/rpc/yds_save_pair_v1':
        return json({profile:{data:body.p_profile,revision:body.p_profile_revision+1},progress:{data:body.p_progress,revision:body.p_progress_revision+1}});
      case '/rest/v1/rpc/yds_admin_list_v1': return json({code:'42501',message:'FORBIDDEN'},403);
      default: throw new Error('Beklenmeyen istek ' + path);
    }
  };
  assert.equal(await api.getSession(),null);
  await assert.rejects(api.loadProfile(),{code:'AUTH_REQUIRED'});
  await assert.rejects(api.login('x','x'),{code:'VALIDATION'});
  await assert.rejects(api.register(user.email,'x'),{code:'VALIDATION'});
  assert.equal(requests.length,0);
  assert.equal(await api.register(user.email,'test-password'),null);
  const result = await api.login(user.email,'test-password');
  assert.deepEqual(result,{id:uid,email:user.email,isAdmin:false,recovery:false});
  assert.deepEqual(await api.loadProgress(),{data:{},revision:0});
  const data = {config:{target:75},attempts:[],reviews:{},completed:{}};
  assert.deepEqual(await api.saveProgress(data,0),{data,revision:1});
  const save = requests.find(record => record.path.endsWith('yds_save_v1'));
  assert.deepEqual(save.body,{p_kind:'progress',p_data:data,p_revision:0});
  assert.equal(save.headers.get('authorization'),'Bearer ' + accessToken);
  await assert.rejects(api.saveProgress(data,1),{code:'CONFLICT'});
  const profile = {displayName:'Test'};
  assert.deepEqual(await api.saveAccount(profile,data,0,1),{profile:{data:profile,revision:1},progress:{data,revision:2}});
  await assert.rejects(api.saveAccount(profile,data,0,null),{code:'VALIDATION'});
  await assert.rejects(api.saveProfile([],0),{code:'VALIDATION'});
  await assert.rejects(api.adminList(),{code:'FORBIDDEN'});
  await api.updatePassword('test-new-password');
  const update = requests.find(record => record.path === '/auth/v1/user');
  assert.equal(update.headers.get('authorization'),'Bearer ' + accessToken);
  assert.deepEqual(update.body,{password:'test-new-password'});
  await api.logout();
  assert.equal(await api.getSession(),null);
  await assert.rejects(api.saveProgress(data,0),{code:'AUTH_REQUIRED'});
});
test('E-posta sağlayıcısının gönderim kısıtı açıkça bildirilir',() => {
  const error = authError({code:'email_address_not_authorized',status:403});
  assert.match(error.message,/e-posta gönderim hizmetini/);
});
