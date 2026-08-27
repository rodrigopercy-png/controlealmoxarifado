import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const roles = [
    { codigo: 'SUPER_ADMIN', descricao: 'Administrador global do sistema' },
    { codigo: 'TENANT_ADMIN', descricao: 'Administrador da empresa cliente' },
    { codigo: 'USUARIO_PADRAO', descricao: 'Operador/funcionário da empresa cliente' },
  ];

  for (const role of roles) {
    await prisma.role.upsert({
      where: { codigo: role.codigo },
      update: {},
      create: role,
    });
  }

  const unidades = [
    { codigo: 'UN', descricao: 'Unidade', fatorConversaoBase: 1 },
    { codigo: 'CX', descricao: 'Caixa', fatorConversaoBase: 12 },
    { codigo: 'LT', descricao: 'Litro', fatorConversaoBase: 1 },
    { codigo: 'KIT', descricao: 'Kit', fatorConversaoBase: 1 },
  ];

  for (const unidade of unidades) {
    const existente = await prisma.unidadeMedida.findFirst({ where: { codigo: unidade.codigo } });
    if (!existente) {
      await prisma.unidadeMedida.create({ data: unidade });
    }
  }

  console.log('Seed concluído: roles e unidades de medida criadas.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
