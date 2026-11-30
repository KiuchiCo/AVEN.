import { Module } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { PortfolioController, RadarController } from './radar.controller.js';
import { ApprovalsModule } from '../approvals/approvals.module.js';
import { RadarService } from './radar.service.js';

@Module({ imports: [ApprovalsModule], controllers: [RadarController, PortfolioController], exports: [RadarService], providers: [RadarService, ClerkAuthGuard] })
export class RadarModule {}
