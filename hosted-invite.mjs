// Coordinator-only CLI. Run locally with server environment variables, never
// expose DATABASE_URL or APP_SECRET to browsers, public Git or students.
import { createInvite } from './auth.mjs';
import { hostedDatabase } from './hosted-db.mjs';

if (!process.env.DATABASE_URL || !process.env.APP_SECRET) {
  console.error('Set DATABASE_URL and APP_SECRET securely for the Oris project.');
  process.exit(1);
}
try {
  const ttl = Number(process.argv[2] || 60);
  const invite = await createInvite({DB:hostedDatabase(process.env.DATABASE_URL),APP_SECRET:process.env.APP_SECRET},ttl);
  console.log(`One-time code: ${invite.code}\nExpires: ${new Date(invite.expiresAt).toISOString()}`);
  process.exit(0);
} catch {
  console.error('Could not create invite. Check server configuration or TTL.');
  process.exit(1);
}
