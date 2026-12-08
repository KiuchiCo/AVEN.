import { Body, Controller, Delete, Get, HttpException, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Res, UseGuards } from '@nestjs/common';
import { AiWorkspaceLimitGuard } from './ai-workspace-limit.guard.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import type { Response } from 'express';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { AiAgentsService } from './ai-agents.service.js';
import { AiService, type AiEvent } from './ai.service.js';
import { LlmError } from './llm.js';
import { RunSlots } from './run-slots.js';
import { metrics } from '../observability/metrics.js';
import { reporter } from '../observability/error-reporter.js';

const workspace = () => Param('workspaceId', new ParseUUIDPipe());
const conversation = () => Param('conversationId', new ParseUUIDPipe());
const busy = () => new HttpException('Too many AVEN Intelligence requests are running at once. Wait for one to finish and try again.', HttpStatus.TOO_MANY_REQUESTS);

@Controller('workspaces/:workspaceId/ai')
@UseGuards(ClerkAuthGuard, RateLimitGuard.strict(90))
export class AiController {
  static readonly slots = new RunSlots();
  constructor(private readonly ai: AiService, private readonly agents: AiAgentsService) {}

  @Get('status') status(@CurrentIdentity() who: AuthenticatedIdentity, @workspace() ws: string) { return this.ai.status(who, ws); }
  @Post('assist') @UseGuards(AiWorkspaceLimitGuard) async assist(@CurrentIdentity() who: AuthenticatedIdentity, @workspace() ws: string, @Body() body: unknown) {
    const release = AiController.slots.acquire(`${who.issuer}|${who.subject}`, ws);
    if (!release) throw busy();
    try { return await this.ai.assist(who, ws, body); } finally { release(); }
  }
  @Get('conversations') list(@CurrentIdentity() who: AuthenticatedIdentity, @workspace() ws: string) { return this.ai.list(who, ws); }
  @Post('conversations') create(@CurrentIdentity() who: AuthenticatedIdentity, @workspace() ws: string, @Body() body: unknown) { return this.ai.create(who, ws, body); }

  @Get('agents') listAgents(@CurrentIdentity() who: AuthenticatedIdentity, @workspace() ws: string) { return this.agents.list(who, ws); }
  @Post('agents') createAgent(@CurrentIdentity() who: AuthenticatedIdentity, @workspace() ws: string, @Body() body: unknown) { return this.agents.create(who, ws, body); }
  @Patch('agents/:agentId') updateAgent(@CurrentIdentity() who: AuthenticatedIdentity, @workspace() ws: string, @Param('agentId', new ParseUUIDPipe()) agentId: string, @Body() body: unknown) { return this.agents.update(who, ws, agentId, body); }
  @Delete('agents/:agentId') removeAgent(@CurrentIdentity() who: AuthenticatedIdentity, @workspace() ws: string, @Param('agentId', new ParseUUIDPipe()) agentId: string) { return this.agents.remove(who, ws, agentId); }
  @Get('conversations/:conversationId') get(@CurrentIdentity() who: AuthenticatedIdentity, @workspace() ws: string, @conversation() id: string) { return this.ai.get(who, ws, id); }
  @Delete('conversations/:conversationId') remove(@CurrentIdentity() who: AuthenticatedIdentity, @workspace() ws: string, @conversation() id: string) { return this.ai.remove(who, ws, id); }

  @Post('conversations/:conversationId/actions/:actionId')
  decide(@CurrentIdentity() who: AuthenticatedIdentity, @workspace() ws: string, @conversation() id: string, @Param('actionId', new ParseUUIDPipe()) actionId: string, @Body() body: unknown) { return this.ai.decide(who, ws, id, actionId, body); }

  /** Streams the answer as server-sent events. Anything that can fail up front (config, credits, validation) fails as a normal HTTP error first. */
  @Post('conversations/:conversationId/messages')
  @UseGuards(AiWorkspaceLimitGuard)
  async send(@CurrentIdentity() who: AuthenticatedIdentity, @workspace() ws: string, @conversation() id: string, @Body() body: unknown, @Res() response: Response) {
    const release = AiController.slots.acquire(`${who.issuer}|${who.subject}`, ws);
    if (!release) throw busy();
    let run: Awaited<ReturnType<AiService['prepare']>>;
    try { run = await this.ai.prepare(who, ws, id, body); } catch (error) { release(); throw error; }
    response.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    response.flushHeaders();
    const abort = new AbortController();
    response.on('close', () => abort.abort());
    const emit = (event: AiEvent) => { if (!response.writableEnded) response.write(`data: ${JSON.stringify(event)}\n\n`); };
    try { await run(emit, abort.signal); }
    catch (error) { metrics.inc('ai_request_failures_total', { kind: error instanceof LlmError ? String(error.kind ?? 'provider') : 'internal' }); if (!(error instanceof LlmError)) reporter.capture(error, { area: 'ai' }); emit({ type: 'error', message: error instanceof LlmError ? error.message : 'Something went wrong while answering. Please try again.' }); }
    finally { release(); response.end(); }
  }
}
