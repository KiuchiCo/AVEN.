import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity as Who } from '../auth/auth.types.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { MemoryService } from './memory.service.js';

const ws = () => Param('workspaceId', new ParseUUIDPipe());
const mid = () => Param('memoryId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId/memory')
@UseGuards(ClerkAuthGuard, RateLimitGuard.strict(180))
export class MemoryController {
  constructor(private readonly memory: MemoryService) {}
  @Get() list(@CurrentIdentity() who: Who, @ws() id: string, @Query('scope') scope?: string, @Query('status') status?: string, @Query('q') q?: string) { return this.memory.list(who, id, { scope, status, q }); }
  @Post() create(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.memory.create(who, id, body); }
  @Post('scan') scan(@CurrentIdentity() who: Who, @ws() id: string) { return this.memory.scan(who, id); }
  @Get(':memoryId') get(@CurrentIdentity() who: Who, @ws() id: string, @mid() memoryId: string) { return this.memory.get(who, id, memoryId); }
  @Patch(':memoryId') update(@CurrentIdentity() who: Who, @ws() id: string, @mid() memoryId: string, @Body() body: unknown) { return this.memory.update(who, id, memoryId, body); }
  @Post(':memoryId/review') review(@CurrentIdentity() who: Who, @ws() id: string, @mid() memoryId: string, @Body() body: unknown) { return this.memory.review(who, id, memoryId, body); }
  @Post(':memoryId/versions/:version/revert') revert(@CurrentIdentity() who: Who, @ws() id: string, @mid() memoryId: string, @Param('version') version: string) { return this.memory.revert(who, id, memoryId, version); }
  @Delete(':memoryId') remove(@CurrentIdentity() who: Who, @ws() id: string, @mid() memoryId: string) { return this.memory.remove(who, id, memoryId); }
}
