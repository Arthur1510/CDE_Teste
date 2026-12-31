import { conflito, conflitoComDecisaoAnterior } from "./erros";
import type { Autoria } from "./eventos";
import type { Fase } from "./fase";
import { FORMATOS, type Formato } from "./formato";
import { exigirTextoLongo, problemaDoTexto } from "./nome";
import { codigoDaRevisao } from "./padrao-nomenclatura";
import type { Submissao } from "./submissao";

/** Na ordem em que uma revisão os percorre. */
export const ESTADOS = ["WIP", "COMPARTILHADO", "PUBLICADO", "ARQUIVADO"] as const;
export type EstadoDaRevisao = (typeof ESTADOS)[number];

/** Reconhecido por projeto, fase e `chavePrancha`. A equipe não está aqui: é sempre a da disciplina. */
export interface Documento {
  readonly id: string;
  readonly projetoId: string;
  readonly disciplinaId: string;
  readonly fase: Fase;
  readonly chavePrancha: string;
  /** Nula se está solto na fase. */
  readonly pastaId: string | null;
  readonly criadoEm: Date;
}

export interface Revisao {
  readonly id: string;
  readonly documentoId: string;
  readonly numero: number;
  readonly estado: EstadoDaRevisao;
  readonly versaoAtual: number;
  readonly versaoDoPadrao: number;
  /** Como foi escrito nesta revisão: pode mudar de uma para outra. */
  readonly codigo: string;
  /** Lida do nome, digitada no envio ou, sem nenhuma das duas, a da revisão anterior. */
  readonly descricao: string | null;
  /** O de `tituloExibido`, gravado para que a busca e a lista não dependam do padrão. */
  readonly titulo: string;
  readonly criadaEm: Date;
  /** A primeira vez que saiu do `WIP`. Nula se nunca circulou: só a equipe e a coordenação podem saber a diferença. */
  readonly compartilhadaEm: Date | null;
  /** Os três da publicação não mudam depois, nem quando a revisão é arquivada. Nulos se nunca foi publicada. */
  readonly publicadaEm: Date | null;
  /** Nulo também nas que já estavam publicadas antes da F03. */
  readonly publicadaPor: string | null;
  /** Todos os que veem a revisão as leem. */
  readonly ressalvas: string | null;
}

/** Nunca muda depois de gravado. */
export interface Arquivo {
  readonly id: string;
  readonly revisaoId: string;
  readonly versaoInterna: number;
  readonly formato: Formato;
  readonly tamanho: number;
  readonly sha256: string;
  readonly nomeOriginal: string;
  readonly chaveStorage: string;
  readonly autorId: string;
  readonly criadoEm: Date;
  /** Anotação de trabalho: só quem `podeVerVersoesInternas` a lê, também depois de compartilhada a revisão. */
  readonly oQueMudou: string | null;
}

type NumeroEEstado = Pick<Revisao, "numero" | "estado">;

const maisNova = <T extends Pick<Revisao, "numero">>(revisoes: readonly T[]): T | null =>
  revisoes.reduce<T | null>((maior, revisao) => (maior && maior.numero > revisao.numero ? maior : revisao), null);

const emWipDe = <T extends Pick<Revisao, "estado">>(revisoes: readonly T[]): T | null =>
  revisoes.find(({ estado }) => estado === "WIP") ?? null;

const proximoNumero = (revisoes: readonly Pick<Revisao, "numero">[]): number => (maisNova(revisoes)?.numero ?? -1) + 1;

/**
 * Os RXX que um arquivo do documento pode trazer: o da `WIP`, se há uma, e o próximo. `revisoes`: todas, não só as
 * visíveis, porque um número nunca é reutilizado.
 */
export function numerosAceitos(revisoes: readonly NumeroEEstado[]): number[] {
  const emWip = emWipDe(revisoes);
  return [...(emWip ? [emWip.numero] : []), proximoNumero(revisoes)];
}

/**
 * O arquivo de cada formato naquela versão, que herda das anteriores os formatos que não recebeu. `arquivos`: os da
 * revisão, de todas as versões. Na ordem do catálogo.
 */
export function arquivosDaVersao<T extends Pick<Arquivo, "formato" | "versaoInterna">>(
  arquivos: readonly T[],
  versao: number,
): T[] {
  return FORMATOS.flatMap((formato) => {
    const doFormato = arquivos.filter((arquivo) => arquivo.formato === formato && arquivo.versaoInterna <= versao);
    return doFormato.toSorted((um, outro) => outro.versaoInterna - um.versaoInterna).slice(0, 1);
  });
}

