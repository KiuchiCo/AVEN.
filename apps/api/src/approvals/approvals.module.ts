import { Module } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { ProductivityModule } from '../productivity/productivity.module.js';
import { ApprovalsController } from './approvals.controller.js';
import { ApprovalsService } from './approvals.service.js';

@Module({ imports: [ProductivityModule], controllers: [ApprovalsController], providers: [ApprovalsService, ClerkAuthGuard], exports: [ApprovalsService] })
export class ApprovalsModule {}
