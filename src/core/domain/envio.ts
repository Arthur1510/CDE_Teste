import type { Disciplina } from "./disciplina";
import {
  descricaoAnterior,
  destinoDoArquivo,
  motivoDoCongelamento,
  numerosAceitos,
  problemaDaAnotacao,
  tituloExibido,
  type Arquivo,
  type Documento,
  type Revisao,
  type RevisaoComPedidos,
} from "./documento";
import { conflito, invalido } from "./erros";
import type { EstruturaPastas } from "./estrutura-pastas";
import { descreverFase, type Fase } from "./fase";
import { descreverFormato, formatoDaExtensao, separarExtensao, type Formato } from "./formato";
import { falhaDoTexto, TAMANHO_MAXIMO_DO_NOME, trocarProibidos } from "./nome";
import {
  chaveDaPrancha,
  chaveDoCampo,
  codigoDaRevisao,
  conferirCampos,
  faseDoCodigo,
  identificarPrancha,
  lerChaveDaPrancha,
  lerDescricao,
  lerNomeDeArquivo,
  montarNome,
  type CampoDoPadrao,
  type CampoLido,
  type ChaveDoCampo,
  type ContextoDaLeitura,
  type DocumentoLido,
  type ValoresDosCampos,
} from "./padrao-nomenclatura";
import type { Pasta } from "./pasta";

export type SituacaoGravadaDoEnvio = "AGUARDANDO" | "CONFIRMADO" | "RECUSADO";
export type SituacaoDoEnvio = SituacaoGravadaDoEnvio | "EXPIRADO";

/** A reserva de um upload: o que foi conferido ao iniciar, para comparar ao confirmar. */
export interface Envio {
  readonly id: string;
  readonly projetoId: string;
  readonly autorId: string;
  readonly disciplinaId: string;
  readonly fase: Fase;
  readonly chavePrancha: string;
  readonly codigo: string;
  readonly numero: number;
  /** Só a deste envio: a que ele herda é lida ao confirmar, porque outro arquivo pode mudá-la antes. */
  readonly descricao: string | null;
  readonly titulo: string;
  readonly versaoDoPadrao: number;
  readonly formato: Formato;
  readonly tamanho: number;
  readonly sha256: string;
  readonly md5: string;
  readonly nomeOriginal: string;
  readonly oQueMudou: string | null;
  /** A subpasta aberta ao enviar. */
  readonly pastaId: string | null;
  readonly situacao: SituacaoGravadaDoEnvio;
  readonly motivoDaRecusa: string | null;
  /** Preenchido ao confirmar. */
  readonly arquivoId: string | null;
  readonly validoAte: Date;
  readonly criadoEm: Date;
}

export function situacaoDoEnvio(
  { situacao, validoAte }: Pick<Envio, "situacao" | "validoAte">,
  agora: Date,
): SituacaoDoEnvio {
  if (situacao !== "AGUARDANDO") return situacao;
  // Escrito como "ainda não venceu" para que uma data inválida conte como vencida.
  return agora.getTime() < validoAte.getTime() ? "AGUARDANDO" : "EXPIRADO";
}

export const VALIDADE_DO_ENVIO_EM_SEGUNDOS = 15 * 60;

export const validadeDoEnvio = (agora: Date): Date => new Date(agora.getTime() + VALIDADE_DO_ENVIO_EM_SEGUNDOS * 1000);

/** Em bytes. */
export interface LimitesDeArquivos {
  readonly tamanhoMaximo: number;
  /** De todos os projetos juntos. */
  readonly espacoTotal: number;
}

/** `emUso`: os arquivos gravados e as reservas ainda válidas. */
export function conferirEspaco(emUso: number, tamanho: number, { espacoTotal }: LimitesDeArquivos): void {
  if (emUso + tamanho > espacoTotal) {
    throw conflito("Não há espaço livre para este arquivo no armazenamento. Avise a coordenação do projeto.");
  }
}

const PERCENTUAL_DE_ALERTA = 80;

/** Em bytes, somando todos os projetos. */
export interface UsoDoEspaco {
  readonly emUso: number;
  readonly total: number;
  readonly livre: number;
  /** Para baixo: nunca diz 80% antes do alerta. Passa de 100 se o limite for reduzido. */
  readonly percentual: number;
  readonly emAlerta: boolean;
}

