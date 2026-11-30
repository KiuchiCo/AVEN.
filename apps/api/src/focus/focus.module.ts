import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity as Who } from '../auth/auth.types.js';
import { GraphModule } from '../graph/graph.module.js';
import { MemoryModule } from '../memory/memory.module.js';
import { ProductivityModule } from '../productivity/productivity.module.js';
import { FocusService } from './focus.service.js';

const ws = () => Param('workspaceId', new ParseUUIDPipe());
const sid = () => Param('sessionId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId/focus')
@UseGuards(ClerkAuthGuard)
export class FocusController {
  constructor(private readonly focus: FocusService) {}
  @Get('current') current(@CurrentIdentity() who: Who, @ws() id: string) { return this.focus.current(who, id); }
  @Get('sessions') history(@CurrentIdentity() who: Who, @ws() id: string) { return this.focus.history(who, id); }
  @Get('stats') stats(@CurrentIdentity() who: Who, @ws() id: string) { return this.focus.stats(who, id); }
  @Post('sessions') start(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.focus.start(who, id, body); }
  @Patch('sessions/:sessionId') update(@CurrentIdentity() who: Who, @ws() id: string, @sid() sessionId: string, @Body() body: unknown) { return this.focus.update(who, id, sessionId, body); }
  @Post('sessions/:sessionId/end') end(@CurrentIdentity() who: Who, @ws() id: string, @sid() sessionId: string, @Body() body: unknown) { return this.focus.end(who, id, sessionId, body); }
}

@Module({ imports: [GraphModule, MemoryModule, ProductivityModule], controllers: [FocusController], providers: [FocusService, ClerkAuthGuard], exports: [FocusService] })
export class FocusModule {}
