import type { ApontamentoDeProjeto, PosicaoNaPrancha } from "@/core/domain/apontamento";
import type { Disciplina } from "@/core/domain/disciplina";
import { revisaoExibida, type Arquivo, type Documento, type EstadoDaRevisao, type Revisao } from "@/core/domain/documento";
import { conflito, invalido, naoEncontrado } from "@/core/domain/erros";
import {
  exigirVerApontamentos,
  podeVerVersoesInternas,
  vinculoAtivo,
  type AcessoAoProjeto,
} from "@/core/domain/policies";
import {
  escopoDeApontamentos,
  escopoDeVisibilidade,
  podeVer,
  podeVerPosicaoNaPrancha,
  type EscopoDeApontamentos,
  type EscopoDeVisibilidade,
} from "@/core/domain/visibilidade";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { acessarProjeto, acessarProjetoParaEnvio, type Contexto, type ProjetoAcessado } from "./contexto";

export interface ApontamentosAcessados extends ProjetoAcessado {
  readonly escopo: EscopoDeApontamentos;
  readonly disciplinas: readonly Disciplina[];
}

async function montarAcessoDeApontamentos(
  repositorios: Repositorios,
  acessado: ProjetoAcessado,
): Promise<ApontamentosAcessados> {
  exigirVerApontamentos(acessado.acesso);
  const disciplinas = await repositorios.projetos.disciplinas(acessado.projeto.id);
  const escopo = escopoDeApontamentos(vinculoAtivo(acessado.acesso)!, disciplinas);
  return { ...acessado, escopo, disciplinas };
}

/** Para leituras de apontamentos. OBRA, LEITOR e `adminGeral` não membro recebem `NAO_ENCONTRADO`. */
export const acessarApontamentos = async (
  repositorios: Repositorios,
  contexto: Contexto,
  projetoId: string,
): Promise<ApontamentosAcessados> =>
  montarAcessoDeApontamentos(repositorios, await acessarProjeto(repositorios, contexto, projetoId));

/** Trava compartilhada no projeto (`FOR SHARE`) para escritas de apontamentos. */
export const travarParaApontamento = async (
  repositorios: Repositorios,
  contexto: Contexto,
  projetoId: string,
): Promise<ApontamentosAcessados> =>
  montarAcessoDeApontamentos(repositorios, await acessarProjetoParaEnvio(repositorios, contexto, projetoId));

export async function montarEscopoDeDocumentos(
  { projetos, documentos }: Repositorios,
  contexto: Contexto,
  acesso: AcessoAoProjeto,
  disciplinas: readonly Disciplina[],
): Promise<EscopoDeVisibilidade> {
  const { projetoId } = acesso;
  const [estrutura, liberacoes, pastas] = await Promise.all([
    projetos.estrutura(projetoId),
    projetos.liberacoes(projetoId),
    documentos.semEscopo.pastas(projetoId),
  ]);
  return escopoDeVisibilidade(
    vinculoAtivo(acesso)!,
    {
      disciplinasDoProjeto: disciplinas,
      fasesDaObra: estrutura.fasesDaObra,
      liberacoes,
      pastas,
    },
    contexto.agora,
  );
}

export interface RevisaoEncontrada {
  readonly documento: Documento;
  readonly revisao: Revisao;
  readonly arquivos: readonly Arquivo[];
}

/** Confere se o ator vê o documento e a revisão no escopo de documentos; caso contrário `NAO_ENCONTRADO`. */
export async function exigirRevisaoVisivel(
  { documentos }: Repositorios,
  escopoDoc: EscopoDeVisibilidade,
  documentoId: string,
  revisaoId: string,
): Promise<RevisaoEncontrada> {
  const aberto = await documentos.abrir(escopoDoc, documentoId);
  if (!aberto || !aberto.revisoes.some(({ id }) => id === revisaoId)) {
    throw naoEncontrado();
  }
  const lidas = await documentos.semEscopo.revisoes(aberto.documento.id);
  const encontrada = lidas.find(({ revisao }) => revisao.id === revisaoId);
  if (!encontrada) throw naoEncontrado();
  return { documento: aberto.documento, revisao: encontrada.revisao, arquivos: encontrada.arquivos };
}

