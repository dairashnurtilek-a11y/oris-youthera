import {test} from 'node:test';
import assert from 'node:assert/strict';
import {connect} from './local-db.mjs';
import {authSchema} from './auth-schema.mjs';
import {createSession,getAccount} from './auth.mjs';
import {googleConfigured,handleGoogleAuth,verifyGoogleIdToken} from './google-auth.mjs';

const origin = 'https://oris.example';
const clientId = 'test-only-google-client';
const redirectURI = origin+'/api/auth/google/callback';
const signing = await crypto.subtle.generateKey(
  {name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},
  true,['sign','verify']
);
const jwk = {...await crypto.subtle.exportKey('jwk',signing.publicKey),kid:'example-key',alg:'RS256',use:'sig'};
const base64url = value=>Buffer.from(value).toString('base64url');

async function tokenFor(nonce, overrides={}) {
  const now = Math.floor(Date.now()/1000);
  const header = base64url(JSON.stringify({alg:'RS256',kid:jwk.kid,typ:'JWT'}));
  const payload = base64url(JSON.stringify({
    iss:'https://accounts.google.com',sub:'test-google-subject',
    aud:clientId,iat:now,exp:now+300,nonce,...overrides
  }));
  const data = header+'.'+payload;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5',signing.privateKey,new TextEncoder().encode(data));
  return data+'.'+base64url(signature);
}

function fixture(t) {
  const DB = connect(':memory:');
  for (const sql of authSchema) DB.prepare(sql).run();
  t.after(()=>DB.close());
  const env = {
    DB,APP_SECRET:'test-only-'.repeat(6),GOOGLE_CLIENT_ID:clientId,
    GOOGLE_CLIENT_SECRET:'test-only-secret',GOOGLE_REDIRECT_URI:redirectURI
  };
  return env;
}

function request(path,cookie='',headers={}) {
  return new Request(origin+path,{headers:{...(cookie?{Cookie:cookie}:{}),...headers}});
}

function cookiePair(response) {
  return response.headers.get('Set-Cookie').split(';')[0];
}

async function start(env, options={}) {
  const result = await handleGoogleAuth(request(
    '/api/auth/google/start'+(options.link?'?link=1':''),options.cookie
  ),env);
  assert.equal(result.status,303);
  const url = new URL(result.headers.get('Location'));
  const cookie = cookiePair(result);
  assert.equal(url.origin,'https://accounts.google.com');
  assert.equal(url.searchParams.get('scope'),'openid');
  assert.equal(url.searchParams.get('client_id'),clientId);
  assert.equal(url.searchParams.get('redirect_uri'),redirectURI);
  assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  assert.match(result.headers.get('Set-Cookie'),/HttpOnly; SameSite=Lax; Max-Age=600; Secure/);
  return {url,cookie};
}

function callback(env, attempt, cookie=attempt.cookie) {
  const params=new URLSearchParams({state:attempt.url.searchParams.get('state'),code:'test-authorization-code'});
  return handleGoogleAuth(request('/api/auth/google/callback?'+params,cookie),env);
}

function mockProvider(t,attempt,subject='test-google-subject',overrides={}) {
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    if (url === 'https://oauth2.googleapis.com/token') {
      assert.equal(options.method,'POST');
      assert.equal(options.redirect,'error');
      assert.equal(options.body.get('client_secret'),'test-only-secret');
      assert.equal(options.body.get('redirect_uri'),redirectURI);
      const proof = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(options.body.get('code_verifier')));
      assert.equal(base64url(proof),attempt.url.searchParams.get('code_challenge'));
      return Response.json({id_token:await tokenFor(attempt.url.searchParams.get('nonce'),{
        sub:subject,email:'private@example.invalid',name:'Private account',...overrides
      })});
    }
    assert.equal(url,'https://www.googleapis.com/oauth2/v3/certs');
    assert.equal(options.redirect,'error');
    return Response.json({keys:[jwk]});
  });
}

test('Google OAuth is disabled without exact local or HTTPS callback configuration',async t=>{
  const env=fixture(t);
  assert.equal(googleConfigured(env),true);
  assert.equal(googleConfigured({...env,GOOGLE_CLIENT_SECRET:''}),false);
  assert.equal(googleConfigured({...env,GOOGLE_REDIRECT_URI:'http://oris.example/api/auth/google/callback'}),false);
  assert.equal(googleConfigured({...env,GOOGLE_REDIRECT_URI:'https://oris.example/api/auth/google/callback?next=elsewhere'}),false);
  assert.equal(googleConfigured({...env,GOOGLE_REDIRECT_URI:'http://127.0.0.1:4173/api/auth/google/callback'}),true);
  const status=await handleGoogleAuth(request('/api/auth/google/status'),{...env,GOOGLE_REDIRECT_URI:'https://other.example/api/auth/google/callback'});
  assert.deepEqual(await status.json(),{googleEnabled:false});
  const unavailable=await handleGoogleAuth(request('/api/auth/google/start'),{...env,GOOGLE_CLIENT_SECRET:''});
  assert.equal(unavailable.headers.get('Location'),'/#account?google=unavailable');
});

