import { Module } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { FreshnessController } from './freshness.controller.js';
import { FreshnessService } from './freshness.service.js';

@Module({ controllers: [FreshnessController], providers: [FreshnessService, ClerkAuthGuard], exports: [FreshnessService] })
export class FreshnessModule {}
