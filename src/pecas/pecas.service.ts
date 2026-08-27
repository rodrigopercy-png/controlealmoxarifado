import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { AlertasService } from '../alertas/alertas.service';
import { CreatePecaDto, AjustarEstoqueDto } from './dto/create-peca.dto';

@Injectable()
export class PecasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alertasService: AlertasService,
  ) {}

  async findAll(tenantId: string, isSuperAdmin: boolean) {
    return this.prisma.withTenantContext(tenantId, isSuperAdmin, (tx) =>
      tx.peca.findMany({
        where: { tenantId, status: 'ativo' },
        include: { unidadeMedida: true },
        orderBy: { nome: 'asc' },
      }),
    );
  }

  async findOne(tenantId: string, isSuperAdmin: boolean, id: string) {
    return this.prisma.withTenantContext(tenantId, isSuperAdmin, async (tx) => {
      const peca = await tx.peca.findFirst({
        where: { id, tenantId },
        include: { unidadeMedida: true, codigos: true, compatibilidades: true },
      });
      if (!peca) throw new NotFoundException('Peca nao encontrada.');
      return peca;
    });
  }

  /**
   * Cadastro de peca. Se vier catalogoId (resolvido previamente via
   * /catalogo-global/buscar-por-codigo-barras ou buscar-por-texto-ocr),
   * a peca do tenant fica vinculada ao catalogo global, mas o registro
   * de negocio (quantidade, estoque minimo) e' sempre local ao tenant.
   */
  async create(
    tenantId: string,
    isSuperAdmin: boolean,
    userId: string,
    dto: CreatePecaDto,
  ) {
    return this.prisma.withTenantContext(tenantId, isSuperAdmin, async (tx) => {
      const peca = await tx.peca.create({
        data: {
          tenantId,
          catalogoId: dto.catalogoId,
          nome: dto.nome,
          descricao: dto.descricao,
          marca: dto.marca,
          categoria: dto.categoria,
          unidadeMedidaId: dto.unidadeMedidaId,
          estoqueMinimo: dto.estoqueMinimo,
          quantidadeAtual: 0, // sempre comeca em 0; quantidade inicial entra via movimentacao
          createdById: userId,
          ...(dto.codigoBarras && {
            codigos: {
              create: [{ tenantId, tipo: 'codigo_barras', valor: dto.codigoBarras }],
            },
          }),
        },
      });

      // Quantidade inicial (se houver) tambem vira uma movimentacao de "entrada",
      // preservando o principio de que quantidade_atual so muda via ledger.
      if (dto.quantidadeInicial && dto.quantidadeInicial > 0) {
        await this.registrarMovimentacao(tx as any, {
          tenantId,
          pecaId: peca.id,
          usuarioId: userId,
          tipo: 'entrada',
          quantidade: dto.quantidadeInicial,
          motivo: 'Quantidade inicial no cadastro',
          saldoAnterior: 0,
        });
      }

      return tx.peca.findUniqueOrThrow({ where: { id: peca.id } });
    });
  }

  /**
   * Unico ponto de entrada para alterar quantidade de estoque. Nunca expor
   * um endpoint de UPDATE direto em peca.quantidadeAtual.
   */
  async ajustarEstoque(
    tenantId: string,
    isSuperAdmin: boolean,
    userId: string,
    pecaId: string,
    dto: AjustarEstoqueDto,
  ) {
    return this.prisma.withTenantContext(tenantId, isSuperAdmin, async (tx) => {
      const peca = await tx.peca.findFirst({ where: { id: pecaId, tenantId } });
      if (!peca) throw new NotFoundException('Peca nao encontrada.');

      await this.registrarMovimentacao(tx as any, {
        tenantId,
        pecaId,
        usuarioId: userId,
        tipo: dto.tipo,
        quantidade: dto.quantidade,
        motivo: dto.motivo,
        saldoAnterior: Number(peca.quantidadeAtual),
      });

      return tx.peca.findUniqueOrThrow({ where: { id: pecaId } });
    });
  }

  /**
   * Helper interno: calcula novo saldo, insere na tabela append-only
   * movimentacoes_estoque, atualiza peca.quantidadeAtual e verifica alerta -
   * tudo na mesma transacao (atomicidade garantida).
   */
  private async registrarMovimentacao(
    tx: any,
    params: {
      tenantId: string;
      pecaId: string;
      usuarioId: string;
      tipo: string;
      quantidade: number;
      motivo?: string;
      saldoAnterior: number;
    },
  ) {
    const isEntrada = params.tipo === 'entrada' || params.tipo === 'ajuste_positivo';
    const saldoPosterior = isEntrada
      ? params.saldoAnterior + params.quantidade
      : params.saldoAnterior - params.quantidade;

    if (saldoPosterior < 0) {
      throw new Error('Operacao invalida: saldo de estoque nao pode ficar negativo.');
    }

    await tx.movimentacaoEstoque.create({
      data: {
        tenantId: params.tenantId,
        pecaId: params.pecaId,
        usuarioId: params.usuarioId,
        tipo: params.tipo,
        quantidade: params.quantidade,
        motivo: params.motivo,
        saldoAnterior: params.saldoAnterior,
        saldoPosterior,
      },
    });

    const pecaAtualizada = await tx.peca.update({
      where: { id: params.pecaId },
      data: { quantidadeAtual: saldoPosterior },
    });

    await this.alertasService.verificarEDispararAlerta(tx, {
      tenantId: params.tenantId,
      pecaId: params.pecaId,
      quantidadeAtual: saldoPosterior,
      estoqueMinimo: Number(pecaAtualizada.estoqueMinimo),
    });
  }
}
