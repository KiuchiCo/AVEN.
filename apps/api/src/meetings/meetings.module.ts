import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { DecisionsModule } from '../decisions/decisions.module.js';
import { ProductivityModule } from '../productivity/productivity.module.js';
import { MeetingsController } from './meetings.controller.js';
import { MeetingsService } from './meetings.service.js';

@Module({ imports: [ProductivityModule, DecisionsModule, AiModule], controllers: [MeetingsController], providers: [MeetingsService, ClerkAuthGuard] })
export class MeetingsModule {}
