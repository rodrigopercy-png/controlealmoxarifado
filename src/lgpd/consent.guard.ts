import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { LgpdService } from './lgpd.service';
import { RequestWithTenant } from '../common/middleware/tenant-context.middleware';
import { SKIP_CONSENT_CHECK_KEY } from '../common/decorators/skip-consent-check.decorator';

/**
 * Aplicado globalmente (ver app.module.ts) em toda rota autenticada, exceto
 * as marcadas com @SkipConsentCheck() - login, refresh, logout e os proprios
 * endpoints de LGPD (senao o usuario nunca conseguiria aceitar o termo para
 * se desbloquear).
 *
 * Fail-safe: se o usuario nao tiver aceitado a versao mais recente de
 * QUALQUER termo obrigatorio, a requisicao e' bloqueada com 403 e o
 * frontend deve redirecionar para a tela de aceite.
 */
@Injectable()
export class ConsentGuard implements CanActivate {
  constructor(
    private readonly lgpdService: LgpdService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_CONSENT_CHECK_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) return true;

    const req = context.switchToHttp().getRequest<RequestWithTenant>();
    const ctx = req.tenantContext;

    if (!ctx) {
      // Sem sessao - deixa o JwtAuthGuard tratar o 401, nao e' responsabilidade deste guard.
      return true;
    }

    const pendencias = await this.lgpdService.getConsentimentosPendentes(ctx.userId);

    if (pendencias.length > 0) {
      throw new ForbiddenException({
        message: 'Existem termos pendentes de aceite.',
        codigo: 'CONSENTIMENTO_PENDENTE',
        pendencias,
      });
    }

    return true;
  }
}
