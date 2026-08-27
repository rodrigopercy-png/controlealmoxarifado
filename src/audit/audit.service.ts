import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

export type AcaoAuditoria = 'CREATE' | 'UPDATE' | 'DELETE' | 'VIEW' | 'LOGIN' | 'IMPERSONATE';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Tabela audit_logs e' append-only (UPDATE/DELETE revogados via RLS/GRANT
   * para app_role - ver prisma/sql/rls.sql). Nunca chamar update/delete aqui.
   */
  async registrar(params: {
    tenantId: string | null;
    usuarioId: string | null;
    acao: AcaoAuditoria;
    entidade: string;
    entidadeId?: string;
    dadosAntes?: unknown;
    dadosDepois?: unknown;
    ipOrigem?: string;
    userAgent?: string;
  }) {
    return this.prisma.auditLog.create({
      data: {
        tenantId: params.tenantId,
        usuarioId: params.usuarioId,
        acao: params.acao,
        entidade: params.entidade,
        entidadeId: params.entidadeId,
        dadosAntes: params.dadosAntes as any,
        dadosDepois: params.dadosDepois as any,
        ipOrigem: params.ipOrigem,
        userAgent: params.userAgent,
      },
    });
  }

  async listarPorTenant(tenantId: string) {
    return this.prisma.auditLog.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }
}
