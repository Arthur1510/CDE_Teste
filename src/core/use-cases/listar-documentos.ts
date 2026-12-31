import type { Disciplina } from "@/core/domain/disciplina";
import {
  ESTADOS,
  motivoDoCongelamento,
  vigenciaDaRevisao,
  wipMaisNovo,
  type EstadoDaRevisao,
  type Vigencia,
} from "@/core/domain/documento";
import type { Equipe } from "@/core/domain/equipe";
import { previaDaArvore, type PastaDaArvore } from "@/core/domain/estrutura-pastas";
import { descreverFase, FASES, type DescricaoDaFase, type Fase } from "@/core/domain/fase";
import type { Formato } from "@/core/domain/formato";
import { codigoDaRevisao, lerDescricao } from "@/core/domain/padrao-nomenclatura";
import { comDescendentes, destinosDaPasta, type OcupacaoDaPasta, type Pasta } from "@/core/domain/pasta";
import {
  allowedActionsDaPasta,
  allowedActionsDoDocumento,
  allowedActionsDoNivelGeral,
  allowedActionsDosDocumentos,
  disciplinasQueEnvia,
  podeVerVersoesInternas,
  type AcaoDaPasta,
  type AcaoDoDocumento,
  type AcaoDosDocumentos,
  type AllowedActions,
} from "@/core/domain/policies";
import { situacaoDoPedido, type SituacaoDoPedido } from "@/core/domain/submissao";
import { estadosAlcancados } from "@/core/domain/visibilidade";
import {
  ORDENS_DA_LISTA,
  type ArvoreVisivel,
  type ContagemDoLugar,
  type FiltrosDaLista,
  type LinhaDaLista,
  type PaginaPedida,
} from "@/core/ports/documento-repository";
import { acessarDocumentos, disciplinasQueOrganiza, type DocumentosAcessados } from "./acessar-documentos";
import type { Contexto } from "./contexto";
import { leitorDe, lerNumeroDaPagina, type LerParametro, type ParametrosDaUrl } from "./parametros-da-url";

export const DOCUMENTOS_POR_PAGINA = 50;

/** `estado`, `disciplina`, `fase`, `pasta`, `q`, `pedido`, `ordem`, `sentido` e `pagina`. */
export type ParametrosDaLista = ParametrosDaUrl;

/** Pelo valor de `pedido` na URL. */
export const FILTROS_DE_PEDIDO: Readonly<Record<string, SituacaoDoPedido>> = {
  pendente: "PENDENTE",
  devolvido: "DEVOLVIDO",
  sem: "SEM_PEDIDO",
};

/** Um lugar da árvore. Sem nada, "Todos os documentos". */
export interface LugarDosDocumentos {
  readonly estado?: EstadoDaRevisao;
  readonly disciplinaId?: string;
  readonly fase?: Fase;
  readonly pastaId?: string;
}

export type Contagem = Pick<ContagemDoLugar, "todos" | "porEstado">;

/** Disciplina, fase ou subpasta. Vale para todos os estados: a tela escolhe a contagem do que estiver aberto. */
export interface PastaDeDocumentos extends Omit<PastaDaArvore, "pastas"> {
  /** `pastaId` só nas subpastas. */
  readonly lugar: Omit<LugarDosDocumentos, "estado">;
  /** Com o que está nas pastas de dentro. */
  readonly contagem: Contagem;
  /** Falso: some onde a contagem é zero. */
  readonly apareceVazia: boolean;
  /** Os níveis gerais só têm algumas, e uma fase que reúne disciplinas, nenhuma: não é lugar de uma só. */
  readonly allowedActions: Partial<AllowedActions<AcaoDaPasta>>;
  readonly pastas: readonly PastaDeDocumentos[];
}

export interface RevisaoEmOutroEstado {
  readonly numero: number;
  /** Como `R02`. */
  readonly rxx: string;
  readonly estado: EstadoDaRevisao;
}

export interface LinhaDeDocumento {
  readonly documentoId: string;
  readonly disciplina: Pick<Disciplina, "id" | "codigo" | "nome">;
  readonly fase: DescricaoDaFase;
  /** A da disciplina. Nula se ela está sem equipe. */
  readonly equipe: string | null;
  readonly pastaId: string | null;
  readonly codigo: string;
  readonly titulo: string;
  readonly numero: number;
  /** Como `R02`. */
  readonly rxx: string;
  readonly estado: EstadoDaRevisao;
  /** O número da atual. Nula para quem não pode saber que existem. */
  readonly versaoInterna: number | null;
  readonly vigencia: Vigencia | null;
  readonly formatos: readonly Formato[];
  readonly atualizadaEm: Date;
  /** Como `R02`, para o aviso "R02 em WIP". */
  readonly wipMaisNovo: string | null;
  /** A mais nova em cada um, na ordem dos estados. */
  readonly outrosEstados: readonly RevisaoEmOutroEstado[];
  /** Da revisão em `WIP`, seja a exibida ou a de `wipMaisNovo`. Nula sem uma ou para quem não pode saber de pedidos. */
  readonly pedido: SituacaoDoPedido | null;
  /** Se a exibida foi publicada com ressalvas. */
  readonly comRessalvas: boolean;
  readonly allowedActions: AllowedActions<AcaoDoDocumento>;
}

