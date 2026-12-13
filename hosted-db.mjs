// PostgreSQL adapter for the D1-style interface used by the MVP.
// All SQL originates in the server modules; values are bound separately.
import postgres from 'postgres';

const tables = 'slots|bookings|feedback|reports|accounts|auth_sessions|auth_invites|auth_limits|oauth_attempts|account_bookings';
export function postgresQuery(sql) {
  let index=0;
  const ignore=/^\s*INSERT OR IGNORE INTO\b/i.test(sql);
  const query=sql.replace(/INSERT OR IGNORE INTO/gi,'INSERT INTO')
    .replace(/json_extract\((\w+(?:\.\w+)?),\s*'\$\.demo'\)/gi,"CASE WHEN ($1::jsonb->>'demo')='true' THEN 1 ELSE 0 END")
    .replace(/COUNT\(\*\)/gi,'COUNT(*)::integer')
    .replace(/\bb\.rowid\b/g,'b.id')
    .replace(/attempts=attempts\+1/gi,'attempts=auth_limits.attempts+1')
    .replace(/\?\s+IS NULL/gi,'?::text IS NULL')
    .replace(new RegExp('\\b(FROM|JOIN|INTO|UPDATE)\\s+('+tables+')\\b','gi'),'$1 oris.$2')
    .replace(/\?/g,()=>'$'+(++index));
  return ignore ? query+' ON CONFLICT DO NOTHING' : query;
}

// One client per warm instance, transaction pooler, SSL required.
let client;
export function hostedDatabase(url) {
  if (!client) client=postgres(url,{max:1,prepare:false,ssl:'require',connect_timeout:12,idle_timeout:20});
  const db=client;
  function statement(query,values=[]) {
    const sql=postgresQuery(query);
    async function execute(connection=db) {
      const rows=await connection.unsafe(sql,values);
      return {results:Array.from(rows),meta:{changes:rows.count}};
    }
    return {bind:(...args)=>statement(query,args),first:async()=>(await execute()).results[0],
      all:()=>execute(),run:()=>execute(),execute};
  }
  async function batch(statements) {
    // The transaction-level lock serializes capacity checks and account/OTP
    // mutations across all functions for this small MVP.
    return db.begin(async tx=>{
      await tx`SELECT pg_advisory_xact_lock(273180427)`;
      const results=[];
      for (const stmt of statements) results.push(await stmt.execute(tx));
      return results;
    });
  }
  return {prepare:statement,batch};
}
