import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { ApprovalsModule } from '../approvals/approvals.module.js';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity as Who } from '../auth/auth.types.js';
import { AiWorkspaceLimitGuard } from '../ai/ai-workspace-limit.guard.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { FocusModule } from '../focus/focus.module.js';
import { GraphModule } from '../graph/graph.module.js';
import { MemoryModule } from '../memory/memory.module.js';
import { ProductivityModule } from '../productivity/productivity.module.js';
import { PulseModule } from '../pulse/pulse.module.js';
import { RadarModule } from '../radar/radar.module.js';
import { SchedulingModule } from '../scheduling/scheduling.module.js';
import { CommandService } from './command.service.js';

const ws = () => Param('workspaceId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId/command')
@UseGuards(ClerkAuthGuard, RateLimitGuard.strict(120))
export class CommandController {
  constructor(private readonly command: CommandService) {}
  @Post('preview') preview(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.command.preview(who, id, body); }
  @Get('history') history(@CurrentIdentity() who: Who, @ws() id: string) { return this.command.history(who, id); }
  @Post('plan') @UseGuards(AiWorkspaceLimitGuard) plan(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.command.proposePlan(who, id, body); }
  @Post(':runId/execute') execute(@CurrentIdentity() who: Who, @ws() id: string, @Param('runId', new ParseUUIDPipe()) runId: string, @Body() body: unknown) { return this.command.execute(who, id, runId, body); }
  @Post(':runId/cancel') cancel(@CurrentIdentity() who: Who, @ws() id: string, @Param('runId', new ParseUUIDPipe()) runId: string) { return this.command.cancel(who, id, runId); }
}

@Module({ imports: [AiModule, ProductivityModule, GraphModule, MemoryModule, PulseModule, RadarModule, SchedulingModule, FocusModule, ApprovalsModule], controllers: [CommandController], providers: [CommandService, ClerkAuthGuard], exports: [CommandService] })
export class CommandModule {}
