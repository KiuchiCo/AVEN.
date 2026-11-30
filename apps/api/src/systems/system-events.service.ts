import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';

export type SystemEventInput = { workspaceId: string; type: string; entityType: string; entityId: string; actorId?: string | null; data?: Record<string, unknown> };
type Listener = (event: SystemEventInput & { id: string }) => Promise<void> | void;

/**
 * The one record of "something happened" that every intelligence system reacts to: workflow triggers listen here, Pulse reads recent
 * events, and the graph shows them as relationship history. Emitting never throws, so a reaction can never break the change that caused it.
 */
@Injectable()
export class SystemEventsService {
  private readonly logger = new Logger('SystemEvents');
  private readonly listeners: Listener[] = [];

  on(listener: Listener) { this.listeners.push(listener); }

  constructor(private readonly prisma: PrismaService) {}

  async emit(event: SystemEventInput): Promise<void> {
    try {
      const row = await this.prisma.systemEvent.create({ data: { workspaceId: event.workspaceId, type: event.type.slice(0, 40), entityType: event.entityType.slice(0, 16), entityId: event.entityId, actorId: event.actorId ?? null, data: (event.data ?? {}) as Prisma.InputJsonValue } });
      for (const listener of this.listeners) await Promise.resolve(listener({ ...event, id: row.id })).catch((error: unknown) => this.logger.warn(`A listener failed for ${event.type}: ${error instanceof Error ? error.message : error}`));
    } catch (error) {
      this.logger.warn(`Could not record ${event.type}: ${error instanceof Error ? error.message : error}`);
    }
  }

  /** Removes events older than `days` (90 by default). Called by the retention sweep. */
  async prune(days = 90) {
    return (await this.prisma.systemEvent.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - days * 86_400_000) } } })).count;
  }
}
