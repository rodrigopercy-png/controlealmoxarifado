import { IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';

export class CreatePecaDto {
  @IsString()
  @IsNotEmpty()
  nome!: string;

  @IsOptional()
  @IsString()
  descricao?: string;

  @IsOptional()
  @IsString()
  marca?: string;

  @IsOptional()
  @IsString()
  categoria?: string;

  @IsUUID()
  unidadeMedidaId!: string;

  @IsNumber()
  @Min(0)
  estoqueMinimo!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  quantidadeInicial?: number;

  // Preenchido automaticamente pelo fluxo de OCR/codigo de barras
  // quando a peca foi encontrada/criada no catalogo global (ver PecasController).
  @IsOptional()
  @IsUUID()
  catalogoId?: string;

  @IsOptional()
  @IsString()
  codigoBarras?: string;
}

export class AjustarEstoqueDto {
  @IsIn(['entrada', 'saida', 'ajuste_positivo', 'ajuste_negativo'])
  tipo!: 'entrada' | 'saida' | 'ajuste_positivo' | 'ajuste_negativo';

  @IsNumber()
  @Min(0.01)
  quantidade!: number;

  @IsOptional()
  @IsString()
  motivo?: string;
}
