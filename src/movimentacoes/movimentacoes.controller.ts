import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RequestWithTenant } from '../common/middleware/tenant-context.middleware';
import { MovimentacoesService } from './movimentacoes.service';

@Controller('movimentacoes')
@UseGuards(JwtAuthGuard)
export class MovimentacoesController {
  constructor(private readonly movimentacoesService: MovimentacoesService) {}

  @Get('peca/:pecaId')
  historicoPorPeca(@Req() req: RequestWithTenant, @Param('pecaId') pecaId: string) {
    const ctx = req.tenantContext!;
    return this.movimentacoesService.historicoPorPeca(ctx.tenantId!, ctx.isSuperAdmin, pecaId);
  }
}
