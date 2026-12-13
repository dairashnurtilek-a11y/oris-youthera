import {createGoogleAccount, getAccount, createSession, authGoogleConfigured} from './auth.mjs';

const googleAuthorizeURL = 'https://accounts.google.com/o/oauth2/v2/auth';
const googleTokenURL = 'https://oauth2.googleapis.com/token';
const googleKeysURL = 'https://www.googleapis.com/oauth2/v3/certs';
const googleStateCookie = 'oris_google_state';
const googleAttemptLifetime = 10 * 60 * 1000;
const googleEncoder = new TextEncoder();
const googleDecoder = new TextDecoder('utf-8', {fatal:true});

function googleBase64URL(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
}

function googleDecodeBase64URL(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Malformed token');
  const base64 = value.replace(/-/g,'+').replace(/_/g,'/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
}

function googleRandom() {
  return googleBase64URL(crypto.getRandomValues(new Uint8Array(32)));
}

async function googleHash(value) {
  return googleBase64URL(await crypto.subtle.digest('SHA-256', googleEncoder.encode(value)));
}

function googleReadCookie(request, name) {
  const cookies = (request.headers.get('Cookie') || '').split(';');
  for (const entry of cookies) {
    const separator = entry.indexOf('=');
    if (separator !== -1 && entry.slice(0, separator).trim() === name) {
      return entry.slice(separator + 1).trim();
    }
  }
  return null;
}

function googleCookie(request, state, age = Math.floor(googleAttemptLifetime / 1000)) {
  return googleStateCookie + '=' + state + '; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=' + age
    + (new URL(request.url).protocol === 'https:' ? '; Secure' : '');
}

// Redirect URIs must be same-origin with the actual callback. HTTPS is required
// except for the browser's loopback address used during local development.
export function googleConfigured(env, request = null) {
  return authGoogleConfigured(env,request);
}

function googleRedirect(location, cookie = null) {
  const headers = new Headers({'Location':location,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  if (cookie) headers.append('Set-Cookie',cookie);
  return new Response(null,{status:303,headers});
}

function googleResult(request, result, existingCookie = undefined) {
  return googleRedirect('/#account?google=' + result,
    existingCookie === undefined ? googleCookie(request,'',0) : existingCookie);
}

function googleStatus(available, status = 200) {
  return new Response(JSON.stringify({googleEnabled:available}),{
    status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}
  });
}

export async function verifyGoogleIdToken(token, expected, signingKeys, now = Math.floor(Date.now()/1000)) {
  if (typeof token !== 'string' || token.length > 12000) throw new Error('Invalid ID token');
  const segments = token.split('.');
  if (segments.length !== 3) throw new Error('Invalid ID token');
  const header = JSON.parse(googleDecoder.decode(googleDecodeBase64URL(segments[0])));
  const claims = JSON.parse(googleDecoder.decode(googleDecodeBase64URL(segments[1])));
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' ||
      !Array.isArray(signingKeys)) throw new Error('Unsupported signing key');
  const jwk = signingKeys.find(key => key.kid === header.kid && key.kty === 'RSA' &&
    (!key.alg || key.alg === 'RS256') && (!key.use || key.use === 'sig'));
  if (!jwk) throw new Error('Unknown signing key');
  const key = await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
  const signedContent = googleEncoder.encode(segments[0]+'.'+segments[1]);
  const signatureOK = await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,googleDecodeBase64URL(segments[2]),signedContent);
  if (!signatureOK) throw new Error('Invalid signature');
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!['https://accounts.google.com','accounts.google.com'].includes(claims.iss) ||
      !audiences.includes(expected.clientId) ||
      (audiences.length > 1 && claims.azp !== expected.clientId) ||
      (claims.azp != null && claims.azp !== expected.clientId) ||
      !Number.isInteger(claims.exp) || claims.exp <= now ||
      !Number.isInteger(claims.iat) || claims.iat > now + 60 || claims.iat >= claims.exp ||
      typeof claims.nonce !== 'string' || claims.nonce !== expected.nonce ||
      typeof claims.sub !== 'string' || claims.sub.length < 1 || claims.sub.length > 255) {
    throw new Error('Invalid token claims');
  }
  // The Google subject is the only identity claim kept by the application.
  return claims.sub;
}

