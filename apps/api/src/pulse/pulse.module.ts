import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity as Who } from '../auth/auth.types.js';
import { PulseService } from './pulse.service.js';

const ws = () => Param('workspaceId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId/pulse')
@UseGuards(ClerkAuthGuard)
export class PulseController {
  constructor(private readonly pulse: PulseService) {}
  @Get() briefing(@CurrentIdentity() who: Who, @ws() id: string, @Query('scope') scope?: string, @Query('period') period?: string, @Query('projectId') projectId?: string) { return this.pulse.briefing(who, id, { scope, period, projectId }); }
  @Get('history') history(@CurrentIdentity() who: Who, @ws() id: string, @Query('scope') scope?: string, @Query('projectId') projectId?: string) { return this.pulse.history(who, id, { scope, projectId }); }
  @Post('feedback') feedback(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.pulse.feedback(who, id, body); }
  @Get('preferences') preferences(@CurrentIdentity() who: Who, @ws() id: string) { return this.pulse.preferences(who, id); }
  @Put('preferences') setPreferences(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.pulse.setPreferences(who, id, body); }
}

@Module({ controllers: [PulseController], providers: [PulseService, ClerkAuthGuard], exports: [PulseService] })
export class PulseModule {}
