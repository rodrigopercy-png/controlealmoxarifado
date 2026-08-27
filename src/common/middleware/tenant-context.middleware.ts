import { Injectable, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { JwtService } from '@nestjs/jwt';

export interface RequestWithTenant extends Request {
  tenantContext?: {
    userId: string;
    tenantId: string | null;
    role: string;
    isSuperAdmin: boolean;
    mfaVerified: boolean;
  };
}

/**
 * IMPORTANTE (isolamento multi-tenant):
 * O tenant_id usado em toda a aplicacao vem EXCLUSIVAMENTE do JWT validado
 * neste middleware. Nunca de req.params, req.body ou req.query.
 * Isso elimina a classe inteira de vulnerabilidades IDOR por manipulacao de
 * tenant_id na URL/payload - mesmo que o cliente envie um tenant_id diferente,
 * ele e' ignorado.
 *
 * O valor extraido aqui e' o que os Services devem passar para
 * PrismaService.withTenantContext(), que por sua vez aplica SET LOCAL
 * para a policy de RLS do Postgres. Middleware + RLS = defesa em profundidade.
 */
@Injectable()
export class TenantContextMiddleware implements NestMiddleware {
  constructor(private readonly jwtService: JwtService) {}

  use(req: RequestWithTenant, res: Response, next: NextFunction) {
    const token = req.cookies?.['access_token'];

    if (!token) {
      // Sem cookie: segue sem contexto de tenant.
      // Rotas protegidas rejeitarao via JwtAuthGuard antes de chegar no Service.
      return next();
    }

    try {
      const payload = this.jwtService.verify(token, {
        publicKey: this.getPublicKey(),
        algorithms: ['RS256'],
      });

      req.tenantContext = {
        userId: payload.sub,
        tenantId: payload.tenant_id ?? null,
        role: payload.role,
        isSuperAdmin: payload.is_super_admin === true,
        mfaVerified: payload.mfa_verified === true,
      };
    } catch {
      // Token invalido/expirado: nao interrompe aqui, o Guard cuida do 401.
    }

    next();
  }

  private getPublicKey(): string {
    // Carregado do arquivo indicado em JWT_PUBLIC_KEY_PATH (ver JwtStrategy)
    // Mantido simples aqui; producao deve usar um provider compartilhado.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('fs');
    return fs.readFileSync(
      process.env.JWT_PUBLIC_KEY_PATH ?? './keys/public.pem',
      'utf8',
    );
  }
}
