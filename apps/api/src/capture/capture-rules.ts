import { BadRequestException } from '@nestjs/common';
import { dueFrom, ownerFrom } from '../meetings/meeting-rules.js';

/**
 * Universal capture: one request, captured once, classified with reasons, routed only when a person confirms. The classifier is deterministic
 * (words and names in the request); every suggestion carries why it was made and a confidence that is only as high as the signals found.
 */
export const channels = ['QUICK', 'FORM', 'PORTAL'] as const;
export type Channel = (typeof channels)[number];
export type Suggestion = {
  type: 'TASK' | 'DECISION' | 'QUESTION'; title: string; projectId: string | null; ownerId: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'; dueAt: string | null; reasons: string[]; confidence: 'low' | 'medium' | 'high';
};

export function parseCapture(input: unknown): { title: string; content: string; channel: Channel; projectId: string | null; idempotencyKey: string | null } {
  const body = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : null;
  if (!body) throw new BadRequestException('A JSON object is required.');
  const content = typeof body.content === 'string' ? body.content.replace(/\r\n?/g, '\n').trim() : '';
  const title = typeof body.title === 'string' && body.title.trim() ? body.title.trim() : content.split('\n')[0];
  if (!content && !title) throw new BadRequestException('Write what needs doing.');
  if (title.length > 200) throw new BadRequestException('The title can be at most 200 characters.');
  if (content.length > 10_000) throw new BadRequestException('The request can be at most 10,000 characters.');
  const channel = (channels as readonly unknown[]).includes(body.channel) ? body.channel as Channel : 'QUICK';
  const projectId = typeof body.projectId === 'string' && /^[0-9a-f-]{36}$/i.test(body.projectId) ? body.projectId : null;
  const idempotencyKey = typeof body.idempotencyKey === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(body.idempotencyKey) ? body.idempotencyKey : null;
  return { title: title.slice(0, 200), content: content || title, channel, projectId, idempotencyKey };
}

export function classify(text: string, context: { today: Date; projects: { id: string; name: string }[]; members: { userId: string; displayName: string }[]; projectId: string | null }): Suggestion {
  const reasons: string[] = []; let signals = 0;
  const lower = text.toLowerCase();
  let type: Suggestion['type'] = 'TASK';
  if (/\b(decide|decision|approve|sign[- ]?off|choose between)\b/.test(lower)) { type = 'DECISION'; reasons.push('Asks for a decision or approval.'); signals += 1; }
  else if (/\?\s*$/.test(text.trim()) && !/\b(can you|could you|please)\b/.test(lower)) { type = 'QUESTION'; reasons.push('Ends with a question.'); signals += 1; }
  else reasons.push('Reads as a piece of work to do.');
  let projectId = context.projectId;
  if (projectId) { reasons.push('Submitted for this project.'); signals += 1; }
  else {
    const named = context.projects.filter((project) => project.name.length >= 3 && lower.includes(project.name.toLowerCase()));
    if (named.length === 1) { projectId = named[0].id; reasons.push(`Mentions the project “${named[0].name}”.`); signals += 1; }
  }
  const ownerId = ownerFrom(text, context.members);
  if (ownerId) { reasons.push(`Mentions @${context.members.find((member) => member.userId === ownerId)!.displayName.split(/\s+/)[0]}.`); signals += 1; }
  let priority: Suggestion['priority'] = 'MEDIUM';
  if (/\b(urgent|asap|blocker|blocking|immediately|today)\b/.test(lower)) { priority = 'URGENT'; reasons.push('Uses urgent wording.'); signals += 1; }
  else if (/\b(important|high priority|soon)\b/.test(lower)) { priority = 'HIGH'; reasons.push('Says it is important.'); signals += 1; }
  const dueAt = dueFrom(text, context.today);
  if (dueAt) { reasons.push(`Mentions a date: ${dueAt.slice(0, 10)}.`); signals += 1; }
  const title = text.split('\n')[0].replace(/@"[^"]+"|@[\p{L}][\p{L}'-]*/gu, '').replace(/\s{2,}/g, ' ').trim().slice(0, 200);
  return { type, title: title || text.slice(0, 200), projectId, ownerId, priority, dueAt, reasons, confidence: signals >= 3 ? 'high' : signals >= 1 ? 'medium' : 'low' };
}
