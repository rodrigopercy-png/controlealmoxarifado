import { Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';
import { v4 as uuidv4 } from 'uuid';
import * as bcrypt from 'bcryptjs';
import { authenticator } from 'otplib';
import * as crypto from 'crypto';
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

  // ============================================================
  // MFA (TOTP) - obrigatorio para SUPER_ADMIN e TENANT_ADMIN
  // ============================================================

  /**
   * Gera um novo secret TOTP para o usuario e o salva CRIPTOGRAFADO em
   * repouso (AES-256-GCM com chave derivada de MFA_ENCRYPTION_KEY). O
   * secret so fica com mfaEnabled=true apos a confirmacao em verifySetup().
   * Retorna a otpauth:// URL para o frontend renderizar o QR code (evita
   * depender de biblioteca de geracao de imagem no backend).
   */
  async setupMfa(userId: string): Promise<{ secret: string; otpauthUrl: string }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });

    const secret = authenticator.generateSecret();
    const otpauthUrl = authenticator.keyuri(
      user.email,
      process.env.MFA_ISSUER ?? 'ControleAlmoxarifado',
      secret,
    );

    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaSecret: this.encryptSecret(secret), mfaEnabled: false },
    });

    return { secret, otpauthUrl };
  }

  /**
   * Confirma o setup inicial: usuario informa o codigo de 6 digitos gerado
   * pelo app autenticador a partir do secret retornado em setupMfa(). Se
   * valido, habilita mfaEnabled=true definitivamente.
   */
  async confirmMfaSetup(userId: string, code: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });

    if (!user.mfaSecret) {
      throw new BadRequestException('Nenhum setup de MFA em andamento. Chame /auth/mfa/setup primeiro.');
    }

    const secret = this.decryptSecret(user.mfaSecret);
    const valido = authenticator.check(code, secret);

    if (!valido) {
      throw new UnauthorizedException('Codigo MFA invalido.');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabled: true },
    });
  }

  /**
   * Verificacao "step-up": usada quando uma acao sensivel exige MFA recente
   * mesmo dentro de uma sessao ja autenticada (ver MfaGuard). Reemite os
   * tokens com o claim mfa_verified=true, criando uma nova sessao.
   */
  async verifyMfaChallenge(
    userId: string,
    code: string,
    claims: SessionClaims,
    meta: { ip?: string; userAgent?: string },
  ): Promise<IssuedTokens> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });

    if (!user.mfaEnabled || !user.mfaSecret) {
      throw new BadRequestException('MFA nao esta habilitado para este usuario.');
    }

    const secret = this.decryptSecret(user.mfaSecret);
    const valido = authenticator.check(code, secret);

    if (!valido) {
      throw new UnauthorizedException('Codigo MFA invalido.');
    }

    return this.issueTokens({ ...claims, mfaVerified: true }, meta);
  }

  /**
   * AES-256-GCM para o secret TOTP em repouso. MFA_ENCRYPTION_KEY deve ter
   * 32 bytes (256 bits) - gerar com: openssl rand -hex 32
   */
  private encryptSecret(plain: string): string {
    const key = this.getMfaEncryptionKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return [iv.toString('hex'), authTag.toString('hex'), encrypted.toString('hex')].join(':');
  }

  private decryptSecret(stored: string): string {
    const key = this.getMfaEncryptionKey();
    const [ivHex, authTagHex, encryptedHex] = stored.split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encryptedHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  private getMfaEncryptionKey(): Buffer {
    const raw = process.env.MFA_ENCRYPTION_KEY;
    if (!raw || raw.length !== 64) {
      throw new Error(
        'MFA_ENCRYPTION_KEY ausente ou invalida. Gerar 32 bytes com: openssl rand -hex 32',
      );
    }
    return Buffer.from(raw, 'hex');
  }
}
