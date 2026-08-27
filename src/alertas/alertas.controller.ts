import { Controller, Get, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@Controller('alertas')
@UseGuards(JwtAuthGuard)
export class AlertasController {
  // Listagem via PrismaService.withTenantContext no service correspondente;
  // omitido aqui por brevidade - seguir o mesmo padrao de PecasController.
  @Get()
  findAll() {
    return { message: 'implementar listagem de alertas do tenant (RLS aplica filtro automaticamente)' };
  }
}
