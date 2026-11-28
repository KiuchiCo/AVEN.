import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { pipeline } from 'node:stream/promises';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity } from '../auth/auth.types.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { PortalService } from './portal.service.js';

type Who = AuthenticatedIdentity;
const id = (name: string) => Param(name, new ParseUUIDPipe());

/** Staff side: managing a project's client spaces. */
@Controller('workspaces/:workspaceId')
@UseGuards(ClerkAuthGuard)
export class ClientSpacesController {
  constructor(private readonly portal: PortalService) {}
  @Get('projects/:projectId/client-spaces') list(@CurrentIdentity() who: Who, @id('workspaceId') ws: string, @id('projectId') projectId: string) { return this.portal.listForProject(who, ws, projectId); }
  @Post('projects/:projectId/client-spaces') create(@CurrentIdentity() who: Who, @id('workspaceId') ws: string, @id('projectId') projectId: string, @Body() body: unknown) { return this.portal.create(who, ws, projectId, body); }
  @Get('client-spaces/:spaceId') detail(@CurrentIdentity() who: Who, @id('workspaceId') ws: string, @id('spaceId') spaceId: string) { return this.portal.detail(who, ws, spaceId); }
  @Post('client-spaces/:spaceId/items') items(@CurrentIdentity() who: Who, @id('workspaceId') ws: string, @id('spaceId') spaceId: string, @Body() body: unknown) { return this.portal.setItems(who, ws, spaceId, body); }
  @Post('client-spaces/:spaceId/invites') @UseGuards(RateLimitGuard.strict(30)) invite(@CurrentIdentity() who: Who, @id('workspaceId') ws: string, @id('spaceId') spaceId: string, @Body() body: unknown) { return this.portal.invite(who, ws, spaceId, body); }
  @Post('client-spaces/:spaceId/people/:personId/revoke') revoke(@CurrentIdentity() who: Who, @id('workspaceId') ws: string, @id('spaceId') spaceId: string, @id('personId') personId: string) { return this.portal.revokePerson(who, ws, spaceId, personId); }
  @Post('client-spaces/:spaceId/close') close(@CurrentIdentity() who: Who, @id('workspaceId') ws: string, @id('spaceId') spaceId: string) { return this.portal.close(who, ws, spaceId); }
}

/** Outside people: their spaces, and only what each one shares. */
@Controller('portal')
@UseGuards(ClerkAuthGuard)
export class PortalController {
  constructor(private readonly portal: PortalService) {}
  @Get('spaces') mine(@CurrentIdentity() who: Who) { return this.portal.mySpaces(who); }
  @Get('invites/:token') invitation(@CurrentIdentity() who: Who, @Param('token') token: string) { return this.portal.invitation(who, token); }
  @Post('invites/:token/accept') @UseGuards(RateLimitGuard.strict(30)) accept(@CurrentIdentity() who: Who, @Param('token') token: string) { return this.portal.accept(who, token); }
  @Get('spaces/:spaceId') view(@CurrentIdentity() who: Who, @id('spaceId') spaceId: string) { return this.portal.view(who, spaceId); }
  @Get('spaces/:spaceId/documents/:documentId') document(@CurrentIdentity() who: Who, @id('spaceId') spaceId: string, @id('documentId') documentId: string) { return this.portal.document(who, spaceId, documentId); }
  @Get('spaces/:spaceId/files/:fileId') async file(@CurrentIdentity() who: Who, @id('spaceId') spaceId: string, @id('fileId') fileId: string, @Res() response: Response) {
    const { stream, headers } = await this.portal.file(who, spaceId, fileId);
    response.set(headers);
    await pipeline(stream, response);
  }
  @Post('spaces/:spaceId/requests') @UseGuards(RateLimitGuard.strict(30)) request(@CurrentIdentity() who: Who, @id('spaceId') spaceId: string, @Body() body: unknown) { return this.portal.request(who, spaceId, body); }
}
