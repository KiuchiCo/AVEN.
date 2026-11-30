import { Module } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { ProductivityModule } from '../productivity/productivity.module.js';
import { GraphController } from './graph.controller.js';
import { GraphService } from './graph.service.js';

@Module({ imports: [ProductivityModule], controllers: [GraphController], providers: [GraphService, ClerkAuthGuard], exports: [GraphService] })
export class GraphModule {}
