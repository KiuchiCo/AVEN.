import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Post, Put, UseGuards } from '@nestjs/common';
import { ClerkAuthGuard } from '../auth/clerk-auth.guard.js';
import { CurrentIdentity } from '../auth/current-identity.decorator.js';
import type { AuthenticatedIdentity as Who } from '../auth/auth.types.js';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { ExperienceService } from './experience.service.js';

/** Signed-out website visitors. Their choices are used for the answer and not kept. Called by the web server, so the limit is generous. */
@Controller('public/experience')
export class PublicExperienceController {
  constructor(private readonly experience: ExperienceService) {}
  @Get('registry') registry() { return this.experience.registry(); }
  @Post('resolve') @HttpCode(200) @UseGuards(new RateLimitGuard(1200)) resolve(@Body() body: unknown) { return this.experience.resolveVisitor(body); }
  @Post('events') @HttpCode(204) @UseGuards(new RateLimitGuard(600)) track(@Body() body: unknown) { return this.experience.track(body); }
}

/** A person's own profile. No route takes a user id, so nobody can name someone else's. */
@Controller('experience')
@UseGuards(ClerkAuthGuard)
export class ExperienceController {
  constructor(private readonly experience: ExperienceService) {}
  @Get('profile') get(@CurrentIdentity() who: Who) { return this.experience.get(who); }
  @Put('profile') update(@CurrentIdentity() who: Who, @Body() body: unknown) { return this.experience.update(who, body); }
  @Delete('profile') reset(@CurrentIdentity() who: Who) { return this.experience.reset(who); }
  @Post('resolve') @HttpCode(200) resolve(@CurrentIdentity() who: Who, @Body() body: unknown) { return this.experience.resolveMine(who, body); }
  @Post('propose') @HttpCode(200) propose(@CurrentIdentity() who: Who, @Body() body: unknown) { return this.experience.propose(who, body); }

  @Get('admin/content') content(@CurrentIdentity() who: Who) { return this.experience.content(who); }
  @Put('admin/content') draft(@CurrentIdentity() who: Who, @Body() body: unknown) { return this.experience.saveDraft(who, body); }
  @Post('admin/content/:key') @HttpCode(200) act(@CurrentIdentity() who: Who, @Param('key') key: string, @Body() body: unknown) { return this.experience.act(who, key, body); }
  @Post('admin/preview') @HttpCode(200) preview(@CurrentIdentity() who: Who, @Body() body: unknown) { return this.experience.preview(who, body); }
  @Put('admin/registry') registry(@CurrentIdentity() who: Who, @Body() body: unknown) { return this.experience.saveRegistry(who, body); }
  @Get('admin/events') events(@CurrentIdentity() who: Who) { return this.experience.summary(who); }
}

@Controller('workspaces/:workspaceId/experience')
@UseGuards(ClerkAuthGuard)
export class ExperienceWorkspaceController {
  constructor(private readonly experience: ExperienceService) {}
  @Get('recommendations') recommendations(@CurrentIdentity() who: Who, @Param('workspaceId', new ParseUUIDPipe()) workspaceId: string) { return this.experience.dashboardRecommendations(who, workspaceId); }
}

@Module({ controllers: [PublicExperienceController, ExperienceController, ExperienceWorkspaceController], providers: [ExperienceService, ClerkAuthGuard] })
export class ExperienceModule {}