/** Garante que o ator pode ver o arquivo PDF escolhido para marcar o pino. */
export function exigirPosicaoVisivelAoAtor(
  posicao: PosicaoNaPrancha,
  escopoDoc: EscopoDeVisibilidade,
  acesso: AcessoAoProjeto,
  disciplina: Pick<Disciplina, "id" | "projetoId" | "equipeId">,
  alvo: RevisaoEncontrada,
): void {
  const arquivo = alvo.arquivos.find(({ id }) => id === posicao.arquivoId);
  if (!arquivo) return;
  const verVersoes = podeVerVersoesInternas(acesso, disciplina);
  if (
    !podeVerPosicaoNaPrancha(escopoDoc, verVersoes, {
      documento: alvo.documento,
      revisao: alvo.revisao,
      arquivo,
    })
  ) {
    throw conflito("Você não tem acesso à versão desse arquivo para marcar uma posição.", "posicao");
  }
}

/**
 * Valida o documento relacionado na escrita: mesmo projeto, diferente do principal (quando houver) e com ao menos
 * uma revisão `COMPARTILHADO` ou `PUBLICADO` visível ao ator.
 */
export async function validarDocumentoRelacionado(
  { documentos }: Repositorios,
  escopoDoc: EscopoDeVisibilidade,
  documentoRelacionadoId: string | null | undefined,
  documentoPrincipalId: string | null,
): Promise<string | null> {
  if (documentoRelacionadoId === undefined || documentoRelacionadoId === null) return null;
  if (documentoPrincipalId !== null && documentoRelacionadoId === documentoPrincipalId) {
    throw invalido("O documento relacionado não pode ser o mesmo documento principal.", "documentoRelacionadoId");
  }
  const aberto = await documentos.abrir(escopoDoc, documentoRelacionadoId);
  if (!aberto) {
    throw invalido(
      "Escolha um documento deste projeto que tenha uma revisão compartilhada ou publicada visível.",
      "documentoRelacionadoId",
    );
  }
  const temCirculada = aberto.revisoes.some(
    ({ estado }) => estado === "COMPARTILHADO" || estado === "PUBLICADO",
  );
  if (!temCirculada) {
    throw invalido(
      "O documento relacionado precisa ter ao menos uma revisão compartilhada ou publicada.",
      "documentoRelacionadoId",
    );
  }
  return aberto.documento.id;
}

export interface DocumentoRelacionadoVisivel {
  readonly documentoId: string;
  readonly codigo: string;
  readonly titulo: string;
}

/** Na leitura, se quem consulta não vê nenhuma revisão do documento relacionado, retorna `null` sem vazar o código. */
export async function carregarDocumentoRelacionadoVisivel(
  { documentos }: Repositorios,
  escopoDoc: EscopoDeVisibilidade,
  documentoRelacionadoId: string | null,
): Promise<DocumentoRelacionadoVisivel | null> {
  if (documentoRelacionadoId === null) return null;
  const aberto = await documentos.abrir(escopoDoc, documentoRelacionadoId);
  if (!aberto || aberto.revisoes.length === 0) return null;
  const exibida = revisaoExibida(aberto.revisoes) ?? aberto.revisoes[0];
  return {
    documentoId: aberto.documento.id,
    codigo: exibida.codigo,
    titulo: exibida.titulo,
  };
}

