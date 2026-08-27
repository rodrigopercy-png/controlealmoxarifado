import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CatalogoGlobalService } from './catalogo-global.service';

@Controller('catalogo-global')
@UseGuards(JwtAuthGuard)
export class CatalogoGlobalController {
  constructor(private readonly catalogoService: CatalogoGlobalService) {}

  @Get('buscar-por-codigo-barras')
  buscarPorCodigoBarras(@Query('codigo') codigo: string) {
    return this.catalogoService.buscarPorCodigoBarras(codigo);
  }

  @Get('buscar-por-texto-ocr')
  buscarPorTextoOcr(@Query('texto') texto: string) {
    return this.catalogoService.buscarPorTextoOcr(texto);
  }
}