/** `emUso`: como em `conferirEspaco`. */
export function usoDoEspaco(emUso: number, { espacoTotal: total }: Pick<LimitesDeArquivos, "espacoTotal">): UsoDoEspaco {
  const percentual = Math.floor((emUso * 100) / total);
  return { emUso, total, livre: Math.max(0, total - emUso), percentual, emAlerta: percentual >= PERCENTUAL_DE_ALERTA };
}

/** Onde o navegador grava. Só estas chaves recebem URL de escrita. */
export const chaveDoPendente = ({ id }: Pick<Envio, "id">) => `pendentes/${id}` as const;
export const chaveDefinitiva = ({ id, projetoId }: Pick<Envio, "id" | "projetoId">) =>
  `projetos/${projetoId}/${id}` as const;

/** Sem a descrição, que pode ter caracteres recusados por alguns sistemas. */
export const nomeParaDownload = ({ codigo, numero, formato }: Pick<Envio, "codigo" | "numero" | "formato">): string =>
  `${codigo}-${codigoDaRevisao(numero)}.${descreverFormato(formato).extensao}`;

export const LIMITE_DO_LOTE = 200;
const TAMANHO_MAXIMO_DO_NOME_DO_ARQUIVO = 255;

export interface LinhaInformada {
  /** O do arquivo no computador, com a extensão. */
  readonly nome: string;
  /** Em bytes. */
  readonly tamanho: number;
  /** Só os campos que a pessoa mudou. */
  readonly correcoes?: ValoresDosCampos;
  /** Vale só se o nome não trouxer a descrição. */
  readonly titulo?: string;
  readonly oQueMudou?: string;
}

export type PranchaNaFase = Pick<Documento, "fase" | "chavePrancha">;

export interface RevisaoNaConferencia
  extends RevisaoComPedidos,
    Pick<Revisao, "numero" | "estado" | "descricao" | "versaoAtual"> {
  /** Ao menos os enviados na versão atual. */
  readonly arquivos: readonly Pick<Arquivo, "formato" | "versaoInterna">[];
}

export interface ContextoDaConferencia extends ContextoDaLeitura {
  readonly disciplinas: readonly Disciplina[];
  readonly fasesPorDisciplina: EstruturaPastas["fasesPorDisciplina"];
  /** Por `id`: aquelas para as quais a pessoa pode enviar. */
  readonly disciplinasQueEnvia: ReadonlySet<string>;
  readonly formatosAceitos: readonly Formato[];
  /** Em bytes. */
  readonly tamanhoMaximo: number;
  /** Os que já existem entre os de `pranchasDoLote`, com todas as revisões, mesmo as que a pessoa não vê. */
  readonly documentos: readonly (PranchaNaFase & { readonly revisoes: readonly RevisaoNaConferencia[] })[];
}

export interface ProblemaDaLinha {
  /** `NOME` é o do arquivo inteiro, como o do documento que espera uma decisão. */
  readonly campo: ChaveDoCampo | "TITULO" | "O_QUE_MUDOU" | "FORMATO" | "TAMANHO" | "NOME";
  readonly mensagem: string;
}

export interface CampoConferido extends Pick<CampoLido, "nome" | "valor" | "significado"> {
  readonly chave: ChaveDoCampo;
}

/** Como as revisões estão agora: outro arquivo do mesmo documento, confirmado antes, pode mudar o número da versão. */
export type EfeitoDoEnvio =
  | { readonly tipo: "PRIMEIRO_ENVIO" }
  /** O formato ainda não foi enviado na versão atual: entra nela, no lugar do herdado, se há um. */
  | { readonly tipo: "COMPLETA_VERSAO"; readonly versao: number }
  | { readonly tipo: "NOVA_VERSAO"; readonly versao: number }
  /** `arquivada`: a que sai do `WIP`, como `R02`. Nula se não há nenhuma. */
  | { readonly tipo: "NOVA_REVISAO"; readonly arquivada: string | null };

export interface OpcaoDeRevisao {
  /** Como `R02`. */
  readonly rxx: string;
  readonly efeito: EfeitoDoEnvio;
}

