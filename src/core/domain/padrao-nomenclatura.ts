import type { Disciplina } from "./disciplina";
import { conflito, invalido } from "./erros";
import { descreverFase, FASES, type Fase } from "./fase";
import { lerNome } from "./nome";

/** As regras do CDE dependem destes: podem mudar de ordem, mas não sair do padrão. */
const CAMPOS_OBRIGATORIOS = ["OBRA", "DISCIPLINA", "FASE", "TIPO", "FOLHA", "REVISAO"] as const;
type CampoObrigatorio = (typeof CAMPOS_OBRIGATORIOS)[number];

export const NOMES_DOS_CAMPOS: Readonly<Record<CampoObrigatorio, string>> = {
  OBRA: "Obra",
  DISCIPLINA: "Disciplina",
  FASE: "Fase",
  TIPO: "Tipo",
  FOLHA: "Folha",
  REVISAO: "Revisão",
};

export const SEPARADORES = ["-", "_"] as const;
type Separador = (typeof SEPARADORES)[number];

export const LIMITE_DE_CAMPOS_EXTRAS = 3;
export const DIGITOS_DA_FOLHA: readonly number[] = [2, 3, 4];

export interface CodigoComNome {
  readonly codigo: string;
  readonly nome: string;
}

export interface CampoExtra {
  readonly tipo: "EXTRA";
  readonly nome: string;
  readonly codigos: readonly string[];
}

export type CampoDoPadrao = { readonly tipo: CampoObrigatorio } | CampoExtra;

export interface DefinicaoDoPadrao {
  readonly campos: readonly CampoDoPadrao[];
  readonly separador: Separador;
  readonly fases: Readonly<Record<Fase, string>>;
  readonly tipos: readonly CodigoComNome[];
  readonly folha: { readonly prefixo: string; readonly digitos: number };
}

