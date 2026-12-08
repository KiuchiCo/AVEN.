import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { ProjectLinkGuard } from '../productivity/project-link.guard.js';
import { AiWorkspaceLimitGuard } from '../ai/ai-workspace-limit.guard.js';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity as Who } from '../auth/auth.types.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { ProductivityModule } from '../productivity/productivity.module.js';
import { DocumentsIntelService } from './documents-intel.service.js';

const ws = () => Param('workspaceId', new ParseUUIDPipe());
const doc = () => Param('documentId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId/documents/:documentId/intelligence')
@UseGuards(ClerkAuthGuard, ProjectLinkGuard, RateLimitGuard.strict(120))
export class DocumentsIntelController {
  constructor(private readonly intel: DocumentsIntelService) {}
  @Get() overview(@CurrentIdentity() who: Who, @ws() id: string, @doc() documentId: string) { return this.intel.overview(who, id, documentId); }
  @Post('suggestions') @UseGuards(AiWorkspaceLimitGuard) suggest(@CurrentIdentity() who: Who, @ws() id: string, @doc() documentId: string, @Body() body: unknown) { return this.intel.suggest(who, id, documentId, body); }
  @Post('suggestions/:suggestionId') decide(@CurrentIdentity() who: Who, @ws() id: string, @doc() documentId: string, @Param('suggestionId', new ParseUUIDPipe()) suggestionId: string, @Body() body: unknown) { return this.intel.decide(who, id, documentId, suggestionId, body); }
  @Get('diff') diff(@CurrentIdentity() who: Who, @ws() id: string, @doc() documentId: string, @Query('from') from?: string, @Query('to') to?: string) { return this.intel.diff(who, id, documentId, { from, to }); }
  @Post('convert') convert(@CurrentIdentity() who: Who, @ws() id: string, @doc() documentId: string, @Body() body: unknown) { return this.intel.convert(who, id, documentId, body); }
}

@Module({ imports: [ProductivityModule, AiModule], controllers: [DocumentsIntelController], providers: [DocumentsIntelService, ClerkAuthGuard], exports: [DocumentsIntelService] })
export class DocumentsIntelModule {}