/** Só abre outra se o formato já foi enviado na atual. Assim, PDF e DWG alterados formam juntos uma só versão. */
export function versaoDoProximoArquivo(
  versaoAtual: number,
  arquivos: readonly Pick<Arquivo, "formato" | "versaoInterna">[],
  formato: Formato,
): number {
  const enviado = arquivos.some((arquivo) => arquivo.formato === formato && arquivo.versaoInterna === versaoAtual);
  return enviado ? versaoAtual + 1 : versaoAtual;
}

export type PedidoDaRevisao = Pick<Submissao, "situacao" | "versao">;

export interface RevisaoComPedidos extends Pick<Revisao, "numero"> {
  readonly submissoes: readonly PedidoDaRevisao[];
}

const SAIDA_DO_CONGELAMENTO = { ENVIAR: "enviar outro arquivo", RETOMAR: "retomar uma revisão" } as const;

/**
 * `revisoes`: todas as do documento. Com um pedido pendente, nenhuma recebe arquivo nem é retomada: a coordenação
 * aprova exatamente o que viu. Só para quem `podeEnviar`: o motivo revela o pedido.
 */
export function motivoDoCongelamento(
  revisoes: readonly RevisaoComPedidos[],
  tentativa: keyof typeof SAIDA_DO_CONGELAMENTO,
): string | null {
  const congelada = revisoes.find(({ submissoes }) => submissoes.some(({ situacao }) => situacao === "PENDENTE"));
  if (!congelada) return null;
  const saida = SAIDA_DO_CONGELAMENTO[tentativa];
  return `A ${codigoDaRevisao(congelada.numero)} espera a decisão da coordenação. Cancele o pedido para ${saida}.`;
}

/** `arquivos`: ao menos os enviados na versão atual. */
export interface RevisaoQueRecebe extends NumeroEEstado, RevisaoComPedidos, Pick<Revisao, "versaoAtual"> {
  readonly arquivos: readonly Pick<Arquivo, "formato" | "versaoInterna">[];
}

/** Também se outro pedido veio depois da devolução: o que a coordenação avaliou continua registrado como estava. */
const encerradaPorDevolucao = ({ versaoAtual, submissoes }: Pick<RevisaoQueRecebe, "versaoAtual" | "submissoes">) =>
  submissoes.some(({ situacao, versao }) => situacao === "DEVOLVIDA" && versao === versaoAtual);

export interface DestinoDoArquivo<T> {
  /** Nula se o arquivo cria uma revisão. */
  readonly naWip: T | null;
  readonly versao: number;
  /** A que sai do `WIP` para dar lugar à nova. */
  readonly aArquivar: T | null;
}

/** `numero`: um dos `numerosAceitos`. */
export function destinoDoArquivo<T extends RevisaoQueRecebe>(
  revisoes: readonly T[],
  numero: number,
  formato: Formato,
): DestinoDoArquivo<T> {
  const emWip = emWipDe(revisoes);
  if (emWip?.numero !== numero) return { naWip: null, versao: 1, aArquivar: emWip };
  const versao = encerradaPorDevolucao(emWip)
    ? emWip.versaoAtual + 1
    : versaoDoProximoArquivo(emWip.versaoAtual, emWip.arquivos, formato);
  return { naWip: emWip, versao, aArquivar: null };
}

export function conferirArquivoDiferente(
  { numero, versaoAtual }: Pick<Revisao, "numero" | "versaoAtual">,
  arquivos: readonly Pick<Arquivo, "formato" | "versaoInterna" | "sha256">[],
  { formato, sha256 }: Pick<Arquivo, "formato" | "sha256">,
): void {
  const daVersaoAtual = arquivosDaVersao(arquivos, versaoAtual);
  if (daVersaoAtual.some((arquivo) => arquivo.formato === formato && arquivo.sha256 === sha256)) {
    throw conflito(`Este arquivo é igual ao que já está na ${codigoDaRevisao(numero)} v${versaoAtual}.`);
  }
}

const arquivar = (revisao: Revisao): Revisao => ({ ...revisao, estado: "ARQUIVADO" });

export const arquivarWip = arquivar;

