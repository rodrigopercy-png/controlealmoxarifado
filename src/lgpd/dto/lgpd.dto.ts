import { IsIn, IsNotEmpty, IsString, IsUrl } from 'class-validator';

export class PublishTermDto {
  @IsIn(['termos_uso', 'politica_privacidade'])
  tipo!: 'termos_uso' | 'politica_privacidade';

  @IsString()
  @IsNotEmpty()
  versao!: string;

  @IsUrl()
  conteudoUrl!: string;
}

export class RegistrarConsentimentoDto {
  @IsString()
  @IsNotEmpty()
  termoVersaoId!: string;
}
