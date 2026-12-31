import type { Disciplina } from "./disciplina";
import { conflito, invalido } from "./erros";
import { descreverFase, FASES, type Fase } from "./fase";
import { separarExtensao } from "./formato";
import { falhaDoTexto, formaComparavel, lerNome, limparNome, TAMANHO_MAXIMO_DO_NOME } from "./nome";

/** As regras do CDE dependem destes: podem mudar de ordem, mas não sair do padrão. */
const CAMPOS_OBRIGATORIOS = ["OBRA", "DISCIPLINA", "FASE", "FOLHA", "REVISAO"] as const;
type CampoObrigatorio = (typeof CAMPOS_OBRIGATORIOS)[number];
/** Vem no padrão inicial, mas pode sair: aí só a folha distingue as pranchas de uma disciplina. */
const CAMPO_DE_TIPO = "TIPO" as const;
/** Texto livre e opcional: não identifica o documento. */
const CAMPO_DE_DESCRICAO = "DESCRICAO" as const;
type CampoSemConfiguracao = CampoObrigatorio | typeof CAMPO_DE_TIPO | typeof CAMPO_DE_DESCRICAO;
/** Opcionais, com um só código, igual em todos os arquivos do projeto. */
const CAMPOS_DE_CODIGO_UNICO = ["EMPRESA", "CENTRO_DE_CUSTO"] as const;
type TipoDeCodigoUnico = (typeof CAMPOS_DE_CODIGO_UNICO)[number];

export const NOMES_DOS_CAMPOS: Readonly<Record<CampoSemConfiguracao | TipoDeCodigoUnico, string>> = {
  OBRA: "Obra",
  DISCIPLINA: "Disciplina",
  FASE: "Fase",
  TIPO: "Tipo",
  FOLHA: "Folha",
  REVISAO: "Revisão",
  DESCRICAO: "Descrição",
  EMPRESA: "Empresa",
  CENTRO_DE_CUSTO: "Centro de custo",
};

export const SEPARADORES = ["-", "_"] as const;
type Separador = (typeof SEPARADORES)[number];

export const LIMITE_DE_CAMPOS_EXTRAS = 3;
/** Em cada lista: a de tipos e a de cada campo extra. */
export const LIMITE_DE_CODIGOS = 100;
export const DIGITOS_DA_FOLHA: readonly number[] = [2, 3, 4];

export interface CodigoComNome {
  readonly codigo: string;
  readonly nome: string;
}

export interface CampoExtra {
  readonly tipo: "EXTRA";
  /** Vem do primeiro nome do campo e continua o mesmo quando ele é renomeado: é o que liga as pranchas. */
  readonly id: string;
  readonly nome: string;
  readonly codigos: readonly string[];
}

export interface CampoDeCodigoUnico {
  readonly tipo: TipoDeCodigoUnico;
  readonly codigo: string;
}

export type CampoDoPadrao = { readonly tipo: CampoSemConfiguracao } | CampoDeCodigoUnico | CampoExtra;

export interface DefinicaoDoPadrao {
  readonly campos: readonly CampoDoPadrao[];
  readonly separador: Separador;
  readonly fases: Readonly<Record<Fase, string>>;
  /** Continua guardada quando o campo Tipo sai do padrão, para voltar com ele. */
  readonly tipos: readonly CodigoComNome[];
  readonly folha: { readonly prefixo: string; readonly digitos: number };
}

type CampoAIdentificar =
  | Exclude<CampoDoPadrao, CampoExtra>
  | (Omit<CampoExtra, "id"> & { readonly id?: string });

/** Os campos extras podem estar sem `id`: na tela, antes de salvar, e nos padrões gravados antes de ele existir. */
export interface DefinicaoAIdentificar extends Omit<DefinicaoDoPadrao, "campos"> {
  readonly campos: readonly CampoAIdentificar[];
}

/** Os valores crus de um formulário. */
export interface DefinicaoInformada {
  readonly campos: readonly {
    readonly tipo: string;
    readonly id?: string;
    readonly nome?: string;
    readonly codigo?: string;
    readonly codigos?: readonly string[];
  }[];
  readonly separador: string;
  readonly fases: Readonly<Partial<Record<Fase, string>>>;
  readonly tipos: readonly CodigoComNome[];
  readonly folha: { readonly prefixo: string; readonly digitos: number };
}

/** Uma versão nunca muda. Vale a maior, e cada documento guardará a que usou. */
export interface PadraoNomenclatura {
  readonly projetoId: string;
  readonly versao: number;
  readonly definicao: DefinicaoDoPadrao;
}

