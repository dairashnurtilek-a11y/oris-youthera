const authEncoder = new TextEncoder();
const authHex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,'0')).join('');
const authRandom = length => authHex(crypto.getRandomValues(new Uint8Array(length)));
const authHash = async value => authHex(await crypto.subtle.digest('SHA-256',authEncoder.encode(value)));
const authFromHex = value => Uint8Array.from(value.match(/../g), pair => parseInt(pair,16));
const authCookieName = 'oris_session';
const authSessionSeconds = 7 * 24 * 60 * 60;
const authPasswordIterations = 100000;
const authDummySalt = '00000000000000000000000000000000';
const authPasswordPrefix = 'p1$';
const authDummyHash = authPasswordPrefix+'0'.repeat(64);

function authJson(body,status=200,cookie) {
  const headers = new Headers({
    'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'
  });
  if (cookie) headers.set('Set-Cookie',cookie);
  return new Response(JSON.stringify(body),{status,headers});
}

const authError = (error,status=400) => authJson({error},status);
const authReady = env => !!env?.DB && typeof env.APP_SECRET === 'string' && env.APP_SECRET.length >= 32;
// The provider must be configured on the current origin and use the OAuth callback path.
export function authGoogleConfigured(env, request = null) {
  if (![env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REDIRECT_URI].every(value =>
    typeof value === 'string' && value.length > 0 && value.trim() === value)) return false;
  try {
    const redirect = new URL(env.GOOGLE_REDIRECT_URI);
    const transportOK = redirect.protocol === 'https:' ||
      (redirect.protocol === 'http:' && ['127.0.0.1','localhost','[::1]'].includes(redirect.hostname));
    return transportOK && !redirect.username && !redirect.password && !redirect.search && !redirect.hash &&
      redirect.pathname === '/api/auth/google/callback' &&
      (!request || new URL(request.url).origin === redirect.origin);
  } catch {
    return false;
  }
}

function authUsername(value) {
  if (typeof value !== 'string' || value.length > 128) return null;
  const username = value.normalize('NFKC').trim();
  if (!/^[\p{L}\p{N}_.-]{3,32}$/u.test(username)) return null;
  return {username,key:username.toLowerCase()};
}

function authValidPassword(value) {
  return typeof value === 'string' && value.length >= 8 && value.length <= 128;
}

async function authPassword(env,password,salt,legacy=false) {
  let input = authEncoder.encode(password);
  if (!legacy) {
    // Pepper is held in the application secret, never in the account database.
    // Domain separation + the per-account salt prevent reuse for other signatures.
    const pepper = await crypto.subtle.importKey('raw',authEncoder.encode(env.APP_SECRET),
      {name:'HMAC',hash:'SHA-256'},false,['sign']);
    input = await crypto.subtle.sign('HMAC',pepper,authEncoder.encode('oris-password-v1\0'+salt+'\0'+password));
  }
  const key = await crypto.subtle.importKey('raw',input,'PBKDF2',false,['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name:'PBKDF2',hash:'SHA-256',salt:authFromHex(salt),iterations:authPasswordIterations
  },key,256);
  return (legacy?'':authPasswordPrefix)+authHex(bits);
}

function authCompare(left,right) {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index=0; index<left.length; index++) diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return diff === 0;
}

function authSessionToken(request) {
  const cookies = request.headers.get('Cookie') || '';
  for (const item of cookies.split(';')) {
    const [name,...parts] = item.trim().split('=');
    if (name === authCookieName) {
      const value = parts.join('=');
      return /^[0-9a-f]{64}$/.test(value) ? value : null;
    }
  }
  return null;
}

