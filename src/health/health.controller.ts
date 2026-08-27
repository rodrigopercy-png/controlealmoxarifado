import { Controller, Get, HttpCode, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { SkipConsentCheck } from '../common/decorators/skip-consent-check.decorator';

@Controller('health')
@SkipConsentCheck()
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Liveness: responde 200 se o processo Node esta de pe, sem tocar em
   * dependencias externas. Usado pelo Cloud Run para saber se deve
   * reiniciar o container.
   */
  @Get('live')
  @HttpCode(200)
  live() {
    return { status: 'ok' };
  }

  /**
   * Readiness: valida conexao com o banco antes de aceitar trafego.
   * Usado no startup probe / readiness probe.
   */
  @Get('ready')
  @HttpCode(200)
  async ready() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', database: 'connected' };
    } catch {
      throw new ServiceUnavailableException({ status: 'error', database: 'unreachable' });
    }
  }
}