/** A migração da F01 grava esta mesma definição, em SQL, nos projetos que já existiam. */
export const PADRAO_INICIAL: DefinicaoDoPadrao = {
  campos: (["OBRA", "DISCIPLINA", "FASE", CAMPO_DE_TIPO, "FOLHA", "REVISAO"] as const).map((tipo) => ({ tipo })),
  separador: "-",
  fases: { ESTUDO_PRELIMINAR: "EP", ANTEPROJETO: "AP", LEGAL: "LG", PRE_EXECUTIVO: "PE", EXECUTIVO: "EX" },
  tipos: [
    { codigo: "PL", nome: "Planta" },
    { codigo: "CT", nome: "Corte" },
    { codigo: "FA", nome: "Fachada" },
    { codigo: "DT", nome: "Detalhe" },
    { codigo: "MD", nome: "Memorial descritivo" },
    { codigo: "LM", nome: "Lista de materiais" },
    { codigo: "MO", nome: "Modelo" },
  ],
  folha: { prefixo: "F", digitos: 3 },
};

export const padraoInicial = (projetoId: string): PadraoNomenclatura => ({
  projetoId,
  versao: 1,
  definicao: PADRAO_INICIAL,
});

/** Os códigos já aceitos da mesma lista entram em `anteriores`. */
function lerCodigo(codigo: string, anteriores: readonly string[], campo: string): string {
  if (!/^[A-Z0-9]{1,6}$/.test(codigo)) {
    throw invalido("Use de 1 a 6 letras maiúsculas, sem acento, ou números em cada código.", campo);
  }
  if (anteriores.includes(codigo)) throw invalido(`O código ${codigo} está repetido nesta lista.`, campo);
  return codigo;
}

const FORMATOS_DE_CODIGO_UNICO: Readonly<Record<TipoDeCodigoUnico, { formato: RegExp; regra: string }>> = {
  EMPRESA: { formato: /^[A-Z0-9]{2,10}$/, regra: "Use de 2 a 10 letras maiúsculas, sem acento, ou números." },
  CENTRO_DE_CUSTO: { formato: /^[0-9]{1,12}$/, regra: "Use só números, até 12." },
};

function lerCodigoUnico(tipo: TipoDeCodigoUnico, codigo: string, campo: string): CampoDeCodigoUnico {
  const { formato, regra } = FORMATOS_DE_CODIGO_UNICO[tipo];
  if (!formato.test(codigo)) throw invalido(regra, campo);
  return { tipo, codigo };
}

/** Antes de ler a lista: a busca por repetidos cresce com o quadrado do tamanho dela. */
function exigirLimiteDeCodigos(lista: readonly unknown[], oQue: string, campo: string): void {
  if (lista.length > LIMITE_DE_CODIGOS) throw invalido(`Use até ${LIMITE_DE_CODIGOS} ${oQue}.`, campo);
}

const lerCodigos = (codigos: readonly string[], campoDe: (indice: number) => string): string[] =>
  codigos.map((codigo, indice) => lerCodigo(codigo, codigos.slice(0, indice), campoDe(indice)));

const extrasDe = ({ campos }: DefinicaoDoPadrao) => campos.filter((campo) => campo.tipo === "EXTRA");

/**
 * Quem já tem `id` o mantém. Depois, um campo com o nome que outro tinha por último é o mesmo que voltou, e retoma o
 * `id` dele. Os demais são novos: não tomam nenhum já usado, ou herdariam as pranchas de um campo renomeado.
 * `historico` vai da versão mais antiga à atual.
 */
function identificarCampos(
  campos: readonly CampoAIdentificar[],
  historico: readonly DefinicaoDoPadrao[],
): CampoDoPadrao[] {
  const doHistorico = historico.flatMap(extrasDe);
  const jaUsados = new Set(doHistorico.map(({ id }) => id));
  const ultimosNomes = new Map(doHistorico.map(({ id, nome }) => [id, formaComparavel(nome)]));

  const usados = new Set<string>();
  const mantidos = campos.map((campo) => {
    if (campo.tipo !== "EXTRA" || campo.id === undefined || usados.has(campo.id)) return null;
    usados.add(campo.id);
    return campo.id;
  });
  const atribuir = (nome: string) => {
    const base = formaComparavel(nome);
    let id = doHistorico.findLast((extra) => ultimosNomes.get(extra.id) === base && !usados.has(extra.id))?.id;
    for (let numero = 1; id === undefined; numero += 1) {
      const candidato = numero === 1 ? base : `${base}-${numero}`;
      if (!usados.has(candidato) && !jaUsados.has(candidato)) id = candidato;
    }
    usados.add(id);
    return id;
  };
  return campos.map((campo, indice) => {
    if (campo.tipo !== "EXTRA") return campo;
    const { tipo, nome, codigos } = campo;
    return { tipo, id: mantidos[indice] ?? atribuir(nome), nome, codigos };
  });
}

