// One-off, after changing TOKEN_ENCRYPTION_KEY: rewrites every stored calendar token with the current key so TOKEN_ENCRYPTION_KEY_PREVIOUS can be removed.
//   npm run tokens:reencrypt --workspace @aven/api            dry run: reports counts, changes nothing (the default)
//   npm run tokens:reencrypt --workspace @aven/api -- --apply  does it
// Needs DATABASE_URL, TOKEN_ENCRYPTION_KEY (new) and TOKEN_ENCRYPTION_KEY_PREVIOUS (old) in the environment. Prints counts only: never a token, a key or an account name.
// Each row is rewritten only if it has not changed since it was read, so it is safe to run while the API is running and safe to run twice.
import { createRequire } from 'node:module';
import { readApiEnvironment } from '../dist/config/api-environment.js';
import { planRotation } from '../dist/calendar-sync/token-rotation.js';

const apply = process.argv.includes('--apply');
const only = process.argv.find((a) => a.startsWith('--workspace='))?.slice(12); // optional: limit to one workspace id (used by the tests)
const environment = readApiEnvironment();
const { tokenKey, previousTokenKey } = environment.calendar;
if (!tokenKey) { console.error('TOKEN_ENCRYPTION_KEY is not set.'); process.exit(2); }
if (!previousTokenKey) console.error('Note: TOKEN_ENCRYPTION_KEY_PREVIOUS is not set, so only tokens already written with the current key can be read.');

const { Client } = createRequire(import.meta.url)('pg');
const client = new Client({ connectionString: environment.databaseUrl.split('?')[0] });
await client.connect();
const counts = { total: 0, alreadyCurrent: 0, rewritten: 0, unreadable: 0, changedMeanwhile: 0 };
try {
  const { rows } = await client.query(`SELECT id, "accessTokenEnc", "refreshTokenEnc" FROM calendar_connections ${only ? 'WHERE "workspaceId" = $1' : ''} ORDER BY id`, only ? [only] : []);
  for (const row of rows) {
    counts.total += 1;
    const plan = planRotation(tokenKey, previousTokenKey, row);
    if (plan.status === 'current') counts.alreadyCurrent += 1;
    else if (plan.status === 'unreadable') counts.unreadable += 1;
    else if (!apply) counts.rewritten += 1;
    else {
      const done = await client.query('UPDATE calendar_connections SET "accessTokenEnc" = $1, "refreshTokenEnc" = $2, "updatedAt" = now() WHERE id = $3 AND "accessTokenEnc" = $4 AND "refreshTokenEnc" = $5',
        [plan.accessTokenEnc, plan.refreshTokenEnc, row.id, row.accessTokenEnc, row.refreshTokenEnc]);
      if (done.rowCount === 1) counts.rewritten += 1; else counts.changedMeanwhile += 1;
    }
  }
} finally { await client.end(); }
console.log(`${apply ? 'APPLIED' : 'DRY RUN (nothing changed; add --apply to rewrite)'}: ${counts.total} connections; ${counts.alreadyCurrent} already use the current key; ${counts.rewritten} ${apply ? 'rewritten' : 'would be rewritten'}; ${counts.unreadable} cannot be read with either key (those people must reconnect); ${counts.changedMeanwhile} changed while running (run again).`);
process.exit(counts.unreadable || counts.changedMeanwhile ? 1 : 0);
