import { BadRequestException } from '@nestjs/common';

export const contactTopics = { general: 'General question', sales: 'Plans and pricing', enterprise: 'Enterprise', support: 'Help with my account', privacy: 'Privacy and data' } as const;
export type ContactTopic = keyof typeof contactTopics;
export type ContactMessage = { name: string; email: string; company: string | null; topic: ContactTopic; message: string };

const text = (value: unknown, field: string, max: number, required = true) => {
  const clean = typeof value === 'string' ? value.replace(/\r\n?/g, '\n').trim() : '';
  if (!clean && required) throw new BadRequestException(`Please add your ${field}.`);
  if (clean.length > max) throw new BadRequestException(`Your ${field} can be at most ${max} characters.`);
  if (field !== 'message' && /[\n\u0000-\u001f]/.test(clean)) throw new BadRequestException(`Your ${field} must fit on one line.`);
  return clean;
};

/** Checks a website enquiry. `spam` is true when the hidden field a person never sees was filled in: the caller then accepts it and sends nothing. */
export function parseContact(body: unknown): { spam: boolean; message: ContactMessage } {
  const input = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {};
  const name = text(input.name, 'name', 120);
  const email = text(input.email, 'email address', 320);
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) throw new BadRequestException('Please check your email address.');
  const company = text(input.company, 'company', 160, false) || null;
  const topic = typeof input.topic === 'string' && input.topic in contactTopics ? input.topic as ContactTopic : 'general';
  const message = text(input.message, 'message', 5000);
  if (message.length < 10) throw new BadRequestException('Please tell us a little more (at least 10 characters).');
  return { spam: typeof input.website === 'string' && input.website.trim() !== '', message: { name, email, company, topic, message } };
}
