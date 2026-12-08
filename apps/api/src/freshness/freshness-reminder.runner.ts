import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { readApiEnvironment } from '../config/api-environment.js';
import { jobLeases } from '../common/job-lease.js';
import { markJobRun, registerJob } from '../observability/job-health.js';
import { reportJobFailure } from '../observability/error-reporter.js';
import { FreshnessService } from './freshness.service.js';

/** Once an hour (and shortly after start) reminds stewards of Knowledge items that are due for review. Turn it off with KNOWLEDGE_REMINDERS_DISABLED=true; it never runs in tests. Email and push follow the usual notification settings. */
@Injectable()
export class FreshnessReminderRunner implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout; private first?: NodeJS.Timeout; private running = false;
  private readonly logger = new Logger('KnowledgeReminders');
  constructor(private readonly freshness: FreshnessService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || readApiEnvironment().knowledgeRemindersDisabled) return;
    this.timer = setInterval(() => { void this.tick(); }, 3_600_000); this.timer.unref(); registerJob('knowledge-reminders', 3_600_000);
    this.first = setTimeout(() => { void this.tick(); }, 45_000); this.first.unref();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); if (this.first) clearTimeout(this.first); }
  async tick() {
    if (this.running) return; this.running = true;
    try { await jobLeases.run('knowledge-reminders', 3_600_000, () => this.freshness.remindDue()); } catch (error) { reportJobFailure('knowledge-reminders', error); this.logger.error(`Knowledge reminder run failed: ${error instanceof Error ? error.message : error}`); }
    finally { this.running = false; markJobRun('knowledge-reminders'); }
  }
}
