import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
import { v4 as uuidv4 } from 'uuid';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma/prisma.service';

interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  accessTokenTtl: number;
  refreshTokenTtl: number;
  jti: string;
}

interface SessionClaims {
  userId: string;
  tenantId: string | null;
  role: string;
  isSuperAdmin: boolean;
  mfaVerified: boolean;
}

const REFRESH_TOKEN_BCRYPT_ROUNDS = 12;

@Injectable()
export class AuthService {
  private readonly googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Valida o id_token do Google (assinatura, audience, issuer, expiracao) e
   * so entao localiza/cria o usuario. O tenant_id e' sempre resolvido no
   * banco, nunca aceito do cliente.
   */
  async loginWithGoogle(
    googleIdToken: string,
    meta: { ip?: string; userAgent?: string },
  ): Promise<IssuedTokens> {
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

    const vinculo = await this.prisma.userTenantRole.findFirst({
      where: { userId: user.id },
      include: { role: true },
    });

    if (!user.isSuperAdmin && !vinculo) {
      throw new UnauthorizedException(
        'Usuario nao possui vinculo com nenhuma empresa cliente.',
      );
    }

    return this.issueTokens(
      {
        userId: user.id,
        tenantId: vinculo?.tenantId ?? null,
        role: vinculo?.role.codigo ?? 'SUPER_ADMIN',
        isSuperAdmin: user.isSuperAdmin,
        mfaVerified: !user.mfaEnabled,
      },
      meta,
    );
  }

  /**
   * Emite um novo par access_token/refresh_token e persiste o HASH do
   * refresh token (nunca o valor em texto puro) vinculado ao jti do
   * access_token, permitindo revogacao granular por sessao.
   */
  async issueTokens(
    claims: SessionClaims,
    meta: { ip?: string; userAgent?: string },
  ): Promise<IssuedTokens> {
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
    // novo access_token via /auth/refresh. Persistimos apenas o HASH no
    // banco (bcrypt), nunca o valor em texto puro.
    const refreshTokenValue = uuidv4();
    const refreshTokenHash = await bcrypt.hash(refreshTokenValue, REFRESH_TOKEN_BCRYPT_ROUNDS);

    await this.prisma.sessionToken.create({
      data: {
        jti,
        userId: claims.userId,
        refreshTokenHash,
        userAgent: meta.userAgent,
        ipOrigem: meta.ip,
        expiresAt: new Date(Date.now() + refreshTtl * 1000),
      },
    });

    return {
      accessToken,
      refreshToken: refreshTokenValue,
      accessTokenTtl: accessTtl,
      refreshTokenTtl: refreshTtl,
      jti,
    };
  }

  /**
   * Troca um refresh_token valido por um novo par de tokens (rotation on
   * use): a sessao antiga e' revogada e uma nova e' criada. Isso dificulta
   * replay caso o refresh_token tenha sido roubado, pois o uso legitimo
   * subsequente do dono ja vai falhar (sessao antiga revogada) e sinaliza
   * a anomalia.
   */
  async refreshTokens(
    jti: string,
    refreshTokenValue: string,
    meta: { ip?: string; userAgent?: string },
  ): Promise<IssuedTokens> {
    const session = await this.prisma.sessionToken.findUnique({ where: { jti } });

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new UnauthorizedException('Sessao invalida ou expirada.');
    }

    const valido = await bcrypt.compare(refreshTokenValue, session.refreshTokenHash);
    if (!valido) {
      // Possivel replay com token roubado: revoga a sessao imediatamente.
      await this.revokeSession(jti, 'anomaly');
      throw new UnauthorizedException('Refresh token invalido.');
    }

    await this.revokeSession(jti, 'rotation');

    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: session.userId } });
    const vinculo = await this.prisma.userTenantRole.findFirst({
      where: { userId: user.id },
      include: { role: true },
    });

    return this.issueTokens(
      {
        userId: user.id,
        tenantId: vinculo?.tenantId ?? null,
        role: vinculo?.role.codigo ?? 'SUPER_ADMIN',
        isSuperAdmin: user.isSuperAdmin,
        mfaVerified: !user.mfaEnabled,
      },
      meta,
    );
  }

  async revokeSession(jti: string, reason: 'logout' | 'rotation' | 'anomaly' | 'admin') {
    await this.prisma.sessionToken.updateMany({
      where: { jti, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  /** Revoga todas as sessoes ativas de um usuario ("sair de todos os dispositivos"). */
  async revokeAllSessions(userId: string, reason: 'logout' | 'admin' = 'logout') {
    await this.prisma.sessionToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }
}
