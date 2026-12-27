'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {request}=require('node:http');
const {config,web}=require('../src/index');
const host='ark.example.ts.net';
const owner='1'.repeat(18);
const env={ARK_BOT_TOKEN:'test',ARK_CLIENT_ID:'2'.repeat(18),ARK_OWNER_ID:owner,ARK_GUILD_ID:'3'.repeat(18),
  ARK_CLIENT_SECRET:'test',ARK_SESSION_SECRET:'x'.repeat(48),ARK_ORIGIN:'https://'+host};
test('Only dedicated credentials and a Tailscale HTTPS origin can activate the web server',()=>{
  assert.throws(()=>config({DISCORD_TOKEN:'test',BOT_OWNER_ID:owner,GUILD_ID:env.ARK_GUILD_ID}));
  assert.throws(()=>config({...env,ARK_ORIGIN:'http://'+host}));
  assert.throws(()=>config({...env,ARK_ORIGIN:'https://ark.example.com'}));
  assert.throws(()=>config({...env,ARK_SESSION_SECRET:'weak'}));
  assert.equal(config(env).port,8798);
});
test('OAuth binds the state to a secure session, rotates the cookie and rechecks the user',async t=>{
  const calls=[];
  const app=web({},config(env),async(url)=>{
    calls.push(url);
    return {ok:true,json:async()=>calls.length===1?{access_token:'stub'}:{id:owner}};
  });
  const s=app.listen(0,'127.0.0.1');
  await new Promise(r=>s.once('listening',r));
  t.after(()=>s.close());
  const get=(path,cookie='',domain=host)=>new Promise((resolve,reject)=>{
    request({hostname:'127.0.0.1',port:s.address().port,path,headers:{host:domain,cookie,'X-Forwarded-Proto':'https'}},res=>{
      res.resume();res.on('end',()=>resolve(res));
    }).on('error',reject).end();
  });
  assert.equal((await get('/dashboard','','other.example.ts.net')).statusCode,403);
  assert.equal((await get('/dashboard/ark')).statusCode,401);
  const login=await get('/dashboard');
  const url=new URL(login.headers.location);
  assert.equal(url.searchParams.get('redirect_uri'),env.ARK_ORIGIN+'/dashboard/callback');
  assert.equal(url.searchParams.get('scope'),'identify');
  const cookie=login.headers['set-cookie'][0];
  assert.match(cookie,/HttpOnly; Secure; SameSite=Lax/);
  const first=cookie.split(';')[0];
  const callback='/dashboard/callback?code=code&state=';
  assert.equal((await get(callback+'bad',first)).statusCode,403);
  assert.equal(calls.length,0);
  const done=await get(callback+url.searchParams.get('state'),first);
  assert.equal(done.statusCode,302);
  const second=done.headers['set-cookie'][0].split(';')[0];
  assert.notEqual(first,second);
  assert.equal((await get('/dashboard/ark',first)).statusCode,401);
  assert.equal((await get('/dashboard/ark',second)).statusCode,403);
  assert.equal((await get(callback+url.searchParams.get('state'),first)).statusCode,403);
  assert.equal(calls.length,2);
});
