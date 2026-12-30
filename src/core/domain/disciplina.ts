import { conferirSaidaDaEquipe, motivoParaManterNaEquipe, type DivisaoDoProjeto } from "./equipe";
import { conflito, invalido, naoEncontrado } from "./erros";
import { lerNome } from "./nome";

export interface Disciplina {
  readonly id: string;
  readonly projetoId: string;
  readonly codigo: string;
  readonly nome: string;
  readonly equipeId: string | null;
}

export const DISCIPLINAS_PADRAO = [
  { codigo: "ARQ", nome: "Arquitetura" },
  { codigo: "EST", nome: "Estrutura" },
  { codigo: "FUN", nome: "Fundações" },
  { codigo: "HID", nome: "Hidrossanitário" },
  { codigo: "INC", nome: "Incêndio" },
  { codigo: "ELE", nome: "Elétrica" },
  { codigo: "PAI", nome: "Paisagismo" },
] as const;

export const disciplinasPadrao = (projetoId: string): Disciplina[] =>
  DISCIPLINAS_PADRAO.map(({ codigo, nome }) => ({
    id: crypto.randomUUID(),
    projetoId,
    codigo,
    nome,
    equipeId: null,
  }));

/** Atalhos do cadastro. Nada impede de usar outro código ou nome. */
export const SUGESTOES_DE_DISCIPLINAS = [
  { codigo: "CLI", nome: "Climatização" },
  { codigo: "GAS", nome: "Gás" },
  { codigo: "TEL", nome: "Telecomunicações" },
  { codigo: "SPDA", nome: "SPDA" },
  { codigo: "AUT", nome: "Automação" },
  { codigo: "INT", nome: "Interiores" },
  { codigo: "LUM", nome: "Luminotécnico" },
  { codigo: "TOP", nome: "Topografia" },
] as const;

export const LIMITE_POR_CADASTRO = 30;

/** Os valores crus de um formulário, em que "sem equipe" chega como texto vazio. */
export interface DisciplinaInformada {
  readonly codigo: string;
  readonly nome: string;
  readonly equipeId?: string | null;
}

export function lerCodigoDaDisciplina(texto: string, campo = "codigo"): string {
  if (!/^[A-Z0-9]{2,6}$/.test(texto)) {
    throw invalido("Use de 2 a 6 letras maiúsculas, sem acento, ou números.", campo);
  }
  return texto;
}

function lerEquipe(equipeId: string | null | undefined, equipesDoProjeto: DivisaoDoProjeto["equipesDoProjeto"]): string | null {
  if (!equipeId) return null;
  if (!equipesDoProjeto.some(({ id }) => id === equipeId)) throw naoEncontrado();
  return equipeId;
}

/** Todas ou nenhuma: a primeira linha com problema recusa o cadastro, e o campo do erro diz qual é. */
export function novasDisciplinas(
  projetoId: string,
  linhas: readonly DisciplinaInformada[],
  { disciplinasDoProjeto, equipesDoProjeto }: DivisaoDoProjeto,
): Disciplina[] {
  if (linhas.length === 0) throw invalido("Informe ao menos uma disciplina.", "disciplinas");
  if (linhas.length > LIMITE_POR_CADASTRO) {
    throw invalido(`Cadastre até ${LIMITE_POR_CADASTRO} disciplinas de cada vez.`, "disciplinas");
  }

  return linhas.map((linha, indice) => {
    const campo = (nome: string) => `disciplinas.${indice}.${nome}`;
    const codigo = lerCodigoDaDisciplina(linha.codigo, campo("codigo"));
    const repetida = linhas.findIndex((outra) => outra.codigo === codigo);
    if (repetida < indice) throw conflito(`O código ${codigo} já está na linha ${repetida + 1}.`, campo("codigo"));
    if (disciplinasDoProjeto.some((existente) => existente.codigo === codigo)) {
      throw conflito(`O projeto já tem uma disciplina com o código ${codigo}.`, campo("codigo"));
    }
    return {
      id: crypto.randomUUID(),
      projetoId,
      codigo,
      nome: lerNome(linha.nome, campo("nome")),
      equipeId: lerEquipe(linha.equipeId, equipesDoProjeto),
    };
  });
}

/** O que o painel mostrava ao abrir. */
export type OrigemDaDisciplina = Pick<Disciplina, "codigo" | "nome" | "equipeId">;

export const mesmosDadosDaDisciplina = (uma: OrigemDaDisciplina, outra: OrigemDaDisciplina): boolean =>
  uma.codigo === outra.codigo && uma.nome === outra.nome && uma.equipeId === outra.equipeId;

/** `atual` precisa ter sido lida depois de `IProjetoRepository.bloquear`. */
export function conferirOrigemDaDisciplina(atual: Disciplina, origem: OrigemDaDisciplina): void {
  if (!mesmosDadosDaDisciplina(atual, origem)) {
    throw conflito("Outra pessoa mudou esta disciplina. Recarregue a página para ver a versão atual.");
  }
}

/** O código está no nome e na chave de cada prancha: com outro, as próximas revisões criariam documentos novos. */
export const motivoParaManterCodigo = ({ nome }: Disciplina, temDocumentos: boolean): string | null =>
  temDocumentos ? `${nome} já tem documentos enviados, e o código faz parte do nome deles.` : null;

export const motivoParaNaoExcluirDisciplina = (
  disciplina: Disciplina,
  divisao: DivisaoDoProjeto,
  temDocumentos: boolean,
): string | null =>
  temDocumentos
    ? `${disciplina.nome} já tem documentos enviados e não pode ser excluída.`
    : motivoParaManterNaEquipe(disciplina, divisao);

/** `temDocumentos` precisa ter sido lido depois de `IProjetoRepository.bloquear`, também ao editar. */
export function conferirExclusaoDaDisciplina(
  disciplina: Disciplina,
  divisao: DivisaoDoProjeto,
  temDocumentos: boolean,
): void {
  const motivo = motivoParaNaoExcluirDisciplina(disciplina, divisao, temDocumentos);
  if (motivo) throw conflito(motivo);
}

/** O código repetido só é recusado ao gravar, pelo banco. */
export function editarDisciplina(
  disciplina: Disciplina,
  dados: DisciplinaInformada,
  divisao: DivisaoDoProjeto,
  temDocumentos = false,
): Disciplina {
  const editada = {
    ...disciplina,
    codigo: lerCodigoDaDisciplina(dados.codigo),
    nome: lerNome(dados.nome),
    equipeId: lerEquipe(dados.equipeId, divisao.equipesDoProjeto),
  };
  const motivo = editada.codigo === disciplina.codigo ? null : motivoParaManterCodigo(disciplina, temDocumentos);
  if (motivo) throw conflito(motivo, "codigo");
  if (editada.equipeId !== disciplina.equipeId) conferirSaidaDaEquipe(disciplina, divisao, "equipeId");
  return editada;
}
