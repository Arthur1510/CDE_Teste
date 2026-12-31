import type { PastaNavegavel } from "@/components/domain/ArvorePastas";
import { nomeDoEstado } from "@/components/domain/RevisionStatusBadge";
import { formatarDataHora } from "@/components/lib/data-hora";
import { formatarTamanho, semInverterDirecao } from "@/components/lib/texto-exibido";
import type { EstadoDaRevisao, Vigencia } from "@/core/domain/documento";
import { descreverFase } from "@/core/domain/fase";
import type { OrdemDaLista } from "@/core/ports/documento-repository";
import type { DocumentoDaPessoa, RevisaoAberta } from "@/core/use-cases/abrir-documento";
import type {
  Contagem,
  DocumentosListados,
  LinhaDeDocumento,
  LugarDosDocumentos,
  PastaDeDocumentos,
} from "@/core/use-cases/listar-documentos";
import { enderecoDoDocumento, enderecoDosDocumentos, type EstadoDaTela } from "./endereco";

/*
 * Tudo o que está aqui chega ao navegador. O que a pessoa não vê não pode ir nem como campo nulo: o nome dele já diria
 * que existe algo além.
 */

export interface LinhaNaTela {
  readonly documentoId: string;
  readonly endereco: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly rxx: string;
  readonly estado: EstadoDaRevisao;
  readonly vigencia: Vigencia | null;
  readonly formatos: string;
  readonly equipe: string;
  readonly data: string;
  /** O WIP mais novo que a revisão da linha ou, em uma pasta de estado, a revisão de cada um dos outros. */
  readonly outras?: readonly { readonly rxx: string; readonly estado: EstadoDaRevisao }[];
}

export interface SubpastaNaTela {
  readonly chave: string;
  readonly nome: string;
  readonly endereco: string;
  readonly documentos: number;
  /** Só em "Todos os documentos" e para quem vê mais de um. */
  readonly porEstado?: readonly { readonly estado: EstadoDaRevisao; readonly documentos: number }[];
}

export interface OrdemNaTela {
  readonly direcao: "ascending" | "descending" | null;
  readonly endereco: string;
}

export interface OpcaoDeOrdem {
  readonly nome: string;
  readonly endereco: string;
  readonly atual: boolean;
}

export type Vazio =
  | { readonly motivo: "PROJETO" | "SO_SUBPASTAS" }
  | { readonly motivo: "PASTA" | "NAO_ENCONTRADO"; readonly enderecoDeTudo: string }
  | { readonly motivo: "BUSCA"; readonly busca: string; readonly limpar: string; readonly emTudo: string | null }
  | { readonly motivo: "PAGINA"; readonly primeira: string };

export interface ArquivoNoInspetor {
  readonly id: string;
  readonly formato: string;
  readonly nome: string;
  readonly tamanho: string;
}

export interface RevisaoNoInspetor {
  readonly rxx: string;
  readonly estado: EstadoDaRevisao;
  readonly vigencia: Vigencia | null;
  readonly data: string;
  readonly arquivos: readonly ArquivoNoInspetor[];
}

export interface DocumentoNoInspetor {
  /** O da página do documento, nesta mesma revisão. */
  readonly endereco: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly exibida: RevisaoNoInspetor;
  /** Se a exibida foi substituída. */
  readonly atual: { readonly rxx: string; readonly endereco: string } | null;
  readonly disciplina: string;
  readonly fase: string;
  readonly equipe: string;
  /** Nula se está solto na fase. */
  readonly subpasta: string | null;
  readonly revisoes: readonly RevisaoNoInspetor[];
}

