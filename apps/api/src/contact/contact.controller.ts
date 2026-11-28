import { Body, Controller, HttpCode, Post, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { RateLimitGuard } from '../common/rate-limit.guard.js';
import { readApiEnvironment } from '../config/api-environment.js';
import { renderContactEmail } from '../email/email-templates.js';
import { TransactionalEmail } from '../email/transactional-email.service.js';
import { parseContact } from './contact-rules.js';

/** The public website's contact form. Signed-out by design, so it is tightly limited, checks everything, keeps nothing and only ever writes to CONTACT_INBOX. */
@Controller('contact')
export class ContactController {
  constructor(private readonly email: TransactionalEmail) {}

  @Post()
  @HttpCode(202)
  @UseGuards(RateLimitGuard.strict(5, 10 * 60_000))
  async send(@Body() body: unknown) {
    const { contactInbox } = readApiEnvironment();
    if (!contactInbox || !this.email.available) throw new ServiceUnavailableException('The contact form is not set up yet, so your message could not be sent.');
    const { spam, message } = parseContact(body);
    if (spam) return { received: true };
    const outcome = await this.email.send({ to: contactInbox, ...renderContactEmail(message) });
    if (outcome !== 'sent') throw new ServiceUnavailableException('Your message could not be sent just now. Please try again in a few minutes.');
    return { received: true };
  }
}