/** Para o que vem do banco: as versões gravadas são imutáveis, e as primeiras não têm `id` nos campos extras. */
export const identificarDefinicao = (gravada: DefinicaoAIdentificar): DefinicaoDoPadrao => ({
  ...gravada,
  campos: identificarCampos(gravada.campos, []),
});

function lerCampos(
  informados: DefinicaoInformada["campos"],
  historico: readonly DefinicaoDoPadrao[],
): CampoDoPadrao[] {
  for (const obrigatorio of CAMPOS_OBRIGATORIOS) {
    if (informados.filter(({ tipo }) => tipo === obrigatorio).length !== 1) {
      throw invalido(`O campo ${NOMES_DOS_CAMPOS[obrigatorio]} precisa aparecer uma vez no padrão.`, "campos");
    }
  }
  if (informados.filter(({ tipo }) => tipo === "EXTRA").length > LIMITE_DE_CAMPOS_EXTRAS) {
    throw invalido(`Use até ${LIMITE_DE_CAMPOS_EXTRAS} campos extras.`, "campos");
  }
  for (const opcional of [...CAMPOS_DE_CODIGO_UNICO, CAMPO_DE_TIPO, CAMPO_DE_DESCRICAO]) {
    if (informados.filter(({ tipo }) => tipo === opcional).length > 1) {
      throw invalido(`Use só um campo ${NOMES_DOS_CAMPOS[opcional]}.`, "campos");
    }
  }

  const atual = historico.at(-1);
  const idsAtuais = atual ? extrasDe(atual).map(({ id }) => id) : [];
  const nomesReservados = Object.values(NOMES_DOS_CAMPOS).map(formaComparavel);
  const nomesUsados: string[] = [];
  const campos = informados.map((informado, indice): CampoAIdentificar => {
    const semConfiguracao = [...CAMPOS_OBRIGATORIOS, CAMPO_DE_TIPO, CAMPO_DE_DESCRICAO].find(
      (tipo) => tipo === informado.tipo,
    );
    if (semConfiguracao) return { tipo: semConfiguracao };
    const deCodigoUnico = CAMPOS_DE_CODIGO_UNICO.find((tipo) => tipo === informado.tipo);
    if (deCodigoUnico) return lerCodigoUnico(deCodigoUnico, informado.codigo ?? "", `campos.${indice}.codigo`);
    if (informado.tipo !== "EXTRA") throw invalido("Escolha os campos da lista.", "campos");

    const nome = lerNome(informado.nome ?? "", `campos.${indice}.nome`);
    if (nomesReservados.includes(formaComparavel(nome))) {
      throw invalido(`${nome} é um nome reservado do padrão. Dê outro nome a este campo.`, `campos.${indice}.nome`);
    }
    if (nomesUsados.includes(formaComparavel(nome))) {
      throw invalido(`Já existe um campo com o nome ${nome}.`, `campos.${indice}.nome`);
    }
    nomesUsados.push(formaComparavel(nome));

    const campoDosCodigos = `campos.${indice}.codigos`;
    const informadosDoCampo = informado.codigos ?? [];
    exigirLimiteDeCodigos(informadosDoCampo, "códigos em cada campo extra", campoDosCodigos);
    const codigos = lerCodigos(informadosDoCampo, () => campoDosCodigos);
    if (codigos.length === 0) throw invalido(`Informe ao menos um código para ${nome}.`, campoDosCodigos);
    // Um `id` desconhecido só pode ter sido escrito à mão: ligaria o campo a pranchas que não são dele.
    const id = idsAtuais.find((atual) => atual === informado.id);
    return { tipo: "EXTRA", id, nome, codigos };
  });
  return identificarCampos(campos, historico);
}

function lerFasesDoPadrao(informadas: DefinicaoInformada["fases"]): Record<Fase, string> {
  const codigos = lerCodigos(
    FASES.map((fase) => informadas[fase] ?? ""),
    (indice) => `fases.${FASES[indice]}`,
  );
  return Object.fromEntries(FASES.map((fase, indice) => [fase, codigos[indice]])) as Record<Fase, string>;
}

function lerTipos(informados: DefinicaoInformada["tipos"]): CodigoComNome[] {
  if (informados.length === 0) throw invalido("Informe ao menos um tipo de documento.", "tipos");
  exigirLimiteDeCodigos(informados, "tipos de documento", "tipos");
  const codigos = lerCodigos(
    informados.map(({ codigo }) => codigo),
    (indice) => `tipos.${indice}.codigo`,
  );
  return informados.map(({ nome }, indice) => ({
    codigo: codigos[indice],
    nome: lerNome(nome, `tipos.${indice}.nome`),
  }));
}

