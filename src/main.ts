import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  // --- Hardening basico de headers HTTP (OWASP) ---
  app.use(helmet());

  // --- Cookies HttpOnly (necessario para ler o cookie de sessao) ---
  app.use(cookieParser());

  // --- CORS restrito ao frontend conhecido, com credenciais (cookies) ---
  app.enableCors({
    origin: process.env.FRONTEND_URL,
    credentials: true,
  });

  // --- Validacao rigorosa de payloads em todos os endpoints ---
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // remove campos nao esperados do DTO (evita mass assignment)
      forbidNonWhitelisted: true, // rejeita a requisicao se vier campo extra
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.setGlobalPrefix('api', {
    exclude: ['health/live', 'health/ready'],
  });

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`ControleAlmoxarifado API rodando na porta ${port}`);
}

bootstrap();
