import type {
  PrioridadeDoApontamento,
  VisibilidadeDoApontamento,
} from "@/core/domain/apontamento";
import type {
  FiltroDeStatusDoApontamento,
  FiltroDeVinculoPrancha,
  OrdemDeApontamentos,
} from "@/core/ports/apontamento-repository";
import { leitorDe, lerNumeroDaPagina, type ParametrosDaUrl } from "@/core/use-cases/parametros-da-url";

export const VISOES_DE_APONTAMENTOS = ["cards", "tabela", "kanban"] as const;
export type VisaoDeApontamentos = (typeof VISOES_DE_APONTAMENTOS)[number];

const STATUS_DA_URL: Readonly<Record<string, FiltroDeStatusDoApontamento>> = {
  "em-aberto": "EM_ABERTO",
  EM_ABERTO: "EM_ABERTO",
  vencidos: "VENCIDOS",
  VENCIDOS: "VENCIDOS",
  todos: "TODOS",
  TODOS: "TODOS",
  aberto: "ABERTO",
  ABERTO: "ABERTO",
  "em-andamento": "EM_ANDAMENTO",
  EM_ANDAMENTO: "EM_ANDAMENTO",
  resolvido: "RESOLVIDO",
  RESOLVIDO: "RESOLVIDO",
  encerrado: "ENCERRADO",
  ENCERRADO: "ENCERRADO",
};

const STATUS_PARA_URL: Readonly<Record<FiltroDeStatusDoApontamento, string | null>> = {
  EM_ABERTO: null,
  VENCIDOS: "vencidos",
  TODOS: "todos",
  ABERTO: "aberto",
  EM_ANDAMENTO: "em-andamento",
  RESOLVIDO: "resolvido",
  ENCERRADO: "encerrado",
};

const PRIORIDADE_DA_URL: Readonly<Record<string, PrioridadeDoApontamento>> = {
  baixa: "BAIXA",
  BAIXA: "BAIXA",
  media: "MEDIA",
  MEDIA: "MEDIA",
  alta: "ALTA",
  ALTA: "ALTA",
};

const PRIORIDADE_PARA_URL: Readonly<Record<PrioridadeDoApontamento, string>> = {
  BAIXA: "baixa",
  MEDIA: "media",
  ALTA: "alta",
};

const VISIBILIDADE_DA_URL: Readonly<Record<string, VisibilidadeDoApontamento>> = {
  interno: "INTERNO",
  INTERNO: "INTERNO",
  equipes: "EQUIPES_SELECIONADAS",
  EQUIPES_SELECIONADAS: "EQUIPES_SELECIONADAS",
  todas: "TODAS_EQUIPES",
  TODAS_EQUIPES: "TODAS_EQUIPES",
};

const VISIBILIDADE_PARA_URL: Readonly<Record<VisibilidadeDoApontamento, string>> = {
  INTERNO: "interno",
  EQUIPES_SELECIONADAS: "equipes",
  TODAS_EQUIPES: "todas",
};

const VINCULO_DA_URL: Readonly<Record<string, FiltroDeVinculoPrancha>> = {
  todos: "TODOS",
  TODOS: "TODOS",
  prancha: "COM_PRANCHA",
  "com-prancha": "COM_PRANCHA",
  COM_PRANCHA: "COM_PRANCHA",
  avulso: "AVULSO",
  AVULSO: "AVULSO",
};

const VINCULO_PARA_URL: Readonly<Record<FiltroDeVinculoPrancha, string | null>> = {
  TODOS: null,
  COM_PRANCHA: "prancha",
  AVULSO: "avulso",
};

const ORDEM_DA_URL: Readonly<Record<string, OrdemDeApontamentos>> = {
  prazo: "PRAZO",
  PRAZO: "PRAZO",
  prioridade: "PRIORIDADE",
  PRIORIDADE: "PRIORIDADE",
  criado: "CRIADO_EM",
  CRIADO_EM: "CRIADO_EM",
  status: "STATUS",
  STATUS: "STATUS",
  titulo: "TITULO",
  TITULO: "TITULO",
};

const SENTIDO_DA_URL: Readonly<Record<string, "CRESCENTE" | "DECRESCENTE">> = {
  crescente: "CRESCENTE",
  CRESCENTE: "CRESCENTE",
  decrescente: "DECRESCENTE",
  DECRESCENTE: "DECRESCENTE",
};

/** Estado sincronizado na URL da tela `/p/[projetoId]/apontamentos`. */
export interface EstadoDosApontamentos {
  /** Nulo quando a URL não fixou a visão (o navegador pode restaurar a última escolha salva). */
  readonly visao?: VisaoDeApontamentos | null;
  readonly status?: FiltroDeStatusDoApontamento;
  readonly disciplinaId?: string | null;
  readonly prioridade?: PrioridadeDoApontamento | null;
  readonly responsavelId?: string | null;
  readonly visibilidade?: VisibilidadeDoApontamento | null;
  readonly vinculo?: FiltroDeVinculoPrancha;
  readonly documentoId?: string | null;
  readonly busca?: string;
  readonly ordem?: OrdemDeApontamentos;
  readonly sentido?: "CRESCENTE" | "DECRESCENTE";
  readonly pagina?: number;
  readonly apontamentoId?: string | null;
}