async function googleStart(request, env, url) {
  if (!googleConfigured(env,request)) return googleResult(request,'unavailable',null);
  const account = await getAccount(request,env);
  const link = url.searchParams.get('link') === '1';
  if (link && (!account || ['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site')))) {
    return googleResult(request,'failed',null);
  }
  if (!link && account) return googleResult(request,'conflict',null);
  const state = googleRandom();
  const verifier = googleRandom();
  const nonce = googleRandom();
  const expiresAt = Date.now()+googleAttemptLifetime;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM oauth_attempts WHERE expires_at<=?').bind(Date.now()),
    env.DB.prepare('INSERT INTO oauth_attempts(state_hash,mode,account_id,verifier,nonce,expires_at) VALUES (?,?,?,?,?,?)')
      .bind(await googleHash(state),link?'link':'signin',link?account.id:null,verifier,nonce,expiresAt)
  ]);
  const authorization = new URL(googleAuthorizeURL);
  authorization.search = new URLSearchParams({
    client_id:env.GOOGLE_CLIENT_ID,redirect_uri:env.GOOGLE_REDIRECT_URI,response_type:'code',
    scope:'openid',state,nonce,code_challenge:await googleHash(verifier),code_challenge_method:'S256',
    prompt:'select_account'
  }).toString();
  return googleRedirect(authorization.toString(),googleCookie(request,state));
}

async function googleExchangeCode(env, code, attempt) {
  const response = await fetch(googleTokenURL,{
    method:'POST',redirect:'error',headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},
    body:new URLSearchParams({
      code,client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,
      redirect_uri:env.GOOGLE_REDIRECT_URI,grant_type:'authorization_code',code_verifier:attempt.verifier
    })
  });
  if (!response.ok) throw new Error('Token exchange failed');
  const payload = await response.json();
  const keysResponse = await fetch(googleKeysURL,{redirect:'error',headers:{'Accept':'application/json'}});
  if (!keysResponse.ok) throw new Error('Signing keys unavailable');
  const keys = await keysResponse.json();
  return verifyGoogleIdToken(payload.id_token,{clientId:env.GOOGLE_CLIENT_ID,nonce:attempt.nonce},keys.keys);
}

async function googleCallback(request, env, url) {
  if (!googleConfigured(env,request)) return googleResult(request,'unavailable');
  const state = url.searchParams.get('state');
  if (!state || !/^[A-Za-z0-9_-]{43}$/.test(state) ||
      state !== googleReadCookie(request,googleStateCookie)) return googleResult(request,'expired',null);

  // Select then consume by hash. Only the request that deletes the attempt can
  // continue, even when two callbacks arrive concurrently.
  const stateHash = await googleHash(state);
  const attempt = await env.DB.prepare('SELECT * FROM oauth_attempts WHERE state_hash=?').bind(stateHash).first();
  if (!attempt) return googleResult(request,'expired');
  const consumed = await env.DB.prepare('DELETE FROM oauth_attempts WHERE state_hash=? AND expires_at>?')
    .bind(stateHash,Date.now()).run();
  if (!consumed.meta.changes) return googleResult(request,'expired');

  const account = await getAccount(request,env);
  if ((attempt.mode === 'link' && (!account || account.id !== attempt.account_id)) ||
      (attempt.mode === 'signin' && account) ||
      !['link','signin'].includes(attempt.mode)) return googleResult(request,'conflict');
  const code = url.searchParams.get('code');
  if (url.searchParams.has('error') || !code || code.length > 2048) return googleResult(request,'failed');
  const subject = await googleExchangeCode(env,code,attempt);
  if (attempt.mode === 'link') {
    // A Google identity cannot replace an existing linked identity or be
    // associated with two separate local accounts.
    const linked = await env.DB.prepare(`UPDATE accounts SET google_sub=?
      WHERE id=? AND (google_sub IS NULL OR google_sub=?)
      AND NOT EXISTS(SELECT 1 FROM accounts WHERE google_sub=? AND id<>?)`)
      .bind(subject,account.id,subject,subject,account.id).run();
    return googleResult(request,linked.meta.changes?'linked':'conflict');
  }
  const signedIn = await createGoogleAccount(env,subject);
  const session = await createSession(env,request,signedIn.id);
  // The state attempt has already been consumed. Allow its short-lived cookie to
  // expire so the response needs just one Set-Cookie header for the new session.
  return googleResult(request,'signed_in',session);
}

export async function handleGoogleAuth(request,env) {
  const url = new URL(request.url);
  if (request.method !== 'GET') return googleStatus(false,405);
  if (url.pathname === '/api/auth/google/status') return googleStatus(googleConfigured(env,request));
  try {
    if (url.pathname === '/api/auth/google/start') return await googleStart(request,env,url);
    if (url.pathname === '/api/auth/google/callback') return await googleCallback(request,env,url);
    return googleStatus(false,404);
  } catch {
    // Provider errors may contain credentials or account details, so do not
    // expose those responses, authorization codes, or tokens in errors/logs.
    return googleResult(request,'failed');
  }
}