function lerFolha({ prefixo, digitos }: DefinicaoInformada["folha"]): DefinicaoDoPadrao["folha"] {
  if (!/^[A-Z]{0,2}$/.test(prefixo)) {
    throw invalido("Use até 2 letras maiúsculas, sem acento, ou deixe em branco.", "folha.prefixo");
  }
  if (!DIGITOS_DA_FOLHA.includes(digitos)) {
    throw invalido(`Use de ${DIGITOS_DA_FOLHA[0]} a ${DIGITOS_DA_FOLHA.at(-1)} dígitos.`, "folha.digitos");
  }
  return { prefixo, digitos };
}

/** `historico`: as definições do projeto, da mais antiga à atual. Sem ele, todo campo extra é novo. */
export function lerDefinicao(
  informada: DefinicaoInformada,
  historico: readonly DefinicaoDoPadrao[] = [],
): DefinicaoDoPadrao {
  const separador = SEPARADORES.find((opcao) => opcao === informada.separador);
  if (!separador) throw invalido("Use hífen (-) ou sublinhado (_) como separador.", "separador");
  const campos = lerCampos(informada.campos, historico);
  const comTipo = campos.some(({ tipo }) => tipo === CAMPO_DE_TIPO);
  return {
    campos,
    separador,
    fases: lerFasesDoPadrao(informada.fases),
    // Sem o campo, a tela esconde a lista: um erro nela não teria onde aparecer.
    tipos: comTipo ? lerTipos(informada.tipos) : (historico.at(-1) ?? PADRAO_INICIAL).tipos,
    folha: lerFolha(informada.folha),
  };
}

const conteudoDoCampo = (campo: CampoDoPadrao): readonly unknown[] => {
  if (campo.tipo === "EXTRA") return [campo.tipo, campo.id, campo.nome, campo.codigos];
  return "codigo" in campo ? [campo.tipo, campo.codigo] : [campo.tipo];
};

/** Só valores, em posições fixas: o `jsonb` não preserva a ordem das chaves. */
const conteudo = ({ campos, separador, fases, tipos, folha }: DefinicaoDoPadrao): string =>
  JSON.stringify([
    campos.map(conteudoDoCampo),
    separador,
    FASES.map((fase) => fases[fase]),
    tipos.map(({ codigo, nome }) => [codigo, nome]),
    [folha.prefixo, folha.digitos],
  ]);

export const mesmaDefinicao = (uma: DefinicaoDoPadrao, outra: DefinicaoDoPadrao): boolean =>
  conteudo(uma) === conteudo(outra);

interface TravaDeCodigo {
  readonly codigo: string;
  readonly motivo: string;
}

/** O que os documentos já enviados impedem, com o motivo que a tela mostra junto de cada controle. */
export interface TravasDoPadrao {
  /** Incluir ou tirar o Tipo ou um campo extra. */
  readonly campos: string | null;
  readonly folha: string | null;
  /** Não podem sair da lista. */
  readonly tipos: readonly TravaDeCodigo[];
  /** Não podem sair da lista do campo extra com esse `id`. */
  readonly extras: readonly (TravaDeCodigo & { readonly id: string })[];
  /** Não podem ser dados a essa fase. */
  readonly fases: readonly (TravaDeCodigo & { readonly fase: Fase })[];
}

const SEM_TRAVAS: TravasDoPadrao = { campos: null, folha: null, tipos: [], extras: [], fases: [] };

/** O código que uma fase já usa fica de fora, ainda que tenha sido de outra: uma troca antiga não pode travar o resto. */
function travasDasFases(atual: DefinicaoDoPadrao, historico: readonly DefinicaoDoPadrao[]): TravasDoPadrao["fases"] {
  return FASES.flatMap((fase) => {
    const donas = new Map(
      historico.flatMap(({ fases }) =>
        FASES.filter((outra) => outra !== fase && fases[outra] !== atual.fases[fase]).map(
          (outra) => [fases[outra], outra] as const,
        ),
      ),
    );
    return [...donas].map(([codigo, dona]) => ({
      fase,
      codigo,
      motivo: `O código ${codigo} já foi da fase ${descreverFase(dona).nome}: um arquivo antigo iria para a fase errada.`,
    }));
  });
}

/**
 * `chavesEmUso`: a `chaveDaPrancha` de cada documento do projeto, com ou sem repetição. `anteriores` são todas as versões
 * antes de `atual`: um código abandonado ainda está nos arquivos antigos.
 */