export interface EstadoLidoDosApontamentos {
  readonly visaoNaUrl: VisaoDeApontamentos | null;
  readonly status: FiltroDeStatusDoApontamento;
  readonly disciplinaId: string | null;
  readonly prioridade: PrioridadeDoApontamento | null;
  readonly responsavelId: string | null;
  readonly visibilidade: VisibilidadeDoApontamento | null;
  readonly vinculo: FiltroDeVinculoPrancha;
  readonly documentoId: string | null;
  readonly busca: string;
  readonly ordem: OrdemDeApontamentos;
  readonly sentido: "CRESCENTE" | "DECRESCENTE";
  readonly pagina: number;
  readonly apontamentoId: string | null;
}

export function lerEstadoDosApontamentos(parametros: ParametrosDaUrl): EstadoLidoDosApontamentos {
  const ler = leitorDe(parametros);
  const visaoBruta = ler("visao")?.toLowerCase();
  const visaoNaUrl =
    visaoBruta && (VISOES_DE_APONTAMENTOS as readonly string[]).includes(visaoBruta)
      ? (visaoBruta as VisaoDeApontamentos)
      : null;

  const statusBruto = ler("status");
  const status: FiltroDeStatusDoApontamento = (statusBruto ? STATUS_DA_URL[statusBruto] : undefined) ?? "EM_ABERTO";

  const prioridadeBruta = ler("prioridade");
  const prioridade: PrioridadeDoApontamento | null =
    (prioridadeBruta ? PRIORIDADE_DA_URL[prioridadeBruta] : undefined) ?? null;

  const visibilidadeBruta = ler("visibilidade");
  const visibilidade: VisibilidadeDoApontamento | null =
    (visibilidadeBruta ? VISIBILIDADE_DA_URL[visibilidadeBruta] : undefined) ?? null;

  const vinculoBruto = ler("vinculo") ?? ler("prancha");
  const vinculo: FiltroDeVinculoPrancha = (vinculoBruto ? VINCULO_DA_URL[vinculoBruto] : undefined) ?? "TODOS";

  const ordemBruta = ler("ordem");
  const ordem: OrdemDeApontamentos = (ordemBruta ? ORDEM_DA_URL[ordemBruta] : undefined) ?? "PRAZO";

  const sentidoBruto = ler("sentido");
  const sentido: "CRESCENTE" | "DECRESCENTE" = (sentidoBruto ? SENTIDO_DA_URL[sentidoBruto] : undefined) ?? "CRESCENTE";

  const busca = (ler("q") ?? "").trim().slice(0, 200);

  return {
    visaoNaUrl,
    status,
    disciplinaId: ler("disciplina") ?? null,
    prioridade,
    responsavelId: ler("responsavel") ?? null,
    visibilidade,
    vinculo,
    documentoId: ler("documento") ?? null,
    busca,
    ordem,
    sentido,
    pagina: lerNumeroDaPagina(ler),
    apontamentoId: ler("apontamento") ?? null,
  };
}

export function temFiltrosAtivos(estado: EstadoLidoDosApontamentos): boolean {
  return (
    estado.status !== "EM_ABERTO" ||
    estado.disciplinaId !== null ||
    estado.prioridade !== null ||
    estado.responsavelId !== null ||
    estado.visibilidade !== null ||
    estado.vinculo !== "TODOS" ||
    estado.documentoId !== null ||
    estado.busca !== ""
  );
}

export function enderecoDosApontamentos(
  projetoId: string,
  {
    visao,
    status = "EM_ABERTO",
    disciplinaId,
    prioridade,
    responsavelId,
    visibilidade,
    vinculo = "TODOS",
    documentoId,
    busca,
    ordem = "PRAZO",
    sentido = "CRESCENTE",
    pagina = 1,
    apontamentoId,
  }: EstadoDosApontamentos = {},
): string {
  const buscaLimpa = busca?.trim() ?? "";
  const parametros: readonly (readonly [string, string | undefined | null | false])[] = [
    ["visao", visao ?? false],
    ["status", STATUS_PARA_URL[status]],
    ["disciplina", disciplinaId],
    ["prioridade", prioridade && PRIORIDADE_PARA_URL[prioridade]],
    ["responsavel", responsavelId],
    ["visibilidade", visibilidade && VISIBILIDADE_PARA_URL[visibilidade]],
    ["vinculo", VINCULO_PARA_URL[vinculo]],
    ["documento", documentoId],
    ["q", buscaLimpa !== "" && buscaLimpa],
    ["ordem", ordem !== "PRAZO" && ordem],
    ["sentido", sentido !== "CRESCENTE" && sentido],
    ["pagina", pagina > 1 && String(pagina)],
    ["apontamento", apontamentoId],
  ];
  const consulta = new URLSearchParams(parametros.flatMap(([nome, valor]) => (valor ? [[nome, valor]] : [])));
  return `/p/${projetoId}/apontamentos${consulta.size > 0 ? `?${consulta}` : ""}`;
}
