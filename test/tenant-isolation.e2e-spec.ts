import { PrismaService } from '../src/common/prisma/prisma.service';

/**
 * Este teste conecta DIRETAMENTE como `app_role` (a mesma role usada pela
 * aplicacao em producao, sem BYPASSRLS - ver prisma/sql/rls.sql) e prova
 * que a policy de RLS bloqueia o acesso entre tenants mesmo quando a query
 * nao tem nenhum filtro de tenant_id no codigo (simulando um bug no
 * Service/Controller). Esta e' a rede de seguranca final descrita na
 * arquitetura: mesmo que o middleware falhe, o Postgres nao entrega a linha.
 */
describe('Isolamento de Tenant (RLS)', () => {
  const prisma = new PrismaService();

  let tenantAId: string;
  let tenantBId: string;
  let userId: string;
  let unidadeMedidaId: string;
  let pecaTenantAId: string;

  beforeAll(async () => {
    await prisma.onModuleInit();

    const tenantA = await prisma.tenant.create({
      data: { razaoSocial: 'Empresa A Ltda', cnpj: `A-${Date.now()}` },
    });
    const tenantB = await prisma.tenant.create({
      data: { razaoSocial: 'Empresa B Ltda', cnpj: `B-${Date.now()}` },
    });
    tenantAId = tenantA.id;
    tenantBId = tenantB.id;

    const user = await prisma.user.create({
      data: {
        googleSub: `test-sub-${Date.now()}`,
        email: `teste-${Date.now()}@example.com`,
        nome: 'Usuario de Teste',
      },
    });
    userId = user.id;

    const unidade = await prisma.unidadeMedida.create({
      data: { codigo: 'UN', descricao: 'Unidade' },
    });
    unidadeMedidaId = unidade.id;

    // Cria a peca do Tenant A DENTRO do contexto de tenant A (fluxo normal)
    const peca = await prisma.withTenantContext(tenantAId, false, (tx) =>
      tx.peca.create({
        data: {
          tenantId: tenantAId,
          nome: 'Filtro de óleo pesado',
          unidadeMedidaId,
          createdById: userId,
        },
      }),
    );
    pecaTenantAId = peca.id;
  });

  afterAll(async () => {
    // Limpeza best-effort (contexto super admin para poder apagar entre tenants)
    await prisma.withTenantContext(null, true, async (tx) => {
      await tx.peca.deleteMany({ where: { tenantId: { in: [tenantAId, tenantBId] } } });
    });
    await prisma.tenant.deleteMany({ where: { id: { in: [tenantAId, tenantBId] } } });
    await prisma.user.delete({ where: { id: userId } });
    await prisma.unidadeMedida.delete({ where: { id: unidadeMedidaId } });
    await prisma.onModuleDestroy();
  });

  it('NÃO deve retornar a peça do Tenant A quando o contexto é do Tenant B', async () => {
    const resultado = await prisma.withTenantContext(tenantBId, false, (tx) =>
      // Query SEM filtro de tenant_id no código - simula um bug no Service.
      // A policy de RLS deve bloquear mesmo assim.
      tx.peca.findMany({ where: { id: pecaTenantAId } }),
    );

    expect(resultado).toHaveLength(0);
  });

  it('DEVE retornar a peça quando o contexto é do próprio Tenant A', async () => {
    const resultado = await prisma.withTenantContext(tenantAId, false, (tx) =>
      tx.peca.findMany({ where: { id: pecaTenantAId } }),
    );

    expect(resultado).toHaveLength(1);
    expect(resultado[0].id).toBe(pecaTenantAId);
  });

  it('NÃO deve retornar nenhuma peça quando nenhum contexto de tenant é setado (fail-closed)', async () => {
    const resultado = await prisma.withTenantContext(null, false, (tx) =>
      tx.peca.findMany({ where: { id: pecaTenantAId } }),
    );

    expect(resultado).toHaveLength(0);
  });

  it('Super Admin (bypass explícito) DEVE conseguir ver a peça de qualquer tenant', async () => {
    const resultado = await prisma.withTenantContext(tenantBId, true, (tx) =>
      tx.peca.findMany({ where: { id: pecaTenantAId } }),
    );

    expect(resultado).toHaveLength(1);
  });

  it('tentativa de manipular tenantId com valor não-UUID deve ser rejeitada antes de chegar ao banco', async () => {
    await expect(
      prisma.withTenantContext("'; DROP TABLE pecas; --", false, (tx) =>
        tx.peca.findMany(),
      ),
    ).rejects.toThrow(/tenantId invalido/);
  });
});
