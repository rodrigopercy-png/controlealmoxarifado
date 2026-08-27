import { IsNotEmpty, IsOptional, IsString, Length } from 'class-validator';

export class CreateTenantDto {
  @IsString()
  @IsNotEmpty()
  razaoSocial!: string;

  @IsString()
  @Length(14, 18)
  cnpj!: string;

  @IsOptional()
  @IsString()
  planoId?: string;
}
