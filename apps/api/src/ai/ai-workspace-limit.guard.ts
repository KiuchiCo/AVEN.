import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { readApiEnvironment } from '../config/api-environment.js';
import { metrics } from '../observability/metrics.js';

/**
 * A per-minute allowance for all the AI requests of one workspace together, on top of the per-account limit and the cap on answers running
 * at once. It stops one workspace (many members, a script, a loop) from hammering the model provider. Counted in the shared store when
 * there is one, otherwise per API instance. A store that fails falls back to this instance's count rather than refusing (the per-account
 * strict guard already refuses when the store is down). Set it with AI_WORKSPACE_REQUESTS_PER_MINUTE.
 */
@Injectable()
export class AiWorkspaceLimitGuard implements CanActivate {
  private readonly local = new Map<string, { count: number; resetAt: number }>();
  /** For tests: a fixed limit and clock instead of the environment and the real time. */
  static limitOverride: number | null = null;
  static now: () => number = Date.now;

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const workspaceId = String((request.params as Record<string, string> | undefined)?.workspaceId ?? '');
    if (!workspaceId) return true;
    const limit = AiWorkspaceLimitGuard.limitOverride ?? readApiEnvironment().aiRouting.workspacePerMinute;
    const now = AiWorkspaceLimitGuard.now(); const windowMs = 60_000; const key = `ai-ws:${workspaceId}`;
    let hit: { count: number; resetAt: number };
    try { hit = RateLimitGuard.shared ? await RateLimitGuard.shared.hit(key, windowMs, now) : this.count(key, now, windowMs); } catch { hit = this.count(key, now, windowMs); }
    if (hit.count > limit) {
      metrics.inc('rate_limit_rejections_total', { scope: 'ai-workspace' });
      http.getResponse<Response>().setHeader('Retry-After', Math.max(1, Math.ceil((hit.resetAt - now) / 1000)));
      throw new HttpException({ message: `This workspace has made a lot of AI requests in the last minute (more than ${limit}). Please wait a moment and try again.`, code: 'ai_workspace_rate_limited', params: { limit } }, HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }

  private count(key: string, now: number, windowMs: number) {
    let entry = this.local.get(key);
    if (!entry || entry.resetAt <= now) { entry = { count: 0, resetAt: now + windowMs }; this.local.set(key, entry); if (this.local.size > 5000) for (const [name, value] of this.local) if (value.resetAt <= now) this.local.delete(name); }
    entry.count += 1;
    return entry;
  }
}
