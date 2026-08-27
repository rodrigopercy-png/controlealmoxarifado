import { Module } from '@nestjs/common';
import { PecasService } from './pecas.service';
import { PecasController } from './pecas.controller';
import { CatalogoGlobalModule } from '../catalogo-global/catalogo-global.module';
import { AlertasModule } from '../alertas/alertas.module';

@Module({
  imports: [CatalogoGlobalModule, AlertasModule],
  controllers: [PecasController],
  providers: [PecasService],
  exports: [PecasService],
})
export class PecasModule {}
