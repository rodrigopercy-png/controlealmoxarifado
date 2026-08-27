import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RequestWithTenant } from '../common/middleware/tenant-context.middleware';
import { PecasService } from './pecas.service';
import { CreatePecaDto, AjustarEstoqueDto } from './dto/create-peca.dto';

@Controller('pecas')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PecasController {
  constructor(private readonly pecasService: PecasService) {}

  @Get()
  findAll(@Req() req: RequestWithTenant) {
    const ctx = req.tenantContext!;
    return this.pecasService.findAll(ctx.tenantId!, ctx.isSuperAdmin);
  }

  @Get(':id')
  findOne(@Req() req: RequestWithTenant, @Param('id') id: string) {
    const ctx = req.tenantContext!;
    return this.pecasService.findOne(ctx.tenantId!, ctx.isSuperAdmin, id);
  }

  @Post()
  @Roles('TENANT_ADMIN', 'USUARIO_PADRAO')
  create(@Req() req: RequestWithTenant, @Body() dto: CreatePecaDto) {
    const ctx = req.tenantContext!;
    return this.pecasService.create(ctx.tenantId!, ctx.isSuperAdmin, ctx.userId, dto);
  }

  @Post(':id/movimentacao')
  @Roles('TENANT_ADMIN', 'USUARIO_PADRAO')
  ajustarEstoque(
    @Req() req: RequestWithTenant,
    @Param('id') id: string,
    @Body() dto: AjustarEstoqueDto,
  ) {
    const ctx = req.tenantContext!;
    return this.pecasService.ajustarEstoque(ctx.tenantId!, ctx.isSuperAdmin, ctx.userId, id, dto);
  }
}
