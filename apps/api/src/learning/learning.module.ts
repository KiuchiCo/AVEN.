import { Body, Controller, Delete, Get, Module, OnModuleInit, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approvals.module.js';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity as Who } from '../auth/auth.types.js';
import { CommandService } from '../command/command.service.js';
import { SchedulingModule } from '../scheduling/scheduling.module.js';
import { LearningService } from './learning.service.js';

const ws = () => Param('workspaceId', new ParseUUIDPipe());
const pid = () => Param('packId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId/learning')
@UseGuards(ClerkAuthGuard)
export class LearningController {
  constructor(private readonly learning: LearningService) {}
  @Get('packs') list(@CurrentIdentity() who: Who, @ws() id: string) { return this.learning.list(who, id); }
  @Post('packs') create(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.learning.create(who, id, body); }
  @Get('due') due(@CurrentIdentity() who: Who, @ws() id: string) { return this.learning.due(who, id); }
  @Post('answers') answer(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.learning.answer(who, id, body); }
  @Post('schedule') schedule(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.learning.scheduleStudy(who, id, body); }
  @Get('packs/:packId') get(@CurrentIdentity() who: Who, @ws() id: string, @pid() packId: string) { return this.learning.get(who, id, packId); }
  @Delete('packs/:packId') remove(@CurrentIdentity() who: Who, @ws() id: string, @pid() packId: string) { return this.learning.remove(who, id, packId); }
  @Post('packs/:packId/exam') exam(@CurrentIdentity() who: Who, @ws() id: string, @pid() packId: string, @Body() body: unknown) { return this.learning.exam(who, id, packId, body); }
  @Post('packs/:packId/exam/submit') submit(@CurrentIdentity() who: Who, @ws() id: string, @pid() packId: string, @Body() body: unknown) { return this.learning.submitExam(who, id, packId, body); }
}

@Module({ imports: [ApprovalsModule, SchedulingModule], controllers: [LearningController], providers: [LearningService, ClerkAuthGuard], exports: [LearningService] })
export class LearningModule implements OnModuleInit {
  constructor(private readonly learning: LearningService) {}
  /** “Study the onboarding guide” in the command bar: a study pack from that document or Knowledge item. */
  onModuleInit() {
    CommandService.handlers.set('study', {
      plan: async (_ctx, entity) => entity && (entity.type === 'DOCUMENT' || entity.type === 'KNOWLEDGE')
        ? [{ id: '', kind: 'write', action: 'x:study:pack', label: 'Make a study pack', preview: `Flashcards and questions from “${entity.title}”, for you only.`, input: { sources: [{ type: entity.type, id: entity.id }] } }]
        : [{ id: '', kind: 'link', action: 'study', label: 'Open Learning', preview: 'Choose documents or Knowledge to study.', href: '/workspace/intelligence/learning' }],
      execute: async (identity, workspaceId, step) => { const pack = await this.learning.create(identity, workspaceId, step.input); return { message: pack.note, href: `/workspace/intelligence/learning?pack=${pack.id}` }; },
    });
  }
}
