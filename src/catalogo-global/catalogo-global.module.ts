import { Module } from '@nestjs/common';
import { CatalogoGlobalService } from './catalogo-global.service';
import { CatalogoGlobalController } from './catalogo-global.controller';

@Module({
  controllers: [CatalogoGlobalController],
  providers: [CatalogoGlobalService],
  exports: [CatalogoGlobalService],
})
export class CatalogoGlobalModule {}
