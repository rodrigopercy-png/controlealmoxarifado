import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { RequestWithTenant } from '../middleware/tenant-context.middleware';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RequestWithTenant>();

    if (!req.tenantContext) {
      throw new UnauthorizedException('Sessao invalida ou expirada.');
    }

    return true;
  }
}
