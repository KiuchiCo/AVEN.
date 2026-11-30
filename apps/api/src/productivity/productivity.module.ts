import { CalendarSyncModule } from '../calendar-sync/calendar-sync.module.js';
import { Module } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { ProjectsController } from './projects.controller.js';
import { TasksController } from './tasks.controller.js';
import { ProductivityService } from './productivity.service.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentLibraryService } from './document-library.service.js';
import { CalendarController } from './calendar.controller.js';
import { DatabasesController } from './databases.controller.js';
import { DatabasesService } from './databases.service.js';
import { MilestonesController } from './milestones.controller.js';
import { SearchController } from './search.controller.js';
import { MembersController } from './members.controller.js';
import { ActivityController } from './activity.controller.js';
import { IntelligenceController } from './intelligence.controller.js';
import { IntelligenceService } from './intelligence.service.js';
import { InvitationsController } from './invitations.controller.js';
import { WorkspaceInvitationsService } from './workspace-invitations.service.js';
import { KnowledgeController } from './knowledge.controller.js';
import { KnowledgeService } from './knowledge.service.js';
import { AutomationsController } from './automations.controller.js';
import { AutomationsService } from './automations.service.js';
import { WorkflowTriggersService } from '../workflows/workflow-triggers.service.js';
import { EmailModule } from '../email/email.module.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';
import { DocumentEvents } from './document-events.js';
import { TextSessions } from './text-sessions.js';
import { FilesModule } from '../files/files.module.js';
import { ApiKeyGuard, ApiKeysController, PublicApiController, PublicApiService } from './public-api.js';
import { WorkspaceAdminController } from './workspace-admin.controller.js';
import { TaskCollaborationModule } from './task-collaboration/task-collaboration.module.js';
import { TaskOverviewService } from './task-overview.service.js';

@Module({
  imports: [TaskCollaborationModule, EmailModule, FilesModule, CalendarSyncModule],
  controllers: [PublicApiController, ApiKeysController, WorkspaceAdminController, ProjectsController, TasksController, DocumentsController, CalendarController, DatabasesController, MilestonesController, SearchController, MembersController, ActivityController, IntelligenceController, InvitationsController, KnowledgeController, AutomationsController, DashboardController],
  providers: [PublicApiService, ApiKeyGuard, TaskOverviewService, DocumentLibraryService, DocumentEvents, TextSessions, ProductivityService, DatabasesService, IntelligenceService, WorkspaceInvitationsService, KnowledgeService, AutomationsService, DashboardService, WorkflowTriggersService, ClerkAuthGuard],
  exports: [ProductivityService, IntelligenceService, WorkflowTriggersService],
})
export class ProductivityModule {}
