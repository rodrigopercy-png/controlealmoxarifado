import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { readFileSync } from 'fs';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        privateKey: readFileSync(
          process.env.JWT_PRIVATE_KEY_PATH ?? './keys/private.pem',
        ),
        publicKey: readFileSync(
          process.env.JWT_PUBLIC_KEY_PATH ?? './keys/public.pem',
        ),
        signOptions: { algorithm: 'RS256' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