/** `revisoes`: todas as do documento. */
function arquivarAnterior(revisoes: readonly Revisao[], estado: "COMPARTILHADO" | "PUBLICADO"): Revisao | null {
  const anterior = revisoes.find((revisao) => revisao.estado === estado);
  return anterior ? arquivar(anterior) : null;
}

export interface TrocaDoCompartilhamento {
  readonly compartilhada: Revisao;
  /** A que estava em `COMPARTILHADO`. A publicada segue valendo. */
  readonly arquivada: Revisao | null;
}

/** `revisoes`: todas as do documento. */
export function compartilharRevisao(
  revisao: Revisao,
  revisoes: readonly Revisao[],
  agora: Date,
): TrocaDoCompartilhamento {
  if (revisao.estado !== "WIP") {
    const rxx = codigoDaRevisao(revisao.numero);
    throw conflito(`Só uma revisão em WIP pode ser compartilhada, e a ${rxx} não está em WIP.`);
  }
  return {
    compartilhada: { ...revisao, estado: "COMPARTILHADO", compartilhadaEm: agora },
    arquivada: arquivarAnterior(revisoes, "COMPARTILHADO"),
  };
}

export interface RevisaoPublicada extends Revisao {
  readonly estado: "PUBLICADO";
  readonly publicadaEm: Date;
  readonly publicadaPor: string;
}

export interface TrocaDaPublicacao {
  readonly publicada: RevisaoPublicada;
  /** A que estava em `PUBLICADO`. */
  readonly arquivada: Revisao | null;
}

export const lerRessalvas = (ressalvas: string): string =>
  exigirTextoLongo(ressalvas, "ressalvas", "Escreva as ressalvas.");

/**
 * `revisoes`: todas as do documento. `ressalvas`: nulas em "Publicar"; em "Publicar com ressalvas", em branco são
 * recusadas. `quemPublicou`: o nome, se já está publicada e se sabe quem foi.
 */
export function publicarRevisao(
  revisao: Revisao,
  revisoes: readonly Revisao[],
  { ressalvas, quemPublicou }: { readonly ressalvas: string | null; readonly quemPublicou: string | null },
  { usuarioId, agora }: Autoria,
): TrocaDaPublicacao {
  if (revisao.estado === "PUBLICADO") throw conflitoComDecisaoAnterior("Já publicada", quemPublicou);
  if (revisao.estado !== "COMPARTILHADO") {
    const rxx = codigoDaRevisao(revisao.numero);
    throw conflito(`Só uma revisão compartilhada pode ser publicada, e a ${rxx} não está em Compartilhado.`);
  }
  return {
    publicada: {
      ...revisao,
      estado: "PUBLICADO",
      publicadaEm: agora,
      publicadaPor: usuarioId,
      ressalvas: ressalvas === null ? null : lerRessalvas(ressalvas),
    },
    arquivada: arquivarAnterior(revisoes, "PUBLICADO"),
  };
}

/** `revisoes`: todas as do documento. Quem tem uma compartilhada confia no número maior, e uma anterior não volta. */
export function motivoParaNaoRetomar(
  { numero, estado }: NumeroEEstado,
  revisoes: readonly Pick<Revisao, "numero" | "compartilhadaEm">[],
): string | null {
  if (estado !== "ARQUIVADO") {
    return `Só uma revisão arquivada pode ser retomada, e a ${codigoDaRevisao(numero)} não está em Arquivado.`;
  }
  const compartilhada = maisNova(revisoes.filter(({ compartilhadaEm }) => compartilhadaEm !== null));
  if (!compartilhada || numero > compartilhada.numero) return null;
  const proxima = codigoDaRevisao(proximoNumero(revisoes));
  return `A ${codigoDaRevisao(compartilhada.numero)} já foi compartilhada: nem ela nem as anteriores voltam. Envie a ${proxima}.`;
}

export interface TrocaDaRetomada {
  readonly retomada: Revisao;
  /** A que estava em `WIP`. */
  readonly arquivada: Revisao | null;
}

/** `revisoes`: todas as do documento. */
export function retomarRevisao(revisao: Revisao, revisoes: readonly Revisao[]): TrocaDaRetomada {
  const motivo = motivoParaNaoRetomar(revisao, revisoes);
  if (motivo) throw conflito(motivo);
  const emWip = emWipDe(revisoes);
  return { retomada: { ...revisao, estado: "WIP" }, arquivada: emWip && arquivarWip(emWip) };
}

export interface FormatoNaAnterior {
  readonly formato: Formato;
  readonly numero: number;
}