function authCookie(request,value,maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${authCookieName}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function publicAccount(account) {
  if (!account) return null;
  return {id:account.id,username:account.username,googleLinked:!!account.google_sub};
}

export async function getAccount(request,env) {
  const token = authSessionToken(request);
  if (!token || !authReady(env)) return null;
  return (await env.DB.prepare(`SELECT a.id,a.username,a.google_sub
    FROM accounts a JOIN auth_sessions s ON s.account_id=a.id
    WHERE s.token_hash=? AND s.expires_at>?`).bind(await authHash(token),Date.now()).first()) || null;
}

export async function createSession(env,request,accountId) {
  const token = authRandom(32);
  const previous = authSessionToken(request);
  const now = Date.now();
  const db = env.DB;
  const statements = [
    db.prepare('DELETE FROM auth_sessions WHERE expires_at<=?').bind(now),
    db.prepare('INSERT INTO auth_sessions(token_hash,account_id,expires_at) VALUES(?,?,?)')
      .bind(await authHash(token),accountId,now+authSessionSeconds*1000)
  ];
  if (previous) statements.push(db.prepare('DELETE FROM auth_sessions WHERE token_hash=?').bind(await authHash(previous)));
  await db.batch(statements);
  return authCookie(request,token,authSessionSeconds);
}

function authInviteText(code) {
  if (typeof code !== 'string' || code.length>32) return null;
  const cleaned = code.replace(/[\s-]/g,'').toUpperCase();
  return /^[0-9A-F]{12}$/.test(cleaned) ? cleaned : null;
}

const authInviteHash = (env,code) => authHash(env.APP_SECRET+'/invite/'+code);

export async function createInvite(env,ttlMinutes=60) {
  if (!authReady(env)) throw new Error('Auth database unavailable');
  if (!Number.isInteger(ttlMinutes) || ttlMinutes<5 || ttlMinutes>10080) throw new Error('Invite lifetime must be 5–10080 minutes');
  const expiresAt = Date.now()+ttlMinutes*60000;
  const code = authRandom(6).toUpperCase();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM auth_invites WHERE expires_at<=? OR consumed_at IS NOT NULL').bind(Date.now()),
    env.DB.prepare('INSERT INTO auth_invites(code_hash,expires_at) VALUES(?,?)')
      .bind(await authInviteHash(env,code),expiresAt)
  ]);
  return {code,expiresAt};
}

export async function createGoogleAccount(env,googleSub,preferredUsername) {
  if (typeof googleSub!=='string' || !googleSub || googleSub.length>255) throw new Error('Invalid Google subject');
  const db = env.DB;
  const existing = await db.prepare('SELECT id,username,google_sub FROM accounts WHERE google_sub=?').bind(googleSub).first();
  if (existing) return existing;
  // Only a pseudonym is assigned. Google names and addresses are not stored.
  const preferred = authUsername(preferredUsername);
  for (let attempt=0; attempt<4; attempt++) {
    const name = (attempt === 0 && preferred) || authUsername('oris-'+authRandom(6));
    const id = crypto.randomUUID();
    await db.prepare(`INSERT OR IGNORE INTO accounts(id,username,username_key,google_sub,created_at)
      VALUES(?,?,?,?,?)`).bind(id,name.username,name.key,googleSub,Date.now()).run();
    const account = await db.prepare('SELECT id,username,google_sub FROM accounts WHERE google_sub=?').bind(googleSub).first();
    if (account) return account;
  }
  throw new Error('Unable to create Google account');
}

// All buckets are keyed by digests; no IP addresses or unsuccessful login names are stored.
async function authAllow(env,request,scope,username) {
  const now = Date.now();
  const duration = 5*60*1000;
  const bucket = Math.floor(now/duration);
  const expiresAt = (bucket+1)*duration;
  const client = request.headers.get('CF-Connecting-IP') || 'local';
  const groups = [
    {name:'global',limit:180},
    {name:'client/'+client,limit:50},
    {name:scope+'/'+username,limit:10}
  ];
  const db = env.DB;
  const statements = [db.prepare('DELETE FROM auth_limits WHERE expires_at<=?').bind(now)];
  for (const group of groups) {
    const key = await authHash(env.APP_SECRET+'/limit/'+bucket+'/'+group.name);
    statements.push(db.prepare(`INSERT INTO auth_limits(key,expires_at,attempts) VALUES(?,?,1)
      ON CONFLICT(key) DO UPDATE SET attempts=attempts+1 RETURNING attempts`).bind(key,expiresAt));
  }
  const [, ...counts] = await db.batch(statements);
  return counts.every((result,index)=>Number(result.results[0]?.attempts)<=groups[index].limit);
}