/** Omite `posicao` quando o leitor não pode ver a revisão de origem ou a versão interna do arquivo marcado. */
export async function filtrarPosicaoParaLeitor(
  { documentos }: Repositorios,
  escopoDoc: EscopoDeVisibilidade,
  acesso: AcessoAoProjeto,
  disciplinas: readonly Disciplina[],
  apontamento: Pick<ApontamentoDeProjeto, "documentoId" | "revisaoId" | "posicao">,
): Promise<PosicaoNaPrancha | null> {
  if (apontamento.posicao === null || apontamento.documentoId === null || apontamento.revisaoId === null) {
    return null;
  }
  const gravado = await documentos.semEscopo.arquivoGravado(apontamento.posicao.arquivoId);
  if (!gravado || gravado.revisao.id !== apontamento.revisaoId) return null;
  const disciplina = disciplinas.find(({ id }) => id === gravado.documento.disciplinaId);
  const verVersoes = disciplina ? podeVerVersoesInternas(acesso, disciplina) : false;
  return podeVerPosicaoNaPrancha(escopoDoc, verVersoes, {
    documento: gravado.documento,
    revisao: gravado.revisao,
    arquivo: gravado.arquivo,
  })
    ? apontamento.posicao
    : null;
}

export async function estadoDaRevisaoDeOrigem(
  { documentos }: Repositorios,
  apontamento: Pick<ApontamentoDeProjeto, "documentoId" | "revisaoId">,
): Promise<EstadoDaRevisao | null> {
  if (apontamento.documentoId === null || apontamento.revisaoId === null) return null;
  const revisoes = await documentos.semEscopo.revisoes(apontamento.documentoId);
  return revisoes.find(({ revisao }) => revisao.id === apontamento.revisaoId)?.revisao.estado ?? null;
}

export interface ResumoDeRevisaoParaApontamento {
  readonly id: string;
  readonly numero: number;
  readonly codigo: string;
  readonly titulo: string;
  readonly estado: EstadoDaRevisao;
}

/** Metadados mínimos de revisão (sem arquivos, versões internas nem submissões) para contexto de apontamentos já filtrados. */
export async function carregarResumoDeRevisoes(
  { documentos }: Repositorios,
  documentoIds: readonly string[],
): Promise<ReadonlyMap<string, readonly ResumoDeRevisaoParaApontamento[]>> {
  const unicos = [...new Set(documentoIds)];
  const pares = await Promise.all(
    unicos.map(async (docId) => {
      const lidas = await documentos.semEscopo.revisoes(docId);
      return [
        docId,
        lidas.map(({ revisao }) => ({
          id: revisao.id,
          numero: revisao.numero,
          codigo: revisao.codigo,
          titulo: revisao.titulo,
          estado: revisao.estado,
        })),
      ] as const;
    }),
  );
  return new Map(pares);
}

/** Confere se a revisão informada pertence ao documento do apontamento e está visível ao ator. */
export async function resolverRevisaoDeResolucao(
  repositorios: Repositorios,
  contexto: Contexto,
  acesso: AcessoAoProjeto,
  disciplinas: readonly Disciplina[],
  apontamento: Pick<ApontamentoDeProjeto, "documentoId">,
  resolvidoNaRevisaoId: string | null | undefined,
): Promise<{ readonly id: string; readonly documentoId: string } | null> {
  if (resolvidoNaRevisaoId === undefined || resolvidoNaRevisaoId === null) return null;
  if (apontamento.documentoId === null) {
    return { id: resolvidoNaRevisaoId, documentoId: "" };
  }
  const lidas = await repositorios.documentos.semEscopo.revisoes(apontamento.documentoId);
  const encontrada = lidas.find(({ revisao }) => revisao.id === resolvidoNaRevisaoId);
  if (!encontrada) {
    return { id: resolvidoNaRevisaoId, documentoId: "" };
  }
  const escopoDoc = await montarEscopoDeDocumentos(repositorios, contexto, acesso, disciplinas);
  const aberto = await repositorios.documentos.abrir(escopoDoc, apontamento.documentoId);
  if (!aberto || !podeVer(escopoDoc, aberto.documento, encontrada.revisao)) {
    throw naoEncontrado();
  }
  return encontrada.revisao;
}
