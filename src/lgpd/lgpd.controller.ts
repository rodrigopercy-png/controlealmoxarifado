import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { SkipConsentCheck } from '../common/decorators/skip-consent-check.decorator';
import { RequestWithTenant } from '../common/middleware/tenant-context.middleware';
import { LgpdService } from './lgpd.service';
import { PublishTermDto, RegistrarConsentimentoDto } from './dto/lgpd.dto';

@Controller('lgpd')
@UseGuards(JwtAuthGuard)
@SkipConsentCheck() // todo endpoint deste controller precisa funcionar mesmo com consentimento pendente
export class LgpdController {
  constructor(private readonly lgpdService: LgpdService) {}

  /** Publica uma nova versão de termo. Restrito a Super Admin. */
  @Post('termos')
  @UseGuards(RolesGuard)
  @Roles('SUPER_ADMIN')
  publicarTermo(@Body() dto: PublishTermDto) {
    return this.lgpdService.publicarNovaVersao(dto);
  }

  /** Versões atuais de todos os termos (público para qualquer usuário logado). */
  @Get('termos/atuais')
  getTermosAtuais() {
    return this.lgpdService.getTodasVersoesAtuais();
  }

  /** Termos que o usuário logado ainda não aceitou. */
  @Get('consentimentos/pendentes')
  getPendencias(@Req() req: RequestWithTenant) {
    return this.lgpdService.getConsentimentosPendentes(req.tenantContext!.userId);
  }

  /** Registra o aceite de uma versão específica de termo. */
  @Post('consentimentos')
  registrarConsentimento(
    @Req() req: Request & { tenantContext: RequestWithTenant['tenantContext'] },
    @Body() dto: RegistrarConsentimentoDto,
  ) {
    return this.lgpdService.registrarConsentimento({
      usuarioId: req.tenantContext!.userId,
      termoVersaoId: dto.termoVersaoId,
      ipOrigem: req.ip ?? 'desconhecido',
    });
  }

  /** Histórico completo de aceites do usuário logado (transparência/portabilidade). */
  @Get('consentimentos/historico')
  getHistorico(@Req() req: RequestWithTenant) {
    return this.lgpdService.getHistoricoConsentimentos(req.tenantContext!.userId);
  }
}
