import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  /**
   * Executa uma transacao com o contexto de tenant setado via SET LOCAL,
   * garantindo que a policy de RLS do Postgres seja aplicada durante
   * toda a transacao. SET LOCAL vale apenas para a transacao atual,
   * o que elimina risco de vazamento entre requisicoes no connection pool.
   *
   * Nunca chamar queries de negocio fora deste wrapper quando o dado for
   * tenant-scoped (pecas, movimentacoes, alertas, etc).
   */
  async withTenantContext<T>(
    tenantId: string | null,
    isSuperAdmin: boolean,
    callback: (tx: PrismaClient) => Promise<T>,
  ): Promise<T> {
    return this.$transaction(async (tx: Prisma.TransactionClient) => {
      if (tenantId) {
        // Validacao defensiva extra: tenantId SEMPRE vem do JWT ja validado,
        // mas nunca interpolamos string em SQL sem checar o formato antes,
        // como camada adicional contra SQL injection (defesa em profundidade).
        const UUID_REGEX =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!UUID_REGEX.test(tenantId)) {
          throw new Error('tenantId invalido: formato UUID esperado');
        }
        await tx.$executeRawUnsafe(
          `SET LOCAL app.current_tenant = '${tenantId}'`,
        );
      }
      await tx.$executeRawUnsafe(
        `SET LOCAL app.is_super_admin = '${isSuperAdmin ? 'true' : 'false'}'`,
      );
      return callback(tx as unknown as PrismaClient);
    });
  }
}
