import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { ProjectLinkGuard } from '../productivity/project-link.guard.js';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { FreshnessService } from './freshness.service.js';

@Controller('workspaces/:workspaceId')
@UseGuards(ClerkAuthGuard, ProjectLinkGuard)
export class FreshnessController {
  constructor(private readonly freshness: FreshnessService) {}
  @Get('knowledge-review') review(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string) { return this.freshness.review(who, ws); }
  @Get('knowledge/:itemId/freshness') detail(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string, @Param('itemId', new ParseUUIDPipe()) id: string) { return this.freshness.detail(who, ws, id); }
  @Put('knowledge/:itemId/stewardship') steward(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string, @Param('itemId', new ParseUUIDPipe()) id: string, @Body() body: unknown) { return this.freshness.setStewardship(who, ws, id, body); }
  @Post('knowledge/:itemId/reviewed') reviewed(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string, @Param('itemId', new ParseUUIDPipe()) id: string) { return this.freshness.markReviewed(who, ws, id); }
  @Post('knowledge/:itemId/supersede') supersede(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string, @Param('itemId', new ParseUUIDPipe()) id: string, @Body() body: unknown) { return this.freshness.supersede(who, ws, id, body); }
}