export interface LinhaConferida {
  /** Na ordem do padrão. */
  readonly campos: readonly CampoConferido[];
  /** Nulo se algum campo do nome tiver problema. */
  readonly documento: DocumentoLido | null;
  readonly disciplinaId: string | null;
  readonly formato: Formato | null;
  readonly nomeFinal: string | null;
  readonly titulo: string | null;
  /** A sugerida se o nome não traz uma das opções: a primeira delas. Nula se não há nenhuma. */
  readonly revisaoEsperada: string | null;
  /**
   * As aceitas, qualquer que seja a do nome: a da `WIP`, se há uma, e a próxima, ou nenhuma se o documento espera uma
   * decisão. Nulas se não se sabe qual é a prancha e quando a disciplina é de outra equipe, porque revelariam um WIP
   * alheio.
   */
  readonly opcoesDeRevisao: readonly OpcaoDeRevisao[] | null;
  /** Vazio: a linha está pronta. */
  readonly problemas: readonly ProblemaDaLinha[];
  /** Não impedem o envio. */
  readonly avisos: readonly string[];
}

const listar = (itens: readonly string[], tipo: "conjunction" | "disjunction") =>
  new Intl.ListFormat("pt-BR", { type: tipo }).format(itens);

const numerosDasLinhas = (indices: readonly number[]) =>
  listar(
    indices.map((indice) => String(indice + 1)),
    "conjunction",
  );

const emMegabytes = (bytes: number) => `${String(Number((bytes / 1024 ** 2).toFixed(1))).replace(".", ",")} MB`;

/** O que o nome diz, já com as correções, antes de comparar com o projeto. */
function lerLinha(
  { nome, correcoes = {} }: LinhaInformada,
  contexto: Omit<ContextoDaConferencia, "documentos">,
) {
  const { definicao, disciplinas, disciplinasQueEnvia } = contexto;
  const leitura = lerNomeDeArquivo(nome, contexto);
  const chaves = definicao.campos.map(chaveDoCampo);
  const valores: ValoresDosCampos = Object.fromEntries(
    chaves.map((chave, indice) => [chave, correcoes[chave]?.trim() ?? leitura.campos[indice]?.valor ?? ""]),
  );
  const { campos, documento } = conferirCampos(valores, contexto);

  const valido = (procurada: ChaveDoCampo) => {
    const campo = campos[chaves.indexOf(procurada)];
    return campo?.problema === null ? campo.valor : null;
  };
  const disciplina = disciplinas.find(({ codigo }) => codigo === valido("DISCIPLINA")) ?? null;
  const identidade = identificarPrancha(definicao, campos);
  return {
    leitura,
    chaves,
    valores,
    campos,
    documento,
    disciplina,
    podeEnviar: disciplina !== null && disciplinasQueEnvia.has(disciplina.id),
    fase: faseDoCodigo(definicao, valido("FASE") ?? ""),
    revisao: valido("REVISAO"),
    prancha: identidade && { fase: identidade.fase, chavePrancha: chaveDaPrancha(identidade) },
  };
}

type LinhaLida = ReturnType<typeof lerLinha>;

const mesmaPrancha = (uma: PranchaNaFase, outra: PranchaNaFase) =>
  uma.fase === outra.fase && uma.chavePrancha === outra.chavePrancha;

/** Nula também para a disciplina de outra equipe: o que se lê aqui revelaria um WIP alheio. */
function revisoesDaPrancha({ podeEnviar, prancha }: LinhaLida, { documentos }: ContextoDaConferencia) {
  if (!podeEnviar || !prancha) return null;
  return documentos.find((candidato) => mesmaPrancha(candidato, prancha))?.revisoes ?? [];
}

function efeitoDoEnvio(revisoes: readonly RevisaoNaConferencia[], numero: number, formato: Formato): EfeitoDoEnvio {
  if (revisoes.length === 0) return { tipo: "PRIMEIRO_ENVIO" };
  const { naWip, versao, aArquivar } = destinoDoArquivo(revisoes, numero, formato);
  if (!naWip) return { tipo: "NOVA_REVISAO", arquivada: aArquivar && codigoDaRevisao(aArquivar.numero) };
  return { tipo: versao > naWip.versaoAtual ? "NOVA_VERSAO" : "COMPLETA_VERSAO", versao };
}

/** A de uma disciplina inexistente lista os códigos a escolher: só os que o seletor da tela oferece à pessoa. */
function mensagemDaDisciplina({ valores }: LinhaLida, contexto: ContextoDaConferencia): string | null {
  const disciplinas = contexto.disciplinas.filter(({ id }) => contexto.disciplinasQueEnvia.has(id));
  const { campos } = conferirCampos(valores, { ...contexto, disciplinas });
  return campos.find(({ tipo }) => tipo === "DISCIPLINA")?.problema ?? null;
}

