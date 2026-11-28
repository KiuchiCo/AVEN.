import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { MeetingsService } from './meetings.service.js';

type Who = AuthenticatedIdentity;
const workspace = () => Param('workspaceId', new ParseUUIDPipe());
const meeting = () => Param('meetingId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId/meetings')
@UseGuards(ClerkAuthGuard)
export class MeetingsController {
  constructor(private readonly meetings: MeetingsService) {}

  @Get() list(@CurrentIdentity() who: Who, @workspace() ws: string) { return this.meetings.list(who, ws); }
  @Get('prep') prep(@CurrentIdentity() who: Who, @workspace() ws: string, @Query('eventId') eventId = '') { return this.meetings.prep(who, ws, eventId); }
  @Post() create(@CurrentIdentity() who: Who, @workspace() ws: string, @Body() body: unknown) { return this.meetings.create(who, ws, body); }
  @Get(':meetingId') get(@CurrentIdentity() who: Who, @workspace() ws: string, @meeting() id: string) { return this.meetings.get(who, ws, id); }
  @Patch(':meetingId') update(@CurrentIdentity() who: Who, @workspace() ws: string, @meeting() id: string, @Body() body: unknown) { return this.meetings.update(who, ws, id, body); }
  @Post(':meetingId/extract') extract(@CurrentIdentity() who: Who, @workspace() ws: string, @meeting() id: string, @Body() body: unknown) { return this.meetings.extract(who, ws, id, body); }
  @Post(':meetingId/proposals/:proposalId') decide(@CurrentIdentity() who: Who, @workspace() ws: string, @meeting() id: string, @Param('proposalId', new ParseUUIDPipe()) proposalId: string, @Body() body: unknown) { return this.meetings.decide(who, ws, id, proposalId, body); }
}
