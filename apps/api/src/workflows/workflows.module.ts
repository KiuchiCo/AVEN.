import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { ProductivityModule } from '../productivity/productivity.module.js';
import { WorkflowRunner } from './workflow-runner.service.js';
import { WorkflowHooksController, WorkflowsController } from './workflows.controller.js';
import { WorkflowExtrasService } from './workflow-extras.service.js';
import { WorkflowsService } from './workflows.service.js';

@Module({ imports: [ProductivityModule, AiModule], controllers: [WorkflowsController, WorkflowHooksController], providers: [WorkflowsService, WorkflowExtrasService, WorkflowRunner, ClerkAuthGuard], exports: [WorkflowsService, WorkflowExtrasService] })
export class WorkflowsModule {}
