import { Body, Controller, Get, Module, OnModuleInit, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity as Who } from '../auth/auth.types.js';
import { CommandService } from '../command/command.service.js';
import { ProductivityModule } from '../productivity/productivity.module.js';
import { ScenarioService } from './scenario.service.js';

const ws = () => Param('workspaceId', new ParseUUIDPipe());
const sid = () => Param('scenarioId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId')
@UseGuards(ClerkAuthGuard)
export class ScenarioController {
  constructor(private readonly scenarios: ScenarioService) {}
  @Get('projects/:projectId/scenarios') list(@CurrentIdentity() who: Who, @ws() id: string, @Param('projectId', new ParseUUIDPipe()) projectId: string) { return this.scenarios.list(who, id, projectId); }
  @Post('projects/:projectId/scenarios') create(@CurrentIdentity() who: Who, @ws() id: string, @Param('projectId', new ParseUUIDPipe()) projectId: string, @Body() body: unknown) { return this.scenarios.create(who, id, projectId, body); }
  @Patch('scenarios/:scenarioId') update(@CurrentIdentity() who: Who, @ws() id: string, @sid() scenarioId: string, @Body() body: unknown) { return this.scenarios.update(who, id, scenarioId, body); }
  @Post('scenarios/:scenarioId/simulate') simulate(@CurrentIdentity() who: Who, @ws() id: string, @sid() scenarioId: string) { return this.scenarios.simulate(who, id, scenarioId); }
  @Post('scenarios/:scenarioId/apply') apply(@CurrentIdentity() who: Who, @ws() id: string, @sid() scenarioId: string, @Body() body: unknown) { return this.scenarios.apply(who, id, scenarioId, body); }
  @Post('scenarios/:scenarioId/discard') discard(@CurrentIdentity() who: Who, @ws() id: string, @sid() scenarioId: string) { return this.scenarios.discard(who, id, scenarioId); }
}

@Module({ imports: [ProductivityModule], controllers: [ScenarioController], providers: [ScenarioService, ClerkAuthGuard], exports: [ScenarioService] })
export class ScenarioModule implements OnModuleInit {
  constructor(private readonly scenarios: ScenarioService) {}
  /** “What if we move X to Friday?” in the command bar: a draft scenario the person then simulates and reviews. */
  onModuleInit() {
    CommandService.handlers.set('simulate', {
      plan: async (_ctx, entity, parsed) => {
        if (!entity || entity.type !== 'TASK') return [];
        const task = await this.scenarios.taskProject(entity.id);
        if (!task?.projectId) return [{ id: '', kind: 'link', action: 'unavailable', label: 'Not in a project', preview: 'Scenarios work on project tasks.' }];
        if (!parsed.when) return [{ id: '', kind: 'link', action: 'unavailable', label: 'Which date?', preview: `“${parsed.whenText}” is not a date AVEN can read. Try “to friday” or “to 2026-12-24”.` }];
        return [{ id: '', kind: 'write', action: 'x:simulate:create', label: 'Draft a what-if scenario', preview: `Move “${entity.title}” to ${parsed.when.toISOString().slice(0, 10)} (with the tasks that depend on it), in a separate scenario. The real project does not change.`, input: { projectId: task.projectId, name: `Move ${entity.title}`.slice(0, 120), changes: [{ type: 'move_due', taskId: entity.id, dueAt: parsed.when.toISOString(), cascade: true }] } }];
      },
      execute: async (identity, workspaceId, step) => { const { projectId, ...rest } = step.input as { projectId: string }; const scenario = await this.scenarios.create(identity, workspaceId, projectId, rest); return { message: 'Scenario drafted. Simulate it to compare.', href: `/workspace/projects/${projectId}?scenario=${scenario.id}` }; },
    });
  }
}
