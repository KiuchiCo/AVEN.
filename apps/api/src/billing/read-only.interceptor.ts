import { CallHandler, ExecutionContext, HttpException, Injectable, NestInterceptor } from '@nestjs/common';
import type { Observable } from 'rxjs';
import { EntitlementsService } from './entitlements.service.js';

const changes = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** What stays possible in a read-only workspace: reaching billing to upgrade, and marking things as read. */
const stillAllowed = /\/billing(\/|$)|\/read(-all)?$/;

/**
 * One check for every route: when a workspace is one of the extra ones beyond what its owner's plan allows (see EntitlementsService.allowance),
 * everything in it can still be read but nothing can be changed. Nothing is deleted, so upgrading brings it straight back.
 */
@Injectable()
export class ReadOnlyWorkspaceInterceptor implements NestInterceptor {
  constructor(private readonly entitlements: EntitlementsService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (context.getType() === 'http') {
      const request = context.switchToHttp().getRequest<{ method?: string; originalUrl?: string; params?: { workspaceId?: string } }>();
      const path = (request.originalUrl ?? '').split('?')[0];
      const workspaceId = request.params?.workspaceId;
      if (workspaceId && changes.has(request.method ?? '') && !path.includes('/session/') && !stillAllowed.test(path) && await this.entitlements.isReadOnly(workspaceId)) {
        throw new HttpException({ message: 'This workspace is view-only on your current plan. You can still read everything in it. Upgrade to change it again, or ask the owner to.', code: 'workspace_read_only' }, 403);
      }
    }
    return next.handle();
  }
}
