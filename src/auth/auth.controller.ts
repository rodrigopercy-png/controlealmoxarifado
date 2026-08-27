import { Body, Controller, Post, Res } from '@nestjs/common';
import { Response } from 'express';
import { AuthService } from './auth.service';
import { GoogleLoginDto } from './dto/google-login.dto';

const COOKIE_BASE_OPTIONS = {
  httpOnly: true, // impede leitura via JavaScript (mitiga XSS)
  secure: process.env.COOKIE_SECURE !== 'false', // HTTPS obrigatorio em producao
  sameSite: 'strict' as const, // mitiga CSRF
  domain: process.env.COOKIE_DOMAIN,
};

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('google/callback')
  async googleCallback(
    @Body() dto: GoogleLoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const tokens = await this.authService.loginWithGoogle(dto.idToken);

    res.cookie('access_token', tokens.accessToken, {
      ...COOKIE_BASE_OPTIONS,
      maxAge: tokens.accessTokenTtl * 1000,
    });

    res.cookie('refresh_token', tokens.refreshToken, {
      ...COOKIE_BASE_OPTIONS,
      maxAge: tokens.refreshTokenTtl * 1000,
      path: '/api/auth/refresh', // restringe o escopo do cookie so a essa rota
    });

    return { success: true };
  }

  @Post('logout')
  async logout(@Res({ passthrough: true }) res: Response) {
    // TODO: revogar o jti/refresh_token no banco (session_tokens) antes de limpar o cookie
    res.clearCookie('access_token', COOKIE_BASE_OPTIONS);
    res.clearCookie('refresh_token', { ...COOKIE_BASE_OPTIONS, path: '/api/auth/refresh' });
    return { success: true };
  }
}
