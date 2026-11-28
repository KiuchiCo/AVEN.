import { Module } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { RadarController } from './radar.controller.js';
import { RadarService } from './radar.service.js';

@Module({ controllers: [RadarController], providers: [RadarService, ClerkAuthGuard] })
export class RadarModule {}