export interface DocumentosListados extends PaginaPedida {
  /** Os que a pessoa pode ver, tenham documentos ou não. Com um só, a árvore não tem esse nível. */
  readonly estados: readonly EstadoDaRevisao[];
  /** Falso para quem alcança o WIP de outra equipe ou nenhum. */
  readonly wipSoDaPropriaEquipe: boolean;
  /** De "Todos os documentos". */
  readonly contagem: Contagem;
  readonly arvore: readonly PastaDeDocumentos[];
  /** O aberto. Nulo se não existe para esta pessoa: a lista vem vazia. */
  readonly lugar: LugarDosDocumentos | null;
  readonly busca: string;
  /** Falso: a pessoa não vê pedidos em nenhuma disciplina, e o filtro não aparece. */
  readonly filtraPorPedido: boolean;
  /** O filtro em vigor. Nulo: todos. */
  readonly pedido: SituacaoDoPedido | null;
  readonly total: number;
  /** Vazia depois da última página. */
  readonly linhas: readonly LinhaDeDocumento[];
  readonly allowedActions: AllowedActions<AcaoDosDocumentos>;
  /** Para onde a subpasta aberta pode ir. Nulo: direto na fase. Vazia também para quem não a organiza. */
  readonly destinosDaAberta: readonly (string | null)[];
}

const somar = (contagens: readonly Contagem[]): Contagem => ({
  todos: contagens.reduce((soma, { todos }) => soma + todos, 0),
  porEstado: Object.fromEntries(
    ESTADOS.map((estado) => [estado, contagens.reduce((soma, { porEstado }) => soma + porEstado[estado], 0)]),
  ) as Record<EstadoDaRevisao, number>,
});

function montarArvore(
  { acesso, disciplinas, estrutura: { ordem, fasesPorDisciplina } }: DocumentosAcessados,
  organizadas: readonly string[],
  { contagens, pastas }: ArvoreVisivel,
): PastaDeDocumentos[] {
  const disciplinaDe = ({ disciplinaId }: LugarDosDocumentos) => disciplinas.find(({ id }) => id === disciplinaId);
  const ocupacaoDe = ({ id }: Pasta): OcupacaoDaPasta => ({
    // Quem organiza vê todos. Um só com arquivadas não conta em `todos`, mas também ocupa.
    documentos: Math.max(
      0,
      ...contagens
        .filter(({ pastaId }) => pastaId === id)
        .flatMap(({ todos, porEstado }) => [todos, ...Object.values(porEstado)]),
    ),
    subpastas: pastas.filter(({ maeId }) => maeId === id).length,
  });
  const doPar = ({ disciplinaId, fase }: LugarDosDocumentos) =>
    contagens.filter((contagem) => contagem.disciplinaId === disciplinaId && contagem.fase === fase);

  const subpastas = (lugar: LugarDosDocumentos, maeId: string | null): PastaDeDocumentos[] =>
    pastas
      .filter((pasta) => pasta.maeId === maeId && pasta.disciplinaId === lugar.disciplinaId && pasta.fase === lugar.fase)
      .map((pasta) => {
        const { id, nome } = pasta;
        const filhas = subpastas(lugar, id);
        const diretos = doPar(lugar).filter(({ pastaId }) => pastaId === id);
        return {
          chave: id,
          nome,
          lugar: { ...lugar, pastaId: id },
          contagem: somar([...diretos, ...filhas.map(({ contagem }) => contagem)]),
          apareceVazia: organizadas.includes(lugar.disciplinaId!),
          allowedActions: allowedActionsDaPasta(acesso, disciplinaDe(lugar)!, { pasta, pastas, ocupacao: ocupacaoDe(pasta) }),
          pastas: filhas,
        };
      });

  const visiveis = Object.fromEntries(
    disciplinas.map(({ id: disciplinaId }) => [
      disciplinaId,
      organizadas.includes(disciplinaId)
        ? (fasesPorDisciplina[disciplinaId] ?? [])
        : FASES.filter((fase) => doPar({ disciplinaId, fase }).length > 0),
    ]),
  );
  const lugarDe = (chave: string, nivel: 1 | 2): LugarDosDocumentos =>
    (ordem === "DISCIPLINA_FASE") === (nivel === 1) ? { disciplinaId: chave } : { fase: chave as Fase };

  return previaDaArvore({ ordem, fasesPorDisciplina: visiveis }, disciplinas).map((geral) => {
    const lugarGeral = lugarDe(geral.chave, 1);
    const filhas = geral.pastas.map((pasta) => {
      const lugar = { ...lugarGeral, ...lugarDe(pasta.chave, 2) };
      return {
        ...pasta,
        lugar,
        contagem: somar(doPar(lugar)),
        apareceVazia: organizadas.includes(lugar.disciplinaId!),
        allowedActions: allowedActionsDoNivelGeral(acesso, disciplinaDe(lugar)!, lugar.fase!),
        pastas: subpastas(lugar, null),
      };
    });
    const disciplina = disciplinaDe(lugarGeral);
    return {
      ...geral,
      lugar: lugarGeral,
      contagem: somar(filhas.map(({ contagem }) => contagem)),
      apareceVazia: filhas.some(({ apareceVazia }) => apareceVazia),
      allowedActions: disciplina ? allowedActionsDoNivelGeral(acesso, disciplina, null) : {},
      pastas: filhas,
    };
  });
}