test('authorization code PKCE, signature and session flow; no profile stored and callback cannot replay',async t=>{
  const env=fixture(t);
  const attempt=await start(env);
  mockProvider(t,attempt);
  const invalid=await callback(env,attempt,'');
  assert.equal(invalid.headers.get('Location'),'/#account?google=expired');
  const result=await callback(env,attempt);
  assert.equal(result.headers.get('Location'),'/#account?google=signed_in');
  const session=cookiePair(result);
  const account=await getAccount(request('/api/auth/me',session),env);
  assert.equal(account.google_sub,'test-google-subject');
  const stored=env.DB.prepare('SELECT * FROM accounts WHERE id=?').bind(account.id).first();
  assert.equal(stored.password_hash,null);
  assert.ok(!JSON.stringify(stored).includes('private@example.invalid'));
  assert.ok(!JSON.stringify(stored).includes('Private account'));
  const replay=await callback(env,attempt);
  assert.equal(replay.headers.get('Location'),'/#account?google=expired');
  assert.equal(env.DB.prepare('SELECT count(*) AS n FROM oauth_attempts').first().n,0);
  t.mock.restoreAll();
  const anotherBrowser=await start(env);
  mockProvider(t,anotherBrowser);
  const repeat=await callback(env,anotherBrowser);
  const secondAccount=await getAccount(request('/api/auth/me',cookiePair(repeat)),env);
  assert.equal(secondAccount.id,account.id);
  assert.equal(env.DB.prepare('SELECT count(*) AS n FROM accounts').first().n,1);
});

test('Google JWT validation rejects a different audience, wrong nonce, expired token or invalid signature',async ()=>{
  const expected={clientId,nonce:'expected-nonce'};
  await assert.rejects(verifyGoogleIdToken(await tokenFor('wrong-nonce'),expected,[jwk]));
  await assert.rejects(verifyGoogleIdToken(await tokenFor(expected.nonce,{aud:'wrong-client'}),expected,[jwk]));
  await assert.rejects(verifyGoogleIdToken(await tokenFor(expected.nonce,{exp:Math.floor(Date.now()/1000)-1}),expected,[jwk]));
  const token=await tokenFor(expected.nonce);
  const segments=token.split('.');
  const invalid=segments[0]+'.'+segments[1]+'.'+base64url(new Uint8Array(256));
  await assert.rejects(verifyGoogleIdToken(invalid,expected,[jwk]));
  assert.equal(await verifyGoogleIdToken(token,expected,[jwk]),'test-google-subject');
});

test('explicit Google linking requires the initiating session and cannot replace or move another identity',async t=>{
  const env=fixture(t);
  const accountA=crypto.randomUUID(),accountB=crypto.randomUUID();
  env.DB.prepare('INSERT INTO accounts(id,username,username_key,created_at) VALUES(?,?,?,?)').bind(accountA,'member-a','member-a',Date.now()).run();
  env.DB.prepare('INSERT INTO accounts(id,username,username_key,created_at,google_sub) VALUES(?,?,?,?,?)')
    .bind(accountB,'member-b','member-b',Date.now(),'identity-b').run();
  const sessionA=(await createSession(env,request('/api/auth/me'),accountA)).split(';')[0];
  const attempt=await start(env,{link:true,cookie:sessionA});
  mockProvider(t,attempt,'identity-b');
  const conflict=await callback(env,attempt,attempt.cookie+'; '+sessionA);
  assert.equal(conflict.headers.get('Location'),'/#account?google=conflict');
  assert.equal(env.DB.prepare('SELECT google_sub FROM accounts WHERE id=?').bind(accountA).first().google_sub,null);
  const crossSite=await handleGoogleAuth(request('/api/auth/google/start?link=1',sessionA,{'Sec-Fetch-Site':'cross-site'}),env);
  assert.equal(crossSite.headers.get('Location'),'/#account?google=failed');
  const noSession=await handleGoogleAuth(request('/api/auth/google/start?link=1'),env);
  assert.equal(noSession.headers.get('Location'),'/#account?google=failed');
});

test('successful explicit linking and lost initiating sessions',async t=>{
  const env=fixture(t);
  const accountId=crypto.randomUUID();
  env.DB.prepare('INSERT INTO accounts(id,username,username_key,created_at) VALUES(?,?,?,?)')
    .bind(accountId,'member','member',Date.now()).run();
  const session=(await createSession(env,request('/api/auth/me'),accountId)).split(';')[0];
  const abandoned=await start(env,{link:true,cookie:session});
  const lost=await callback(env,abandoned);
  assert.equal(lost.headers.get('Location'),'/#account?google=conflict');
  const attempt=await start(env,{link:true,cookie:session});
  mockProvider(t,attempt,'identity-new');
  const result=await callback(env,attempt,attempt.cookie+'; '+session);
  assert.equal(result.headers.get('Location'),'/#account?google=linked');
  assert.equal(env.DB.prepare('SELECT google_sub FROM accounts WHERE id=?').bind(accountId).first().google_sub,'identity-new');
});