export interface TelaDeDocumentos {
  readonly caminho: string;
  readonly pastas: readonly PastaNavegavel[];
  readonly subpastas: readonly SubpastaNaTela[];
  readonly emPastaDeEstado: boolean;
  readonly linhas: readonly LinhaNaTela[];
  readonly vazio: Vazio | null;
  readonly busca: { readonly texto: string; readonly limpar: string; readonly emTudo: string | null } | null;
  readonly ordens: Readonly<Record<OrdemDaLista, OrdemNaTela>>;
  readonly opcoesDeOrdem: readonly OpcaoDeOrdem[];
  readonly paginas: { readonly resumo: string; readonly anterior: string | null; readonly proxima: string | null };
  /** Ausente para quem não envia. */
  readonly enderecoDeEnviar?: string;
  /** O da URL. */
  readonly documentoId: string | null;
  /** Nulo também quando o da URL não existe para esta pessoa. */
  readonly inspetor: DocumentoNoInspetor | null;
  readonly semInspetor: string;
}

interface Consulta {
  readonly projetoId: string;
  readonly listados: DocumentosListados;
  /** O da URL, com o que foi lido dele. */
  readonly pedido: { readonly documentoId: string; readonly aberto: DocumentoDaPessoa | null } | null;
}

const NUMERO = new Intl.NumberFormat("pt-BR");
const contarDocumentos = (total: number) => `${NUMERO.format(total)} ${total === 1 ? "documento" : "documentos"}`;

const quantos = ({ todos, porEstado }: Contagem, estado?: EstadoDaRevisao) => (estado ? porEstado[estado] : todos);

const aparece = ({ contagem, apareceVazia }: PastaDeDocumentos, estado?: EstadoDaRevisao) =>
  apareceVazia || quantos(contagem, estado) > 0;

const mesmoLugar = (um: LugarDosDocumentos, outro: LugarDosDocumentos) =>
  um.estado === outro.estado &&
  um.disciplinaId === outro.disciplinaId &&
  um.fase === outro.fase &&
  um.pastaId === outro.pastaId;

const ehTodoOProjeto = (lugar: LugarDosDocumentos) => mesmoLugar(lugar, {});

/** `dentro` tem tudo o que `fora` exige: é o próprio lugar ou está dentro dele. */
const contem = (fora: LugarDosDocumentos, dentro: LugarDosDocumentos) =>
  (["estado", "disciplinaId", "fase", "pastaId"] as const).every((parte) => !fora[parte] || fora[parte] === dentro[parte]);

/** Da mais geral à procurada. Vazio se não está na árvore. */
function caminhoAte(
  procurada: (pasta: PastaDeDocumentos) => boolean,
  pastas: readonly PastaDeDocumentos[],
): readonly PastaDeDocumentos[] {
  for (const pasta of pastas) {
    if (procurada(pasta)) return [pasta];
    const dentro = caminhoAte(procurada, pasta.pastas);
    if (dentro.length > 0) return [pasta, ...dentro];
  }
  return [];
}

const existeNaArvore = (
  lugar: LugarDosDocumentos,
  estado: EstadoDaRevisao | undefined,
  pastas: readonly PastaDeDocumentos[],
): boolean =>
  pastas.some(
    (pasta) => aparece(pasta, estado) && (contem({ ...lugar, estado: undefined }, pasta.lugar) || existeNaArvore(lugar, estado, pasta.pastas)),
  );

/**
 * O lugar como a árvore desta pessoa o mostra. Quem vê um só estado não tem pastas de estado, nem se a URL pedir. O que
 * não apareceria na árvore é tratado como inexistente: dizer que está vazio contaria que existe.
 */
function lerLugar({ lugar, estados, arvore }: DocumentosListados): LugarDosDocumentos | null {
  if (!lugar) return null;
  const { estado, ...semEstado } = lugar;
  const lido: LugarDosDocumentos = estados.length > 1 && estado ? { estado, ...semEstado } : semEstado;
  return ehTodoOProjeto(semEstado) || existeNaArvore(semEstado, lido.estado, arvore) ? lido : null;
}

function nomearEstado(estado: EstadoDaRevisao, { wipSoDaPropriaEquipe }: DocumentosListados): string {
  if (estado !== "WIP") return nomeDoEstado(estado);
  return wipSoDaPropriaEquipe ? "WIP da minha equipe" : "Em elaboração (WIP)";
}

