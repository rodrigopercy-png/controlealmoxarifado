import { Injectable } from '@nestjs/common';
import { PrismaService } from '../common/prisma/prisma.service';
import { PublishTermDto } from './dto/lgpd.dto';

const TIPOS_TERMO = ['termos_uso', 'politica_privacidade'] as const;

@Injectable()
export class LgpdService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Publica uma nova versao de um termo (termos de uso ou politica de
   * privacidade). Restrito a Super Admin (ver LgpdController). Nao
   * substitui a versao anterior - cada versao fica preservada para
   * rastreabilidade de qual versao cada usuario aceitou.
   */
  async publicarNovaVersao(dto: PublishTermDto) {
    return this.prisma.termoVersao.create({ data: dto });
  }

  async getVersaoAtual(tipo: 'termos_uso' | 'politica_privacidade') {
    return this.prisma.termoVersao.findFirst({
      where: { tipo },
      orderBy: { publicadoEm: 'desc' },
    });
  }

  async getTodasVersoesAtuais() {
    const resultados = await Promise.all(TIPOS_TERMO.map((tipo) => this.getVersaoAtual(tipo)));
    return resultados.filter((t): t is NonNullable<typeof t> => t !== null);
  }

  /**
   * Registra o aceite. Tabela consentimentos_usuario e' append-only
   * (UPDATE/DELETE revogados para app_role - ver prisma/sql/rls.sql):
   * cada aceite gera uma nova linha, nunca sobrescreve a anterior.
   * Isso preserva o histórico completo exigido pela LGPD (art. 8º, §5º).
   */
  async registrarConsentimento(params: {
    usuarioId: string;
    termoVersaoId: string;
    ipOrigem: string;
  }) {
    return this.prisma.consentimentoUsuario.create({
      data: {
        usuarioId: params.usuarioId,
        termoVersaoId: params.termoVersaoId,
        ipOrigem: params.ipOrigem,
      },
    });
  }

  /**
   * Retorna os tipos de termo (termos_uso, politica_privacidade) cuja
   * versao mais recente o usuario AINDA NAO aceitou. Usado tanto para
   * bloquear acesso (ConsentGuard) quanto para o frontend saber o que
   * exibir no modal de aceite.
   */
  async getConsentimentosPendentes(usuarioId: string): Promise<
    { tipo: string; termoVersaoId: string; versao: string; conteudoUrl: string }[]
  > {
    const versoesAtuais = await this.getTodasVersoesAtuais();

    const aceites = await this.prisma.consentimentoUsuario.findMany({
      where: {
        usuarioId,
        termoVersaoId: { in: versoesAtuais.map((v) => v.id) },
      },
      select: { termoVersaoId: true },
    });
    const idsAceitos = new Set(aceites.map((a: { termoVersaoId: string }) => a.termoVersaoId));

    return versoesAtuais
      .filter((v) => !idsAceitos.has(v.id))
      .map((v) => ({
        tipo: v.tipo,
        termoVersaoId: v.id,
        versao: v.versao,
        conteudoUrl: v.conteudoUrl,
      }));
  }

  /** Histórico completo de aceites do usuário (para tela de "meus dados"/portabilidade). */
  async getHistoricoConsentimentos(usuarioId: string) {
    return this.prisma.consentimentoUsuario.findMany({
      where: { usuarioId },
      include: { termoVersao: true },
      orderBy: { aceitoEm: 'desc' },
    });
  }
}
