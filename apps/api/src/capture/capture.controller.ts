import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { CaptureService } from './capture.service.js';

type Who = AuthenticatedIdentity;
const workspace = () => Param('workspaceId', new ParseUUIDPipe());
const item = () => Param('itemId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId/captures')
@UseGuards(ClerkAuthGuard)
export class CaptureController {
  constructor(private readonly captures: CaptureService) {}
  @Get() list(@CurrentIdentity() who: Who, @workspace() ws: string, @Query('status') status?: string, @Query('q') q?: string, @Query('mine') mine?: string) { return this.captures.list(who, ws, { status, q, mine }); }
  @Post() @UseGuards(RateLimitGuard.strict(60)) create(@CurrentIdentity() who: Who, @workspace() ws: string, @Body() body: unknown) { return this.captures.create(who, ws, body); }
  @Get(':itemId') get(@CurrentIdentity() who: Who, @workspace() ws: string, @item() id: string) { return this.captures.get(who, ws, id); }
  @Patch(':itemId/assignee') assign(@CurrentIdentity() who: Who, @workspace() ws: string, @item() id: string, @Body() body: unknown) { return this.captures.assign(who, ws, id, body); }
  @Post(':itemId/route') route(@CurrentIdentity() who: Who, @workspace() ws: string, @item() id: string, @Body() body: unknown) { return this.captures.route(who, ws, id, body); }
}