/** Uma revisão não herda arquivos: os formatos que faltam nela e a anterior mais próxima que os tem, entre `visiveis`. */
export function formatosNaAnterior<
  T extends Pick<Revisao, "numero"> & { readonly arquivos: readonly Pick<Arquivo, "formato">[] },
>(revisao: T, visiveis: readonly T[]): FormatoNaAnterior[] {
  const tem = ({ arquivos }: T, formato: Formato) => arquivos.some((arquivo) => arquivo.formato === formato);
  const anteriores = visiveis.filter(({ numero }) => numero < revisao.numero);
  return FORMATOS.filter((formato) => !tem(revisao, formato)).flatMap((formato) => {
    const anterior = maisNova(anteriores.filter((candidata) => tem(candidata, formato)));
    return anterior ? [{ formato, numero: anterior.numero }] : [];
  });
}

/** De "O que mudou" e do motivo de uma retomada. */
export const TAMANHO_MAXIMO_DA_ANOTACAO = 200;

/** `texto` já limpo por `lerDescricao`. */
export const problemaDaAnotacao = (texto: string): string | null => problemaDoTexto(texto, TAMANHO_MAXIMO_DA_ANOTACAO);

/** A do último arquivo recebido, que está sempre na versão atual. */
export const ultimaAtualizacao = (
  { criadaEm }: Pick<Revisao, "criadaEm">,
  arquivos: readonly Pick<Arquivo, "criadoEm">[],
): Date => new Date(Math.max(criadaEm.getTime(), ...arquivos.map(({ criadoEm }) => criadoEm.getTime())));

/**
 * A que um envio sem título mantém. `revisoes`: todas, não só as visíveis. Depois de uma retomada, a de número maior
 * está arquivada: o título dela é de um conteúdo que a equipe deixou de lado, e nem todos podem lê-lo.
 */
export function descricaoAnterior(revisoes: readonly Pick<Revisao, "numero" | "estado" | "descricao">[]): string | null {
  const emUso = revisoes.filter(({ estado }) => estado !== "ARQUIVADO");
  const candidatas = emUso.length > 0 ? emUso : revisoes;
  return maisNova(candidatas.filter(({ descricao }) => descricao !== null))?.descricao ?? null;
}

/** `anterior`: a de `descricaoAnterior`. `tipo` é o nome, não o código, e é nulo se o padrão não o tem. */
export const tituloExibido = (dados: {
  readonly descricao: string | null;
  readonly digitado: string | null;
  readonly anterior: string | null;
  readonly tipo: string | null;
  readonly folha: string;
}): string => 
  dados.descricao ??
  dados.digitado ??
  dados.anterior ??
  [dados.tipo, dados.folha].filter((parte) => parte !== null).join(" ");

/** Nas funções abaixo, `visiveis` são só as revisões do documento que a pessoa pode ver. */
export const revisaoVigente = <T extends NumeroEEstado>(visiveis: readonly T[]): T | null =>
  maisNova(visiveis.filter(({ estado }) => estado === "COMPARTILHADO" || estado === "PUBLICADO"));

/** Sem `pasta`, a de "Todos os documentos". Nula se o documento não aparece ali. */
export function revisaoExibida<T extends NumeroEEstado>(visiveis: readonly T[], pasta?: EstadoDaRevisao): T | null {
  const doEstado = (procurado: EstadoDaRevisao) => maisNova(visiveis.filter(({ estado }) => estado === procurado));
  return pasta ? doEstado(pasta) : (revisaoVigente(visiveis) ?? doEstado("WIP"));
}

/** Para o aviso "R02 em WIP". */
export const wipMaisNovo = <T extends NumeroEEstado>(visiveis: readonly T[], exibida: NumeroEEstado): T | null =>
  visiveis.find(({ numero, estado }) => estado === "WIP" && numero > exibida.numero) ?? null;

export type Vigencia = "VIGENTE" | "SUBSTITUIDA";

/** Nula para o WIP e para a arquivada mais nova que a vigente, que saiu do WIP sem circular: nada a substituiu. */
export function vigenciaDaRevisao(revisao: NumeroEEstado, visiveis: readonly NumeroEEstado[]): Vigencia | null {
  if (revisao.estado === "WIP") return null;
  const vigente = revisaoVigente(visiveis);
  if (vigente && revisao.numero > vigente.numero) return null;
  return vigente?.numero === revisao.numero ? "VIGENTE" : "SUBSTITUIDA";
}
