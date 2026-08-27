import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { readFileSync } from 'fs';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

/**
 * Le a chave JWT de duas formas possiveis:
 * - Em producao (Cloud Run + Secret Manager): o conteudo da chave vem
 *   diretamente na variavel de ambiente (JWT_PRIVATE_KEY / JWT_PUBLIC_KEY).
 * - Em desenvolvimento local: le de um arquivo .pem no caminho indicado por
 *   JWT_PRIVATE_KEY_PATH / JWT_PUBLIC_KEY_PATH (ver README - openssl genrsa).
 */
function loadKey(envVarName: string, envPathVarName: string, defaultPath: string): string {
  const direct = process.env[envVarName];
  if (direct) {
    // Secret Manager/CI podem entregar quebras de linha escapadas como "\n" literal
    return direct.includes('\\n') ? direct.replace(/\\n/g, '\n') : direct;
  }
  const path = process.env[envPathVarName] ?? defaultPath;
  return readFileSync(path, 'utf8');
}

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        privateKey: loadKey('JWT_PRIVATE_KEY', 'JWT_PRIVATE_KEY_PATH', './keys/private.pem'),
        publicKey: loadKey('JWT_PUBLIC_KEY', 'JWT_PUBLIC_KEY_PATH', './keys/public.pem'),
        signOptions: { algorithm: 'RS256' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}

