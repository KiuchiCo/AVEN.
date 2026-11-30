import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity as Who } from '../auth/auth.types.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { GraphService } from './graph.service.js';

const ws = () => Param('workspaceId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId/graph')
@UseGuards(ClerkAuthGuard, RateLimitGuard.strict(240))
export class GraphController {
  constructor(private readonly graph: GraphService) {}
  @Get('search') search(@CurrentIdentity() who: Who, @ws() id: string, @Query('q') q: string) { return this.graph.search(who, id, q); }
  @Get('duplicates') duplicates(@CurrentIdentity() who: Who, @ws() id: string, @Query('type') type?: string) { return this.graph.duplicates(who, id, type); }
  @Get('trail') trail(@CurrentIdentity() who: Who, @ws() id: string, @Query('from') from = '', @Query('to') to = '') { return this.graph.trail(who, id, from, to); }
  @Get('nodes/:type/:id') node(@CurrentIdentity() who: Who, @ws() id: string, @Param('type') type: string, @Param('id') objectId: string) { return this.graph.node(who, id, type, objectId); }
  @Get('nodes/:type/:id/impact') impact(@CurrentIdentity() who: Who, @ws() id: string, @Param('type') type: string, @Param('id') objectId: string) { return this.graph.impact(who, id, type, objectId); }
  @Get('nodes/:type/:id/suggestions') suggestions(@CurrentIdentity() who: Who, @ws() id: string, @Param('type') type: string, @Param('id') objectId: string) { return this.graph.suggestions(who, id, type, objectId); }
  @Get('nodes/:type/:id/history') history(@CurrentIdentity() who: Who, @ws() id: string, @Param('type') type: string, @Param('id') objectId: string) { return this.graph.history(who, id, type, objectId); }
  @Post('links') addLink(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.graph.addLink(who, id, body); }
  @Delete('links/:linkId') removeLink(@CurrentIdentity() who: Who, @ws() id: string, @Param('linkId', new ParseUUIDPipe()) linkId: string) { return this.graph.removeLink(who, id, linkId); }
}
