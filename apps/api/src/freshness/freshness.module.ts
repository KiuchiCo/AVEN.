import { Module } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { FreshnessController } from './freshness.controller.js';
import { FreshnessReminderRunner } from './freshness-reminder.runner.js';
import { FreshnessService } from './freshness.service.js';

@Module({ controllers: [FreshnessController], providers: [FreshnessService, FreshnessReminderRunner, ClerkAuthGuard], exports: [FreshnessService] })
export class FreshnessModule {}
