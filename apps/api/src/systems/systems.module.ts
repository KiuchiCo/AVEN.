import { Global, Module } from '@nestjs/common';
import { AiBudgetService } from './ai-budget.service.js';
import { SystemEventsService } from './system-events.service.js';

/** Global: every intelligence system records events and checks AI budgets through these. */
@Global()
@Module({ providers: [SystemEventsService, AiBudgetService], exports: [SystemEventsService, AiBudgetService] })
export class SystemsModule {}
