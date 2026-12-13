import {readFileSync} from 'node:fs';
import {environment} from './local-db.mjs';
import {demoSlots,slotStatement} from './catalog.mjs';
import {orgToken} from './api.mjs';
import {createInvite} from './auth.mjs';

const env = environment();
const db = env.DB;
try {
  await db.batch(demoSlots.map(s=>slotStatement(db,s)));
  const [command,arg] = process.argv.slice(2);
  switch(command) {
  case 'invite': {
    const invite = await createInvite(env,arg===undefined?60:Number(arg));
    console.log('Single-use registration code: '+invite.code);
    console.log('Expires: '+new Date(invite.expiresAt).toISOString());
    break;
  }
  case 'links': {
    const base = (arg || 'http://127.0.0.1:'+(process.env.PORT || 4173)).replace(/\/$/,'');
    for (const {org_id} of db.prepare('SELECT DISTINCT org_id FROM slots ORDER BY org_id').all().results) {
      console.log(org_id+'  '+base+'/#org='+await orgToken(env.APP_SECRET,org_id));
    }
    break;
  }
  case 'add-slot': {
    const slot = JSON.parse(readFileSync(arg,'utf8'));
    if (slot.demo !== false || !slot.verificationNote?.trim()) throw new Error('Document the coordinator verification in the private input file');
    const {meta} = await slotStatement(db,slot).run();
    if (!meta.changes) throw new Error('A slot with this id already exists');
    console.log('Slot added: '+slot.id);
    break;
  }
  case 'reports':
    console.table(db.prepare('SELECT id,slot_id,message,created FROM reports ORDER BY created DESC').all().results);
    break;
  case 'metrics':
    console.table(db.prepare(`SELECT CASE json_extract(s.details,'$.demo') WHEN 1 THEN 'demo' ELSE 'pilot' END AS dataset,
      COUNT(b.id) AS applications,COUNT(CASE WHEN b.status='cancelled' THEN 1 END) AS cancelled,
      COUNT(CASE WHEN b.status IN ('confirmed','visited') THEN 1 END) AS confirmed_or_visited,
      COUNT(CASE WHEN b.status='visited' THEN 1 END) AS visits,
      COUNT(CASE WHEN b.feedback_done=1 THEN 1 END) AS feedback
      FROM slots s LEFT JOIN bookings b ON b.slot_id=s.id GROUP BY dataset`).all().results);
    break;
  case 'purge':
    db.prepare("UPDATE bookings SET nickname='',contact='' WHERE slot_id IN (SELECT id FROM slots WHERE datetime(starts)<datetime('now','-14 days'))").run();
    db.prepare("DELETE FROM reports WHERE created<datetime('now','-30 days')").run();
    console.log('Expired contact details and reports cleared.');
    break;
  default: console.log('Commands: invite [minutes], links [base-url], add-slot <private.json>, reports, metrics, purge');
  }
} finally { db.close(); }
