import { Injectable, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class AlertasService {
  private readonly logger = new Logger(AlertasService.name);

  /**
   * Chamado apos cada movimentacao de estoque (dentro da mesma transacao
   * com contexto de tenant ja setado, por isso recebe `tx`). Verifica se
   * a quantidade ficou abaixo do minimo e registra o alerta.
   *
   * O ENVIO efetivo de e-mail deve ser feito de forma assincrona (fila
   * BullMQ/Redis) para nao travar a transacao principal de escrita -
   * aqui apenas registramos a necessidade do alerta.
   */
  async verificarEDispararAlerta(
    tx: PrismaClient,
    params: { tenantId: string; pecaId: string; quantidadeAtual: number; estoqueMinimo: number },
  ) {
    if (params.quantidadeAtual >= params.estoqueMinimo) {
      return null;
    }

    const alerta = await tx.alertaEstoque.create({
      data: {
        tenantId: params.tenantId,
        pecaId: params.pecaId,
        quantidadeNoMomento: params.quantidadeAtual,
        estoqueMinimoNoMomento: params.estoqueMinimo,
        canal: 'in_app',
      },
    });

    // TODO (proxima etapa): publicar job na fila (BullMQ) para envio de e-mail,
    // referenciando alerta.id. Nao enviar e-mail sincronamente aqui.
    this.logger.warn(
      `Estoque abaixo do minimo: peca=${params.pecaId} tenant=${params.tenantId}`,
    );

    return alerta;
  }
}
