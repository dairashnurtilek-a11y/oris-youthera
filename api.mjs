import { demoSlots, slotStatement } from './catalog.mjs';
import { getAccount, handleAuth } from './auth.mjs';
import { handleGoogleAuth } from './google-auth.mjs';
const seeded = new WeakMap();
async function ensureSeed(db) {
  if (!seeded.has(db)) seeded.set(db, db.batch(demoSlots.map(slot => slotStatement(db,slot))).catch(e => { seeded.delete(db); throw e; }));
  await seeded.get(db);
}
const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const digest = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
async function sign(secret, value) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
}
export async function orgToken(secret, id) { return id + '.' + await sign(secret, 'org/'+id); }
const safeEqual = (a,b) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i=0; i<a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};
const json = (body,status=200) => new Response(JSON.stringify(body), {status, headers:{
  'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer'
}});
const error = (name,status) => json({error:name},status);
const slotsQuery = `SELECT s.*, s.capacity-(SELECT COUNT(*) FROM bookings b WHERE b.slot_id=s.id AND b.status!='cancelled') AS available FROM slots s`;
const slotModel = row => ({
  ...JSON.parse(row.details), id:row.id, startsAt:row.starts, capacity:row.capacity, available:row.available,
  minGrade:row.min_grade,maxGrade:row.max_grade, verified:row.verified===1
});
const validText = (s,min,max) => typeof s==='string' && s.trim().length>=min && s.trim().length<=max && !/[\u0000-\u001f\u007f]/u.test(s.trim());
const isOpen = (slot,now) => slot.demo || slot.startsAt > now;
const choices = new Set(['yes','partly','no']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const bearer = req => (req.headers.get('Authorization') || '').replace(/^Bearer /i, '');
async function organization(request, env) {
  const token = bearer(request);
  const id = token.split('.')[0];
  if (token.startsWith('demo.')) {
    const bookingId = token.split('.')[1];
    if (!UUID.test(bookingId) || !safeEqual(token,await demoToken(env.APP_SECRET,bookingId))) return null;
    const row = await env.DB.prepare("SELECT s.org_id FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE b.id=? AND json_extract(s.details,'$.demo')=1").bind(bookingId).first();
    return row ? {orgId:row.org_id,bookingId} : null;
  }
  if (!/^[a-z0-9-]{1,60}$/.test(id)) return null;
  return safeEqual(token, await orgToken(env.APP_SECRET,id)) ? {orgId:id,bookingId:null} : null;
}
const demoToken = async (secret,id) => 'demo.'+id+'.'+await sign(secret,'demo/'+id);
async function student(request, db) {
  const token = bearer(request);
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  return db.prepare('SELECT id,slot_id,status,feedback_done FROM bookings WHERE token_hash=?')
    .bind(await digest(token)).first();
}

async function accountBooking(request, env, id) {
  if (!UUID.test(id || '')) return null;
  const account = await getAccount(request,env);
  if (!account) return null;
  return env.DB.prepare(`SELECT b.id,b.slot_id,b.status,b.feedback_done FROM bookings b
    JOIN account_bookings ab ON ab.booking_id=b.id WHERE b.id=? AND ab.account_id=?`)
    .bind(id,account.id).first();
}

async function bookingView(booking, env, {accountOwned=false}={}) {
  const row = await env.DB.prepare(slotsQuery+' WHERE s.id=?').bind(booking.slot_id).first();
  const slot = slotModel(row);
  return json({slot,status:booking.status,feedbackDone:!!booking.feedback_done,accountOwned,
    ...(slot.demo ? {demoOrgToken:await demoToken(env.APP_SECRET,booking.id)} : {})});
}

async function book(data, env, account) {
  const db=env.DB, secret=env.APP_SECRET;
  if (!UUID.test(data.requestId) || !validText(data.nickname,1,40) || !validText(data.contact,1,90) ||
      !Number.isInteger(data.grade) || ![9,10,11].includes(data.grade) || !validText(data.slotId,1,60)) return error('invalid',400);
  const row = await db.prepare(slotsQuery+' WHERE s.id=? AND s.verified=1').bind(data.slotId).first();
  if (!row) return error('not_found',404);
  const slot = slotModel(row);
  if (data.grade < slot.minGrade || data.grade > slot.maxGrade) return error('invalid',400);
  const token = await sign(secret,'booking/'+data.requestId);
  const requestHash = await digest(data.requestId);
  const now = new Date().toISOString();
  // The availability predicate and insertion are one SQLite write statement.
  const bookingId=crypto.randomUUID();
  const insert = db.prepare(`INSERT OR IGNORE INTO bookings(id,request_hash,token_hash,slot_id,nickname,grade,contact,status)
    SELECT ?,?,?,s.id,?,?,?,'pending' FROM slots s WHERE s.id=? AND s.verified=1 AND ? BETWEEN s.min_grade AND s.max_grade
    AND (json_extract(s.details,'$.demo')=1 OR s.starts>?) AND s.capacity>(SELECT COUNT(*) FROM bookings WHERE slot_id=s.id AND status!='cancelled')
    AND (? IS NULL OR NOT EXISTS (SELECT 1 FROM bookings b JOIN account_bookings ab ON b.id=ab.booking_id
      WHERE b.slot_id=s.id AND ab.account_id=? AND b.status!='cancelled'))`)
    .bind(bookingId,requestHash,await digest(token),data.nickname.trim(),data.grade,data.contact.trim(),slot.id,data.grade,now,account?.id??null,account?.id??null);
  const attach = account ? [db.prepare(`INSERT INTO account_bookings(account_id,booking_id)
    SELECT ?,id FROM bookings WHERE id=?`).bind(account.id,bookingId)] : [];
  const select = db.prepare(`SELECT b.id,b.slot_id,b.status,b.grade,ab.account_id FROM bookings b
    LEFT JOIN account_bookings ab ON b.id=ab.booking_id WHERE b.request_hash=?`).bind(requestHash);
  const results = await db.batch([insert,...attach,select]);
  const result = results.at(-1);
  const booking = result.results[0];
  if (!booking) {
    if (account && await db.prepare(`SELECT 1 FROM account_bookings ab JOIN bookings b ON b.id=ab.booking_id
      WHERE ab.account_id=? AND b.slot_id=? AND b.status!='cancelled'`).bind(account.id,slot.id).first()) return error('alreadyBooked',409);
    return isOpen(slot,now) ? error('full',409) : error('closed',409);
  }
  if (booking.slot_id !== slot.id || booking.grade !== data.grade ||
      (booking.account_id??null)!==(account?.id??null)) return error('conflict',409);
  return json({...(account ? {bookingId:booking.id,accountOwned:true} : {token}),
    status:booking.status,...(slot.demo ? {demoOrgToken:await demoToken(secret,booking.id)} : {})},201);
}

async function handle(request,env) {
  const db = env.DB, path = new URL(request.url).pathname, method=request.method;
  if (!db || typeof env.APP_SECRET!=='string' || env.APP_SECRET.length < 32) return error('server',503);
  if (path.startsWith('/api/auth/google/')) return handleGoogleAuth(request,env);
  if (path.startsWith('/api/auth/')) return handleAuth(request,env);
  await ensureSeed(db);
  let data = {};
  if (method==='POST') {
    if (request.headers.get('Origin') && request.headers.get('Origin') !== new URL(request.url).origin) return error('forbidden',403);
    if (!request.headers.get('Content-Type')?.startsWith('application/json')) return error('invalid',415);
    if (Number(request.headers.get('Content-Length')) > 8192) return error('invalid',413);
    const raw = await request.text();
    if (raw.length > 8192) return error('invalid',413);
    try { data = JSON.parse(raw); } catch { return error('invalid',400); }
    if (!data || typeof data!=='object' || Array.isArray(data)) return error('invalid',400);
  }
  if (path==='/api/slots' && method==='GET') {
    const rows = await db.prepare(slotsQuery+" WHERE s.verified=1 AND (s.starts>? OR json_extract(s.details,'$.demo')=1) ORDER BY s.starts").bind(new Date().toISOString()).all();
    return json({slots:rows.results.map(slotModel)});
  }
  if (path==='/api/bookings' && method==='POST') return book(data,env,await getAccount(request,env));
  if (path==='/api/account/bookings' && method==='GET') {
    const account=await getAccount(request,env);
    if (!account) return error('forbidden',403);
    const rows=await db.prepare(`SELECT b.id,b.status,s.starts,s.details FROM account_bookings ab
      JOIN bookings b ON ab.booking_id=b.id JOIN slots s ON s.id=b.slot_id
      WHERE ab.account_id=? ORDER BY b.created DESC,b.id DESC`).bind(account.id).all();
    return json({bookings:rows.results.map(row=>({id:row.id,status:row.status,
      startsAt:row.starts,profession:JSON.parse(row.details).profession}))});
  }
  if (path==='/api/account/booking' && method==='GET') {
    const booking=await accountBooking(request,env,new URL(request.url).searchParams.get('id'));
    if (!booking) return error('forbidden',403);
    return bookingView(booking,env,{accountOwned:true});
  }
  if (path==='/api/booking' && method==='GET') {
    const booking = await student(request,db);
    if (!booking) return error('forbidden',403);
    return bookingView(booking,env);
  }
  if ((path==='/api/org/list' || path==='/api/org/action') && method==='POST') {
    const scope = await organization(request,env);
    if (!scope) return error('forbidden',403);
    const {orgId,bookingId} = scope;
    if (path.endsWith('/list')) {
      const slots = await db.prepare(slotsQuery+' WHERE s.org_id=?').bind(orgId).all();
      const byId = new Map(slots.results.map(row => [row.id,slotModel(row)]));
      const records = await db.prepare('SELECT b.id,b.nickname,b.grade,b.contact,b.slot_id,b.status FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE s.org_id=? AND (? IS NULL OR b.id=?) ORDER BY b.created DESC,b.rowid DESC').bind(orgId,bookingId,bookingId).all();
      const summary = {pending:0,confirmed:0,visited:0,cancelled:0};
      const bookings = records.results.map(({slot_id,...b}) => { summary[b.status]++; return {...b,slot:byId.get(slot_id)}; });
      return json({bookings,summary});
    }
    const transitions = {confirm:['pending','confirmed'],visit:['confirmed','visited'],cancel:['pending','cancelled']};
    if (!Object.hasOwn(transitions,data.action) || !validText(data.id,1,60)) return error('invalid',400);
    if (bookingId && bookingId !== data.id) return error('forbidden',403);
    const [before,after] = transitions[data.action];
    const when = new Date().toISOString();
    const result = await db.prepare(`UPDATE bookings SET status=?,contact=CASE WHEN ? IN ('visited','cancelled') THEN '' ELSE contact END,
      nickname=CASE WHEN ? IN ('visited','cancelled') THEN '' ELSE nickname END
      WHERE id=? AND (status=? OR (?='cancel' AND status='confirmed'))
      AND slot_id IN (SELECT id FROM slots WHERE org_id=? AND (?!='visit' OR starts<=? OR json_extract(details,'$.demo')=1))`)
      .bind(after,after,after,data.id,before,data.action,orgId,data.action,when).run();
    if (!result.meta.changes) return error('conflict',409);
    return json({status:after});
  }
  if (path==='/api/feedback' && method==='POST') {
    const booking = data.bookingId ? await accountBooking(request,env,data.bookingId) : await student(request,db);
    if (!booking) return error('forbidden',403);
    if (![data.learned,data.clear,data.next].every(c => choices.has(c))) return error('invalid',400);
    // Anonymous answers retain no booking key, contact or time. One transactional flag blocks replays.
    const [insert] = await db.batch([
      db.prepare(`INSERT INTO feedback(learned,clear,next,demo) SELECT ?,?,?,json_extract(s.details,'$.demo')
        FROM bookings b JOIN slots s ON s.id=b.slot_id WHERE b.id=? AND b.status='visited' AND b.feedback_done=0`)
        .bind(data.learned,data.clear,data.next,booking.id),
      db.prepare("UPDATE bookings SET feedback_done=1 WHERE id=? AND status='visited' AND feedback_done=0").bind(booking.id)
    ]);
    return insert.meta.changes ? json({ok:true}) : error('conflict',409);
  }
  if (path==='/api/report' && method==='POST') {
    if (typeof data.text==='string') data.text=data.text.replace(/[\r\n\t]+/g,' ');
    if (!validText(data.text,2,800) || (data.slotId!=null && !validText(data.slotId,1,60))) return error('invalid',400);
    if (data.slotId && !await db.prepare('SELECT id FROM slots WHERE id=?').bind(data.slotId).first()) return error('not_found',404);
    await db.prepare('INSERT INTO reports(id,slot_id,message) VALUES(?,?,?)').bind(crypto.randomUUID(),data.slotId||null,data.text.trim()).run();
    return json({ok:true},201);
  }
  return error('not_found',404);
}

export async function handleApi(request,env) {
  try { return await handle(request,env); }
  catch { return error('server',500); }
}