/** Os valores crus de um formulário. */
export interface DefinicaoInformada {
  readonly campos: readonly { readonly tipo: string; readonly nome?: string; readonly codigos?: readonly string[] }[];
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
  campos: CAMPOS_OBRIGATORIOS.map((tipo) => ({ tipo })),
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

const lerCodigos = (codigos: readonly string[], campoDe: (indice: number) => string): string[] =>
  codigos.map((codigo, indice) => lerCodigo(codigo, codigos.slice(0, indice), campoDe(indice)));

function lerCampos(informados: DefinicaoInformada["campos"]): CampoDoPadrao[] {
  for (const obrigatorio of CAMPOS_OBRIGATORIOS) {
    if (informados.filter(({ tipo }) => tipo === obrigatorio).length !== 1) {
      throw invalido(`O campo ${NOMES_DOS_CAMPOS[obrigatorio]} precisa aparecer uma vez no padrão.`, "campos");
    }
  }
  if (informados.filter(({ tipo }) => tipo === "EXTRA").length > LIMITE_DE_CAMPOS_EXTRAS) {
    throw invalido(`Use até ${LIMITE_DE_CAMPOS_EXTRAS} campos extras.`, "campos");
  }

  const nomesUsados: string[] = Object.values(NOMES_DOS_CAMPOS).map((nome) => nome.toLowerCase());
  return informados.map((informado, indice) => {
    const obrigatorio = CAMPOS_OBRIGATORIOS.find((tipo) => tipo === informado.tipo);
    if (obrigatorio) return { tipo: obrigatorio };
    if (informado.tipo !== "EXTRA") throw invalido("Escolha os campos da lista.", "campos");

    const nome = lerNome(informado.nome ?? "", `campos.${indice}.nome`);
    if (nomesUsados.includes(nome.toLowerCase())) {
      throw invalido(`Já existe um campo com o nome ${nome}.`, `campos.${indice}.nome`);
    }
    nomesUsados.push(nome.toLowerCase());

    const campoDosCodigos = `campos.${indice}.codigos`;
    const codigos = lerCodigos(informado.codigos ?? [], () => campoDosCodigos);
    if (codigos.length === 0) throw invalido(`Informe ao menos um código para ${nome}.`, campoDosCodigos);
    return { tipo: "EXTRA", nome, codigos };
  });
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

export function lerDefinicao(informada: DefinicaoInformada): DefinicaoDoPadrao {
  const separador = SEPARADORES.find((opcao) => opcao === informada.separador);
  if (!separador) throw invalido("Use hífen (-) ou sublinhado (_) como separador.", "separador");
  return {
    campos: lerCampos(informada.campos),
    separador,
    fases: lerFasesDoPadrao(informada.fases),
    tipos: lerTipos(informada.tipos),
    folha: lerFolha(informada.folha),
  };
}

/** Só valores, em posições fixas: o `jsonb` não preserva a ordem das chaves. */
const conteudo = ({ campos, separador, fases, tipos, folha }: DefinicaoDoPadrao): string =>
  JSON.stringify([
    campos.map((campo) => (campo.tipo === "EXTRA" ? [campo.tipo, campo.nome, campo.codigos] : [campo.tipo])),
    separador,
    FASES.map((fase) => fases[fase]),
    tipos.map(({ codigo, nome }) => [codigo, nome]),
    [folha.prefixo, folha.digitos],
  ]);

export const mesmaDefinicao = (uma: DefinicaoDoPadrao, outra: DefinicaoDoPadrao): boolean =>
  conteudo(uma) === conteudo(outra);

/** Nulo se nada mudou. `atual` precisa ter sido lido depois de `IProjetoRepository.bloquear`. */
export function proximaVersao(
  atual: PadraoNomenclatura,
  informada: DefinicaoInformada,
  versaoBase: number,
): PadraoNomenclatura | null {
  if (versaoBase !== atual.versao) {
    throw conflito("Outra pessoa mudou o padrão de nomes. Recarregue a página para ver a versão atual.");
  }
  const definicao = lerDefinicao(informada);
  if (mesmaDefinicao(atual.definicao, definicao)) return null;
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
  /** Sem a revisão. */
  readonly codigo: string;
  readonly revisao: string;
  readonly disciplina: string;
  readonly fase: Fase;
  readonly tipo: string;
  readonly folha: string;
  readonly extras: readonly { readonly nome: string; readonly codigo: string }[];
}

export interface LeituraDoNome {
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

const semExtensao = (nome: string) => nome.trim().replace(/\.[^.]*$/, "");

const enumerar = (itens: readonly string[]) =>
  itens.length < 2 ? itens.join("") : `${itens.slice(0, -1).join(", ")} ou ${itens.at(-1)}`;

const numerar = (prefixo: string, digitos: number, numero: number) => prefixo + String(numero).padStart(digitos, "0");

const DIGITOS_DA_REVISAO = 2;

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

  switch (campo.tipo) {
    case "OBRA":
      if (valor === codigoDaObra) return valido();
      return comProblema(`${rotulo} ${valor ? "não é a deste projeto" : "em branco"}. Use ${codigoDaObra}.`);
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
  }
}

export const nomeDoCampo = (campo: CampoDoPadrao): string =>
  campo.tipo === "EXTRA" ? campo.nome : NOMES_DOS_CAMPOS[campo.tipo];

export const faseDoCodigo = ({ fases }: DefinicaoDoPadrao, codigo: string): Fase | null =>
  FASES.find((fase) => fases[fase] === codigo) ?? null;

function montarDocumento(definicao: DefinicaoDoPadrao, campos: readonly CampoLido[]): DocumentoLido | null {
  const valorDe = (tipo: CampoObrigatorio) => campos.find((campo) => campo.tipo === tipo)!.valor;
  const fase = faseDoCodigo(definicao, valorDe("FASE"));
  if (!fase || campos.some(({ problema }) => problema)) return null;
  return {
    codigo: campos
      .filter(({ tipo }) => tipo !== "REVISAO")
      .map(({ valor }) => valor)
      .join(definicao.separador),
    revisao: valorDe("REVISAO"),
    disciplina: valorDe("DISCIPLINA"),
    fase,
    tipo: valorDe("TIPO"),
    folha: valorDe("FOLHA"),
    extras: campos.filter(({ tipo }) => tipo === "EXTRA").map(({ nome, valor }) => ({ nome, codigo: valor })),
  };
}

/** Ignora a extensão e não diferencia maiúsculas. Avalia todos os campos, para mostrar os erros de uma vez. */
export function lerNomeDeArquivo(nome: string, contexto: ContextoDaLeitura): LeituraDoNome {
  const { definicao } = contexto;
  const base = emMaiusculas(semExtensao(nome));
  const valores = base === "" ? [] : base.split(definicao.separador);
  const contagem = { camposEsperados: definicao.campos.length, camposEncontrados: valores.length };
  if (contagem.camposEsperados !== contagem.camposEncontrados) return { ...contagem, campos: [], documento: null };

  const campos = definicao.campos.map((campo, indice) => ({
    tipo: campo.tipo,
    nome: nomeDoCampo(campo),
    valor: valores[indice],
    ...conferirCampo(campo, valores[indice], contexto),
  }));
  return { ...contagem, campos, documento: montarDocumento(definicao, campos) };
}

/** Igual para a mesma prancha em fases diferentes, qualquer que seja a ordem dos campos. */
export const chaveDaPrancha = ({ disciplina, tipo, folha, extras }: DocumentoLido): string =>
  JSON.stringify([
    disciplina,
    tipo,
    folha,
    extras.map(({ nome, codigo }) => [nome.toLowerCase(), codigo]).sort(([um], [outro]) => (um < outro ? -1 : 1)),
  ]);

/** Um nome aceito pelo padrão, com o primeiro código de cada lista. */
export function exemploDeNome(definicao: DefinicaoDoPadrao, projeto: { obra: string; disciplina: string }): string {
  const { campos, fases, tipos, folha, separador } = definicao;
  const valores: Record<CampoObrigatorio, string> = {
    OBRA: projeto.obra,
    DISCIPLINA: projeto.disciplina,
    FASE: fases.EXECUTIVO,
    TIPO: tipos[0]?.codigo ?? "",
    FOLHA: numerar(folha.prefixo, folha.digitos, 1),
    REVISAO: numerar("R", DIGITOS_DA_REVISAO, 0),
  };
  return campos.map((campo) => (campo.tipo === "EXTRA" ? (campo.codigos[0] ?? "") : valores[campo.tipo])).join(separador);
}