function montarArvore(
  listados: DocumentosListados,
  aberto: LugarDosDocumentos | null,
  enderecoDe: (lugar: LugarDosDocumentos) => string,
): PastaNavegavel[] {
  const posicao = (lugar: LugarDosDocumentos) => {
    const atual = aberto !== null && mesmoLugar(lugar, aberto);
    // Sem isto, "Todos os documentos" conteria também o que está nas pastas de estado.
    const noCaminho = aberto !== null && !atual && lugar.estado === aberto.estado && contem(lugar, aberto);
    return { atual, noCaminho };
  };
  const chaveDe = ({ estado, disciplinaId, fase, pastaId }: LugarDosDocumentos) =>
    [estado, disciplinaId, fase, pastaId].map((parte) => parte ?? "").join("/");

  const ramo = (pastas: readonly PastaDeDocumentos[], estado?: EstadoDaRevisao): PastaNavegavel[] =>
    pastas
      .filter((pasta) => aparece(pasta, estado))
      .map((pasta) => {
        const lugar = { ...(estado && { estado }), ...pasta.lugar };
        return {
          chave: chaveDe(lugar),
          nome: semInverterDirecao(pasta.nome),
          endereco: enderecoDe(lugar),
          icone: pasta.lugar.pastaId ? "SUBPASTA" : "NIVEL_GERAL",
          documentos: quantos(pasta.contagem, estado),
          ...posicao(lugar),
          pastas: ramo(pasta.pastas, estado),
        };
      });

  const { estados, contagem, arvore } = listados;
  const comEstados = estados.length > 1;
  const todos: PastaNavegavel = {
    chave: chaveDe({}),
    nome: "Todos os documentos",
    endereco: enderecoDe({}),
    icone: "TODOS",
    documentos: contagem.todos,
    ...posicao({}),
    pastas: comEstados ? ramo(arvore) : [],
  };
  if (!comEstados) return [todos, ...ramo(arvore)];
  return [
    todos,
    ...estados.map(
      (estado): PastaNavegavel => ({
        chave: chaveDe({ estado }),
        nome: nomearEstado(estado, listados),
        endereco: enderecoDe({ estado }),
        icone: estado,
        documentos: contagem.porEstado[estado],
        ...posicao({ estado }),
        pastas: ramo(arvore, estado),
      }),
    ),
  ];
}

function descreverCaminho(lugar: LugarDosDocumentos | null, listados: DocumentosListados): string {
  if (!lugar) return "";
  const pastas = caminhoAte(
    (pasta) => mesmoLugar({ ...lugar, estado: undefined }, pasta.lugar),
    listados.arvore,
  ).map(({ nome }) => semInverterDirecao(nome));
  // Só a fase, com a disciplina no primeiro nível: é um filtro válido na URL, mas não uma pasta.
  const soltos = pastas.length === 0 && lugar.fase ? [descreverFase(lugar.fase).nome] : [];
  const partes = [...(lugar.estado ? [nomearEstado(lugar.estado, listados)] : []), ...pastas, ...soltos];
  return partes.length > 0 ? partes.join(" / ") : "Todo o projeto";
}

/** As da fase ou da subpasta aberta: nos outros lugares, a lista já traz o que está dentro delas. */
function listarSubpastas(
  { arvore, estados }: DocumentosListados,
  { estado, ...lugar }: LugarDosDocumentos,
  enderecoDe: (lugar: LugarDosDocumentos) => string,
): SubpastaNaTela[] {
  const aberta = caminhoAte((pasta) => mesmoLugar(lugar, pasta.lugar), arvore).at(-1);
  return (aberta?.pastas ?? [])
    .filter((pasta) => pasta.lugar.pastaId && aparece(pasta, estado))
    .map((pasta) => ({
      chave: pasta.chave,
      nome: semInverterDirecao(pasta.nome),
      endereco: enderecoDe({ ...(estado && { estado }), ...pasta.lugar }),
      documentos: quantos(pasta.contagem, estado),
      ...(!estado &&
        estados.length > 1 && {
          porEstado: estados
            .map((visto) => ({ estado: visto, documentos: pasta.contagem.porEstado[visto] }))
            .filter(({ documentos }) => documentos > 0),
        }),
    }));
}

