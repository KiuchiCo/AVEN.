import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { DecisionsService } from './decisions.service.js';

type Who = AuthenticatedIdentity;
const workspace = () => Param('workspaceId', new ParseUUIDPipe());
const decision = () => Param('decisionId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId/decisions')
@UseGuards(ClerkAuthGuard)
export class DecisionsController {
  constructor(private readonly decisions: DecisionsService) {}

  @Get() list(@CurrentIdentity() who: Who, @workspace() ws: string, @Query('q') q?: string, @Query('status') status?: string, @Query('targetType') targetType?: string, @Query('targetId') targetId?: string) { return this.decisions.list(who, ws, { q, status, targetType, targetId }); }
  @Post() create(@CurrentIdentity() who: Who, @workspace() ws: string, @Body() body: unknown) { return this.decisions.create(who, ws, body); }
  @Get('insights') insights(@CurrentIdentity() who: Who, @workspace() ws: string) { return this.decisions.insights(who, ws); }
  @Get(':decisionId') get(@CurrentIdentity() who: Who, @workspace() ws: string, @decision() id: string) { return this.decisions.get(who, ws, id); }
  @Patch(':decisionId') update(@CurrentIdentity() who: Who, @workspace() ws: string, @decision() id: string, @Body() body: unknown) { return this.decisions.update(who, ws, id, body); }
  @Post(':decisionId/supersede') supersede(@CurrentIdentity() who: Who, @workspace() ws: string, @decision() id: string, @Body() body: unknown) { return this.decisions.supersede(who, ws, id, body); }
  @Post(':decisionId/links') link(@CurrentIdentity() who: Who, @workspace() ws: string, @decision() id: string, @Body() body: unknown) { return this.decisions.link(who, ws, id, body); }
  @Delete(':decisionId/links/:linkId') unlink(@CurrentIdentity() who: Who, @workspace() ws: string, @decision() id: string, @Param('linkId', new ParseUUIDPipe()) linkId: string) { return this.decisions.unlink(who, ws, id, linkId); }
  @Post(':decisionId/impacts/:impactId') resolveImpact(@CurrentIdentity() who: Who, @workspace() ws: string, @decision() id: string, @Param('impactId', new ParseUUIDPipe()) impactId: string, @Body() body: unknown) { return this.decisions.resolveImpact(who, ws, id, impactId, body); }
}
