import {
  normalizarVisibilidade,
  validarResponsavelDoApontamento,
  type ApontamentoDeProjeto,
} from "./apontamento";
import { arquivosDaVersao, type Arquivo, type Revisao } from "./documento";
import { conflito, conflitoComDecisaoAnterior, invalido } from "./erros";
import type { Autoria } from "./eventos";
import type { Membro } from "./membro";
import { exigirTextoLongo, lerTextoLongo } from "./nome";
import { codigoDaRevisao } from "./padrao-nomenclatura";

export type SituacaoDaSubmissao = "PENDENTE" | "APROVADA" | "DEVOLVIDA" | "CANCELADA";

/** O pedido para compartilhar uma versão. Publicar não tem pedido. */
export interface Submissao {
  readonly id: string;
  readonly projetoId: string;
  readonly revisaoId: string;
  /** A que a coordenação avalia: com o pedido pendente, a revisão não muda. */
  readonly versao: number;
  readonly situacao: SituacaoDaSubmissao;
  /** Até a aprovação, só quem `podeVerVersoesInternas` o lê; depois, todos os que veem a revisão. */
  readonly oQueMudou: string | null;
  readonly pedidaPor: string;
  readonly pedidaEm: Date;
  /** Nulos só enquanto está pendente. Também dizem quem cancelou. */
  readonly decididaPor: string | null;
  readonly decididaEm: Date | null;
  /** Só na devolvida. */
  readonly motivo: string | null;
}

export const pedidoPendente = <T extends Pick<Submissao, "situacao">>(submissoes: readonly T[]): T | null =>
  submissoes.find(({ situacao }) => situacao === "PENDENTE") ?? null;

/** Uma revisão tem no máximo um. As que saíram do `WIP` antes da F03 não têm nenhum. */
export const pedidoAprovado = <T extends Pick<Submissao, "situacao">>(submissoes: readonly T[]): T | null =>
  submissoes.find(({ situacao }) => situacao === "APROVADA") ?? null;

/** `submissoes`: as da revisão. `versao`: a que a pessoa tinha à vista. */
export function pedirAprovacao(
  revisao: Pick<Revisao, "id" | "numero" | "estado" | "versaoAtual">,
  submissoes: readonly Pick<Submissao, "situacao">[],
  dados: Pick<Submissao, "projetoId" | "versao"> & { readonly oQueMudou?: string },
  { usuarioId, agora }: Autoria,
): Submissao {
  const rxx = codigoDaRevisao(revisao.numero);
  if (revisao.estado !== "WIP") {
    throw conflito(`Só se pede aprovação de uma revisão em WIP, e a ${rxx} não está em WIP.`);
  }
  if (pedidoPendente(submissoes)) throw conflito(`A ${rxx} já espera a decisão da coordenação.`);
  if (dados.versao !== revisao.versaoAtual) {
    throw conflito(
      `A ${rxx} mudou, e a versão atual é a v${revisao.versaoAtual}. Confira-a antes de pedir aprovação.`,
    );
  }
  return {
    id: crypto.randomUUID(),
    projetoId: dados.projetoId,
    revisaoId: revisao.id,
    versao: dados.versao,
    situacao: "PENDENTE",
    oQueMudou: lerTextoLongo(dados.oQueMudou ?? "", "oQueMudou"),
    pedidaPor: usuarioId,
    pedidaEm: agora,
    decididaPor: null,
    decididaEm: null,
    motivo: null,
  };
}

type Decisao = Exclude<SituacaoDaSubmissao, "PENDENTE">;

const O_QUE_HOUVE: Readonly<Record<Decisao, string>> = {
  APROVADA: "Já aprovada",
  DEVOLVIDA: "Já devolvida",
  CANCELADA: "Pedido já cancelado",
};

function exigirPendente({ situacao }: Submissao, quemDecidiu: string | null): void {
  if (situacao !== "PENDENTE") throw conflitoComDecisaoAnterior(O_QUE_HOUVE[situacao], quemDecidiu);
}

