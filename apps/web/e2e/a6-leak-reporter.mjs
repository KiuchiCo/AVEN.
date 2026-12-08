// QA instrument: after every test, print the projects and databases in the throwaway DB whenever they change.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(fileURLToPath(new URL('../../api/package.json', import.meta.url)));
const { Client } = require('pg');
export default class Leak {
  prev = '';
  async onTestEnd(test, result) {
    if (!process.env.E2E_DATABASE_URL) return;
    const c = new Client({ connectionString: process.env.E2E_DATABASE_URL });
    try {
      await c.connect();
      const p = (await c.query(`select w.id::text wid, p.name from projects p join workspaces w on w.id=p."workspaceId" order by p."createdAt"`)).rows;
      const d = (await c.query(`select d.name, d."workspaceId"::text wid from workspace_databases d order by d."createdAt"`)).rows;
      const sig = JSON.stringify([p.map((r) => r.name), d.map((r) => r.name)]);
      if (sig !== this.prev) {
        this.prev = sig;
        console.log(`LEAK[${test.location.file.split('/').pop()} :: ${test.title} (${result.status})] projects=${p.length} [${p.map((r) => r.name).join(' | ')}] databases=${d.length} [${d.map((r) => r.name).join(' | ')}]`);
      }
    } catch (e) { console.log('LEAK reporter error', String(e).slice(0, 100)); } finally { await c.end().catch(() => {}); }
  }
}
