// Checks a production environment file against the API's own validation (apps/api/dist/config/api-environment.js, so build the API first) and the web app's needs.
// Prints variable NAMES and plain advice only. A value is never printed, logged or returned.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Reads KEY=value lines (dotenv style). Quotes are stripped; `#` lines and blank lines are skipped. */
export function parseEnv(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, '');
    out[match[1]] = value;
  }
  return out;
}

/** Who has to supply a value, by variable prefix. First match wins. */
const OWNER_HINTS = [
  [/^(NEXT_PUBLIC_CLERK|CLERK_)/, 'Owner: production Clerk instance (dashboard.clerk.com): publishable key, secret key, issuer or JWT public key'],
  [/^STRIPE_/, 'Owner: Stripe account (live keys and price ids; this repository only ever uses test mode)'],
  [/^(EMAIL_|CONTACT_INBOX)/, 'Owner: a verified sending domain at the email provider'],
  [/^(GOOGLE_AI|ANTHROPIC|AI_)/, 'Owner: AI provider account and key'],
  [/^(S3_|STORAGE_)/, 'Owner: object storage account, or a persistent volume for STORAGE_DIR'],
  [/^(DATABASE_URL|POSTGRES_)/, 'Owner: the production PostgreSQL service and a strong password'],
  [/^(ERROR_TRACKING|METRICS_TOKEN)/, 'Owner: error-tracking project and a random metrics token'],
  [/^(API_PUBLIC_URL|WEB_ORIGIN|NEXT_PUBLIC_API_BASE_URL|NEXT_PUBLIC_SITE_URL)/, 'Owner: the production domain names'],
  [/^(TOKEN_ENCRYPTION_KEY|VAPID_|APNS_|MICROSOFT_|GOOGLE_CLIENT)/, 'Owner: generate a key (see .env.production.example) or the provider account that issues it'],
];
export const hintFor = (name) => OWNER_HINTS.find(([re]) => re.test(name))?.[1];

/** The variable names an API error message talks about (all-capital identifiers). */
const namesIn = (message) => [...new Set(message.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g) ?? [])];

const isLocal = (value) => { try { const h = new URL(value).hostname; return ['localhost', '127.0.0.1', '[::1]', '::1'].includes(h) || h.endsWith('.localhost'); } catch { return false; } };

/** Web app needs (apps/web reads these in the browser bundle, proxy.ts and the Clerk provider). */
export function checkWeb(env) {
  const problems = [];
  const need = (name, ok, why) => { if (!env[name]?.trim()) problems.push({ name, message: `${name} is missing`, hint: hintFor(name) }); else if (!ok(env[name].trim())) problems.push({ name, message: `${name} ${why}`, hint: hintFor(name) }); };
  need('NEXT_PUBLIC_API_BASE_URL', (v) => v.startsWith('https://') && !isLocal(v) && /\/api\/v1\/?$/.test(v), 'must be the public https address of the API including the /api/v1 path (for example https://api.example.com/api/v1)');
  need('NEXT_PUBLIC_SITE_URL', (v) => v.startsWith('https://') && !isLocal(v), 'must be the public https address of the web app');
  need('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', (v) => /^pk_(live|test)_/.test(v), 'does not look like a Clerk publishable key');
  need('CLERK_SECRET_KEY', (v) => /^sk_(live|test)_/.test(v), 'does not look like a Clerk secret key');
  return problems;
}

/** Things that are valid but wrong for production. They are warnings, not start-up failures. */
export function warnings(env) {
  const out = [];
  const warn = (name, message) => out.push({ name, message, hint: hintFor(name) });
  if (/^pk_test_/.test(env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '')) warn('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'is a Clerk TEST key; production needs the production instance');
  if (/^sk_test_/.test(env.CLERK_SECRET_KEY ?? '')) warn('CLERK_SECRET_KEY', 'is a Clerk TEST key');
  if (/^sk_test_|^rk_test_/.test(env.STRIPE_SECRET_KEY ?? '')) warn('STRIPE_SECRET_KEY', 'is a Stripe TEST key (fine for staging, no real payments in production)');
  if (!env.STRIPE_SECRET_KEY) warn('STRIPE_SECRET_KEY', 'is not set: payments are off');
  if ((env.RATE_LIMIT_STORE ?? 'memory') === 'memory') warn('RATE_LIMIT_STORE', 'is memory: with more than one API instance, set postgres so limits are shared');
  if ((env.REALTIME_BUS ?? 'memory') === 'memory') warn('REALTIME_BUS', 'is memory: with more than one API instance, set postgres so live updates reach every instance');
  if (!env.ERROR_TRACKING_DSN && !env.ERROR_REPORT_URL) warn('ERROR_TRACKING_DSN', 'is not set: errors are logged but not reported anywhere');
  if (!env.METRICS_TOKEN) warn('METRICS_TOKEN', 'is not set: /api/v1/metrics cannot be read by anyone');
  if ((env.STORAGE_DRIVER ?? 'local') === 'local' && !env.STORAGE_DIR) warn('STORAGE_DIR', 'is not set: uploads go to a folder inside the app, which a container loses on restart');
  if (!env.AI_PROVIDER && !env.GOOGLE_AI_API_KEY && !env.ANTHROPIC_API_KEY) warn('GOOGLE_AI_API_KEY', 'and ANTHROPIC_API_KEY are not set: AVEN Intelligence is off');
  return out;
}

/** Returns { errors: [{name, message, hint}], warnings: [...] }. `api` is the module exporting readApiEnvironment. */
export function checkEnv(env, api) {
  const errors = [];
  const production = { ...env, NODE_ENV: 'production' };
  try { api.readApiEnvironment(production); }
  catch (error) {
    const body = String(error.message).replace(/^Invalid API environment:\s*/, '').replace(/\.$/, '');
    for (const message of body.split('; ')) { const [name] = namesIn(message); errors.push({ name: name ?? 'API', message, hint: name ? hintFor(name) : undefined }); }
  }
  errors.push(...checkWeb(env));
  return { errors, warnings: warnings(env) };
}

export async function main(argv = process.argv.slice(2)) {
  const file = argv[0];
  if (!file) { console.error('Usage: npm run check:env -- <path to the production env file>   (build the API first: npm run build --workspace @aven/api)'); return 2; }
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { console.error(`Cannot read ${file}`); return 2; }
  const api = await import(pathToFileURL(new URL('../apps/api/dist/config/api-environment.js', import.meta.url).pathname).href);
  const { errors, warnings: warned } = checkEnv(parseEnv(text), api);
  for (const item of errors) console.log(`ERROR   ${item.message}${item.hint ? `\n        ${item.hint}` : ''}`);
  for (const item of warned) console.log(`WARNING ${item.name} ${item.message}${item.hint ? `\n        ${item.hint}` : ''}`);
  console.log(errors.length ? `\n${errors.length} problem(s) to fix before this environment can start.` : '\nNo blocking problems found.');
  return errors.length ? 1 : 0;
}
