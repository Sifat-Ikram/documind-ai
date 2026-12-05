import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { Env } from '../../config/env';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Defence in depth against cross-site request forgery on top of the SameSite
 * cookies: a mutating request that a browser marked with an Origin (or a
 * Referer) must come from FRONTEND_URL. Requests without either header come
 * from non-browser clients (cron, curl, server-to-server) and are allowed,
 * because they never carry a victim's cookies automatically.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  private readonly allowed: Set<string>;

  constructor(config: ConfigService<Env, true>) {
    const configured = [
      config.get('FRONTEND_URL', { infer: true }),
      process.env.PUBLIC_ORIGIN,
    ]
      .filter((value): value is string => !!value)
      .map((value) => value.replace(/\/+$/, ''));
    this.allowed = new Set(configured);
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;

    const origin = this.resolveOrigin(req);
    if (!origin) return true;
    if (this.allowed.has(origin)) return true;

    throw new ForbiddenException(
      'This request came from a site that is not allowed to use the API.',
    );
  }

  private resolveOrigin(req: Request): string | null {
    const header = req.headers.origin;
    if (typeof header === 'string' && header.length > 0) {
      return header.replace(/\/+$/, '');
    }
    const referer = req.headers.referer;
    if (typeof referer === 'string' && referer.length > 0) {
      try {
        return new URL(referer).origin;
      } catch {
        return null;
      }
    }
    return null;
  }
}
