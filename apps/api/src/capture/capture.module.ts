import { Module } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { DecisionsModule } from '../decisions/decisions.module.js';
import { ProductivityModule } from '../productivity/productivity.module.js';
import { CaptureController } from './capture.controller.js';
import { CaptureService } from './capture.service.js';

@Module({ imports: [ProductivityModule, DecisionsModule], controllers: [CaptureController], providers: [CaptureService, ClerkAuthGuard], exports: [CaptureService] })
export class CaptureModule {}