const comAsDeDentro = (pastas: readonly PastaDeDocumentos[]): PastaDeDocumentos[] =>
  pastas.flatMap((pasta) => [pasta, ...comAsDeDentro(pasta.pastas)]);

const daLista = <T extends string>(opcoes: readonly T[], valor: string | undefined): T | undefined =>
  opcoes.find((opcao) => opcao === valor);

/** Um lugar que não existe e um que a pessoa não vê são a mesma coisa: nulo. */
function lerLugar(
  ler: LerParametro,
  estados: readonly EstadoDaRevisao[],
  arvore: readonly PastaDeDocumentos[],
): LugarDosDocumentos | null {
  const [disciplinaId, fase, pastaId] = [ler("disciplina"), ler("fase"), ler("pasta")];
  const estado = daLista(estados, ler("estado"));
  if (ler("estado") && !estado) return null;
  const noEstado = estado && { estado };
  if (!disciplinaId && !fase && !pastaId) return { ...noEstado };

  const achada = comAsDeDentro(arvore).find(
    ({ lugar }) =>
      (!disciplinaId || lugar.disciplinaId === disciplinaId) &&
      (!fase || lugar.fase === fase) &&
      (!pastaId || lugar.pastaId === pastaId),
  );
  if (!achada) return null;
  if (pastaId) return { ...noEstado, ...achada.lugar };
  return { ...noEstado, ...(disciplinaId && { disciplinaId }), ...(fase && { fase: achada.lugar.fase }) };
}

/** Uma fase aberta lista só os documentos soltos, porque as subpastas aparecem à parte. Quem procura olha dentro delas. */
function pastasDoLugar({ disciplinaId, fase, pastaId }: LugarDosDocumentos, procura: boolean, pastas: readonly Pasta[]) {
  if (pastaId) return procura ? comDescendentes(pastaId, pastas) : [pastaId];
  return disciplinaId && fase && !procura ? [null] : undefined;
}

/** O que não vale vira o padrão. */
const lerPagina = (ler: LerParametro): PaginaPedida => ({
  ordem: daLista(ORDENS_DA_LISTA, ler("ordem")) ?? "CODIGO",
  sentido: ler("sentido") === "DECRESCENTE" ? "DECRESCENTE" : "CRESCENTE",
  pagina: lerNumeroDaPagina(ler),
  porPagina: DOCUMENTOS_POR_PAGINA,
});

