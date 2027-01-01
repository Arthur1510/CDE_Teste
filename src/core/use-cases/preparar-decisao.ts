import { arquivosDaVersao, revisaoVigente, type EstadoDaRevisao } from "@/core/domain/documento";
import { naoEncontrado } from "@/core/domain/erros";
import {
  allowedActionsDoFluxo,
  exigirVerAprovacoes,
  vinculoAtivo,
  type AcaoDoFluxo,
  type AllowedActions,
} from "@/core/domain/policies";
import { pedidoPendente, situacaoDoPedido } from "@/core/domain/submissao";
import { escopoDeApontamentos } from "@/core/domain/visibilidade";
import { mostrarArquivo, type ArquivoExibido } from "./abrir-documento";
import { acessarParaPrever } from "./acessar-documentos";
import type { Contexto } from "./contexto";
import { informarMudancaDeAcesso, type MudancaInformada } from "./informar-mudanca-de-acesso";
import { citar, lerNomes, montarItem, type ItemDaFila } from "./mostrar-decisao";

export interface DecisaoPreparada extends ItemDaFila {
  /** Os da versão atual, na ordem do catálogo. */
  readonly arquivos: readonly ArquivoExibido[];
  /** A mais nova entre as outras compartilhadas e publicadas: a que as pessoas usam hoje. */
  readonly valendo: { readonly rxx: string; readonly estado: EstadoDaRevisao } | null;
  /** Se for aprovada ou publicada. Devolver não muda o que ninguém vê. */
  readonly acesso: {
    /** Quem passa a ver esta revisão e quem deixa de vê-la. */
    readonly daRevisao: MudancaInformada;
    /** Quem deixa de ver a que vai para Arquivado. Nula se nenhuma vai. */
    readonly daArquivada: MudancaInformada | null;
  };
  readonly allowedActions: AllowedActions<AcaoDoFluxo>;
}

/** A mesa de decisão de um item da fila, e a confirmação na página do documento. Nula se já não há o que decidir. */
export const prepararDecisao = (
  contexto: Contexto,
  { projetoId, revisaoId }: { readonly projetoId: string; readonly revisaoId: string },
): Promise<DecisaoPreparada | null> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { documentos, projetos, apontamentos } = repositorios;
    const acessado = await acessarParaPrever(repositorios, contexto, projetoId);
    const { projeto, usuario, acesso, escopo, disciplinas, dadosDaVisibilidade: dados } = acessado;
    exigirVerAprovacoes(acesso);
    const documento = await documentos.documentoDaRevisao(escopo, revisaoId);
    if (!documento) throw naoEncontrado();

    const revisoes = await documentos.versoesInternas(escopo, documento.id);
    const lidaDaRevisao = revisoes.find((lida) => lida.revisao.id === revisaoId)!;
    const pendente = pedidoPendente(lidaDaRevisao.submissoes);
    const escopoApont = escopoDeApontamentos(vinculoAtivo(acesso)!, disciplinas);
    const [equipes, apontamentosDoDocumento, destinosDoPedido] = await Promise.all([
      projetos.equipes(projeto.id),
      apontamentos.emAbertoDoDocumento(escopoApont, documento.id),
      pendente ? apontamentos.destinosDoPedido(pendente.id) : Promise.resolve([]),
    ]);
    const nomesExtras = [
      ...apontamentosDoDocumento.map(({ responsavelId }) => responsavelId),
      ...destinosDoPedido.flatMap((destino) =>
        destino.destino === "LIBERAR_VISIBILIDADE" && destino.novoResponsavelId !== null
          ? [destino.novoResponsavelId]
          : [],
      ),
    ];
    const nomes = await lerNomes(repositorios, revisoes, nomesExtras);
    const por = { usuarioId: usuario.id, agora: contexto.agora };
    const montado = montarItem(
      { documento, revisaoId, revisoes },
      { disciplinas, equipes, nomes, por, apontamentosDoDocumento, destinosDoPedido },
    );
    if (!montado) return null;

    const { item, troca } = montado;
    const { revisao, arquivos, submissoes } = lidaDaRevisao;
    const compararAcesso = (antes: EstadoDaRevisao, depois: EstadoDaRevisao) => {
      const com = (estado: EstadoDaRevisao) => ({ dados, documentos: [{ documento, revisoes: [{ id: revisaoId, estado }] }] });
      return informarMudancaDeAcesso(repositorios, contexto, acessado, com(antes), com(depois));
    };
    const outras = revisoes.map((lida) => lida.revisao).filter(({ id }) => id !== revisaoId);
    const valendo = revisaoVigente(outras);
    return {
      ...item,
      arquivos: arquivosDaVersao(arquivos, revisao.versaoAtual).map(mostrarArquivo),
      valendo: valendo && citar(valendo),
      acesso: {
        daRevisao: await compararAcesso(revisao.estado, troca.depois.estado),
        // A anterior estava no estado em que esta entra.
        daArquivada: troca.arquivada && (await compararAcesso(troca.depois.estado, troca.arquivada.estado)),
      },
      allowedActions: allowedActionsDoFluxo(
        acesso,
        disciplinas.find(({ id }) => id === documento.disciplinaId)!,
        { estado: revisao.estado, pedido: situacaoDoPedido(revisao, submissoes) },
      ),
    };
  });
