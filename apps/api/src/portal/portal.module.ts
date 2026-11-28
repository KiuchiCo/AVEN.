import { Module } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CaptureModule } from '../capture/capture.module.js';
import { EmailModule } from '../email/email.module.js';
import { FilesModule } from '../files/files.module.js';
import { ClientSpacesController, PortalController } from './portal.controller.js';
import { PortalService } from './portal.service.js';

@Module({ imports: [CaptureModule, FilesModule, EmailModule], controllers: [ClientSpacesController, PortalController], providers: [PortalService, ClerkAuthGuard] })
export class PortalModule {}
