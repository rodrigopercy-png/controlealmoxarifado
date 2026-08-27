import {
  Body,
  Controller,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { GoogleLoginDto } from './dto/google-login.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RequestWithTenant } from '../common/middleware/tenant-context.middleware';

const COOKIE_BASE_OPTIONS = {
  httpOnly: true, // impede leitura via JavaScript (mitiga XSS)
  secure: process.env.COOKIE_SECURE !== 'false', // HTTPS obrigatorio em producao
  sameSite: 'strict' as const, // mitiga CSRF
  domain: process.env.COOKIE_DOMAIN,
};

// Cookies de refresh/sid ficam restritos a rota de refresh (escopo minimo).
const REFRESH_PATH = '/api/auth/refresh';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('google/callback')
  async googleCallback(
    @Body() dto: GoogleLoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const tokens = await this.authService.loginWithGoogle(dto.idToken, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    this.setSessionCookies(res, tokens);
    return { success: true };
  }

  /**
   * Troca o refresh_token por um novo par de tokens (rotation on use).
   * Precisa do cookie `sid` (jti) + `refresh_token`, ambos HttpOnly e
   * restritos ao path /api/auth/refresh.
   */
  @Post('refresh')
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const jti = req.cookies?.['sid'];
    const refreshToken = req.cookies?.['refresh_token'];

    if (!jti || !refreshToken) {
      throw new UnauthorizedException('Sessao ausente.');
    }

    const tokens = await this.authService.refreshTokens(jti, refreshToken, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    this.setSessionCookies(res, tokens);
    return { success: true };
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  async logout(
    @Req() req: RequestWithTenant,
    @Res({ passthrough: true }) res: Response,
  ) {
    const jti = req.cookies?.['sid'];
    if (jti) {
      await this.authService.revokeSession(jti, 'logout');
    }

    res.clearCookie('access_token', COOKIE_BASE_OPTIONS);
    res.clearCookie('refresh_token', { ...COOKIE_BASE_OPTIONS, path: REFRESH_PATH });
    res.clearCookie('sid', { ...COOKIE_BASE_OPTIONS, path: REFRESH_PATH });
    return { success: true };
  }

  /** "Sair de todos os dispositivos" - revoga todas as sessoes do usuario. */
  @Post('logout-all')
  @UseGuards(JwtAuthGuard)
  async logoutAll(
    @Req() req: RequestWithTenant,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.revokeAllSessions(req.tenantContext!.userId, 'logout');

    res.clearCookie('access_token', COOKIE_BASE_OPTIONS);
    res.clearCookie('refresh_token', { ...COOKIE_BASE_OPTIONS, path: REFRESH_PATH });
    res.clearCookie('sid', { ...COOKIE_BASE_OPTIONS, path: REFRESH_PATH });
    return { success: true };
  }

  private setSessionCookies(
    res: Response,
    tokens: {
      accessToken: string;
      refreshToken: string;
      accessTokenTtl: number;
      refreshTokenTtl: number;
      jti: string;
    },
  ) {
    res.cookie('access_token', tokens.accessToken, {
      ...COOKIE_BASE_OPTIONS,
      maxAge: tokens.accessTokenTtl * 1000,
    });

    res.cookie('refresh_token', tokens.refreshToken, {
      ...COOKIE_BASE_OPTIONS,
      maxAge: tokens.refreshTokenTtl * 1000,
      path: REFRESH_PATH,
    });

    // Cookie auxiliar com o jti, necessario para localizar a sessao no
    // /auth/refresh mesmo depois do access_token expirar. Path restrito
    // pelo mesmo motivo do refresh_token: nao deve trafegar em toda requisicao.
    res.cookie('sid', tokens.jti, {
      ...COOKIE_BASE_OPTIONS,
      maxAge: tokens.refreshTokenTtl * 1000,
      path: REFRESH_PATH,
    });
  }
}
