import { BadRequestException, CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Observable } from 'rxjs';

/** NUL and the other C0 control characters (tab, line feed and carriage return are kept: document text needs them), and UTF-16 surrogates that have no partner. PostgreSQL refuses both, which used to surface as a 500. */
const forbidden = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
export const invalidTextMessage = 'Text contains characters that are not allowed.';

/** True if any string (a value or an object key) inside the request data holds a forbidden character. Bounded: a body is at most 4 MB, so the walk is too. */
export function hasForbiddenText(value: unknown, depth = 0): boolean {
  if (typeof value === 'string') return forbidden.test(value);
  if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || depth > 200) return false;
  for (const [key, inner] of Object.entries(value)) if (forbidden.test(key) || hasForbiddenText(inner, depth + 1)) return true;
  return false;
}

/** One check for every route: a JSON body or query string with such characters is answered 400 before any handler or database call. Raw bodies (file upload, payment webhook) are not JSON objects here and are left alone. */
@Injectable()
export class TextGuardInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() === 'http') {
      const request = context.switchToHttp().getRequest<{ body?: unknown; query?: unknown; originalUrl?: string }>();
      if (!request.originalUrl?.includes('/billing/webhook') && (hasForbiddenText(request.body) || hasForbiddenText(request.query))) throw new BadRequestException(invalidTextMessage);
    }
    return next.handle();
  }
}
