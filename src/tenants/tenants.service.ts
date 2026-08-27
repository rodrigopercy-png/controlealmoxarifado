import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { CreateTenantDto } from './dto/create-tenant.dto';

/**
 * Escopo: apenas Super Admin acessa este service (ver TenantsController).
 * Nao ha' filtro de tenant_id aqui porque a propria tabela `tenants`
 * e' o nivel acima do isolamento - nao faz sentido RLS nela.
 */
@Injectable()
export class TenantsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.tenant.findMany({ include: { plano: true } });
  }

  findOne(id: string) {
    return this.prisma.tenant.findUniqueOrThrow({ where: { id } });
  }

  create(dto: CreateTenantDto) {
    return this.prisma.tenant.create({ data: dto });
  }

  suspend(id: string) {
    return this.prisma.tenant.update({
      where: { id },
      data: { status: 'suspenso' },
    });
  }

  reactivate(id: string) {
    return this.prisma.tenant.update({
      where: { id },
      data: { status: 'ativo' },
    });
  }
}