function mostrarLinha(linha: LinhaDeDocumento, emPastaDeEstado: boolean, endereco: string): LinhaNaTela {
  const { wipMaisNovo, outrosEstados } = linha;
  const outras = emPastaDeEstado
    ? outrosEstados.map(({ rxx, estado }) => ({ rxx, estado }))
    : wipMaisNovo
      ? [{ rxx: wipMaisNovo, estado: "WIP" as const }]
      : [];
  return {
    documentoId: linha.documentoId,
    endereco,
    codigo: linha.codigo,
    titulo: semInverterDirecao(linha.titulo),
    rxx: linha.rxx,
    estado: linha.estado,
    vigencia: linha.vigencia,
    formatos: linha.formatos.join(", "),
    equipe: linha.equipe ?? "Sem equipe",
    data: formatarDataHora(linha.criadaEm),
    ...(outras.length > 0 && { outras }),
  };
}

export const mostrarRevisao = ({ rxx, estado, vigencia, criadaEm, arquivos }: RevisaoAberta): RevisaoNoInspetor => ({
  rxx,
  estado,
  vigencia,
  data: formatarDataHora(criadaEm),
  arquivos: arquivos.map(({ id, formato, nomeOriginal, tamanho }) => ({
    id,
    formato,
    nome: semInverterDirecao(nomeOriginal),
    tamanho: formatarTamanho(tamanho),
  })),
});

function mostrarInspetor(
  { documentoId, disciplina, fase, equipe, pastaId, revisoes, numeroExibido }: DocumentoDaPessoa,
  { arvore }: DocumentosListados,
  { lugar, ...estadoDaTela }: EstadoDaTela,
  projetoId: string,
): DocumentoNoInspetor {
  const { estado, ...semEstado } = lugar ?? {};
  // Em uma pasta de estado, a mesma revisão que a linha mostra.
  const exibida =
    revisoes.find((revisao) => revisao.estado === estado) ?? revisoes.find(({ numero }) => numero === numeroExibido)!;
  const vigente = exibida.vigencia === "SUBSTITUIDA" && revisoes.find(({ vigencia }) => vigencia === "VIGENTE");
  const subpastas = caminhoAte((pasta) => pastaId !== null && pasta.lugar.pastaId === pastaId, arvore).filter(
    (pasta) => pasta.lugar.pastaId,
  );
  const rxx = exibida.numero === numeroExibido ? undefined : exibida.rxx;
  return {
    endereco: enderecoDoDocumento(projetoId, documentoId, { rxx }),
    codigo: exibida.codigo,
    titulo: semInverterDirecao(exibida.titulo),
    exibida: mostrarRevisao(exibida),
    atual: vigente
      ? {
          rxx: vigente.rxx,
          endereco: enderecoDosDocumentos(projetoId, { ...estadoDaTela, pagina: 1, lugar: semEstado, documentoId }),
        }
      : null,
    disciplina: disciplina.nome,
    fase: fase.nome,
    equipe: equipe ?? "Sem equipe",
    subpasta: subpastas.map(({ nome }) => semInverterDirecao(nome)).join(" / ") || null,
    revisoes: revisoes.map(mostrarRevisao),
  };
}

function descreverPagina({ pagina, porPagina, total, linhas }: DocumentosListados): string {
  if (total <= porPagina || linhas.length === 0) return contarDocumentos(total);
  const primeira = (pagina - 1) * porPagina + 1;
  return `${NUMERO.format(primeira)} a ${NUMERO.format(primeira + linhas.length - 1)} de ${contarDocumentos(total)}`;
}

const OPCOES_DE_ORDEM = [
  { nome: "Código", ordem: "CODIGO", sentido: "CRESCENTE" },
  { nome: "Título", ordem: "TITULO", sentido: "CRESCENTE" },
  { nome: "Revisão mais alta", ordem: "REVISAO", sentido: "DECRESCENTE" },
  { nome: "Mais recentes", ordem: "DATA", sentido: "DECRESCENTE" },
  { nome: "Mais antigos", ordem: "DATA", sentido: "CRESCENTE" },
] as const;

