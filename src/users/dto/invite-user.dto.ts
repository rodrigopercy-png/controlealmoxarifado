import { IsEmail, IsIn, IsString } from 'class-validator';

export class InviteUserDto {
  @IsEmail()
  email!: string;

  @IsString()
  nome!: string;

  @IsIn(['TENANT_ADMIN', 'USUARIO_PADRAO'])
  roleCodigo!: string;
}
