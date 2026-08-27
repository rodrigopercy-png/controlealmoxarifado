import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

@Injectable()
export class MovimentacoesService {
  constructor(private readonly prisma: PrismaService) {}

  async historicoPorPeca(tenantId: string, isSuperAdmin: boolean, pecaId: string) {
    return this.prisma.withTenantContext(tenantId, isSuperAdmin, (tx) =>
      tx.movimentacaoEstoque.findMany({
        where: { pecaId, tenantId },
        orderBy: { createdAt: 'desc' },
        include: { usuario: { select: { nome: true, email: true } } },
      }),
    );
  }
}
