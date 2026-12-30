import type { AcessoDaPastaNoPainel, DestinatarioNoPainel, LiberacaoNoPainel } from "@/components/domain/AcessoPastaPanel";
import { nomeDoEstado } from "@/components/domain/RevisionStatusBadge";
import { formatarDia } from "@/components/lib/data-hora";
import { semInverterDirecao } from "@/components/lib/texto-exibido";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import { ESTADOS_LIBERAVEIS } from "@/core/domain/liberacao-pasta";
import type {
  AcessoDaPasta,
  DestinatarioPossivel,
  LiberacaoVisivel,
  QuemVePeloPapel,
} from "@/core/use-cases/acesso-a-pasta";

export type AcessoNaTela = AcessoDaPastaNoPainel;

const EM_LISTA = new Intl.ListFormat("pt-BR", { type: "conjunction" });
const nomearEstados = (estados: readonly EstadoDaRevisao[]) => EM_LISTA.format(estados.map(nomeDoEstado));

function nomearQuem({ quem, equipe }: QuemVePeloPapel, temEquipe: boolean): string {
  switch (quem) {
    case "COORDENACAO":
      return "Coordenação";
    case "EQUIPE":
      return `Equipe ${semInverterDirecao(equipe ?? "")}`;
    case "OUTRAS_EQUIPES":
      return temEquipe ? "Outras equipes" : "Todas as equipes";
    case "LEITORES":
      return "Leitores";
    case "OBRA":
      return "Obra";
  }
}

function descreverOQueVe({ estados, soNasFases }: QuemVePeloPapel): string {
  if (estados.length === 0) return "Nada";
  return soNasFases ? `${nomearEstados(estados)}, só em ${EM_LISTA.format(soNasFases)}` : nomearEstados(estados);
}

/** O que distingue a pessoa de outra com o mesmo nome. Vazio para uma equipe. */
const descreverPessoa = ({ papel, equipe, email }: DestinatarioPossivel) =>
  [papel, equipe && `Equipe ${equipe}`, email]
    .flatMap((parte) => (parte ? [semInverterDirecao(parte)] : []))
    .join(" · ");

const NIVEIS = { DISCIPLINA: "a disciplina", FASE: "a fase", SUBPASTA: "a subpasta" } as const;

const mostrarLiberacao = ({ id, para, estados, ultimoDia, situacao, herdadaDe, allowedActions }: LiberacaoVisivel): LiberacaoNoPainel => ({
  id,
  quem: `${para.tipo === "EQUIPE" ? "Equipe " : ""}${semInverterDirecao(para.nome)}`,
  detalhe: descreverPessoa(para),
  estados: nomearEstados(estados),
  prazo: ultimoDia === null ? "sem prazo" : `até ${formatarDia(ultimoDia)}`,
  vencida: situacao === "VENCIDA",
  herdadaDe: herdadaDe && `${NIVEIS[herdadaDe.nivel]} ${semInverterDirecao(herdadaDe.nome)}`,
  remover: allowedActions.remover,
});

const mostrarDestinatario = (destinatario: DestinatarioPossivel): DestinatarioNoPainel => ({
  id: destinatario.id,
  tipo: destinatario.tipo,
  nome: [semInverterDirecao(destinatario.nome), descreverPessoa(destinatario)].filter(Boolean).join(" · "),
});

export const mostrarAcesso = ({ peloPapel, liberacoes, destinatarios }: AcessoDaPasta): AcessoNaTela => {
  const temEquipe = peloPapel.some(({ quem }) => quem === "EQUIPE");
  return {
    peloPapel: peloPapel.map((papel) => ({ quem: nomearQuem(papel, temEquipe), oQueVe: descreverOQueVe(papel) })),
    liberacoes: liberacoes.map(mostrarLiberacao),
    destinatarios: destinatarios.map(mostrarDestinatario),
    estados: ESTADOS_LIBERAVEIS.map((estado) => ({
      valor: estado,
      nome: estado === "WIP" ? "Em elaboração (WIP)" : nomeDoEstado(estado),
    })),
  };
};