const decidir = (submissao: Submissao, situacao: Decisao, { usuarioId, agora }: Autoria): Submissao => ({
  ...submissao,
  situacao,
  decididaPor: usuarioId,
  decididaEm: agora,
});

/**
 * Nas três decisões, `quemDecidiu` é o nome de `decididaPor`, para dizê-lo a quem chega depois. Nulo se o pedido está
 * pendente.
 */
export function aprovarPedido(submissao: Submissao, por: Autoria, quemDecidiu: string | null): Submissao {
  exigirPendente(submissao, quemDecidiu);
  return decidir(submissao, "APROVADA", por);
}

export function cancelarPedido(submissao: Submissao, por: Autoria, quemDecidiu: string | null): Submissao {
  exigirPendente(submissao, quemDecidiu);
  return decidir(submissao, "CANCELADA", por);
}

export const lerMotivoDaDevolucao = (motivo: string): string =>
  exigirTextoLongo(motivo, "motivo", "Diga o que precisa ser corrigido.");

export function devolverPedido(
  submissao: Submissao,
  motivo: string,
  por: Autoria,
  quemDecidiu: string | null,
): Submissao {
  exigirPendente(submissao, quemDecidiu);
  return { ...decidir(submissao, "DEVOLVIDA", por), motivo: lerMotivoDaDevolucao(motivo) };
}

export const LIMITE_DE_DECISOES = 50;

export function conferirTamanhoDoLote({ length }: readonly unknown[]): void {
  if (length === 0) throw invalido("Selecione ao menos um item.", "itens");
  if (length > LIMITE_DE_DECISOES) throw invalido(`Decida até ${LIMITE_DE_DECISOES} itens de cada vez.`, "itens");
}

/**
 * A última decisão antes do pedido, se foi uma devolução: quem decide confere se o que faltava foi corrigido, também se
 * a correção veio em outra revisão. `doDocumento`: as submissões de todas as revisões.
 */
export function devolucaoAnterior<T extends Pick<Submissao, "id" | "situacao" | "pedidaEm">>(
  { id, pedidaEm }: Pick<Submissao, "id" | "pedidaEm">,
  doDocumento: readonly T[],
): T | null {
  const [ultima] = doDocumento
    .filter((outra) => outra.id !== id && outra.pedidaEm.getTime() <= pedidaEm.getTime())
    .filter(({ situacao }) => situacao === "APROVADA" || situacao === "DEVOLVIDA")
    .toSorted((uma, outra) => outra.pedidaEm.getTime() - uma.pedidaEm.getTime());
  return ultima?.situacao === "DEVOLVIDA" ? ultima : null;
}

export type SituacaoDoPedido = "PENDENTE" | "DEVOLVIDO" | "SEM_PEDIDO";

/** `submissoes`: as da revisão. Nula fora do `WIP`. Só para quem `podeVerVersoesInternas`. */
export function situacaoDoPedido(
  { estado, versaoAtual }: Pick<Revisao, "estado" | "versaoAtual">,
  submissoes: readonly Pick<Submissao, "situacao" | "versao" | "pedidaEm">[],
): SituacaoDoPedido | null {
  if (estado !== "WIP") return null;
  if (pedidoPendente(submissoes)) return "PENDENTE";
  const [ultima] = submissoes.toSorted((uma, outra) => outra.pedidaEm.getTime() - uma.pedidaEm.getTime());
  return ultima?.situacao === "DEVOLVIDA" && ultima.versao === versaoAtual ? "DEVOLVIDO" : "SEM_PEDIDO";
}

/**
 * Quem coordena hoje pode ter pedido a aprovação ou enviado o conteúdo quando era projetista. Não impede a decisão: a
 * tela avisa, e o evento registra. `submissao`: nula se a revisão nunca teve uma. `arquivos`: os da revisão, de todas
 * as versões.
 */
