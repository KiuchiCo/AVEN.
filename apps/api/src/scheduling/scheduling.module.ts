import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity as Who } from '../auth/auth.types.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { ProductivityModule } from '../productivity/productivity.module.js';
import { SchedulingService } from './scheduling.service.js';
import { WorkloadService } from './workload.service.js';

const ws = () => Param('workspaceId', new ParseUUIDPipe());
const plan = () => Param('planId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId/planner')
@UseGuards(ClerkAuthGuard, RateLimitGuard.strict(120))
export class PlannerController {
  constructor(private readonly planner: SchedulingService) {}
  @Get('preferences') getPreference(@CurrentIdentity() who: Who, @ws() id: string) { return this.planner.getPreference(who, id); }
  @Put('preferences') setPreference(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.planner.setPreference(who, id, body); }
  @Put('estimates/:taskId') estimate(@CurrentIdentity() who: Who, @ws() id: string, @Param('taskId', new ParseUUIDPipe()) taskId: string, @Body() body: unknown) { return this.planner.setEstimate(who, id, taskId, body); }
  @Get('candidates') candidates(@CurrentIdentity() who: Who, @ws() id: string) { return this.planner.candidateList(who, id); }
  @Post('compare') compare(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.planner.compare(who, id, body); }
  @Get('plans') list(@CurrentIdentity() who: Who, @ws() id: string) { return this.planner.list(who, id); }
  @Post('plans') create(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.planner.create(who, id, body); }
  @Get('plans/:planId') get(@CurrentIdentity() who: Who, @ws() id: string, @plan() planId: string) { return this.planner.get(who, id, planId); }
  @Patch('plans/:planId') edit(@CurrentIdentity() who: Who, @ws() id: string, @plan() planId: string, @Body() body: unknown) { return this.planner.edit(who, id, planId, body); }
  @Post('plans/:planId/rebuild') rebuild(@CurrentIdentity() who: Who, @ws() id: string, @plan() planId: string, @Body() body: unknown) { return this.planner.rebuild(who, id, planId, body); }
  @Post('plans/:planId/accept') accept(@CurrentIdentity() who: Who, @ws() id: string, @plan() planId: string) { return this.planner.accept(who, id, planId); }
  @Post('plans/:planId/reject') reject(@CurrentIdentity() who: Who, @ws() id: string, @plan() planId: string) { return this.planner.reject(who, id, planId); }
}

@Controller('workspaces/:workspaceId/workload')
@UseGuards(ClerkAuthGuard)
export class WorkloadController {
  constructor(private readonly workload: WorkloadService) {}
  @Get() overview(@CurrentIdentity() who: Who, @ws() id: string, @Query('weeks') weeks?: string, @Query('projectId') projectId?: string) { return this.workload.overview(who, id, { weeks, projectId }); }
}

@Module({ imports: [ProductivityModule], controllers: [PlannerController, WorkloadController], providers: [SchedulingService, WorkloadService, ClerkAuthGuard], exports: [SchedulingService, WorkloadService] })
export class SchedulingModule {}
