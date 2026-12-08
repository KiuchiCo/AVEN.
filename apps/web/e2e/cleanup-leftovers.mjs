// Lists (and only with --delete, removes) what a stopped browser run leaves behind:
//   - PostgreSQL databases named aven_e2e_<6 hex>, created more than an hour ago
//   - Clerk development users aven-e2e-<8 hex>+clerk_test@example.com, created more than an hour ago
// Nothing else is ever touched. Usage (from apps/web):  node e2e/cleanup-leftovers.mjs [--delete] [--min-age-minutes 60]
// Needs DATABASE_URL (or E2E_ADMIN_DATABASE_URL) and CLERK_SECRET_KEY in the environment or the root .env. A production Clerk key is refused.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const { Client } = createRequire(`${root}apps/api/package.json`)('pg');
const args = process.argv.slice(2);
const remove = args.includes('--delete');
const minAge = (Number(args[args.indexOf('--min-age-minutes') + 1]) || 60) * 60_000;
const env = Object.fromEntries(existsSync(`${root}.env`) ? readFileSync(`${root}.env`, 'utf8').split('\n').filter((line) => /^[A-Z_]+=/.test(line)).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).replace(/^["']|["']$/g, '')]) : []);
const pick = (name) => process.env[name] ?? env[name];
const DB_NAME = /^aven_e2e_[0-9a-f]{6}$/;
const EMAIL = /^aven-e2e-[0-9a-f]{8}\+clerk_test@example\.com$/;
let found = 0; let removed = 0; let failed = 0;

const adminUrl = process.env.E2E_ADMIN_DATABASE_URL ?? pick('DATABASE_URL');
if (!adminUrl) console.log('No DATABASE_URL: databases skipped.');
else {
  const client = new Client({ connectionString: adminUrl }); await client.connect();
  // The database directory's PG_VERSION file is written once at creation, so its time is when the database was made (needs a superuser).
  const rows = (await client.query(`SELECT datname, (pg_stat_file('base/' || oid || '/PG_VERSION')).modification AS created FROM pg_database WHERE datname LIKE 'aven\\_e2e\\_%'`)).rows;
  for (const row of rows) {
    if (!DB_NAME.test(row.datname)) continue;
    const age = Date.now() - new Date(row.created).getTime();
    if (age < minAge) { console.log(`database ${row.datname}: ${Math.round(age / 60_000)} min old, kept (a run may be using it)`); continue; }
    found += 1; console.log(`database ${row.datname}: ${Math.round(age / 3_600_000)} h old${remove ? ', dropping' : ''}`);
    if (remove) { try { await client.query(`DROP DATABASE "${row.datname}" WITH (FORCE)`); removed += 1; } catch (error) { failed += 1; console.log(`  could not drop: ${error.message}`); } }
  }
  await client.end();
}

const key = pick('CLERK_SECRET_KEY');
if (!key) console.log('No CLERK_SECRET_KEY: Clerk users skipped.');
else if (!key.startsWith('sk_test_')) console.log('Refusing to touch Clerk: the key is not a development (sk_test_) key.');
else {
  const headers = { Authorization: `Bearer ${key}` };
  const response = await fetch('https://api.clerk.com/v1/users?query=aven-e2e-&limit=100', { headers });
  if (!response.ok) { console.log(`Clerk listing failed (HTTP ${response.status}).`); failed += 1; }
  else for (const user of await response.json()) {
    const email = user.email_addresses?.map((address) => address.email_address).find((address) => EMAIL.test(address));
    if (!email) continue;
    const age = Date.now() - user.created_at;
    if (age < minAge) { console.log(`clerk user ${user.id}: ${Math.round(age / 60_000)} min old, kept`); continue; }
    found += 1; console.log(`clerk user ${user.id} (${email.replace(/^aven-e2e-.{8}/, 'aven-e2e-********')}): ${Math.round(age / 3_600_000)} h old${remove ? ', deleting' : ''}`);
    if (remove) { const gone = await fetch(`https://api.clerk.com/v1/users/${user.id}`, { method: 'DELETE', headers }); if (gone.ok) removed += 1; else { failed += 1; console.log(`  could not delete (HTTP ${gone.status})`); } }
  }
}
console.log(remove ? `Done: ${removed} removed, ${failed} failed, ${found} found.` : `Dry run: ${found} leftover(s) found. Run again with --delete to remove them.`);
process.exit(failed ? 1 : 0);
