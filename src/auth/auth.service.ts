import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '../common/prisma/prisma.service';

interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  accessTokenTtl: number;
  refreshTokenTtl: number;
}

@Injectable()
export class AuthService {
  private readonly googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Passo central do fluxo descrito na arquitetura: valida o id_token do
   * Google (assinatura, audience, issuer, expiracao) e so entao localiza/cria
   * o usuario. O tenant_id e' resolvido no banco, nunca aceito do cliente.
   */
  async loginWithGoogle(googleIdToken: string): Promise<IssuedTokens> {
    const ticket = await this.googleClient.verifyIdToken({
      idToken: googleIdToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email) {
      throw new UnauthorizedException('Token do Google invalido.');
    }

    const user = await this.prisma.user.upsert({
      where: { googleSub: payload.sub },
      update: { email: payload.email },
      create: {
        googleSub: payload.sub,
        email: payload.email,
        nome: payload.name ?? payload.email,
      },
    });

    // Resolve o vinculo padrao (primeiro tenant do usuario).
    // Em cenarios com multiplos tenants por usuario, adaptar para
    // um endpoint de "selecao de empresa" pos-login.
    const vinculo = await this.prisma.userTenantRole.findFirst({
      where: { userId: user.id },
      include: { role: true },
    });

    if (!user.isSuperAdmin && !vinculo) {
      throw new UnauthorizedException(
        'Usuario nao possui vinculo com nenhuma empresa cliente.',
      );
    }

    return this.issueTokens({
      userId: user.id,
      tenantId: vinculo?.tenantId ?? null,
      role: vinculo?.role.codigo ?? 'SUPER_ADMIN',
      isSuperAdmin: user.isSuperAdmin,
      mfaVerified: !user.mfaEnabled, // se MFA nao habilitado ainda, nao bloqueia (fluxo de setup)
    });
  }

  async issueTokens(claims: {
    userId: string;
    tenantId: string | null;
    role: string;
    isSuperAdmin: boolean;
    mfaVerified: boolean;
  }): Promise<IssuedTokens> {
    const jti = uuidv4();
    const accessTtl = Number(process.env.JWT_ACCESS_TOKEN_TTL ?? 900);
    const refreshTtl = Number(process.env.JWT_REFRESH_TOKEN_TTL ?? 604800);

    const accessToken = this.jwt.sign(
      {
        sub: claims.userId,
        tenant_id: claims.tenantId,
        role: claims.role,
        is_super_admin: claims.isSuperAdmin,
        mfa_verified: claims.mfaVerified,
        jti,
      },
      { expiresIn: accessTtl },
    );

    // refresh_token e' opaco (uuid), nao um JWT - so serve para trocar por um
    // novo access_token via /auth/refresh, e fica com HASH salvo no banco
    // (nunca texto puro), permitindo revogacao.
    // TODO (proxima etapa): criar tabela `session_tokens` (jti, user_id,
    // refresh_token_hash, expires_at, revoked_at) via migration Prisma e
    // persistir o hash aqui com bcrypt antes de liberar para producao.
    const refreshTokenValue = uuidv4();

    return {
      accessToken,
      refreshToken: refreshTokenValue,
      accessTokenTtl: accessTtl,
      refreshTokenTtl: refreshTtl,
    };
  }
}
