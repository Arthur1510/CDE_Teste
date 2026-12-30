import { DrizzleQueryError } from "drizzle-orm";
import { conflito, type ErroDeDominio } from "@/core/domain/erros";

const envioSimultaneo = () => conflito("Outro arquivo desta prancha foi enviado ao mesmo tempo. Tente de novo.");
const subpastaRepetida = () => conflito("Já existe uma subpasta com este nome neste lugar.");
const faseComDocumentos = () =>
  conflito("Os documentos enviados precisam desta disciplina e desta fase: elas não podem ser retiradas.");

const CONFLITOS: Readonly<Record<string, () => ErroDeDominio>> = {
  projeto_codigo_unico: () => conflito("Já existe um projeto com este código.", "codigo"),
  disciplina_codigo_unico: () => conflito("Já existe uma disciplina com este código no projeto.", "codigo"),
  equipe_nome_unico: () => conflito("Já existe uma equipe com este nome no projeto.", "nome"),
  membro_ativo_unico: () => conflito("Esta pessoa já é membro do projeto.", "email"),
  convite_pendente_unico: () =>
    conflito("Já existe um convite pendente para este e-mail. Gere um novo link ou cancele-o.", "email"),
  usuario_identidade_unica: () => conflito("Esta conta já está cadastrada."),
  usuario_email_unico: () => conflito("Já existe uma conta com este e-mail.", "email"),
  documento_prancha_unica: envioSimultaneo,
  revisao_numero_unico: envioSimultaneo,
  arquivo_formato_unico_na_versao: envioSimultaneo,
  revisao_estado_unico: () => conflito("Este documento já tem uma revisão neste estado. Recarregue a página."),
  pasta_nome_unico_na_fase: subpastaRepetida,
  pasta_nome_unico_na_mae: subpastaRepetida,
  documento_fase_prevista: faseComDocumentos,
  documento_pasta_do_par: faseComDocumentos,
};

/** O PGlite usa os nomes sem `_name`; o `postgres.js`, os outros. */
interface CausaNoBanco extends Error {
  readonly code?: string;
  readonly table?: string;
  readonly table_name?: string;
  readonly column?: string;
  readonly column_name?: string;
  readonly constraint?: string;
  readonly constraint_name?: string;
}

/**
 * O que está em `CONFLITOS` vira erro de domínio. As demais falhas ficam só com o código e os nomes do que falhou:
 * a consulta, os parâmetros, o detalhe e até a mensagem podem trazer e-mails e outros valores recebidos,
 * e o erro termina no log.
 */
export function lerErroDoBanco(erro: unknown): unknown {
  if (!(erro instanceof DrizzleQueryError)) return erro;

  const causa = erro.cause as CausaNoBanco;
  const restricao = causa.constraint ?? causa.constraint_name;
  if (restricao && restricao in CONFLITOS) return CONFLITOS[restricao]();

  const partes = {
    código: causa.code ?? causa.name,
    tabela: causa.table ?? causa.table_name,
    coluna: causa.column ?? causa.column_name,
    restrição: restricao,
  };
  const descricao = Object.entries(partes).flatMap(([nome, valor]) => (valor ? `${nome} ${valor}` : []));
  return new Error(`Falha no banco de dados (${descricao.join(", ")}).`);
}