export function travasDoPadrao(
  { definicao }: PadraoNomenclatura,
  anteriores: readonly PadraoNomenclatura[],
  chavesEmUso: readonly string[],
): TravasDoPadrao {
  if (chavesEmUso.length === 0) return SEM_TRAVAS;
  const emUso = chavesEmUso.map(lerChaveDaPrancha);
  const tipos = new Set(emUso.map(({ tipo }) => tipo));
  return {
    campos:
      "O projeto já tem documentos enviados. Incluir ou tirar o Tipo ou um campo extra mudaria a identificação das pranchas.",
    folha: "O projeto já tem documentos enviados, e o formato da folha faz parte da identificação das pranchas.",
    tipos: definicao.tipos
      .filter(({ codigo }) => tipos.has(codigo))
      .map(({ codigo }) => ({ codigo, motivo: `O tipo ${codigo} está em documentos já enviados.` })),
    extras: extrasDe(definicao).flatMap(({ id, nome, codigos }) => {
      const usados = new Set(emUso.flatMap(({ extras }) => extras.filter((extra) => extra.id === id).map(({ codigo }) => codigo)));
      return codigos
        .filter((codigo) => usados.has(codigo))
        .map((codigo) => ({ id, codigo, motivo: `O código ${codigo} de ${nome} está em documentos já enviados.` }));
    }),
    fases: travasDasFases(definicao, [...anteriores.map((padrao) => padrao.definicao), definicao]),
  };
}

/** Os campos que entram na chave da prancha e podem sair do padrão. */
const camposQueIdentificam = ({ campos }: DefinicaoDoPadrao): ReadonlySet<ChaveDoCampo> =>
  new Set(campos.filter(({ tipo }) => tipo === CAMPO_DE_TIPO || tipo === "EXTRA").map(chaveDoCampo));

function conferirTravas(atual: DefinicaoDoPadrao, proxima: DefinicaoDoPadrao, travas: TravasDoPadrao): void {
  if (travas.campos && camposQueIdentificam(atual).symmetricDifference(camposQueIdentificam(proxima)).size > 0) {
    throw conflito(travas.campos, "campos");
  }
  for (const parte of ["prefixo", "digitos"] as const) {
    if (travas.folha && atual.folha[parte] !== proxima.folha[parte]) throw conflito(travas.folha, `folha.${parte}`);
  }
  for (const { codigo, motivo } of travas.tipos) {
    if (!proxima.tipos.some((tipo) => tipo.codigo === codigo)) throw conflito(motivo, "tipos");
  }
  for (const { id, codigo, motivo } of travas.extras) {
    const posicao = proxima.campos.findIndex(
      (campo) => campo.tipo === "EXTRA" && campo.id === id && !campo.codigos.includes(codigo),
    );
    if (posicao !== -1) throw conflito(motivo, `campos.${posicao}.codigos`);
  }
  for (const { fase, codigo, motivo } of travas.fases) {
    if (proxima.fases[fase] === codigo) throw conflito(motivo, `fases.${fase}`);
  }
}

/**
 * Nulo se nada mudou. `atual` e `chavesEmUso` precisam ter sido lidos depois de `IProjetoRepository.bloquear`.
 * `anteriores` são todas as versões antes dela, em ordem: sem elas, um campo recriado perderia a ligação com as suas
 * pranchas. `chavesEmUso`: como em `travasDoPadrao`.
 */
export function proximaVersao(
  atual: PadraoNomenclatura,
  informada: DefinicaoInformada,
  versaoBase: number,
  anteriores: readonly PadraoNomenclatura[],
  chavesEmUso: readonly string[] = [],
): PadraoNomenclatura | null {
  if (versaoBase !== atual.versao) {
    throw conflito("Outra pessoa mudou o padrão de nomes. Recarregue a página para ver a versão atual.");
  }
  const definicao = lerDefinicao(
    informada,
    [...anteriores, atual].map((padrao) => padrao.definicao),
  );
  if (mesmaDefinicao(atual.definicao, definicao)) return null;
  conferirTravas(atual.definicao, definicao, travasDoPadrao(atual, anteriores, chavesEmUso));
  return { projetoId: atual.projetoId, versao: atual.versao + 1, definicao };
}

export interface CampoLido {
  readonly tipo: CampoDoPadrao["tipo"];
  readonly nome: string;
  readonly valor: string;
  /** O nome por trás do código, quando há um. */
  readonly significado: string | null;
  readonly problema: string | null;
}

export interface DocumentoLido {
  /** Sem a revisão nem a descrição: é o que identifica o documento. */
  readonly codigo: string;
  readonly revisao: string;
  readonly disciplina: string;
  readonly fase: Fase;
  /** Nulo se o padrão não o tem. */
  readonly tipo: string | null;
  readonly folha: string;
  readonly extras: readonly { readonly id: string; readonly nome: string; readonly codigo: string }[];
  /** Pode mudar de uma revisão para outra. Nula se o padrão não a tem ou se ela falta no nome. */
  readonly descricao: string | null;
}

