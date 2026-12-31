import { conflito } from "./erros";
import type { Fase } from "./fase";
import { FORMATOS, type Formato } from "./formato";
import { codigoDaRevisao } from "./padrao-nomenclatura";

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
}

type NumeroEEstado = Pick<Revisao, "numero" | "estado">;

const maisNova = <T extends Pick<Revisao, "numero">>(revisoes: readonly T[]): T | null =>
  revisoes.reduce<T | null>((maior, revisao) => (maior && maior.numero > revisao.numero ? maior : revisao), null);

/** O RXX que o próximo arquivo do documento precisa trazer. `revisoes`: todas, não só as visíveis. */
export function numeroEsperado(revisoes: readonly NumeroEEstado[]): number {
  const emWip = revisoes.find(({ estado }) => estado === "WIP");
  if (emWip) return emWip.numero;
  const ultima = maisNova(revisoes);
  return ultima ? ultima.numero + 1 : 0;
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

/** Um formato herdado conta como presente: trocá-lo na própria versão mudaria o que ela já mostrou. */
export function versaoDoProximoArquivo(
  versaoAtual: number,
  arquivos: readonly Pick<Arquivo, "formato" | "versaoInterna">[],
  formato: Formato,
): number {
  const presente = arquivosDaVersao(arquivos, versaoAtual).some((arquivo) => arquivo.formato === formato);
  return presente ? versaoAtual + 1 : versaoAtual;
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

/** A que um envio sem título mantém. `revisoes`: todas, não só as visíveis. */
export const descricaoAnterior = (revisoes: readonly Pick<Revisao, "numero" | "descricao">[]): string | null =>
  maisNova(revisoes.filter(({ descricao }) => descricao !== null))?.descricao ?? null;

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

/** Nula para o WIP, que não tem selo. */
export function vigenciaDaRevisao(revisao: NumeroEEstado, visiveis: readonly NumeroEEstado[]): Vigencia | null {
  if (revisao.estado === "WIP") return null;
  return revisaoVigente(visiveis)?.numero === revisao.numero ? "VIGENTE" : "SUBSTITUIDA";
}
