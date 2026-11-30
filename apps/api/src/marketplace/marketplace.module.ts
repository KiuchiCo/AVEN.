import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity as Who } from '../auth/auth.types.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { DashboardsModule } from '../dashboards/dashboards.module.js';
import { MissionModule } from '../mission/mission.module.js';
import { ProductivityModule } from '../productivity/productivity.module.js';
import { WorkflowsModule } from '../workflows/workflows.module.js';
import { MarketplaceService } from './marketplace.service.js';

const ws = () => Param('workspaceId', new ParseUUIDPipe());
const key = () => Param('key');

@Controller('workspaces/:workspaceId/marketplace')
@UseGuards(ClerkAuthGuard, RateLimitGuard.strict(120))
export class MarketplaceController {
  constructor(private readonly marketplace: MarketplaceService) {}
  @Get() browse(@CurrentIdentity() who: Who, @ws() id: string, @Query('q') q?: string, @Query('kind') kind?: string) { return this.marketplace.browse(who, id, { q, kind }); }
  @Post('listings') publish(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.marketplace.publish(who, id, body); }
  @Get('listings/:key') preview(@CurrentIdentity() who: Who, @ws() id: string, @key() listing: string) { return this.marketplace.preview(who, id, listing); }
  @Post('listings/:key/install') install(@CurrentIdentity() who: Who, @ws() id: string, @key() listing: string) { return this.marketplace.install(who, id, listing); }
  @Post('listings/:listingId/versions') version(@CurrentIdentity() who: Who, @ws() id: string, @Param('listingId', new ParseUUIDPipe()) listingId: string, @Body() body: unknown) { return this.marketplace.newVersion(who, id, listingId, body); }
  @Post('listings/:listingId/withdraw') withdraw(@CurrentIdentity() who: Who, @ws() id: string, @Param('listingId', new ParseUUIDPipe()) listingId: string) { return this.marketplace.withdraw(who, id, listingId); }
}

/** Moderators are platform staff named in MARKETPLACE_MODERATOR_EMAILS, not workspace roles. */
@Controller('marketplace/moderation')
@UseGuards(ClerkAuthGuard, RateLimitGuard.strict(60))
export class MarketplaceModerationController {
  constructor(private readonly marketplace: MarketplaceService) {}
  @Get() queue(@CurrentIdentity() who: Who) { return this.marketplace.queue(who); }
  @Post(':listingId') moderate(@CurrentIdentity() who: Who, @Param('listingId', new ParseUUIDPipe()) listingId: string, @Body() body: unknown) { return this.marketplace.moderate(who, listingId, body); }
}

@Module({ imports: [ProductivityModule, WorkflowsModule, AiModule, MissionModule, DashboardsModule], controllers: [MarketplaceController, MarketplaceModerationController], providers: [MarketplaceService, ClerkAuthGuard] })
export class MarketplaceModule {}
