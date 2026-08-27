import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { RequestWithTenant } from '../middleware/tenant-context.middleware';

/**
 * Aplicar em rotas de alto privilegio (ex.: exclusao em massa, exportacao de
 * dados, alteracao de permissoes, impersonation). Exige que o claim
 * mfa_verified do JWT esteja true - esse claim tem TTL proprio e mais curto
 * que o access_token, forcando reverificacao periodica (step-up auth).
 */
@Injectable()
export class MfaGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RequestWithTenant>();
    const ctx = req.tenantContext;

    if (!ctx?.mfaVerified) {
      throw new ForbiddenException(
        'Esta acao exige verificacao MFA recente. Reautentique com seu segundo fator.',
      );
    }

    return true;
  }
}