export interface LeituraDoNome {
  /** Sem contar a descrição, que pode faltar. */
  readonly camposEsperados: number;
  readonly camposEncontrados: number;
  /** Vazio se a quantidade não bater: não há como saber qual campo falta ou sobra. */
  readonly campos: readonly CampoLido[];
  /** Nulo se algum campo tiver problema. */
  readonly documento: DocumentoLido | null;
}

export interface ContextoDaLeitura {
  readonly definicao: DefinicaoDoPadrao;
  readonly codigoDaObra: string;
  readonly disciplinas: readonly Pick<Disciplina, "codigo" | "nome">[];
}

/** `toUpperCase` trocaria também letras de fora do ASCII: `ı` viraria `I`, e `ß`, `SS`. */
const emMaiusculas = (texto: string) => texto.replace(/[a-z]/g, (letra) => letra.toUpperCase());

const enumerar = (itens: readonly string[]) =>
  itens.length < 2 ? itens.join("") : `${itens.slice(0, -1).join(", ")} ou ${itens.at(-1)}`;

const numerar = (prefixo: string, digitos: number, numero: number) => prefixo + String(numero).padStart(digitos, "0");

const DIGITOS_DA_REVISAO = 2;

export const codigoDaRevisao = (numero: number): string => numerar("R", DIGITOS_DA_REVISAO, numero);

type Conferencia = Pick<CampoLido, "significado" | "problema">;
const valido = (significado: string | null = null): Conferencia => ({ significado, problema: null });
const comProblema = (problema: string): Conferencia => ({ significado: null, problema });

function conferirNumero(valor: string, rotulo: string, prefixo: string, digitos: number, exemplo: number): Conferencia {
  const numero = valor.slice(prefixo.length);
  if (valor.startsWith(prefixo) && numero.length === digitos && /^[0-9]+$/.test(numero)) return valido();
  const formato = `${prefixo && `${prefixo} e `}${digitos} dígitos`;
  const situacao = valor ? "está fora do formato" : "em branco";
  return comProblema(`${rotulo} ${situacao}. Use ${formato}, como ${numerar(prefixo, digitos, exemplo)}.`);
}

function conferirDescricao(valor: string): Conferencia {
  switch (falhaDoTexto(valor)) {
    case "PROIBIDO":
      return comProblema("Descrição com caracteres invisíveis que não podem ser usados. Digite-a de novo.");
    case "LONGO":
      return comProblema(`Descrição com ${valor.length} caracteres. Use até ${TAMANHO_MAXIMO_DO_NOME}.`);
    default:
      return valido();
  }
}

function conferirCampo(
  campo: CampoDoPadrao,
  valor: string,
  { definicao, codigoDaObra, disciplinas }: ContextoDaLeitura,
): Conferencia {
  const nome = nomeDoCampo(campo);
  const rotulo = valor ? `${nome} “${valor}”` : nome;
  const daLista = (opcoes: readonly { codigo: string; nome: string | null }[]): Conferencia => {
    const opcao = opcoes.find(({ codigo }) => codigo === valor);
    if (opcao) return valido(opcao.nome);
    const situacao = valor ? "não existe no padrão" : "em branco";
    return comProblema(`${rotulo} ${situacao}. Use ${enumerar(opcoes.map(({ codigo }) => codigo))}.`);
  };
  const doProjeto = (codigo: string, naoConfere: string): Conferencia =>
    valor === codigo ? valido() : comProblema(`${rotulo} ${valor ? naoConfere : "em branco"}. Use ${codigo}.`);

  switch (campo.tipo) {
    case "OBRA":
      return doProjeto(codigoDaObra, "não é a deste projeto");
    case "EMPRESA":
      return doProjeto(campo.codigo, "não é a deste projeto");
    case "CENTRO_DE_CUSTO":
      return doProjeto(campo.codigo, "não é o deste projeto");
    case "DISCIPLINA": {
      const disciplina = disciplinas.find(({ codigo }) => codigo === valor);
      if (disciplina) return valido(disciplina.nome);
      const situacao = valor ? "não existe neste projeto" : "em branco";
      const saida =
        disciplinas.length === 0
          ? "Cadastre a disciplina antes."
          : `Escolha um código da lista: ${enumerar(disciplinas.map(({ codigo }) => codigo))}.`;
      return comProblema(`${rotulo} ${situacao}. ${saida}`);
    }
    case "FASE":
      return daLista(FASES.map((fase) => ({ codigo: definicao.fases[fase], nome: descreverFase(fase).nome })));
    case "TIPO":
      return daLista(definicao.tipos);
    case "EXTRA":
      return daLista(campo.codigos.map((codigo) => ({ codigo, nome: null })));
    case "FOLHA":
      return conferirNumero(valor, rotulo, definicao.folha.prefixo, definicao.folha.digitos, 1);
    case "REVISAO":
      return conferirNumero(valor, rotulo, "R", DIGITOS_DA_REVISAO, 0);
    case "DESCRICAO":
      return conferirDescricao(valor);
  }
}

