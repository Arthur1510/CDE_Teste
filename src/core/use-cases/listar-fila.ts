import type { Disciplina } from "@/core/domain/disciplina";
import {
  allowedActionsDaFila,
  exigirVerAprovacoes,
  vinculoAtivo,
  type AcaoDaFila,
  type AllowedActions,
} from "@/core/domain/policies";
import { pedidoPendente } from "@/core/domain/submissao";
import { escopoDeApontamentos } from "@/core/domain/visibilidade";
import type { TipoDeDecisao } from "@/core/ports/documento-repository";
import { acessarDocumentos } from "./acessar-documentos";
import type { Contexto } from "./contexto";
import { lerNomes, montarItem, type ItemDaFila } from "./mostrar-decisao";
import { leitorDe, lerNumeroDaPagina, type ParametrosDaUrl } from "./parametros-da-url";

export const ITENS_POR_PAGINA = 50;

export interface FilaListada {
  readonly tipo: TipoDeDecisao;
  /** Todas as do projeto, para o filtro. */
  readonly disciplinas: readonly Pick<Disciplina, "id" | "codigo" | "nome">[];
  /** A do filtro. Nula: todas. */
  readonly disciplinaId: string | null;
  /** De todas as páginas, nas duas abas e com o mesmo filtro. Pode contar um item decidido durante a consulta. */
  readonly totais: Readonly<Record<TipoDeDecisao, number>>;
  readonly pagina: number;
  readonly porPagina: number;
  /** Vazia depois da última página. */
  readonly itens: readonly ItemDaFila[];
  /** Em lote. As de um só item vêm de `prepararDecisao`. */
  readonly allowedActions: AllowedActions<AcaoDaFila>;
}

/**
 * A tela Aprovações, sem a mesa. Lê da URL `aba`, em que `publicar` traz as compartilhadas e o resto, os pedidos,
 * `disciplina` e `pagina`.
 */
export const listarFila = (
  contexto: Contexto,
  dados: { readonly projetoId: string; readonly parametros?: ParametrosDaUrl },
): Promise<FilaListada> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { documentos, projetos, apontamentos } = repositorios;
    const { projeto, usuario, acesso, escopo, disciplinas } = await acessarDocumentos(
      repositorios,
      contexto,
      dados.projetoId,
    );
    exigirVerAprovacoes(acesso);

    const ler = leitorDe(dados.parametros ?? {});
    const tipo = ler("aba") === "publicar" ? "PUBLICACAO" : "PEDIDO";
    const disciplinaId = disciplinas.find(({ id }) => id === ler("disciplina"))?.id;
    const pagina = lerNumeroDaPagina(ler);
    const { totais, linhas } = await documentos.fila(escopo, { tipo, disciplinaId, pagina, porPagina: ITENS_POR_PAGINA });

    const escopoApont = escopoDeApontamentos(vinculoAtivo(acesso)!, disciplinas);
    const documentoIdsUnicos = [...new Set(linhas.map(({ documento }) => documento.id))];
    const submissoesPendentesIds = linhas.flatMap(({ revisaoId, revisoes }) => {
      const lida = revisoes.find(({ revisao }) => revisao.id === revisaoId);
      const pendente = lida ? pedidoPendente(lida.submissoes) : null;
      return pendente ? [pendente.id] : [];
    });

    const [equipes, apontamentosPorDocEntradas, destinosPorPedido] = await Promise.all([
      projetos.equipes(projeto.id),
      Promise.all(
        documentoIdsUnicos.map(
          async (docId) => [docId, await apontamentos.emAbertoDoDocumento(escopoApont, docId)] as const,
        ),
      ),
      apontamentos.destinosDosPedidos(submissoesPendentesIds),
    ]);

    const apontamentosPorDoc = new Map(apontamentosPorDocEntradas);

    const nomesExtras = [
      ...[...apontamentosPorDoc.values()].flatMap((lista) => lista.map(({ responsavelId }) => responsavelId)),
      ...[...destinosPorPedido.values()].flatMap((lista) =>
        lista.flatMap((destino) =>
          destino.destino === "LIBERAR_VISIBILIDADE" && destino.novoResponsavelId !== null
            ? [destino.novoResponsavelId]
            : [],
        ),
      ),
    ];

    const nomes = await lerNomes(
      repositorios,
      linhas.flatMap(({ revisoes }) => revisoes),
      nomesExtras,
    );
    const por = { usuarioId: usuario.id, agora: contexto.agora };
    return {
      tipo,
      disciplinas: disciplinas.map(({ id, codigo, nome }) => ({ id, codigo, nome })),
      disciplinaId: disciplinaId ?? null,
      totais,
      pagina,
      porPagina: ITENS_POR_PAGINA,
      // Outra pessoa pode ter decidido depois que a consulta escolheu a linha: ela já não é desta aba.
      itens: linhas.flatMap((linha) => {
        const lida = linha.revisoes.find(({ revisao }) => revisao.id === linha.revisaoId);
        const pendente = lida ? pedidoPendente(lida.submissoes) : null;
        const montado = montarItem(linha, {
          disciplinas,
          equipes,
          nomes,
          por,
          apontamentosDoDocumento: apontamentosPorDoc.get(linha.documento.id) ?? [],
          destinosDoPedido: pendente ? (destinosPorPedido.get(pendente.id) ?? []) : [],
        });
        return montado?.troca.tipo === tipo ? [montado.item] : [];
      }),
      allowedActions: allowedActionsDaFila(acesso),
    };
  });