function problemasDosCampos(
  lida: LinhaLida,
  contexto: ContextoDaConferencia,
  revisoesAceitas: readonly string[] | null,
): ProblemaDaLinha[] {
  const { chaves, campos, disciplina, podeEnviar, fase, revisao } = lida;
  const { fasesPorDisciplina } = contexto;
  const doProjeto: Partial<Record<ChaveDoCampo, string>> = {};
  if (disciplina && !podeEnviar) {
    doProjeto.DISCIPLINA =
      disciplina.equipeId === null
        ? `${disciplina.nome} está sem equipe: ninguém pode enviar.`
        : `${disciplina.nome} é de outra equipe. Você só envia arquivos das disciplinas da sua.`;
  }
  if (disciplina && fase && !fasesPorDisciplina[disciplina.id]?.includes(fase)) {
    doProjeto.FASE = `A fase ${descreverFase(fase).nome} não está prevista para ${disciplina.nome}.`;
  }
  if (revisao !== null && revisoesAceitas !== null && !revisoesAceitas.includes(revisao)) {
    doProjeto.REVISAO = `Revisão “${revisao}” fora da sequência. Use ${listar(revisoesAceitas, "disjunction")}.`;
  }
  return chaves.flatMap((campo, indice) => {
    const doCampo = campo === "DISCIPLINA" && !disciplina ? mensagemDaDisciplina(lida, contexto) : campos[indice].problema;
    const mensagem = doCampo ?? doProjeto[campo];
    return mensagem ? [{ campo, mensagem }] : [];
  });
}

function problemaDoFormato(
  extensao: string | null,
  formato: Formato | null,
  aceitos: readonly Formato[],
): string | null {
  if (formato && aceitos.includes(formato)) return null;
  const situacao = extensao
    ? `O projeto não aceita arquivos .${extensao.toLowerCase()}`
    : "O arquivo está sem extensão";
  return `${situacao}. Use ${listar(aceitos, "disjunction")}.`;
}

function problemaDoTamanho(tamanho: number, maximo: number): string | null {
  // Escrito assim para que um tamanho que não é número também seja recusado.
  if (!(tamanho > 0)) return "O arquivo está vazio.";
  return tamanho > maximo ? `O arquivo passa do limite de ${emMegabytes(maximo)}.` : null;
}

const problemaDoNomeDoArquivo = (nome: string): string | null =>
  nome.length > TAMANHO_MAXIMO_DO_NOME_DO_ARQUIVO
    ? `O nome do arquivo tem ${nome.length} caracteres. Use até ${TAMANHO_MAXIMO_DO_NOME_DO_ARQUIVO}.`
    : null;

function problemaDoTitulo(titulo: string): string | null {
  switch (falhaDoTexto(titulo)) {
    case "PROIBIDO":
      return "Título com caracteres invisíveis que não podem ser usados. Digite-o de novo.";
    case "LONGO":
      return `Título com ${titulo.length} caracteres. Use até ${TAMANHO_MAXIMO_DO_NOME}.`;
    default:
      return null;
  }
}

/** Sem a quantidade certa, não há como saber qual campo falta ou sobra, e todos ficam para preencher. */
function avisoDaQuantidade({ leitura, campos }: LinhaLida): string | null {
  if (leitura.campos.length > 0 || campos.every(({ problema }) => problema === null)) return null;
  const { camposEncontrados: encontrados, camposEsperados } = leitura;
  const esperados = `${campos.length > camposEsperados ? "ao menos " : ""}${camposEsperados}`;
  return `O nome tem ${encontrados} ${encontrados === 1 ? "campo" : "campos"}, e o padrão pede ${esperados}. Preencha os que estão em branco.`;
}

interface LinhaComPrancha {
  readonly conferida: LinhaConferida;
  readonly prancha: PranchaNaFase | null;
  /** Do nome ou digitado. Nulo se o título vem da revisão anterior ou do código. */
  readonly tituloProprio: string | null;
}

