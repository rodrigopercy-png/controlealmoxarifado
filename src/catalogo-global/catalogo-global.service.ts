import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';

/**
 * Este service NAO opera sob contexto de tenant (a tabela catalogo_global_pecas
 * nao tem tenant_id nem RLS - e' dado de referencia compartilhado). Cuidado:
 * nunca armazenar aqui nenhum dado de negocio do tenant (preco, quantidade).
 */
@Injectable()
export class CatalogoGlobalService {
  constructor(private readonly prisma: PrismaService) {}

  async buscarPorCodigoBarras(valor: string) {
    const codigo = await this.prisma.codigoIdentificacaoGlobal.findFirst({
      where: { valor, tipo: 'codigo_barras' },
      include: { catalogo: true },
    });
    return codigo?.catalogo ?? null;
  }

  /**
   * Fuzzy match do texto extraido via OCR contra os nomes ja catalogados,
   * usando a extensao pg_trgm (similarity()). Threshold inicial 0.35 -
   * ajustar com base em dados reais de producao.
   */
  async buscarPorTextoOcr(textoOcr: string, threshold = 0.35) {
    return this.prisma.$queryRaw<
      { id: string; nome_sugerido: string; similaridade: number }[]
    >`
      SELECT id, nome_sugerido, similarity(nome_sugerido, ${textoOcr}) AS similaridade
      FROM catalogo_global_pecas
      WHERE similarity(nome_sugerido, ${textoOcr}) > ${threshold}
      ORDER BY similaridade DESC
      LIMIT 5;
    `;
  }

  async criarEntradaAutomatica(params: {
    nomeSugerido: string;
    marca?: string;
    categoria?: string;
    textoOcrBruto?: string;
    codigoBarras?: string;
    origem: 'auto_ocr' | 'auto_barcode';
  }) {
    return this.prisma.catalogoGlobalPeca.create({
      data: {
        nomeSugerido: params.nomeSugerido,
        marca: params.marca,
        categoria: params.categoria,
        textoOcrBruto: params.textoOcrBruto,
        origem: params.origem,
        ...(params.codigoBarras && {
          codigos: {
            create: [{ tipo: 'codigo_barras', valor: params.codigoBarras }],
          },
        }),
      },
    });
  }
}