async function authRegister(env,request,data,withCode) {
  const name = authUsername(data.username);
  if (!name) return authError('invalid_username');
  if (!authValidPassword(data.password)) return authError('invalid_password');
  if (!await authAllow(env,request,'register',name.key)) return authError('rate_limit',429);
  let codeHash;
  if (withCode) {
    const code = authInviteText(data.code);
    if (!code) return authError('invalid_code');
    codeHash = await authInviteHash(env,code);
    const invite = await env.DB.prepare('SELECT code_hash FROM auth_invites WHERE code_hash=? AND consumed_at IS NULL AND expires_at>?')
      .bind(codeHash,Date.now()).first();
    if (!invite) return authError('invalid_code');
  }
  const db = env.DB;
  if (await db.prepare('SELECT id FROM accounts WHERE username_key=?').bind(name.key).first()) return authError('username_taken',409);
  const id = crypto.randomUUID();
  const salt = authRandom(16);
  const hash = await authPassword(env,data.password,salt);
  const now = Date.now();
  if (withCode) {
    const [insert] = await db.batch([
      db.prepare(`INSERT OR IGNORE INTO accounts(id,username,username_key,password_hash,password_salt,created_at)
        SELECT ?,?,?,?,?,? FROM auth_invites WHERE code_hash=? AND consumed_at IS NULL AND expires_at>?`)
        .bind(id,name.username,name.key,hash,salt,now,codeHash,now),
      db.prepare('UPDATE auth_invites SET consumed_at=? WHERE code_hash=? AND consumed_at IS NULL AND EXISTS (SELECT 1 FROM accounts WHERE id=?)')
        .bind(now,codeHash,id)
    ]);
    if (!insert.meta.changes) {
      if (await db.prepare('SELECT id FROM accounts WHERE username_key=?').bind(name.key).first()) return authError('username_taken',409);
      return authError('invalid_code');
    }
  } else {
    const inserted = await db.prepare(`INSERT OR IGNORE INTO accounts(id,username,username_key,password_hash,password_salt,created_at)
      VALUES(?,?,?,?,?,?)`).bind(id,name.username,name.key,hash,salt,now).run();
    if (!inserted.meta.changes) return authError('username_taken',409);
  }
  const cookie = await createSession(env,request,id);
  return authJson({ok:true,user:publicAccount({id,username:name.username})},201,cookie);
}

async function authLogin(env,request,data) {
  const name = authUsername(data.username);
  if (!name || !authValidPassword(data.password)) return authError('invalid_credentials',401);
  if (!await authAllow(env,request,'login',name.key)) return authError('rate_limit',429);
  const account = await env.DB.prepare('SELECT id,username,google_sub,password_hash,password_salt FROM accounts WHERE username_key=?')
    .bind(name.key).first();
  const legacy = /^[0-9a-f]{64}$/.test(account?.password_hash || '');
  const hash = await authPassword(env,data.password,account?.password_salt || authDummySalt,legacy);
  const valid = authCompare(hash,account?.password_hash || authDummyHash);
  if (!valid || !account?.password_hash) return authError('invalid_credentials',401);
  // Upgrade a legacy local test account without requiring a password reset.
  if (legacy) {
    const upgraded = await authPassword(env,data.password,account.password_salt);
    await env.DB.prepare('UPDATE accounts SET password_hash=? WHERE id=? AND password_hash=?')
      .bind(upgraded,account.id,account.password_hash).run();
  }
  const cookie = await createSession(env,request,account.id);
  return authJson({ok:true,user:publicAccount(account)},200,cookie);
}

async function authLogout(env,request) {
  const token = authSessionToken(request);
  if (token) await env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash=?').bind(await authHash(token)).run();
  return authJson({ok:true,user:null},200,authCookie(request,'',0));
}

async function authData(request) {
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json')) return null;
  if (Number(request.headers.get('Content-Length')) > 4096 || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size>4096) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value,{stream:true});
  }
  text += decoder.decode();
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed==='object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export async function handleAuth(request,env) {
  if (!authReady(env)) return authError('server',503);
  try {
    const url = new URL(request.url);
    const route = url.pathname;
    const method = request.method;
    if (route==='/api/auth/me' && method==='GET') {
      return authJson({user:publicAccount(await getAccount(request,env)),googleEnabled:authGoogleConfigured(env,request)});
    }
    if (method!=='POST') return authError('not_found',404);
    const origin = request.headers.get('Origin');
    const fetchSite = request.headers.get('Sec-Fetch-Site');
    if ((origin && origin!==url.origin) || ['cross-site','same-site'].includes(fetchSite)) return authError('forbidden',403);
    const data = await authData(request);
    if (!data) return authError('invalid');
    if (route==='/api/auth/register') return await authRegister(env,request,data,false);
    if (route==='/api/auth/register-code') return await authRegister(env,request,data,true);
    if (route==='/api/auth/login') return await authLogin(env,request,data);
    if (route==='/api/auth/logout') return await authLogout(env,request);
    return authError('not_found',404);
  } catch {
    return authError('server',500);
  }
}