function conferir(linha: LinhaInformada, contexto: ContextoDaConferencia): LinhaComPrancha {
  const lida = lerLinha(linha, contexto);
  const { campos, documento, valores } = lida;
  const { extensao } = separarExtensao(linha.nome);
  const formato = formatoDaExtensao(extensao ?? "");
  const revisoes = revisoesDaPrancha(lida, contexto);
  const congelamento = revisoes && motivoDoCongelamento(revisoes, "ENVIAR");
  const numeros = revisoes && (congelamento ? [] : numerosAceitos(revisoes));
  const revisoesAceitas = numeros && numeros.map(codigoDaRevisao);
  // Um formato que o sistema não reconhece já impede a linha: qualquer um serve para dizer o efeito de cada opção.
  const opcoesDeRevisao =
    revisoes &&
    numeros!.map((numero) => ({
      rxx: codigoDaRevisao(numero),
      efeito: efeitoDoEnvio(revisoes, numero, formato ?? "PDF"),
    }));

  const daDescricao = campos.find(({ tipo }) => tipo === "DESCRICAO")?.valor;
  const digitado = daDescricao ? "" : lerDescricao(linha.titulo ?? "");
  const doTipo = campos.find(({ tipo }) => tipo === "TIPO")?.significado ?? null;

  const doArquivo = (campo: ProblemaDaLinha["campo"], mensagem: string | null) => (mensagem ? [{ campo, mensagem }] : []);
  const avisoDosCampos = avisoDaQuantidade(lida);
  return {
    prancha: documento && lida.prancha,
    tituloProprio: documento && (documento.descricao ?? (digitado || null)),
    conferida: {
      campos: campos.map(({ nome, valor, significado }, indice) => ({
        chave: lida.chaves[indice],
        nome,
        valor,
        significado,
      })),
      documento,
      disciplinaId: lida.disciplina?.id ?? null,
      formato,
      nomeFinal: documento && extensao ? montarNome(contexto.definicao, valores, extensao.toLowerCase()) : null,
      titulo:
        documento &&
        tituloExibido({
          descricao: documento.descricao,
          digitado: digitado || null,
          anterior: revisoes && descricaoAnterior(revisoes),
          tipo: doTipo,
          folha: documento.folha,
        }),
      revisaoEsperada: revisoesAceitas?.[0] ?? null,
      opcoesDeRevisao,
      problemas: [
        ...doArquivo("NOME", congelamento),
        ...problemasDosCampos(lida, contexto, congelamento ? null : revisoesAceitas),
        ...doArquivo("TITULO", problemaDoTitulo(digitado)),
        ...doArquivo("O_QUE_MUDOU", problemaDaAnotacao(lerDescricao(linha.oQueMudou ?? ""))),
        ...doArquivo("FORMATO", problemaDoFormato(extensao, formato, contexto.formatosAceitos)),
        ...doArquivo("TAMANHO", problemaDoTamanho(linha.tamanho, contexto.tamanhoMaximo)),
        ...doArquivo("NOME", problemaDoNomeDoArquivo(linha.nome)),
      ],
      avisos: avisoDosCampos ? [avisoDosCampos] : [],
    },
  };
}

export const conferirLinha = (linha: LinhaInformada, contexto: ContextoDaConferencia): LinhaConferida =>
  conferir(linha, contexto).conferida;

/** Antes de ler os nomes: o tamanho do lote é o que limita o trabalho. */
function exigirTamanhoDoLote(linhas: readonly unknown[]): void {
  if (linhas.length === 0) throw invalido("Escolha ao menos um arquivo.", "arquivos");
  if (linhas.length > LIMITE_DO_LOTE) throw invalido(`Envie até ${LIMITE_DO_LOTE} arquivos de cada vez.`, "arquivos");
}

/**
 * O que buscar no banco para preencher `documentos`, sem repetir. As de disciplinas de outras equipes ficam de fora: a
 * conferência não pode depender delas.
 */
export function pranchasDoLote(
  linhas: readonly LinhaInformada[],
  contexto: Omit<ContextoDaConferencia, "documentos">,
): PranchaNaFase[] {
  exigirTamanhoDoLote(linhas);
  const pranchas = linhas.flatMap((linha) => {
    const { podeEnviar, prancha } = lerLinha(linha, contexto);
    return podeEnviar && prancha ? [prancha] : [];
  });
  return pranchas.filter((prancha, indice) => pranchas.findIndex((outra) => mesmaPrancha(outra, prancha)) === indice);
}