export const temConteudoProprio = (
  usuarioId: string,
  submissao: Pick<Submissao, "pedidaPor"> | null,
  { versaoAtual }: Pick<Revisao, "versaoAtual">,
  arquivos: readonly Pick<Arquivo, "formato" | "versaoInterna" | "autorId">[],
): boolean =>
  submissao?.pedidaPor === usuarioId ||
  arquivosDaVersao(arquivos, versaoAtual).some(({ autorId }) => autorId === usuarioId);

/** Destino agendado no pedido de aprovação; só é aplicado atomicamente quando a coordenação aprova. */
export type DestinoDeApontamentoNoPedido =
  | {
      readonly apontamentoId: string;
      readonly destino: "RESOLVER";
    }
  | {
      readonly apontamentoId: string;
      readonly destino: "LIBERAR_VISIBILIDADE";
      readonly novaVisibilidade: "EQUIPES_SELECIONADAS" | "TODAS_EQUIPES";
      readonly novasEquipesIds: readonly string[];
      readonly novoResponsavelId: string | null;
    };

export interface ContextoDestinosNoPedido {
  readonly projetoId: string;
  readonly equipeDaDisciplinaId: string | null;
  readonly apontamentosEmAberto: readonly Pick<ApontamentoDeProjeto, "id" | "status" | "visibilidade">[];
  readonly equipesDoProjetoIds: ReadonlySet<string>;
  readonly membrosAtivosPorUsuarioId: ReadonlyMap<string, Membro>;
}

/** Valida e normaliza os destinos escolhidos ao pedir aprovação. */
export function validarDestinosNoPedido(
  destinos: readonly DestinoDeApontamentoNoPedido[],
  contexto: ContextoDestinosNoPedido,
): DestinoDeApontamentoNoPedido[] {
  const vistos = new Set<string>();
  const porId = new Map(contexto.apontamentosEmAberto.map((item) => [item.id, item]));
  const resultado: DestinoDeApontamentoNoPedido[] = [];

  for (const item of destinos) {
    if (vistos.has(item.apontamentoId)) {
      throw invalido("Cada apontamento pode ter apenas um destino no pedido.", "destinos");
    }
    vistos.add(item.apontamentoId);

    const apontamento = porId.get(item.apontamentoId);
    if (!apontamento) {
      throw conflito("Um dos apontamentos escolhidos não está mais em aberto neste documento.", "destinos");
    }

    if (item.destino === "RESOLVER") {
      if (apontamento.status !== "ABERTO" && apontamento.status !== "EM_ANDAMENTO") {
        throw conflito("Só apontamentos abertos ou em andamento podem ser marcados como resolvidos nesta revisão.", "destinos");
      }
      resultado.push({ apontamentoId: item.apontamentoId, destino: "RESOLVER" });
      continue;
    }

    if (apontamento.visibilidade !== "INTERNO") {
      throw conflito("Só apontamentos internos podem ser agendados para liberar visibilidade no pedido.", "destinos");
    }
    if (item.novaVisibilidade !== "TODAS_EQUIPES" && item.novaVisibilidade !== "EQUIPES_SELECIONADAS") {
      throw invalido("Escolha se o apontamento será liberado para todas as equipes ou equipes selecionadas.", "destinos");
    }

    const normalizada = normalizarVisibilidade(
      item.novaVisibilidade,
      item.novasEquipesIds,
      contexto.equipeDaDisciplinaId,
      contexto.equipesDoProjetoIds,
    );
    if (normalizada.visibilidade === "INTERNO") {
      throw invalido("Escolha ao menos uma outra equipe para liberar o apontamento.", "destinos");
    }

    if (item.novoResponsavelId !== null) {
      const membro = contexto.membrosAtivosPorUsuarioId.get(item.novoResponsavelId) ?? null;
      validarResponsavelDoApontamento(membro, contexto.projetoId, contexto.equipeDaDisciplinaId, normalizada);
    }

    resultado.push({
      apontamentoId: item.apontamentoId,
      destino: "LIBERAR_VISIBILIDADE",
      novaVisibilidade: normalizada.visibilidade,
      novasEquipesIds: normalizada.equipesVisiveisIds,
      novoResponsavelId: item.novoResponsavelId,
    });
  }

  return resultado;
}
