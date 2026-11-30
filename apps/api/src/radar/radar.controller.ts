import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { RadarService } from './radar.service.js';

@Controller('workspaces/:workspaceId/projects/:projectId/radar')
@UseGuards(ClerkAuthGuard)
export class RadarController {
  constructor(private readonly radar: RadarService) {}
  @Post('recovery') recover(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string, @Param('projectId', new ParseUUIDPipe()) projectId: string) { return this.radar.recover(who, ws, projectId); }
  @Get() assess(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string, @Param('projectId', new ParseUUIDPipe()) projectId: string) { return this.radar.view(who, ws, projectId); }
  @Post('feedback') respond(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Body() body: unknown) { return this.radar.respond(who, ws, projectId, body); }
}

@Controller('workspaces/:workspaceId/portfolio')
@UseGuards(ClerkAuthGuard)
export class PortfolioController {
  constructor(private readonly radar: RadarService) {}
  @Get() list(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string) { return this.radar.portfolio(who, ws); }
}
