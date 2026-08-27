import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { RequestWithTenant } from '../middleware/tenant-context.middleware';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true; // rota sem restricao de role
    }

    const req = context.switchToHttp().getRequest<RequestWithTenant>();
    const ctx = req.tenantContext;

    if (!ctx) {
      throw new ForbiddenException('Contexto de sessao ausente.');
    }

    // Super Admin sempre passa (mas acoes sensiveis devem exigir MFA - ver MfaGuard)
    if (ctx.isSuperAdmin) {
      return true;
    }

    if (!requiredRoles.includes(ctx.role)) {
      throw new ForbiddenException('Voce nao tem permissao para executar esta acao.');
    }

    return true;
  }
}