function mostrarLinha(
  { documento, exibida, versaoAtual, atualizadaEm, formatos, visiveis, comPedidos }: LinhaDaLista,
  { acesso, disciplinas }: DocumentosAcessados,
  equipes: readonly Equipe[],
): LinhaDeDocumento {
  const disciplina = disciplinas.find(({ id }) => id === documento.disciplinaId)!;
  const { id, codigo, nome, equipeId } = disciplina;
  const emWip = wipMaisNovo(visiveis, exibida);
  const veVersoesInternas = podeVerVersoesInternas(acesso, disciplina);
  const internas = veVersoesInternas ? comPedidos : [];
  return {
    documentoId: documento.id,
    disciplina: { id, codigo, nome },
    fase: descreverFase(documento.fase),
    equipe: equipes.find((equipe) => equipe.id === equipeId)?.nome ?? null,
    pastaId: documento.pastaId,
    codigo: exibida.codigo,
    titulo: exibida.titulo,
    numero: exibida.numero,
    rxx: codigoDaRevisao(exibida.numero),
    estado: exibida.estado,
    versaoInterna: veVersoesInternas ? versaoAtual : null,
    vigencia: vigenciaDaRevisao(exibida, visiveis),
    formatos,
    atualizadaEm,
    wipMaisNovo: emWip && codigoDaRevisao(emWip.numero),
    outrosEstados: ESTADOS.filter((estado) => estado !== exibida.estado).flatMap((estado) => {
      // Vêm da mais nova à mais antiga.
      const maisNova = visiveis.find((revisao) => revisao.estado === estado);
      return maisNova ? [{ numero: maisNova.numero, rxx: codigoDaRevisao(maisNova.numero), estado }] : [];
    }),
    pedido: internas.map((revisao) => situacaoDoPedido(revisao, revisao.submissoes)).find((uma) => uma !== null) ?? null,
    comRessalvas: exibida.ressalvas !== null,
    allowedActions: allowedActionsDoDocumento(acesso, disciplina, motivoDoCongelamento(internas, "ENVIAR")),
  };
}

function wipSoDaPropriaEquipe({ escopo }: DocumentosAcessados, daEquipe: ReadonlySet<string>): boolean {
  const doWip = escopo.regras.filter(({ estados }) => estados.includes("WIP"));
  return (
    doWip.length > 0 &&
    doWip.every(({ disciplinas }) => disciplinas !== "TODAS" && disciplinas.every((id) => daEquipe.has(id)))
  );
}

/** A tela Documentos inteira. Parâmetro inválido nunca é erro: a pessoa pode ter editado o endereço. */
export const listarDocumentos = (
  contexto: Contexto,
  dados: { projetoId: string; parametros?: ParametrosDaLista },
): Promise<DocumentosListados> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { projetos, documentos } = repositorios;
    const acessado = await acessarDocumentos(repositorios, contexto, dados.projetoId);
    const { projeto, acesso, escopo, disciplinas } = acessado;

    const organizadas = disciplinasQueOrganiza(acessado);
    const visivel = await documentos.arvore(escopo, organizadas);
    const arvore = montarArvore(acessado, organizadas, visivel);
    const estados = estadosAlcancados(escopo);

    const ler = leitorDe(dados.parametros ?? {});
    const pagina = lerPagina(ler);
    const busca = lerDescricao(ler("q") ?? "");
    const lugar = lerLugar(ler, estados, arvore);
    const comPedidos = disciplinas.filter((disciplina) => podeVerVersoesInternas(acesso, disciplina)).map(({ id }) => id);
    // Para quem não vê nenhum, o parâmetro é como qualquer outro que não existe.
    const pedido = comPedidos.length > 0 ? lerFiltroDePedido(ler) : null;
    const filtroDePedido = pedido ? { situacao: pedido, disciplinas: comPedidos } : undefined;
    const { total, linhas } = lugar
      ? await documentos.listar(escopo, filtrosDe(lugar, busca, filtroDePedido, visivel.pastas), pagina)
      : { total: 0, linhas: [] };
    const equipes = await projetos.equipes(projeto.id);
    const aberta = visivel.pastas.find(({ id }) => id === lugar?.pastaId);
    return {
      ...pagina,
      estados,
      wipSoDaPropriaEquipe: wipSoDaPropriaEquipe(acessado, disciplinasQueEnvia(acesso, disciplinas)),
      contagem: somar(visivel.contagens),
      arvore,
      lugar,
      busca,
      filtraPorPedido: comPedidos.length > 0,
      pedido,
      total,
      linhas: linhas.map((linha) => mostrarLinha(linha, acessado, equipes)),
      allowedActions: allowedActionsDosDocumentos(acesso, disciplinas),
      destinosDaAberta:
        aberta && organizadas.includes(aberta.disciplinaId) ? destinosDaPasta(aberta, visivel.pastas) : [],
    };
  });

const lerFiltroDePedido = (ler: LerParametro): SituacaoDoPedido | null =>
  Object.entries(FILTROS_DE_PEDIDO).find(([valor]) => valor === ler("pedido"))?.[1] ?? null;

const filtrosDe = (
  lugar: LugarDosDocumentos,
  busca: string,
  pedido: FiltrosDaLista["pedido"],
  pastas: readonly Pasta[],
): FiltrosDaLista => ({
  estado: lugar.estado,
  disciplinaId: lugar.disciplinaId,
  fase: lugar.fase,
  pastas: pastasDoLugar(lugar, busca !== "" || pedido !== undefined, pastas),
  busca,
  pedido,
});
