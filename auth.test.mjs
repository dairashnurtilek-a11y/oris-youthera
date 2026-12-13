import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pbkdf2Sync} from 'node:crypto';
import {connect} from './local-db.mjs';
import {authSchema} from './auth-schema.mjs';
import {handleAuth,createInvite,createGoogleAccount,getAccount,createSession} from './auth.mjs';

function authFixture(t) {
  const env={DB:connect(':memory:'),APP_SECRET:'auth-tests-only-'.repeat(3)};
  t.after(()=>env.DB.close());
  for (const sql of authSchema) env.DB.prepare(sql).run();
  const origin = 'https://demo.example';
  const request = (route,body,cookie,headers={})=>new Request(origin+'/api/auth/'+route,{
    method:body===undefined?'GET':'POST',
    headers:{'Origin':origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...headers},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  });
  const call=async (route,body,cookie,headers)=>{
    const res=await handleAuth(request(route,body,cookie,headers),env);
    return {status:res.status,body:await res.json(),cookie:res.headers.get('Set-Cookie'),cache:res.headers.get('Cache-Control')};
  };
  const credentials={username:'Demo_user',password:'EXAMPLE-password-!1'};
  return {env,request,call,credentials};
}
const pair = cookie=>cookie.split(';')[0];
const normalizeSql = sql=>sql.trim().replace(/;$/,'').replace(/\s+/g,' ');

test('auth migration applies to existing schema with identical table definitions',t=>{
  const {env}=authFixture(t);
  const migration = readFileSync(new URL('./drizzle/0001_auth.sql',import.meta.url),'utf8');
  assert.deepEqual(migration.split('--> statement-breakpoint').map(normalizeSql),authSchema.map(normalizeSql));
  assert.equal(env.DB.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='account_bookings'").first().n,1);
});

test('password registration, Unicode login, unique usernames, revocable sessions, no password disclosure',async t=>{
  const {env,call}=authFixture(t);
  const body={username:'Демо_Қазақ',password:'DEMO-password!1'};
  const register=await call('register',body);
  assert.equal(register.status,201);
  assert.equal(register.body.user.username,body.username);
  assert.equal(register.body.user.googleLinked,false);
  assert.match(register.cookie,/HttpOnly; SameSite=Lax; Max-Age=604800; Secure/);
  const cookie=pair(register.cookie);
  assert.equal((await call('me',undefined,cookie)).body.user.id,register.body.user.id);
  assert.equal((await call('me')).body.user,null);
  assert.equal((await call('me')).cache,'no-store');
  const account=env.DB.prepare('SELECT * FROM accounts').first();
  assert.notEqual(account.password_hash,body.password);
  assert.match(account.password_hash,/^p1\$[0-9a-f]{64}$/);
  assert.match(account.password_salt,/^[0-9a-f]{32}$/);
  assert.notEqual(env.DB.prepare('SELECT token_hash FROM auth_sessions').first().token_hash,cookie.split('=')[1]);
  assert.equal((await call('register',{...body,username:'демо_қазақ'})).body.error,'username_taken');
  const unknown=await call('login',{username:'unknown',password:'EXAMPLE-password'});
  const wrong=await call('login',{username:body.username,password:'WRONG-password'});
  assert.deepEqual(unknown.body,wrong.body);
  assert.equal(wrong.status,401);
  const login=await call('login',{...body,username:'демо_қазақ'},cookie);
  assert.equal(login.status,200);
  assert.notEqual(pair(login.cookie),cookie);
  assert.equal((await call('me',undefined,cookie)).body.user,null);
  assert.equal((await call('logout',{},pair(login.cookie))).status,200);
  assert.equal((await call('me',undefined,pair(login.cookie))).body.user,null);
});

test('single-use invite codes are not stored in plaintext; expiry, concurrent redemption, retry',async t=>{
  const {env,call,credentials}=authFixture(t);
  const {code,expiresAt}=await createInvite(env,30);
  assert.match(code,/^[0-9A-F]{12}$/);
  assert.ok(expiresAt>Date.now());
  assert.notEqual(env.DB.prepare('SELECT code_hash FROM auth_invites').first().code_hash,code);
  const concurrent=await Promise.all([
    call('register-code',{...credentials,username:'Invite_one',code}),
    call('register-code',{...credentials,username:'Invite_two',code})
  ]);
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[201,400]);
  assert.equal(concurrent.find(r=>r.status===400).body.error,'invalid_code');
  assert.equal(env.DB.prepare('SELECT COUNT(*) AS n FROM accounts').first().n,1);
  const second=await createInvite(env);
  env.DB.prepare('UPDATE auth_invites SET expires_at=0').run();
  assert.equal((await call('register-code',{...credentials,code:second.code})).body.error,'invalid_code');
});

