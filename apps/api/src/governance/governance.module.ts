import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Put, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity as Who } from '../auth/auth.types.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { IntegrationsService } from '../integrations/integrations.service.js';
import { GovernanceService } from './governance.service.js';

const ws = () => Param('workspaceId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId')
@UseGuards(ClerkAuthGuard, RateLimitGuard.strict(60))
export class GovernanceController {
  constructor(private readonly governance: GovernanceService, private readonly integrations: IntegrationsService) {}
  @Get('governance') overview(@CurrentIdentity() who: Who, @ws() id: string) { return this.governance.overview(who, id); }
  @Put('governance/retention') retention(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.governance.setRetention(who, id, body); }
  @Get('governance/export') exportData(@CurrentIdentity() who: Who, @ws() id: string) { return this.governance.exportData(who, id); }
  @Get('integrations') hub(@CurrentIdentity() who: Who, @ws() id: string) { return this.integrations.hub(who, id); }
}

@Module({ controllers: [GovernanceController], providers: [GovernanceService, IntegrationsService, ClerkAuthGuard], exports: [GovernanceService] })
export class GovernanceModule {}
