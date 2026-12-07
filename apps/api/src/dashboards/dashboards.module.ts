import { Body, Controller, Delete, Get, Module, Param, ParseUUIDPipe, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity as Who } from '../auth/auth.types.js';
import { DashboardsService } from './dashboards.service.js';

const ws = () => Param('workspaceId', new ParseUUIDPipe());
const did = () => Param('dashboardId', new ParseUUIDPipe());

@Controller('workspaces/:workspaceId/dashboards')
@UseGuards(ClerkAuthGuard)
export class DashboardsController {
  constructor(private readonly dashboards: DashboardsService) {}
  @Get() list(@CurrentIdentity() who: Who, @ws() id: string) { return this.dashboards.list(who, id); }
  @Post() create(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.dashboards.create(who, id, body); }
  @Put('order') order(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.dashboards.reorder(who, id, body); }
  @Post('suggest') suggest(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.dashboards.suggest(who, id, body); }
  @Put('home') home(@CurrentIdentity() who: Who, @ws() id: string, @Body() body: unknown) { return this.dashboards.setHome(who, id, body); }
  @Patch(':dashboardId') update(@CurrentIdentity() who: Who, @ws() id: string, @did() dashboardId: string, @Body() body: unknown) { return this.dashboards.update(who, id, dashboardId, body); }
  @Post(':dashboardId/duplicate') duplicate(@CurrentIdentity() who: Who, @ws() id: string, @did() dashboardId: string) { return this.dashboards.duplicate(who, id, dashboardId); }
  @Post(':dashboardId/reset') reset(@CurrentIdentity() who: Who, @ws() id: string, @did() dashboardId: string) { return this.dashboards.reset(who, id, dashboardId); }
  @Delete(':dashboardId') remove(@CurrentIdentity() who: Who, @ws() id: string, @did() dashboardId: string) { return this.dashboards.remove(who, id, dashboardId); }
}

@Module({ controllers: [DashboardsController], providers: [DashboardsService, ClerkAuthGuard], exports: [DashboardsService] })
export class DashboardsModule {}
