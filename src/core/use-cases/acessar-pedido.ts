import type { Disciplina } from "@/core/domain/disciplina";
import type { Arquivo, Documento, Revisao } from "@/core/domain/documento";
import { naoEncontrado } from "@/core/domain/erros";
import type { Autoria } from "@/core/domain/eventos";
import type { AcessoAoProjeto } from "@/core/domain/policies";
import type { Submissao } from "@/core/domain/submissao";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { mudarDocumentos } from "./acessar-documentos";
import type { Contexto } from "./contexto";

export interface DadosDoPedido {
  readonly projetoId: string;
  readonly submissaoId: string;
}

export interface PedidoAcessado {
  readonly documento: Documento;
  readonly submissao: Submissao;
  readonly revisao: Revisao;
  /** Os da revisão, de todas as versões. */
  readonly arquivos: readonly Arquivo[];
  /** Todas as do documento. */
  readonly revisoes: readonly Revisao[];
  /** O nome de quem já decidiu o pedido. Nulo se está pendente. */
  readonly quemDecidiu: string | null;
  readonly por: Autoria;
}

/**
 * Para decidir ou cancelar: trava o projeto, confere se a pessoa vê a revisão e só então aplica a política em `exigir`.
 * A situação do pedido quem confere é a mudança.
 */
export async function acessarPedido(
  repositorios: Repositorios,
  contexto: Contexto,
  { projetoId, submissaoId }: DadosDoPedido,
  exigir: (acesso: AcessoAoProjeto, disciplina: Disciplina) => void,
): Promise<PedidoAcessado> {
  const { documentos, usuarios } = repositorios;
  const { usuario, acesso, escopo, disciplinas } = await mudarDocumentos(repositorios, contexto, projetoId);
  const alcancada = await documentos.submissao(escopo, submissaoId);
  if (!alcancada) throw naoEncontrado();
  const { documento, submissao } = alcancada;
  exigir(acesso, disciplinas.find(({ id }) => id === documento.disciplinaId)!);

  const lidas = await documentos.semEscopo.revisoes(documento.id);
  const { revisao, arquivos } = lidas.find((lida) => lida.revisao.id === submissao.revisaoId)!;
  const decisor = submissao.decididaPor === null ? null : await usuarios.porId(submissao.decididaPor);
  return {
    documento,
    submissao,
    revisao,
    arquivos,
    revisoes: lidas.map((lida) => lida.revisao),
    quemDecidiu: decisor?.nome ?? null,
    por: { usuarioId: usuario.id, agora: contexto.agora },
  };
}