/** Os índices das linhas com a mesma chave. As de chave nula ficam de fora. */
function agrupar(chaves: readonly (string | null)[]): number[][] {
  const grupos = new Map<string, number[]>();
  chaves.forEach((chave, indice) => {
    if (chave !== null) grupos.set(chave, [...(grupos.get(chave) ?? []), indice]);
  });
  return [...grupos.values()];
}

/** Na ordem recebida: as mensagens citam as linhas pela posição, a partir de 1. */
export function conferirLote(linhas: readonly LinhaInformada[], contexto: ContextoDaConferencia): LinhaConferida[] {
  exigirTamanhoDoLote(linhas);
  const lote = linhas.map((linha) => conferir(linha, contexto));

  const repetidas = new Map<number, ProblemaDaLinha>();
  const doMesmoArquivo = agrupar(
    lote.map(({ prancha, conferida: { documento, formato } }) =>
      prancha && documento && formato
        ? JSON.stringify([prancha.fase, prancha.chavePrancha, documento.revisao, formato])
        : null,
    ),
  );
  for (const grupo of doMesmoArquivo.filter(({ length }) => length > 1)) {
    for (const indice of grupo) {
      const outras = grupo.filter((outro) => outro !== indice);
      const quais = `${outras.length === 1 ? "da linha" : "das linhas"} ${numerosDasLinhas(outras)}`;
      const mensagem = `Mesmo código, revisão e formato ${quais}. Envie só um deles.`;
      repetidas.set(indice, { campo: "NOME", mensagem });
    }
  }

  const emRevisoesDiferentes = new Map<number, ProblemaDaLinha>();
  const comTitulosDiferentes = new Map<number, string>();
  const titulosDoLote = new Map<number, string>();
  const doMesmoDocumento = agrupar(
    lote.map(({ prancha }) => prancha && JSON.stringify([prancha.fase, prancha.chavePrancha])),
  );
  for (const grupo of doMesmoDocumento) {
    if (new Set(grupo.map((indice) => lote[indice].conferida.documento!.revisao)).size > 1) {
      const mensagem = `As linhas ${numerosDasLinhas(grupo)} são do mesmo documento, em revisões diferentes. Use a mesma em todas.`;
      for (const indice of grupo) emRevisoesDiferentes.set(indice, { campo: "REVISAO", mensagem });
    }

    const comTitulo = grupo.filter((indice) => lote[indice].tituloProprio !== null);
    const [titulo, ...outros] = new Set(comTitulo.map((indice) => lote[indice].tituloProprio!));
    // As linhas sem título ficam com o das outras, qualquer que seja a ordem em que chegarem.
    if (titulo !== undefined && outros.length === 0) for (const indice of grupo) titulosDoLote.set(indice, titulo);
    if (outros.length === 0) continue;
    const aviso = `As linhas ${numerosDasLinhas(comTitulo)} são do mesmo documento, com títulos diferentes. Vale o do último arquivo enviado.`;
    for (const indice of comTitulo) comTitulosDiferentes.set(indice, aviso);
  }

  return lote.map(({ conferida }, indice) => {
    const aviso = comTitulosDiferentes.get(indice);
    const jaRecusada = conferida.problemas.some(({ campo }) => campo === "REVISAO");
    const doLote = [repetidas.get(indice), jaRecusada ? undefined : emRevisoesDiferentes.get(indice)];
    return {
      ...conferida,
      titulo: titulosDoLote.get(indice) ?? conferida.titulo,
      problemas: [...conferida.problemas, ...doLote.filter((problema) => problema !== undefined)],
      avisos: aviso ? [...conferida.avisos, aviso] : conferida.avisos,
    };
  });
}

/** Nula, e o documento novo fica solto na fase, se ela é de outro par ou não existe mais. `pastas`: as do projeto. */
export const subpastaDoEnvio = (
  { pastaId, disciplinaId, fase }: Pick<Envio, "pastaId" | "disciplinaId" | "fase">,
  pastas: readonly Pasta[],
): string | null =>
  pastas.find(
    (pasta) =>
      pasta.id === pastaId && pasta.disciplinaId === disciplinaId && pasta.fase === fase && pasta.excluidaEm === null,
  )?.id ?? null;

export interface LinhaAEnviar extends LinhaInformada {
  /** Em hexadecimal minúsculo, calculados no navegador. */
  readonly sha256: string;
  readonly md5: string;
}

