import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';

import { PrismaModule } from './common/prisma/prisma.module';
import { TenantContextMiddleware } from './common/middleware/tenant-context.middleware';

import { AuthModule } from './auth/auth.module';
import { TenantsModule } from './tenants/tenants.module';
import { UsersModule } from './users/users.module';
import { RolesModule } from './roles/roles.module';
import { PecasModule } from './pecas/pecas.module';
import { CatalogoGlobalModule } from './catalogo-global/catalogo-global.module';
import { MovimentacoesModule } from './movimentacoes/movimentacoes.module';
import { AlertasModule } from './alertas/alertas.module';
import { AuditModule } from './audit/audit.module';
import { HealthModule } from './health/health.module';
import { LgpdModule } from './lgpd/lgpd.module';
import { ConsentGuard } from './lgpd/consent.guard';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),

    // Rate limiting global (mitiga forca bruta / scraping / abuso de endpoints)
    ThrottlerModule.forRoot([
      {
        ttl: Number(process.env.THROTTLE_TTL ?? 60) * 1000,
        limit: Number(process.env.THROTTLE_LIMIT ?? 100),
      },
    ]),

    PrismaModule,
    AuthModule,
    TenantsModule,
    UsersModule,
    RolesModule,
    PecasModule,
    CatalogoGlobalModule,
    MovimentacoesModule,
    AlertasModule,
    AuditModule,
    HealthModule,
    LgpdModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ConsentGuard,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // Aplica o contexto de tenant (SET LOCAL app.current_tenant) em toda rota /api/*
    consumer.apply(TenantContextMiddleware).forRoutes('*');
  }
}