export function montarTela({ projetoId, listados, pedido }: Consulta): TelaDeDocumentos {
  const { busca, ordem, sentido, pagina, porPagina, total, linhas } = listados;
  const lugar = lerLugar(listados);
  const atual: EstadoDaTela = { lugar: lugar ?? {}, busca, ordem, sentido, pagina };
  const documentoId = pedido?.documentoId;
  const enderecoCom = (mudanca: EstadoDaTela) => enderecoDosDocumentos(projetoId, { ...atual, ...mudanca });
  // As contagens da árvore não são as da busca: abrir uma pasta mostra tudo o que ela diz ter.
  const enderecoDaPasta = (destino: LugarDosDocumentos) => enderecoCom({ lugar: destino, busca: "", pagina: 1 });
  const emOrdem = (nova: OrdemDaLista): OrdemNaTela => {
    const mesma = nova === ordem;
    const invertido = mesma && sentido === "CRESCENTE" ? "DECRESCENTE" : "CRESCENTE";
    return {
      direcao: mesma ? (sentido === "CRESCENTE" ? "ascending" : "descending") : null,
      endereco: enderecoCom({ ordem: nova, sentido: invertido, pagina: 1, documentoId }),
    };
  };

  const mostradas = lugar ? linhas : [];
  const subpastas = lugar && !busca ? listarSubpastas(listados, lugar, enderecoDaPasta) : [];
  const emTudo = lugar && ehTodoOProjeto(lugar) ? null : enderecoCom({ lugar: {}, pagina: 1 });
  const limpar = enderecoCom({ busca: "", pagina: 1 });
  const vazio = ((): Vazio | null => {
    if (!lugar) return { motivo: "NAO_ENCONTRADO", enderecoDeTudo: enderecoDosDocumentos(projetoId) };
    if (mostradas.length > 0) return null;
    if (total > 0) return { motivo: "PAGINA", primeira: enderecoCom({ pagina: 1 }) };
    if (busca) return { motivo: "BUSCA", busca: semInverterDirecao(busca), limpar, emTudo };
    if (subpastas.length > 0) return { motivo: "SO_SUBPASTAS" };
    return emTudo ? { motivo: "PASTA", enderecoDeTudo: emTudo } : { motivo: "PROJETO" };
  })();

  return {
    caminho: descreverCaminho(lugar, listados),
    pastas: montarArvore(listados, lugar, enderecoDaPasta),
    subpastas,
    emPastaDeEstado: lugar?.estado !== undefined,
    linhas: mostradas.map((linha) =>
      mostrarLinha(linha, lugar?.estado !== undefined, enderecoCom({ documentoId: linha.documentoId })),
    ),
    vazio,
    busca: busca && lugar ? { texto: semInverterDirecao(busca), limpar, emTudo } : null,
    ordens: { CODIGO: emOrdem("CODIGO"), TITULO: emOrdem("TITULO"), REVISAO: emOrdem("REVISAO"), DATA: emOrdem("DATA") },
    opcoesDeOrdem: OPCOES_DE_ORDEM.map((opcao) => ({
      nome: opcao.nome,
      endereco: enderecoCom({ ordem: opcao.ordem, sentido: opcao.sentido, pagina: 1 }),
      atual: opcao.ordem === ordem && opcao.sentido === sentido,
    })),
    paginas: {
      resumo: lugar ? descreverPagina(listados) : contarDocumentos(0),
      anterior: lugar && pagina > 1 && mostradas.length > 0 ? enderecoCom({ pagina: pagina - 1 }) : null,
      proxima: lugar && pagina * porPagina < total ? enderecoCom({ pagina: pagina + 1 }) : null,
    },
    ...(listados.allowedActions.enviar.permitida && { enderecoDeEnviar: `/p/${projetoId}/enviar` }),
    documentoId: documentoId ?? null,
    inspetor: pedido?.aberto ? mostrarInspetor(pedido.aberto, listados, atual, projetoId) : null,
    semInspetor: enderecoCom({}),
  };
}
