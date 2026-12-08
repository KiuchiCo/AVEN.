import 'reflect-metadata';
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import type { Request, Response } from 'express';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/all-exceptions.filter.js';
import { RateLimitGuard } from './common/rate-limit.guard.js';
import { PostgresRateLimitStore } from './common/rate-limit.store.js';
import { PrismaService } from './database/prisma.service.js';
import { securityHeaders } from './common/security-headers.js';
import { compress } from './common/compress.js';
import { requestLogging } from './common/request-logging.js';
import { reporter } from './observability/error-reporter.js';
import { jobLeases } from './common/job-lease.js';
import { Logger } from '@nestjs/common';
import { JsonLogger } from './observability/json-logger.js';
import { emailSenderWarning, integrationStatus, readApiEnvironment } from './config/api-environment.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

async function bootstrap() {
  const environment = readApiEnvironment();
  reporter.configure({ dsn: environment.monitoring.errorTrackingDsn, url: environment.monitoring.errorReportUrl, token: environment.monitoring.errorReportToken, environment: environment.monitoring.errorTrackingEnvironment, release: environment.monitoring.release });
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false, rawBody: true, ...(environment.isProduction ? { logger: new JsonLogger() } : {}) });
  app.disable('x-powered-by');
  app.set('trust proxy', environment.trustProxy);
  app.use(securityHeaders(environment.isProduction));
  app.use(compress);
  app.use(requestLogging);
  app.useBodyParser('json', { limit: '4mb' });
  app.useGlobalFilters(new AllExceptionsFilter());
  if (environment.rateLimitStore === 'postgres') RateLimitGuard.shared = new PostgresRateLimitStore(app.get(PrismaService));
  app.useGlobalGuards(new RateLimitGuard());
  app.setGlobalPrefix('api/v1');
  app.enableCors({
    origin: environment.webOrigins,
    credentials: true,
    exposedHeaders: ['X-Row-Count', 'X-Truncated', 'Content-Disposition'],
  });

  jobLeases.bind(app.get(PrismaService)); // from here on, timer-driven jobs run on one API instance at a time
  app.enableShutdownHooks();
  // Nest answers an unknown address with the standard error only under /api/v1; anything else would get Express's HTML page. Added after the routes, so it only sees what nothing matched.
  await app.init();
  app.use((request: Request, response: Response) => { response.status(404).json({ statusCode: 404, error: 'Not Found', message: 'This address does not exist.', requestId: response.getHeader('x-request-id') }); });
  await app.listen(environment.apiPort);
  const status = integrationStatus(environment);
  const senderWarning = status.find((item) => item.name === 'Email')?.on ? emailSenderWarning(environment.emailFrom) : undefined;
  if (senderWarning) Logger.warn(senderWarning, 'Integrations');
  Logger.log(`Optional integrations on: ${status.filter((item) => item.on).map((item) => item.name).join(', ') || 'none'}. Off (set the named variables to enable): ${status.filter((item) => !item.on).map((item) => `${item.name} [${item.needs}]`).join('; ') || 'none'}.`, 'Integrations');
}

void bootstrap();