/** `conferida`: a de `arquivo`, lida agora. O primeiro problema recusa o envio. */
export function novoEnvio(
  arquivo: LinhaAEnviar,
  conferida: LinhaConferida,
  dados: Pick<Envio, "projetoId" | "autorId" | "versaoDoPadrao" | "pastaId"> & { readonly pastas: readonly Pasta[] },
  agora: Date,
): Envio {
  const [problema] = conferida.problemas;
  if (problema) throw invalido(problema.mensagem, problema.campo);
  const { documento, disciplinaId, formato, titulo } = conferida;
  if (!documento || !disciplinaId || !formato || !titulo) throw invalido("Confira o nome do arquivo.", "NOME");
  if (!Number.isSafeInteger(arquivo.tamanho)) throw invalido("Tamanho de arquivo inválido.", "TAMANHO");
  if (!/^[0-9a-f]{64}$/.test(arquivo.sha256) || !/^[0-9a-f]{32}$/.test(arquivo.md5)) {
    throw invalido("Não foi possível conferir o conteúdo do arquivo. Escolha-o de novo.", "NOME");
  }
  return {
    id: crypto.randomUUID(),
    projetoId: dados.projetoId,
    autorId: dados.autorId,
    disciplinaId,
    fase: documento.fase,
    chavePrancha: chaveDaPrancha(documento),
    codigo: documento.codigo,
    numero: Number(documento.revisao.slice(1)),
    descricao: documento.descricao ?? (lerDescricao(arquivo.titulo ?? "") || null),
    titulo,
    versaoDoPadrao: dados.versaoDoPadrao,
    formato,
    tamanho: arquivo.tamanho,
    sha256: arquivo.sha256,
    md5: arquivo.md5,
    nomeOriginal: trocarProibidos(arquivo.nome),
    oQueMudou: lerDescricao(arquivo.oQueMudou ?? "") || null,
    pastaId: subpastaDoEnvio({ pastaId: dados.pastaId, disciplinaId, fase: documento.fase }, dados.pastas),
    situacao: "AGUARDANDO",
    motivoDaRecusa: null,
    arquivoId: null,
    validoAte: validadeDoEnvio(agora),
    criadoEm: agora,
  };
}

/**
 * Confere de novo, com a configuração de agora, o que foi aceito ao iniciar. O que vale para o projeto inteiro vem do
 * padrão atual: se isso mudou, o código também muda, e a cópia já feita teria o nome antigo. O título é o de agora: o do
 * início pode ser o de uma revisão arquivada desde então.
 */
export function conferirEnvio(envio: Envio, contexto: ContextoDaConferencia): { readonly titulo: string } {
  const { definicao, codigoDaObra } = contexto;
  const prancha = lerChaveDaPrancha(envio.chavePrancha);
  const valorDe = (campo: CampoDoPadrao): string => {
    switch (campo.tipo) {
      case "OBRA":
        return codigoDaObra;
      case "EMPRESA":
      case "CENTRO_DE_CUSTO":
        return campo.codigo;
      case "DISCIPLINA":
        return prancha.disciplina;
      case "FASE":
        return definicao.fases[envio.fase];
      case "TIPO":
        return prancha.tipo ?? "";
      case "FOLHA":
        return prancha.folha;
      case "EXTRA":
        return prancha.extras.find(({ id }) => id === campo.id)?.codigo ?? "";
      case "REVISAO":
        return codigoDaRevisao(envio.numero);
      case "DESCRICAO":
        return envio.descricao ?? "";
    }
  };
  const { problemas, documento, disciplinaId, titulo } = conferirLinha(
    {
      nome: `arquivo.${descreverFormato(envio.formato).extensao}`,
      tamanho: envio.tamanho,
      correcoes: Object.fromEntries(definicao.campos.map((campo) => [chaveDoCampo(campo), valorDe(campo)])),
      titulo: envio.descricao ?? "",
    },
    contexto,
  );
  if (problemas.length > 0) throw conflito(problemas[0].mensagem);
  const mesmaIdentidade =
    documento?.codigo === envio.codigo &&
    chaveDaPrancha(documento) === envio.chavePrancha &&
    disciplinaId === envio.disciplinaId;
  if (!mesmaIdentidade) {
    throw conflito("O padrão de nomes do projeto mudou durante o envio. Confira o nome do arquivo e envie de novo.");
  }
  return { titulo: titulo ?? envio.titulo };
}
