import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { WorkflowsService } from './workflows.service.js';
import { WorkflowExtrasService } from './workflow-extras.service.js';

type Who = AuthenticatedIdentity;
const workspace = () => Param('workspaceId', new ParseUUIDPipe());
const workflow = () => Param('workflowId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId/workflows')
@UseGuards(ClerkAuthGuard, RateLimitGuard.strict(120))
export class WorkflowsController {
  constructor(private readonly workflows: WorkflowsService, private readonly extras: WorkflowExtrasService) {}
  @Get('templates') templates(@CurrentIdentity() who: Who, @workspace() ws: string) { return this.extras.templates(who, ws); }
  @Post('templates/:key') installTemplate(@CurrentIdentity() who: Who, @workspace() ws: string, @Param('key') key: string, @Body() body: unknown) { return this.extras.installTemplate(who, ws, key, body); }
  @Post('test') testDraft(@CurrentIdentity() who: Who, @workspace() ws: string, @Body() body: unknown) { return this.extras.test(who, ws, body); }
  @Get('suggestions') suggestions(@CurrentIdentity() who: Who, @workspace() ws: string) { return this.extras.suggestions(who, ws); }
  @Post('suggestions/detect') detect(@CurrentIdentity() who: Who, @workspace() ws: string) { return this.extras.detect(who, ws); }
  @Post('suggestions/:suggestionId') decide(@CurrentIdentity() who: Who, @workspace() ws: string, @Param('suggestionId', new ParseUUIDPipe()) id: string, @Body() body: unknown) { return this.extras.decideSuggestion(who, ws, id, body); }

  @Get() list(@CurrentIdentity() who: Who, @workspace() ws: string) { return this.workflows.list(who, ws); }
  @Post() create(@CurrentIdentity() who: Who, @workspace() ws: string, @Body() body: unknown) { return this.workflows.create(who, ws, body); }
  @Get(':workflowId') get(@CurrentIdentity() who: Who, @workspace() ws: string, @workflow() id: string) { return this.workflows.get(who, ws, id); }
  @Patch(':workflowId') update(@CurrentIdentity() who: Who, @workspace() ws: string, @workflow() id: string, @Body() body: unknown) { return this.workflows.update(who, ws, id, body); }
  @Delete(':workflowId') remove(@CurrentIdentity() who: Who, @workspace() ws: string, @workflow() id: string) { return this.workflows.remove(who, ws, id); }
  @Post(':workflowId/run') run(@CurrentIdentity() who: Who, @workspace() ws: string, @workflow() id: string, @Body() body: unknown) { return this.workflows.run(who, ws, id, body); }
  @Post(':workflowId/test') test(@CurrentIdentity() who: Who, @workspace() ws: string, @workflow() id: string, @Body() body: unknown) { return this.extras.test(who, ws, body ?? {}, id); }
  @Get(':workflowId/versions') versions(@CurrentIdentity() who: Who, @workspace() ws: string, @workflow() id: string) { return this.extras.versions(who, ws, id); }
  @Post(':workflowId/versions/:version/restore') restore(@CurrentIdentity() who: Who, @workspace() ws: string, @workflow() id: string, @Param('version') version: string) { return this.extras.restore(who, ws, id, version); }
  @Post(':workflowId/webhook') webhook(@CurrentIdentity() who: Who, @workspace() ws: string, @workflow() id: string) { return this.extras.createWebhookToken(who, ws, id); }
  @Get(':workflowId/runs') runs(@CurrentIdentity() who: Who, @workspace() ws: string, @workflow() id: string) { return this.workflows.runs(who, ws, id); }
}

/** The public address another system calls to start a webhook-triggered workflow. No session: the secret in the path is the credential. */
@Controller('hooks/workflows')
@UseGuards(RateLimitGuard.strict(60))
export class WorkflowHooksController {
  constructor(private readonly extras: WorkflowExtrasService) {}
  @Post(':token') receive(@Param('token') token: string, @Body() body: unknown) { return this.extras.receiveWebhook(token, body); }
}
