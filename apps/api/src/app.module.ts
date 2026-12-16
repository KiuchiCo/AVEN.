import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ReadOnlyWorkspaceInterceptor } from './billing/read-only.interceptor.js';
import { TextGuardInterceptor } from './common/text-guard.interceptor.js';
import { AiModule } from './ai/ai.module.js';
import { SemanticModule } from './semantic/semantic.module.js';
import { WorkflowsModule } from './workflows/workflows.module.js';
import { BillingModule } from './billing/billing.module.js';
import { ContactModule } from './contact/contact.module.js';
import { DecisionsModule } from './decisions/decisions.module.js';
import { MeetingsModule } from './meetings/meetings.module.js';
import { RadarModule } from './radar/radar.module.js';
import { CaptureModule } from './capture/capture.module.js';
import { PortalModule } from './portal/portal.module.js';
import { WhiteboardsModule } from './whiteboards/whiteboards.module.js';
import { MessagingModule } from './messaging/messaging.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { AuditModule } from './audit/audit.module.js';
import { CalendarSyncModule } from './calendar-sync/calendar-sync.module.js';
import { SharingModule } from './sharing/sharing.module.js';
import { ExportModule } from './export/export.module.js';
import { FavouritesModule } from './favourites/favourites.module.js';
import { SyncedBlocksModule } from './synced-blocks/synced-blocks.module.js';
import { PushModule } from './push/push.module.js';
import { AuthModule } from './auth/auth.module.js';
import { PrismaModule } from './database/prisma.module.js';
import { EmailModule } from './email/email.module.js';
import { FilesModule } from './files/files.module.js';
import { ObservabilityController } from './observability/observability.controller.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { HealthController } from './health.controller.js';
import { ProductivityModule } from './productivity/productivity.module.js';
import { SystemsModule } from './systems/systems.module.js';
import { GraphModule } from './graph/graph.module.js';
import { MemoryModule } from './memory/memory.module.js';
import { PulseModule } from './pulse/pulse.module.js';
import { SchedulingModule } from './scheduling/scheduling.module.js';
import { FocusModule } from './focus/focus.module.js';
import { MissionModule } from './mission/mission.module.js';
import { CommandModule } from './command/command.module.js';
import { ScenarioModule } from './scenario/scenario.module.js';
import { DocumentsIntelModule } from './documents-intel/documents-intel.module.js';
import { LearningModule } from './learning/learning.module.js';
import { DashboardsModule } from './dashboards/dashboards.module.js';
import { GovernanceModule } from './governance/governance.module.js';
import { MarketplaceModule } from './marketplace/marketplace.module.js';
import { ExperienceModule } from './experience/experience.module.js';

@Module({
  imports: [RealtimeModule, PrismaModule, SystemsModule, GraphModule, MemoryModule, PulseModule, SchedulingModule, FocusModule, MissionModule, CommandModule, ScenarioModule, DocumentsIntelModule, LearningModule, DashboardsModule, GovernanceModule, MarketplaceModule, ExperienceModule, AuthModule, ProductivityModule, FilesModule, AiModule, SemanticModule, WorkflowsModule, EmailModule, BillingModule, ContactModule, DecisionsModule, MeetingsModule, RadarModule, CaptureModule, PortalModule, WhiteboardsModule, MessagingModule, AnalyticsModule, AuditModule, CalendarSyncModule, SharingModule, ExportModule, FavouritesModule, SyncedBlocksModule, PushModule],
  controllers: [HealthController, ObservabilityController],
  providers: [{ provide: APP_INTERCEPTOR, useClass: TextGuardInterceptor }, { provide: APP_INTERCEPTOR, useClass: ReadOnlyWorkspaceInterceptor }],
})
export class AppModule {}
