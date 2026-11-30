import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { reportJobFailure } from '../observability/error-reporter.js';
import { FilesService } from './files.service.js';

/** Every five minutes (and shortly after start) removes stored objects still queued for deletion, retrying ones that failed before. */
@Injectable()
export class StorageSweepRunner implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout; private first?: NodeJS.Timeout; private running = false;
  private readonly logger = new Logger('StorageSweep');
  constructor(private readonly files: FilesService) {}

  onModuleInit() {
    this.timer = setInterval(() => { void this.tick(); }, 5 * 60_000); this.timer.unref();
    this.first = setTimeout(() => { void this.tick(); }, 30_000); this.first.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); if (this.first) clearTimeout(this.first); }
  async tick() {
    if (this.running) return; this.running = true;
    try { const { failed } = await this.files.drainStorageDeletions(); if (failed) this.logger.warn(`${failed} stored object(s) could not be removed yet; they will be retried.`); }
    catch (error) { reportJobFailure('storage-sweep', error); this.logger.error(`Storage sweep failed: ${error instanceof Error ? error.message : error}`); }
    finally { this.running = false; }
  }
}
