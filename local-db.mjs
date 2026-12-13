import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {schema} from './catalog.mjs';
import {authSchema} from './auth-schema.mjs';

// Small D1-compatible adapter shared by the local server and integration tests.
export function connect(filename) {
  const sqlite = new DatabaseSync(filename);
  sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;');
  for (const sql of [...schema,...authSchema]) sqlite.exec(sql);
  function prepared(sql, args=[]) {
    const stmt = sqlite.prepare(sql);
    const execute = () => stmt.columns().length
      ? {results:stmt.all(...args),meta:{changes:0}}
      : {results:[],meta:{changes:stmt.run(...args).changes}};
    return {bind:(...values)=>prepared(sql,values),first:()=>stmt.get(...args),all:execute,run:execute};
  }
  return {
    prepare:prepared,
    batch(stmts) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const results = stmts.map(stmt=>stmt.run());
        sqlite.exec('COMMIT');
        return Promise.resolve(results);
      } catch (e) { sqlite.exec('ROLLBACK'); throw e; }
    },
    close:()=>sqlite.close()
  };
}

export const root = path.dirname(fileURLToPath(import.meta.url));
export function environment() {
  const dir = process.env.DATA_DIR || path.join(root,'.local');
  mkdirSync(dir,{recursive:true});
  let secret = process.env.APP_SECRET;
  if (!secret) {
    const filename = path.join(dir,'app-secret');
    try { writeFileSync(filename,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600}); }
    catch(e) { if (e.code !== 'EEXIST') throw e; }
    secret = readFileSync(filename,'utf8').trim();
  }
  if (secret.length < 32) throw new Error('APP_SECRET must contain at least 32 characters');
  return {DB:connect(path.join(dir,'youthera.sqlite')),APP_SECRET:secret,
    GOOGLE_CLIENT_ID:process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET:process.env.GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI:process.env.GOOGLE_REDIRECT_URI};
}
