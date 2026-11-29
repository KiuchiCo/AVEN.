import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { ProductivityService } from './productivity.service.js';
import { TaskOverviewService } from './task-overview.service.js';

@Controller('workspaces/:workspaceId/tasks')
@UseGuards(ClerkAuthGuard)
export class TasksController {
  constructor(private readonly productivity: ProductivityService, private readonly overview: TaskOverviewService) {}

  /** My Tasks counted and grouped on the server (see task-overview-rules.ts for the query). */
  @Get('overview')
  overviewOf(@CurrentIdentity() identity: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string, @Query() query: Record<string, unknown>) {
    return this.overview.overview(identity, workspaceId, query);
  }

  /** The next rows of one My Tasks group. */
  @Get('overview/group')
  overviewGroup(@CurrentIdentity() identity: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string, @Query() query: Record<string, unknown>) {
    return this.overview.groupRows(identity, workspaceId, query);
  }

  @Get('labels')
  labels(@CurrentIdentity() identity: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string) {
    return this.productivity.listTaskLabels(identity, workspaceId);
  }

  @Patch('labels')
  renameLabel(@CurrentIdentity() identity: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string, @Body() body: unknown) {
    return this.productivity.renameTaskLabel(identity, workspaceId, body);
  }

  @Delete('labels/:label')
  deleteLabel(@CurrentIdentity() identity: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string, @Param('label') label: string) {
    return this.productivity.deleteTaskLabel(identity, workspaceId, label);
  }

  @Get('views')
  views(@CurrentIdentity() identity: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string) {
    return this.productivity.listTaskViews(identity, workspaceId);
  }

  @Post('views')
  createView(@CurrentIdentity() identity: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string, @Body() body: unknown) {
    return this.productivity.createTaskView(identity, workspaceId, body);
  }

  @Patch('views/:viewId')
  updateView(@CurrentIdentity() identity: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string, @Param('viewId', new ParseUUIDPipe()) viewId: string, @Body() body: unknown) {
    return this.productivity.updateTaskView(identity, workspaceId, viewId, body);
  }

  @Delete('views/:viewId')
  removeView(@CurrentIdentity() identity: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string, @Param('viewId', new ParseUUIDPipe()) viewId: string) {
    return this.productivity.deleteTaskView(identity, workspaceId, viewId);
  }

  @Get()
  async list(
    @CurrentIdentity() identity: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string, @Res({ passthrough: true }) response: Response,
    @Query('label') label?: string, @Query('projectId') projectId?: string, @Query('open') open?: string, @Query('view') view?: string,
  ) {
    if (view !== undefined && view !== 'full' && view !== 'summary') throw new BadRequestException('view must be full or summary.');
    const { tasks, truncated } = await this.productivity.listTasks(identity, workspaceId, { label, projectId, open: open === 'true', view });
    response.setHeader('X-Row-Count', String(tasks.length)); if (truncated) response.setHeader('X-Truncated', 'true');
    return tasks;
  }

  @Patch('bulk')
  bulkUpdate(@CurrentIdentity() identity: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string, @Body() body: unknown) {
    return this.productivity.bulkUpdateTasks(identity, workspaceId, body);
  }

  @Post('bulk/duplicate')
  bulkDuplicate(@CurrentIdentity() identity: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string, @Body() body: unknown) {
    return this.productivity.bulkDuplicateTasks(identity, workspaceId, body);
  }

  @Post('import')
  importTasks(@CurrentIdentity() identity: AuthenticatedIdentity, @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string, @Body() body: unknown) {
    return this.productivity.importTasks(identity, workspaceId, body);
  }

  @Post()
  create(
    @CurrentIdentity() identity: AuthenticatedIdentity,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Body() body: unknown,
  ) {
    return this.productivity.createTask(identity, workspaceId, body);
  }

  @Post(':taskId/duplicate')
  duplicate(
    @CurrentIdentity() identity: AuthenticatedIdentity,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
  ) {
    return this.productivity.duplicateTask(identity, workspaceId, taskId);
  }

  @Patch(':taskId')
  update(
    @CurrentIdentity() identity: AuthenticatedIdentity,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Body() body: unknown,
  ) {
    return this.productivity.updateTask(identity, workspaceId, taskId, body);
  }

  @Delete(':taskId')
  remove(
    @CurrentIdentity() identity: AuthenticatedIdentity,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
  ) {
    return this.productivity.deleteTask(identity, workspaceId, taskId);
  }

  @Put(':taskId/dependencies')
  setDependencies(
    @CurrentIdentity() identity: AuthenticatedIdentity,
    @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string,
    @Param('taskId', new ParseUUIDPipe()) taskId: string,
    @Body() body: unknown,
  ) {
    return this.productivity.setTaskDependencies(identity, workspaceId, taskId, body);
  }
}