test('auth origin and size validation, rate limit and session expiry',async t=>{
  const {env,call,credentials}=authFixture(t);
  assert.equal((await call('register',credentials,undefined,{Origin:'https://untrusted.example'})).status,403);
  assert.equal((await call('register',{...credentials,username:'a'})).body.error,'invalid_username');
  assert.equal((await call('register',{...credentials,password:'a'})).body.error,'invalid_password');
  assert.equal((await call('register',{...credentials,payload:'x'.repeat(5000)})).body.error,'invalid');
  const reg=await call('register',credentials);
  for (let attempt=0;attempt<10;attempt++) {
    assert.equal((await call('login',{...credentials,password:'WRONG-password'})).status,401);
  }
  assert.equal((await call('login',credentials)).status,429);
  env.DB.prepare('UPDATE auth_sessions SET expires_at=0').run();
  assert.equal((await call('me',undefined,pair(reg.cookie))).body.user,null);
});

test('Google account helper uses unique pseudonyms and provisions no password',async t=>{
  const {env,request,call}=authFixture(t);
  const first=await createGoogleAccount(env,'test-subject','oris-test');
  const [second,third]=await Promise.all([
    createGoogleAccount(env,'test-subject','other-alias'),
    createGoogleAccount(env,'test-subject-2','oris-test')
  ]);
  assert.equal(first.id,second.id);
  assert.notEqual(first.username,third.username);
  assert.equal(env.DB.prepare('SELECT password_hash FROM accounts WHERE id=?').bind(first.id).first().password_hash,null);
  const cookie=pair(await createSession(env,request('me'),first.id));
  const account=await getAccount(request('me',undefined,cookie),env);
  assert.equal(account.id,first.id);
  assert.equal((await call('me',undefined,cookie)).body.user.googleLinked,true);
  assert.equal((await call('me')).body.googleEnabled,false);
  env.GOOGLE_CLIENT_ID='mock-public-client';
  env.GOOGLE_CLIENT_SECRET='mock-secret';
  env.GOOGLE_REDIRECT_URI='https://demo.example/api/auth/google/callback';
  assert.equal((await call('me')).body.googleEnabled,true);
  env.GOOGLE_REDIRECT_URI='https://other.example/api/auth/google/callback';
  assert.equal((await call('me')).body.googleEnabled,false);
});

test('versioned peppered password hashing upgrades a legacy account without losing access',async t=>{
  const {env,credentials,call}=authFixture(t);
  const id=crypto.randomUUID();
  const salt='01'.repeat(16);
  const old=pbkdf2Sync(credentials.password,Buffer.from(salt,'hex'),100000,32,'sha256').toString('hex');
  env.DB.prepare('INSERT INTO accounts(id,username,username_key,password_hash,password_salt,created_at) VALUES(?,?,?,?,?,?)')
    .bind(id,credentials.username,credentials.username.toLowerCase(),old,salt,Date.now()).run();
  assert.equal((await call('login',credentials)).status,200);
  const upgraded=env.DB.prepare('SELECT password_hash FROM accounts WHERE id=?').bind(id).first().password_hash;
  assert.match(upgraded,/^p1\$[0-9a-f]{64}$/);
  const secret=env.APP_SECRET;
  env.APP_SECRET='different-secret-for-test-'.repeat(2);
  assert.equal((await call('login',credentials)).status,401);
  env.APP_SECRET=secret;
  assert.equal((await call('login',credentials)).status,200);
});
