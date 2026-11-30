import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { ApprovalsService } from './approvals.service.js';

@Controller('workspaces/:workspaceId')
@UseGuards(ClerkAuthGuard)
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}
  @Get('ai-policy') getPolicy(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string) { return this.approvals.getPolicy(who, ws); }
  @Put('ai-policy') setPolicy(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string, @Body() body: unknown) { return this.approvals.setPolicy(who, ws, body); }
  @Get('approvals') list(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string, @Query('status') status?: string) { return this.approvals.list(who, ws, { status }); }
  @Post('approvals/:actionId/decide') decide(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string, @Param('actionId', new ParseUUIDPipe()) id: string, @Body() body: unknown) { return this.approvals.decide(who, ws, id, body); }
  @Post('approvals/:actionId/defer') defer(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string, @Param('actionId', new ParseUUIDPipe()) id: string) { return this.approvals.defer(who, ws, id); }
  @Post('approvals/:actionId/undo') undo(@CurrentIdentity() who: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) ws: string, @Param('actionId', new ParseUUIDPipe()) id: string) { return this.approvals.undo(who, ws, id); }
}
