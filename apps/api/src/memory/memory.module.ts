import { Module } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { MemoryController } from './memory.controller.js';
import { MemoryService } from './memory.service.js';

@Module({ controllers: [MemoryController], providers: [MemoryService, ClerkAuthGuard], exports: [MemoryService] })
export class MemoryModule {}
