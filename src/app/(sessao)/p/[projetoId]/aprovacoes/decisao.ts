import { semInverterDirecao } from "@/components/lib/texto-exibido";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import type { AcaoDaFila, AllowedActions } from "@/core/domain/policies";
import type { SituacaoDoPedido } from "@/core/domain/submissao";
import type { TipoDeDecisao } from "@/core/ports/documento-repository";
import type { PessoaAfetada } from "@/core/use-cases/informar-mudanca-de-acesso";
import type { DecisaoPreparada } from "@/core/use-cases/preparar-decisao";

export interface GrupoDePessoas {
  /** Ausente para quem não é de nenhuma, como a obra e os leitores. */
  readonly equipe?: string;
  readonly pessoas: readonly string[];
}

export interface MaisNova {
  readonly rxx: string;
  readonly pedido: SituacaoDoPedido;
}

/** O que a pessoa precisa saber para decidir uma revisão, na mesa, na página do documento e no inspetor. */
export interface DecisaoNaTela {
  readonly tipo: TipoDeDecisao;
  readonly documentoId: string;
  readonly revisaoId: string;
  /** O pedido a decidir. Ausente ao publicar. */
  readonly submissaoId?: string;
  readonly rxx: string;
  /** Como `v3`. Ausente na v1. */
  readonly versao?: string;
  readonly acoes: Pick<AllowedActions<AcaoDaFila>, AcaoDaFila>;
  readonly conteudoProprio: boolean;
  /** Só na compartilhada. */
  readonly maisNova?: MaisNova;
  readonly passamAVer: readonly GrupoDePessoas[];
  readonly deixamDeVer: readonly GrupoDePessoas[];
  readonly vaiParaArquivado?: {
    readonly rxx: string;
    readonly estado: EstadoDaRevisao;
    readonly deixamDeVer: readonly GrupoDePessoas[];
  };
}

/** Primeiro as equipes, em ordem de nome; por último, quem não é de nenhuma. */
export function agruparPorEquipe(pessoas: readonly Pick<PessoaAfetada, "nome" | "equipe">[]): GrupoDePessoas[] {
  const equipes = [...new Set(pessoas.map(({ equipe }) => equipe))].toSorted(
    (uma, outra) => Number(uma === null) - Number(outra === null) || (uma ?? "").localeCompare(outra ?? "", "pt-BR"),
  );
  return equipes.map((equipe) => ({
    ...(equipe !== null && { equipe: semInverterDirecao(equipe) }),
    pessoas: pessoas.filter((pessoa) => pessoa.equipe === equipe).map(({ nome }) => semInverterDirecao(nome)),
  }));
}

const EM_LISTA = new Intl.ListFormat("pt-BR", { type: "conjunction" });

const contarPessoas = (total: number) => `${total} ${total === 1 ? "pessoa" : "pessoas"}`;

/** Uma frase, para a confirmação: a lista com os nomes está na mesa, atrás dela. */
export function descreverQuemPassaAVer({ rxx, passamAVer }: Pick<DecisaoNaTela, "rxx" | "passamAVer">): string {
  if (passamAVer.length === 0) return `Ninguém mais passa a ver a ${rxx}.`;
  const total = passamAVer.reduce((soma, { pessoas }) => soma + pessoas.length, 0);
  const grupos = passamAVer.map(({ equipe, pessoas }) => (equipe ? `equipe ${equipe}` : `${pessoas.length} fora das equipes`));
  return `${contarPessoas(total)} ${total === 1 ? "passa" : "passam"} a ver a ${rxx}: ${EM_LISTA.format(grupos)}.`;
}

export function descreverArquivamento({ vaiParaArquivado }: Pick<DecisaoNaTela, "vaiParaArquivado">): string | null {
  if (!vaiParaArquivado) return null;
  const quantos = vaiParaArquivado.deixamDeVer.reduce((soma, { pessoas }) => soma + pessoas.length, 0);
  const deixam = quantos > 0 ? `, e ${contarPessoas(quantos)} ${quantos === 1 ? "deixa" : "deixam"} de vê-la` : "";
  return `A ${vaiParaArquivado.rxx} vai para Arquivado${deixam}.`;
}

const A_CAMINHO: Readonly<Record<SituacaoDoPedido, string>> = {
  SEM_PEDIDO: "está em WIP",
  PENDENTE: "espera a sua decisão",
  DEVOLVIDO: "foi devolvida, e a equipe vai corrigi-la",
};

export const descreverMaisNova = ({ rxx, pedido }: MaisNova, publicada: string): string =>
  `A ${rxx}, mais nova, ${A_CAMINHO[pedido]}. Publicar a ${publicada} não muda nada nela.`;

export function mostrarDecisao({
  documentoId,
  revisaoId,
  rxx,
  versaoInterna,
  pedido,
  maisNova,
  conteudoProprio,
  vaiParaArquivado,
  acesso: { daRevisao, daArquivada },
  allowedActions: { aprovar, devolver, publicar },
}: DecisaoPreparada): DecisaoNaTela {
  const pendente = pedido?.situacao === "PENDENTE";
  return {
    tipo: pendente ? "PEDIDO" : "PUBLICACAO",
    documentoId,
    revisaoId,
    ...(pendente && { submissaoId: pedido.submissaoId }),
    rxx,
    ...(pendente && versaoInterna > 1 && { versao: `v${versaoInterna}` }),
    acoes: { aprovar, devolver, publicar },
    conteudoProprio,
    ...(maisNova && { maisNova }),
    passamAVer: agruparPorEquipe(daRevisao.ganham),
    deixamDeVer: agruparPorEquipe(daRevisao.perdem),
    ...(vaiParaArquivado && {
      vaiParaArquivado: { ...vaiParaArquivado, deixamDeVer: agruparPorEquipe(daArquivada?.perdem ?? []) },
    }),
  };
}
