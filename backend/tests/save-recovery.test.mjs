import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import * as api from '../../yds90/api.js';
import {bindUser} from '../../yds90/auth.js';

const originalFetch=globalThis.fetch;
after(()=>{globalThis.fetch=originalFetch;});
const uid='6b068681-7405-4df0-9491-9564a324ac16';
const user={id:uid,email:'recovery-test@example.invalid',aud:'authenticated',role:'authenticated',
  app_metadata:{provider:'email',providers:['email']},user_metadata:{},
  created_at:'2025-01-01T00:00:00Z',updated_at:'2025-01-01T00:00:00Z'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});

test('Kaybolan kayıt yanıtı yalnız aynı hesap, birebir veri ve tam sonraki revizyonla doğrulanır',async()=>{
  const token=['{"alg":"HS256","typ":"JWT"}',JSON.stringify({sub:uid,exp:Math.floor(Date.now()/1000)+3600}),'test']
    .map(s=>Buffer.from(s).toString('base64url')).join('.');
  let mode='lost',writes=0,reads=0;
  const documents={profile:{data:{},revision:0},progress:{data:{},revision:0}};
  globalThis.fetch=async(url,options={})=>{
    const path=new URL(url).pathname,body=options.body?JSON.parse(options.body):{};
    if(path==='/auth/v1/token')return json({access_token:token,refresh_token:'test-refresh',expires_in:3600,token_type:'bearer',user});
    if(path==='/auth/v1/user')return json(user);
    if(path==='/auth/v1/logout')return new Response(null,{status:204});
    if(path.endsWith('/yds_session_v1'))return json({id:uid,email:user.email,isAdmin:false});
    if(path.endsWith('/yds_load_v1')){
      reads++;
      if(mode==='switch')bindUser(null);
      return json(documents[body.p_kind]);
    }
    if(path.endsWith('/yds_save_v1')){
      writes++;
      const revision=body.p_revision+1+(mode==='later'?1:0);
      const data=mode==='different'?{...body.p_data,concurrent:true}:body.p_data;
      documents[body.p_kind]={data:Object.fromEntries(Object.entries(data).reverse()),revision};
      if(mode==='conflict'||mode==='different'||mode==='later')return json({code:'40001'},409);
      throw new TypeError('Response was lost after commit');
    }
    if(path.endsWith('/yds_save_pair_v1')){
      writes++;
      documents.profile={data:body.p_profile,revision:body.p_profile_revision+1};
      documents.progress={data:body.p_progress,revision:body.p_progress_revision+1};
      if(mode==='pair-partial')documents.progress={data:{changed:true},revision:body.p_progress_revision+1};
      throw new TypeError('Atomic response was lost');
    }
    throw Error('Unexpected request '+path);
  };
  await api.login(user.email,'test-password');
  const data={config:{target:90},attempts:[],optional:undefined};
  const pending=api.saveProgress(data,0);
  data.config.target=85;
  assert.deepEqual(await pending,{data:{config:{target:90},attempts:[]},revision:1});
  assert.deepEqual([writes,reads],[1,1],'Recovery reads once and never repeats a mutation');

  mode='conflict';
  assert.deepEqual(await api.saveProfile({name:'Test',target:90},0),
    {data:{target:90,name:'Test'},revision:1},'JSON key order is irrelevant');

  mode='different';
  await assert.rejects(api.saveProgress({value:2},1),{code:'CONFLICT'});
  mode='later';
  await assert.rejects(api.saveProgress({value:2},1),{code:'CONFLICT'});

  mode='lost';
  const pair=await api.saveAccount({name:'Test'},{attempts:[]},3,8);
  assert.deepEqual(pair,{profile:{data:{name:'Test'},revision:4},progress:{data:{attempts:[]},revision:9}});
  mode='pair-partial';
  await assert.rejects(api.saveAccount({name:'Changed'},{attempts:[]},4,9),{code:'UNAVAILABLE'});

  const circular={};circular.self=circular;
  const before=writes;
  await assert.rejects(api.saveProgress(circular,0),{code:'VALIDATION'});
  assert.equal(writes,before,'Invalid JSON never reaches the network');

  mode='switch';
  await assert.rejects(api.saveProfile({name:'Switch'},1),{code:'AUTH_REQUIRED'});
  await api.logout();
});
