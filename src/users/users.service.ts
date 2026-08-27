import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { InviteUserDto } from './dto/invite-user.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lista usuarios do tenant atual. Como user_tenant_roles nao tem RLS
   * proprio (a tabela pecas e' que carrega o dado sensivel), filtramos
   * explicitamente por tenantId aqui mesmo.
   */
  async findAllByTenant(tenantId: string) {
    return this.prisma.userTenantRole.findMany({
      where: { tenantId },
      include: { user: true, role: true },
    });
  }

  async invite(tenantId: string, dto: InviteUserDto) {
    const user = await this.prisma.user.upsert({
      where: { email: dto.email },
      update: {},
      create: {
        email: dto.email,
        nome: dto.nome,
        googleSub: `pending:${dto.email}`, // substituido no primeiro login real via Google
      },
    });

    const role = await this.prisma.role.findUniqueOrThrow({
      where: { codigo: dto.roleCodigo },
    });

    return this.prisma.userTenantRole.create({
      data: { userId: user.id, tenantId, roleId: role.id },
    });
  }

  async removeFromTenant(tenantId: string, userId: string) {
    return this.prisma.userTenantRole.delete({
      where: { userId_tenantId: { userId, tenantId } },
    });
  }
}
