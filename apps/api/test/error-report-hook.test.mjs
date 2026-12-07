import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { ErrorReporter } from '../dist/observability/error-reporter.js';
import { readApiEnvironment } from '../dist/config/api-environment.js';

const databaseUrl = 'postgresql://aven:local-only@localhost:5432/aven?schema=public';

// A real HTTP server stands in for the owner's endpoint. The reporter uses the global fetch, exactly as in production.
async function withEndpoint(status, run) {
  const received = [];
  const server = createServer((req, res) => { let body = ''; req.on('data', (c) => { body += c; }); req.on('end', () => { received.push({ headers: req.headers, body }); res.statusCode = status; res.end(); }); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${server.address().port}/errors`, received); } finally { await new Promise((resolve) => server.close(resolve)); }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

test('off unless an endpoint is configured: nothing is sent and nothing breaks', async () => {
  const reporter = new ErrorReporter(); reporter.configure({ environment: 'production' });
  assert.equal(reporter.enabled, false);
  reporter.capture(new Error('boom'), { area: 'test' });
});

test('with an endpoint: one JSON POST per error, bearer token, scrubbed, and never bodies, emails or tokens', async () => {
  await withEndpoint(204, async (url, received) => {
    const reporter = new ErrorReporter(); reporter.configure({ url, token: 'endpoint-token-for-test-only', environment: 'production', release: 'r1' });
    assert.equal(reporter.enabled, true);
    const error = new Error('failed for ana@example.com with Authorization: Bearer abcdefghijklmnop1234567890 and password=hunter2hunter2');
    reporter.capture(error, { area: 'http', route: '/api/v1/tasks/:id', method: 'POST', status: 500, requestId: 'req-1', extra: { requestBody: 'SECRET-BODY' } });
    await settle();
    assert.equal(received.length, 1);
    const [{ headers, body }] = received;
    assert.equal(headers.authorization, 'Bearer endpoint-token-for-test-only');
    assert.equal(headers['content-type'], 'application/json');
    const event = JSON.parse(body);
    assert.deepEqual(Object.keys(event).sort(), ['area', 'environment', 'eventId', 'level', 'message', 'method', 'release', 'requestId', 'route', 'stack', 'status', 'time', 'type']);
    assert.equal(event.route, '/api/v1/tasks/:id'); assert.equal(event.requestId, 'req-1'); assert.equal(event.release, 'r1');
    for (const secret of ['ana@example.com', 'abcdefghijklmnop1234567890', 'hunter2hunter2', 'SECRET-BODY']) assert.ok(!body.includes(secret), `${secret} must not be sent`);
  });
});

test('a failing or unreachable endpoint never throws into the caller, and an outage cannot become a flood', async () => {
  await withEndpoint(500, async (url, received) => {
    const reporter = new ErrorReporter(); reporter.configure({ url, environment: 'production' });
    for (let i = 0; i < 50; i += 1) reporter.capture(new Error(`e${i}`), { area: 'flood' });
    await settle();
    assert.equal(received.length, 30, 'at most 30 reports a minute');
  });
  const dead = new ErrorReporter(); dead.configure({ url: 'http://127.0.0.1:1/x', environment: 'production' });
  dead.capture(new Error('nobody home'), { area: 'dead' }); await settle();
});

test('configuration: https only (http for localhost), no embedded credentials, token needs a URL', () => {
  const read = (extra) => readApiEnvironment({ DATABASE_URL: databaseUrl, ...extra });
  assert.equal(read({ ERROR_REPORT_URL: 'https://errors.example.com/in' }).monitoring.errorReportUrl, 'https://errors.example.com/in');
  assert.equal(read({ ERROR_REPORT_URL: 'http://localhost:9999/in' }).monitoring.errorReportUrl, 'http://localhost:9999/in');
  assert.throws(() => read({ ERROR_REPORT_URL: 'http://errors.example.com/in' }), /ERROR_REPORT_URL must be an https address/);
  assert.throws(() => read({ ERROR_REPORT_URL: 'https://user:pw@errors.example.com/in' }), /ERROR_REPORT_URL/);
  assert.throws(() => read({ ERROR_REPORT_TOKEN: 'abc' }), /ERROR_REPORT_TOKEN needs ERROR_REPORT_URL/);
});