export const nomeDoCampo = (campo: CampoDoPadrao): string =>
  campo.tipo === "EXTRA" ? campo.nome : NOMES_DOS_CAMPOS[campo.tipo];

export type ChaveDoCampo = Exclude<CampoDoPadrao, CampoExtra>["tipo"] | `EXTRA:${string}`;

/** Única no padrão. Não muda com a posição nem quando um campo extra é renomeado. */
export const chaveDoCampo = (campo: CampoDoPadrao): ChaveDoCampo =>
  campo.tipo === "EXTRA" ? `EXTRA:${campo.id}` : campo.tipo;

/** Campo ausente conta como em branco. */
export type ValoresDosCampos = Readonly<Partial<Record<ChaveDoCampo, string>>>;

export const faseDoCodigo = ({ fases }: DefinicaoDoPadrao, codigo: string): Fase | null =>
  FASES.find((fase) => fases[fase] === codigo) ?? null;

/** Um problema neles não impede reconhecer a prancha. */
const NAO_IDENTIFICAM: readonly CampoDoPadrao["tipo"][] = ["OBRA", "REVISAO", CAMPO_DE_DESCRICAO, ...CAMPOS_DE_CODIGO_UNICO];

export type IdentidadeNoNome = Pick<DocumentoLido, "disciplina" | "fase" | "tipo" | "folha" | "extras">;

const valorDoCampo = (campos: readonly CampoLido[], tipo: CampoSemConfiguracao) =>
  campos.find((campo) => campo.tipo === tipo)?.valor ?? "";

/** `campos` na ordem do padrão. Nula se algum dos campos que identificam a prancha ou a fase tiver problema. */
export function identificarPrancha(
  definicao: DefinicaoDoPadrao,
  campos: readonly CampoLido[],
): IdentidadeNoNome | null {
  const fase = faseDoCodigo(definicao, valorDoCampo(campos, "FASE"));
  if (!fase || campos.some(({ tipo, problema }) => problema && !NAO_IDENTIFICAM.includes(tipo))) return null;
  return {
    disciplina: valorDoCampo(campos, "DISCIPLINA"),
    fase,
    tipo: valorDoCampo(campos, CAMPO_DE_TIPO) || null,
    folha: valorDoCampo(campos, "FOLHA"),
    extras: definicao.campos.flatMap((campo, indice) =>
      campo.tipo === "EXTRA" ? [{ id: campo.id, nome: campo.nome, codigo: campos[indice].valor }] : [],
    ),
  };
}

function montarDocumento(definicao: DefinicaoDoPadrao, campos: readonly CampoLido[]): DocumentoLido | null {
  const identidade = identificarPrancha(definicao, campos);
  if (!identidade || campos.some(({ problema }) => problema)) return null;
  return {
    ...identidade,
    codigo: campos
      .filter(({ tipo }) => tipo !== "REVISAO" && tipo !== CAMPO_DE_DESCRICAO)
      .map(({ valor }) => valor)
      .join(definicao.separador),
    revisao: valorDoCampo(campos, "REVISAO"),
    descricao: valorDoCampo(campos, CAMPO_DE_DESCRICAO) || null,
  };
}

/** Um valor por campo, na ordem do padrão. A descrição é o que sobra entre os campos antes e depois dela. */
function distribuir(partes: readonly string[], { campos, separador }: DefinicaoDoPadrao): readonly string[] {
  const posicao = campos.findIndex(({ tipo }) => tipo === CAMPO_DE_DESCRICAO);
  if (posicao === -1) return partes;
  const fim = partes.length - (campos.length - posicao - 1);
  return [...partes.slice(0, posicao), partes.slice(posicao, fim).join(separador), ...partes.slice(fim)];
}

/** Vazia se em branco. Em NFC: o macOS envia os acentos decompostos, e a mesma descrição pareceria outra. */
export function lerDescricao(valor: string): string {
  const descricao = limparNome(valor).normalize("NFC");
  return falhaDoTexto(descricao) === "EM_BRANCO" ? "" : descricao;
}

const normalizar = ({ tipo }: CampoDoPadrao, valor: string) =>
  tipo === CAMPO_DE_DESCRICAO ? lerDescricao(valor) : emMaiusculas(valor);

