import { Body, Controller, Delete, Get, Module, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity as Who } from '../auth/auth.types.js';
import { AiWorkspaceLimitGuard } from '../ai/ai-workspace-limit.guard.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { MissionService } from './mission.service.js';
import { TeamRunner } from './team-runner.service.js';

const ws = () => Param('workspaceId', new ParseUUIDPipe());
const rid = () => Param('runId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId/mission')
@UseGuards(ClerkAuthGuard, RateLimitGuard.strict(120))
export class MissionController {
  constructor(private readonly mission: MissionService) {}
  @Get() overview(@CurrentIdentity() who: Who, @ws() id: string, @Query('status') status?: string, @Query('kind') kind?: string) { return this.mission.overview(who, id, { status, kind }); }
  @Get('runs/:runId') run(@CurrentIdentity() who: Who, @ws() id: string, @rid() runId: string) { return this.mission.run(who, id, runId); }
  @Post('runs/:runId/pause') pause(@CurrentIdentity() who: Who, @ws() id: string, @rid() runId: string) { return this.mission.control(who, id, runId, 'pause'); }
  @Post('runs/:runId/resume') resume(@CurrentIdentity() who: Who, @ws() id: string, @rid() runId: string) { return this.mission.control(who, id, runId, 'resume'); }
  @Post('runs/:runId/cancel') cancel(@CurrentIdentity() who: Who, @ws() id: string, @rid() runId: string) { return this.mission.control(who, id, runId, 'cancel'); }
  @Post('workflow-runs/:runId/cancel') cancelWorkflow(@CurrentIdentity() who: Who, @ws() id: string, @rid() runId: string) { return this.mission.cancelWorkflowRun(who, id, runId); }
  @Get('teams') teams(@CurrentIdentity() who: Who, @ws() id: string) { return this.mission.teams(who, id); }
  @Post('teams') createTeam(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.mission.createTeam(who, id, body); }
  @Patch('teams/:teamId') updateTeam(@CurrentIdentity() who: Who, @ws() id: string, @Param('teamId', new ParseUUIDPipe()) teamId: string, @Body() body: unknown) { return this.mission.updateTeam(who, id, teamId, body); }
  @Delete('teams/:teamId') removeTeam(@CurrentIdentity() who: Who, @ws() id: string, @Param('teamId', new ParseUUIDPipe()) teamId: string) { return this.mission.removeTeam(who, id, teamId); }
  @Post('teams/:teamId/runs') @UseGuards(AiWorkspaceLimitGuard) startRun(@CurrentIdentity() who: Who, @ws() id: string, @Param('teamId') teamId: string, @Body() body: unknown) { return this.mission.startTeamRun(who, id, teamId, body); }
}

@Module({ imports: [AiModule], controllers: [MissionController], providers: [MissionService, TeamRunner, ClerkAuthGuard], exports: [MissionService, TeamRunner] })
export class MissionModule {}
