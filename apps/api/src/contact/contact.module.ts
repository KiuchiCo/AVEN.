import { Module } from '@nestjs/common';
import { EmailModule } from '../email/email.module.js';
import { ContactController } from './contact.controller.js';

@Module({ imports: [EmailModule], controllers: [ContactController] })
export class ContactModule {}