/**
 * Para os campos corrigidos na tela. Conferir o nome montado não bastaria: um separador digitado na folha passaria
 * parte dela para o campo seguinte.
 */
export function conferirCampos(
  valores: ValoresDosCampos,
  contexto: ContextoDaLeitura,
): Pick<LeituraDoNome, "campos" | "documento"> {
  const campos = contexto.definicao.campos.map((campo) => {
    const valor = normalizar(campo, valores[chaveDoCampo(campo)] ?? "");
    return { tipo: campo.tipo, nome: nomeDoCampo(campo), valor, ...conferirCampo(campo, valor, contexto) };
  });
  return { campos, documento: montarDocumento(contexto.definicao, campos) };
}

/**
 * O inverso de `lerNomeDeArquivo`, para valores sem problema. A extensão é obrigatória: sem ela, o fim de uma descrição
 * como "Planta v1.A" seria lido como extensão.
 */
export function montarNome(definicao: DefinicaoDoPadrao, valores: ValoresDosCampos, extensao: string): string {
  const partes = definicao.campos.flatMap((campo) => {
    const valor = normalizar(campo, valores[chaveDoCampo(campo)] ?? "");
    return campo.tipo === CAMPO_DE_DESCRICAO && valor === "" ? [] : [valor];
  });
  return `${partes.join(definicao.separador)}.${extensao}`;
}

/**
 * Ignora a extensão e não diferencia maiúsculas, salvo na descrição, que fica como foi escrita.
 * Avalia todos os campos, para mostrar os erros de uma vez.
 */
export function lerNomeDeArquivo(nome: string, contexto: ContextoDaLeitura): LeituraDoNome {
  const { definicao } = contexto;
  const { base } = separarExtensao(nome);
  const partes = base === "" ? [] : base.split(definicao.separador);
  const camposEsperados = definicao.campos.filter(({ tipo }) => tipo !== CAMPO_DE_DESCRICAO).length;
  const contagem = { camposEsperados, camposEncontrados: partes.length };
  const temDescricao = camposEsperados < definicao.campos.length;
  const quantidadeAceita = temDescricao ? partes.length >= camposEsperados : partes.length === camposEsperados;
  if (!quantidadeAceita) return { ...contagem, campos: [], documento: null };

  const lidos = distribuir(partes, definicao);
  const valores = Object.fromEntries(definicao.campos.map((campo, indice) => [chaveDoCampo(campo), lidos[indice]]));
  return { ...contagem, ...conferirCampos(valores, contexto) };
}

/**
 * Igual para a mesma prancha em fases diferentes, qualquer que seja a ordem dos campos. Empresa e centro de custo ficam
 * de fora: não distinguem pranchas, e corrigir um deles desfaria a ligação entre as já enviadas.
 */
export const chaveDaPrancha = ({ disciplina, tipo, folha, extras }: Omit<IdentidadeNoNome, "fase">): string =>
  JSON.stringify([
    disciplina,
    tipo,
    folha,
    extras.map(({ id, codigo }) => [id, codigo]).sort(([um], [outro]) => (um < outro ? -1 : 1)),
  ]);

/** Precisa acompanhar o formato de `chaveDaPrancha`. */
export function lerChaveDaPrancha(
  chave: string,
): Pick<IdentidadeNoNome, "disciplina" | "tipo" | "folha"> & { extras: { id: string; codigo: string }[] } {
  const [disciplina, tipo, folha, extras] = JSON.parse(chave) as [string, string | null, string, [string, string][]];
  return { disciplina, tipo, folha, extras: extras.map(([id, codigo]) => ({ id, codigo })) };
}

/** Um nome aceito pelo padrão, com o primeiro código de cada lista. */
export function exemploPorCampo(
  { campos, fases, tipos, folha }: DefinicaoAIdentificar,
  projeto: { obra: string; disciplina: string },
): readonly string[] {
  const valores: Record<CampoSemConfiguracao, string> = {
    OBRA: projeto.obra,
    DISCIPLINA: projeto.disciplina,
    FASE: fases.EXECUTIVO,
    TIPO: tipos[0]?.codigo ?? "",
    FOLHA: numerar(folha.prefixo, folha.digitos, 1),
    REVISAO: codigoDaRevisao(0),
    DESCRICAO: "Planta baixa",
  };
  const valorDe = (campo: (typeof campos)[number]) => {
    if (campo.tipo === "EXTRA") return campo.codigos[0] ?? "";
    return "codigo" in campo ? campo.codigo : valores[campo.tipo];
  };
  return campos.map(valorDe);
}

export const exemploDeNome = (definicao: DefinicaoAIdentificar, projeto: { obra: string; disciplina: string }): string =>
  exemploPorCampo(definicao, projeto).join(definicao.separador);
