import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import 'reflect-metadata';

// main.ts uses `app.enableShutdownHooks()` and `app.listen()`. This runs a Nest app set up the same way in a child process, starts a slow request,
// sends SIGTERM while it is in flight, and checks the request still completes, new connections are refused, and the process then exits 0 after its destroy hooks ran.
if (process.argv[2] === 'child') {
  const { NestFactory } = await import('@nestjs/core');
  const { Controller, Get, Module, Injectable } = await import('@nestjs/common');
  class Slow { async slow() { await new Promise((resolve) => setTimeout(resolve, 1500)); return { done: true }; } }
  Reflect.decorate([Get('slow')], Slow.prototype, 'slow', Object.getOwnPropertyDescriptor(Slow.prototype, 'slow'));
  Reflect.decorate([Controller()], Slow);
  class Pool { async onModuleDestroy() { await new Promise((resolve) => setTimeout(resolve, 100)); console.log('pool closed'); } }
  Reflect.decorate([Injectable()], Pool);
  class Mod {} Reflect.decorate([Module({ controllers: [Slow], providers: [Pool] })], Mod);
  const app = await NestFactory.create(Mod, { logger: false });
  app.enableShutdownHooks();
  await app.listen(0, '127.0.0.1');
  console.log(`port ${app.getHttpServer().address().port}`);
} else {
  test('SIGTERM lets an in-flight request finish, refuses new ones, closes pools, then exits', async () => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'child'], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; child.stdout.on('data', (chunk) => { out += chunk; });
    while (!/port \d+/.test(out)) await new Promise((resolve) => setTimeout(resolve, 50));
    const port = /port (\d+)/.exec(out)[1];
    const inFlight = fetch(`http://127.0.0.1:${port}/slow`, { headers: { connection: 'close' } }).then(async (r) => ({ status: r.status, body: await r.text() }));
    await new Promise((resolve) => setTimeout(resolve, 300));
    const started = Date.now(); child.kill('SIGTERM');
    await new Promise((resolve) => setTimeout(resolve, 200));
    await assert.rejects(fetch(`http://127.0.0.1:${port}/slow`), 'a new connection during shutdown is refused');
    const result = await inFlight;
    assert.equal(result.status, 200); assert.match(result.body, /done/);
    const [code, signal] = await once(child, 'exit');
    assert.ok(code === 0 || signal === 'SIGTERM', `exit ${code} ${signal}`); // Nest re-raises the signal once everything has closed
    assert.match(out, /pool closed/);
    assert.ok(Date.now() - started >= 1000, 'it waited for the request instead of cutting it off');
  });
}
