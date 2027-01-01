import { diaDoBrasil, inicioDoDia } from "./dia";
import type { Disciplina } from "./disciplina";
import type { Arquivo, Documento, EstadoDaRevisao, Revisao } from "./documento";
import { validadeDoEnvio, type SituacaoGravadaDoEnvio } from "./envio";
import { conflito, invalido } from "./erros";
import type { Autoria } from "./eventos";
import type { Formato } from "./formato";
import type { Membro } from "./membro";
import {
  exigirTextoLongo,
  falhaDoTexto,
  formaComparavel,
  lerTextoLongo,
  limparNome,
  TAMANHO_MAXIMO_DO_NOME,
  trocarProibidos,
} from "./nome";

export const TIPOS_DE_APONTAMENTO = ["PROJETO", "RFI"] as const;
export type TipoDeApontamento = (typeof TIPOS_DE_APONTAMENTO)[number];

export const VISIBILIDADES_DO_APONTAMENTO = ["INTERNO", "EQUIPES_SELECIONADAS", "TODAS_EQUIPES"] as const;
export type VisibilidadeDoApontamento = (typeof VISIBILIDADES_DO_APONTAMENTO)[number];

export const STATUS_DO_APONTAMENTO = ["ABERTO", "EM_ANDAMENTO", "RESOLVIDO", "ENCERRADO"] as const;
export type StatusDoApontamento = (typeof STATUS_DO_APONTAMENTO)[number];

export const PRIORIDADES_DO_APONTAMENTO = ["BAIXA", "MEDIA", "ALTA"] as const;
export type PrioridadeDoApontamento = (typeof PRIORIDADES_DO_APONTAMENTO)[number];

export const FORMATOS_DE_IMAGEM = ["PNG", "JPEG", "WEBP"] as const;
export type FormatoDeImagem = (typeof FORMATOS_DE_IMAGEM)[number];

export const PAVIMENTOS_PADRAO = [
  "Subsolo",
  "Térreo",
  "1º Pavimento",
  "2º Pavimento",
  "Pavimento tipo",
  "Cobertura",
  "Barrilete",
  "Geral",
] as const;

export const LIMITE_DE_IMAGENS_POR_APONTAMENTO = 10;
const TAMANHO_MAXIMO_DO_NOME_DE_IMAGEM = 255;

export interface PosicaoNaPrancha {
  readonly tipo: "PRANCHA";
  readonly arquivoId: string;
  /** Inteiro >= 1. */
  readonly pagina: number;
  /** Fração em [0, 1] da página visível, na rotação exibida, a partir do canto superior esquerdo (ADR-012). */
  readonly x: number;
  readonly y: number;
}

/** Preparado para receber `| PosicaoNoModelo` (3D/IFC/BCF) na v2 (ADR-012). */
export type PosicaoDoApontamento = PosicaoNaPrancha;

interface ApontamentoBase {
  readonly id: string;
  readonly projetoId: string;
  readonly disciplinaId: string;
  readonly titulo: string;
  readonly descricao: string | null;
  readonly pavimento: string;
  readonly local: string | null;
  readonly prioridade: PrioridadeDoApontamento;
  readonly status: StatusDoApontamento;
  readonly responsavelId: string;
  /** `AAAA-MM-DD`, no calendário de Brasília. */
  readonly prazo: string;
  readonly posicao: PosicaoDoApontamento | null;
  readonly autorId: string;
  readonly criadoEm: Date;
  readonly atualizadoEm: Date;
}

export interface ApontamentoDeProjeto extends ApontamentoBase {
  readonly tipo: "PROJETO";
  /** Nulos quando avulso; ambos preenchidos quando ligado a uma prancha. */
  readonly documentoId: string | null;
  readonly revisaoId: string | null;
  readonly visibilidade: VisibilidadeDoApontamento;
  /** Somente equipes diferentes da equipe da disciplina quando `visibilidade === "EQUIPES_SELECIONADAS"`. */
  readonly equipesVisiveisIds: readonly string[];
  readonly documentoRelacionadoId: string | null;
  readonly resolvidoNaRevisaoId: string | null;
}

/** Previsto pela ADR-010; implementado na F08. */
export interface ApontamentoRfi extends ApontamentoBase {
  readonly tipo: "RFI";
  readonly documentoId: string;
  readonly revisaoId: string;
  readonly numero: number;
  readonly servicoParado: boolean;
}

export type Apontamento = ApontamentoDeProjeto | ApontamentoRfi;

export interface ComentarioDeApontamento {
  readonly id: string;
  readonly projetoId: string;
  readonly apontamentoId: string;
  readonly autorId: string;
  readonly texto: string;
  readonly criadoEm: Date;
}

export interface ImagemDeApontamento {
  readonly id: string;
  readonly projetoId: string;
  readonly apontamentoId: string;
  readonly formato: FormatoDeImagem;
  readonly tamanho: number;
  readonly sha256: string;
  readonly nomeOriginal: string;
  readonly chaveStorage: string;
  readonly autorId: string;
  readonly criadoEm: Date;
}

export interface EnvioDeImagem {
  readonly id: string;
  readonly projetoId: string;
  readonly apontamentoId: string;
  readonly autorId: string;
  readonly formato: FormatoDeImagem;
  readonly tamanho: number;
  readonly sha256: string;
  readonly md5: string;
  readonly nomeOriginal: string;
  readonly situacao: SituacaoGravadaDoEnvio;
  readonly motivoDaRecusa: string | null;
  readonly imagemId: string | null;
  readonly validoAte: Date;
  readonly criadoEm: Date;
}

export const chaveDoPendenteDeImagem = ({ id }: Pick<EnvioDeImagem, "id">) => `pendentes/imagens/${id}` as const;

export const chaveDefinitivaDeImagem = ({ id, projetoId }: Pick<EnvioDeImagem, "id" | "projetoId">) =>
  `projetos/${projetoId}/imagens/${id}` as const;

interface DescricaoDeFormatoDeImagem {
  readonly valor: FormatoDeImagem;
  readonly extensao: string;
  readonly mime: string;
}

const FORMATOS_IMAGEM_INFO: Readonly<Record<FormatoDeImagem, Omit<DescricaoDeFormatoDeImagem, "valor">>> = {
  PNG: { extensao: "png", mime: "image/png" },
  JPEG: { extensao: "jpg", mime: "image/jpeg" },
  WEBP: { extensao: "webp", mime: "image/webp" },
};

export const descreverFormatoDeImagem = (formato: FormatoDeImagem): DescricaoDeFormatoDeImagem => ({
  valor: formato,
  ...FORMATOS_IMAGEM_INFO[formato],
});

export function formatoDeImagemDaExtensao(extensao: string): FormatoDeImagem | null {
  switch (extensao.trim().toLowerCase().replace(/^\./, "")) {
    case "png":
      return "PNG";
    case "jpg":
    case "jpeg":
      return "JPEG";
    case "webp":
      return "WEBP";
    default:
      return null;
  }
}

export function formatoDeImagemDoMime(mime: string): FormatoDeImagem | null {
  switch (mime.trim().toLowerCase()) {
    case "image/png":
      return "PNG";
    case "image/jpeg":
    case "image/jpg":
      return "JPEG";
    case "image/webp":
      return "WEBP";
    default:
      return null;
  }
}

const STATUS_NOMES: Readonly<Record<StatusDoApontamento, string>> = {
  ABERTO: "Aberto",
  EM_ANDAMENTO: "Em andamento",
  RESOLVIDO: "Resolvido",
  ENCERRADO: "Encerrado",
};

export const descreverStatusDoApontamento = (status: StatusDoApontamento, tipo: TipoDeApontamento = "PROJETO") => ({
  valor: status,
  nome: tipo === "RFI" && status === "RESOLVIDO" ? "Respondido" : STATUS_NOMES[status],
});

const PRIORIDADE_NOMES: Readonly<Record<PrioridadeDoApontamento, string>> = {
  BAIXA: "Baixa",
  MEDIA: "Média",
  ALTA: "Alta",
};

export const descreverPrioridadeDoApontamento = (prioridade: PrioridadeDoApontamento) => ({
  valor: prioridade,
  nome: PRIORIDADE_NOMES[prioridade],
});

const VISIBILIDADE_NOMES: Readonly<Record<VisibilidadeDoApontamento, string>> = {
  INTERNO: "Interno",
  EQUIPES_SELECIONADAS: "Equipes escolhidas",
  TODAS_EQUIPES: "Todas as equipes",
};

export const descreverVisibilidadeDoApontamento = (visibilidade: VisibilidadeDoApontamento) => ({
  valor: visibilidade,
  nome: VISIBILIDADE_NOMES[visibilidade],
});

function lerTextoCurtoObrigatorio(texto: string, campo: string, rotulo: string): string {
  const limpo = limparNome(texto);
  const falha = falhaDoTexto(limpo, TAMANHO_MAXIMO_DO_NOME);
  if (falha === "PROIBIDO") {
    throw invalido(`${rotulo} tem caracteres invisíveis que não podem ser usados. Digite de novo.`, campo);
  }
  if (falha === "EM_BRANCO") {
    throw invalido(`Informe ${rotulo.toLowerCase()}.`, campo);
  }
  if (falha === "LONGO") {
    throw invalido(`${rotulo} deve ter até ${TAMANHO_MAXIMO_DO_NOME} caracteres.`, campo);
  }
  return limpo;
}

export const lerTituloDoApontamento = (titulo: string): string =>
  lerTextoCurtoObrigatorio(titulo, "titulo", "O título");

export const lerPavimento = (pavimento: string): string =>
  lerTextoCurtoObrigatorio(pavimento, "pavimento", "O pavimento");

export function lerLocal(local: string | null | undefined): string | null {
  if (local === null || local === undefined) return null;
  const limpo = limparNome(local);
  const falha = falhaDoTexto(limpo, TAMANHO_MAXIMO_DO_NOME);
  if (falha === "EM_BRANCO") return null;
  if (falha === "PROIBIDO") {
    throw invalido("O local tem caracteres invisíveis que não podem ser usados. Digite de novo.", "local");
  }
  if (falha === "LONGO") {
    throw invalido(`O local deve ter até ${TAMANHO_MAXIMO_DO_NOME} caracteres.`, "local");
  }
  return limpo;
}

export const lerDescricaoDoApontamento = (descricao: string | null | undefined): string | null =>
  descricao === null || descricao === undefined ? null : lerTextoLongo(descricao, "descricao");

export function lerPrioridade(prioridade: string | undefined): PrioridadeDoApontamento {
  if (prioridade === undefined) return "MEDIA";
  if (!PRIORIDADES_DO_APONTAMENTO.some((valor) => valor === prioridade)) {
    throw invalido("Escolha uma prioridade válida (Baixa, Média ou Alta).", "prioridade");
  }
  return prioridade as PrioridadeDoApontamento;
}

export function lerPrazo(prazo: string): string {
  const limpo = prazo.trim();
  if (inicioDoDia(limpo) === null) {
    throw invalido("Informe uma data de prazo válida no formato AAAA-MM-DD.", "prazo");
  }
  return limpo;
}

export const lerTextoDoComentario = (texto: string): string =>
  exigirTextoLongo(texto, "texto", "Escreva um comentário.");

export function pavimentosSugeridos(usados: readonly string[]): string[] {
  const vistos = new Set<string>(PAVIMENTOS_PADRAO.map(formaComparavel));
  const extras: string[] = [];
  for (const pavimento of usados) {
    const limpo = limparNome(pavimento);
    if (falhaDoTexto(limpo, TAMANHO_MAXIMO_DO_NOME) !== null) continue;
    const chave = formaComparavel(limpo);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    extras.push(limpo);
  }
  extras.sort((a, b) => a.localeCompare(b, "pt-BR"));
  return [...PAVIMENTOS_PADRAO, ...extras];
}

export interface ArquivoDaRevisaoParaPosicao {
  readonly id: string;
  readonly revisaoId: string;
  readonly formato: Formato;
}

export function lerPosicaoNaPrancha(
  posicao: PosicaoNaPrancha,
  revisaoId: string,
  arquivosDaRevisao: readonly ArquivoDaRevisaoParaPosicao[],
): PosicaoNaPrancha {
  if (posicao.tipo !== "PRANCHA") {
    throw invalido("Tipo de posição inválido.", "posicao");
  }
  if (!Number.isInteger(posicao.pagina) || posicao.pagina < 1) {
    throw invalido("A página marcada deve ser um número inteiro maior ou igual a 1.", "posicao");
  }
  if (!Number.isFinite(posicao.x) || posicao.x < 0 || posicao.x > 1) {
    throw invalido("A coordenada horizontal da marca deve ficar entre 0 e 1.", "posicao");
  }
  if (!Number.isFinite(posicao.y) || posicao.y < 0 || posicao.y > 1) {
    throw invalido("A coordenada vertical da marca deve ficar entre 0 e 1.", "posicao");
  }
  const arquivo = arquivosDaRevisao.find((item) => item.id === posicao.arquivoId && item.revisaoId === revisaoId);
  if (!arquivo) {
    throw conflito("O arquivo marcado não pertence à revisão de origem.", "posicao");
  }
  if (arquivo.formato !== "PDF") {
    throw invalido("Só é possível marcar um ponto em arquivos PDF.", "posicao");
  }
  return {
    tipo: "PRANCHA",
    arquivoId: arquivo.id,
    pagina: posicao.pagina,
    x: posicao.x,
    y: posicao.y,
  };
}

/** Alinhado com F07: em aberto inclui ABERTO, EM_ANDAMENTO e RESOLVIDO. */
export const estaEmAberto = ({ status }: Pick<Apontamento, "status">): boolean => status !== "ENCERRADO";

/** Alinhado com F07: prazo passado no calendário de Brasília e ainda em ABERTO ou EM_ANDAMENTO. */
export const estaVencido = ({ status, prazo }: Pick<Apontamento, "status" | "prazo">, agora: Date): boolean =>
  (status === "ABERTO" || status === "EM_ANDAMENTO") && diaDoBrasil(agora) > prazo;

export interface VisibilidadeNormalizada {
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly equipesVisiveisIds: readonly string[];
}

export function normalizarVisibilidade(
  visibilidade: VisibilidadeDoApontamento,
  equipesVisiveisIds: readonly string[],
  equipeDaDisciplinaId: string | null,
  equipesDoProjetoIds?: ReadonlySet<string>,
): VisibilidadeNormalizada {
  if (!VISIBILIDADES_DO_APONTAMENTO.includes(visibilidade)) {
    throw invalido("Escolha uma visibilidade válida.", "visibilidade");
  }
  if (visibilidade !== "EQUIPES_SELECIONADAS") {
    return { visibilidade, equipesVisiveisIds: [] };
  }
  const unicas: string[] = [];
  for (const id of equipesVisiveisIds) {
    if (equipesDoProjetoIds && !equipesDoProjetoIds.has(id)) {
      throw invalido("Escolha apenas equipes deste projeto.", "equipesVisiveisIds");
    }
    if (id === equipeDaDisciplinaId || unicas.includes(id)) continue;
    unicas.push(id);
  }
  if (unicas.length === 0) {
    return { visibilidade: "INTERNO", equipesVisiveisIds: [] };
  }
  return { visibilidade: "EQUIPES_SELECIONADAS", equipesVisiveisIds: unicas };
}

export function membroEnxergaApontamento(
  membro: Membro | null,
  projetoId: string,
  equipeDaDisciplinaId: string | null,
  visibilidade: VisibilidadeNormalizada,
): boolean {
  if (membro === null || membro.projetoId !== projetoId || membro.encerradoEm !== null) return false;
  if (membro.papel === "COORDENADOR") return true;
  if (membro.papel !== "PROJETISTA") return false;
  if (visibilidade.visibilidade === "TODAS_EQUIPES") return true;
  if (equipeDaDisciplinaId !== null && membro.equipeId === equipeDaDisciplinaId) return true;
  return (
    visibilidade.visibilidade === "EQUIPES_SELECIONADAS" && visibilidade.equipesVisiveisIds.includes(membro.equipeId)
  );
}

export function validarResponsavelDoApontamento(
  responsavel: Membro | null,
  projetoId: string,
  equipeDaDisciplinaId: string | null,
  visibilidade: VisibilidadeNormalizada,
): string {
  if (responsavel === null || responsavel.usuarioId.trim() === "") {
    throw invalido("Escolha o responsável pelo apontamento.", "responsavelId");
  }
  if (responsavel.projetoId !== projetoId || responsavel.encerradoEm !== null) {
    throw invalido("O responsável precisa ser um membro ativo deste projeto.", "responsavelId");
  }
  if (responsavel.papel !== "COORDENADOR" && responsavel.papel !== "PROJETISTA") {
    throw invalido("O responsável precisa ser da coordenação ou de uma equipe de projeto.", "responsavelId");
  }
  if (!membroEnxergaApontamento(responsavel, projetoId, equipeDaDisciplinaId, visibilidade)) {
    throw invalido("O responsável precisa poder ver este apontamento.", "responsavelId");
  }
  return responsavel.usuarioId;
}

type DisciplinaDoApontamento = Pick<Disciplina, "id" | "projetoId" | "equipeId">;
type DocumentoDoApontamento = Pick<Documento, "id" | "projetoId" | "disciplinaId">;
type RevisaoDoApontamento = Pick<Revisao, "id" | "documentoId" | "estado">;

export interface DadosNovoApontamento {
  readonly projetoId: string;
  readonly disciplina: DisciplinaDoApontamento | null;
  readonly documento: DocumentoDoApontamento | null;
  readonly revisao: RevisaoDoApontamento | null;
  readonly arquivosDaRevisao?: readonly ArquivoDaRevisaoParaPosicao[];
  readonly titulo: string;
  readonly descricao?: string | null;
  readonly pavimento: string;
  readonly local?: string | null;
  readonly prioridade?: PrioridadeDoApontamento;
  readonly prazo: string;
  readonly visibilidade?: VisibilidadeDoApontamento;
  readonly equipesVisiveisIds?: readonly string[];
  readonly equipesDoProjetoIds?: ReadonlySet<string>;
  readonly posicao?: PosicaoNaPrancha | null;
  readonly documentoRelacionadoId?: string | null;
  readonly responsavel: Membro | null;
  readonly criador: Membro;
}

export function novoApontamentoDeProjeto(dados: DadosNovoApontamento, por: Autoria): ApontamentoDeProjeto {
  const { projetoId, disciplina, documento, revisao, arquivosDaRevisao = [] } = dados;

  if (disciplina === null || disciplina.id.trim() === "" || disciplina.projetoId !== projetoId) {
    throw invalido("Informe uma disciplina válida deste projeto.", "disciplinaId");
  }

  const temDocumento = documento !== null;
  const temRevisao = revisao !== null;
  if (temDocumento !== temRevisao) {
    throw invalido("Para vincular uma prancha, informe o documento e a revisão juntos.", "revisaoId");
  }

  let visibilidadeNormalizada: VisibilidadeNormalizada;

  if (documento !== null && revisao !== null) {
    if (documento.projetoId !== projetoId) {
      throw invalido("O documento informado não pertence a este projeto.", "documentoId");
    }
    if (revisao.documentoId !== documento.id) {
      throw invalido("A revisão informada não pertence ao documento escolhido.", "revisaoId");
    }
    if (documento.disciplinaId !== disciplina.id) {
      throw invalido("A disciplina do apontamento deve ser a mesma do documento.", "disciplinaId");
    }
    if (revisao.estado === "ARQUIVADO") {
      throw conflito("Não é possível criar apontamento em uma revisão arquivada.", "revisaoId");
    }
    if (revisao.estado === "WIP") {
      if (dados.visibilidade !== undefined && dados.visibilidade !== "INTERNO") {
        throw conflito("Apontamento em revisão em WIP precisa ser interno até a aprovação.", "visibilidade");
      }
      if ((dados.equipesVisiveisIds ?? []).some((id) => id !== disciplina.equipeId)) {
        throw conflito("Apontamento em revisão em WIP precisa ser interno até a aprovação.", "visibilidade");
      }
      visibilidadeNormalizada = { visibilidade: "INTERNO", equipesVisiveisIds: [] };
    } else {
      visibilidadeNormalizada = normalizarVisibilidade(
        dados.visibilidade ?? "TODAS_EQUIPES",
        dados.equipesVisiveisIds ?? [],
        disciplina.equipeId,
        dados.equipesDoProjetoIds,
      );
    }
  } else {
    if (dados.posicao !== undefined && dados.posicao !== null) {
      throw invalido("Só é possível marcar posição na prancha quando houver documento e revisão vinculados.", "posicao");
    }
    visibilidadeNormalizada = normalizarVisibilidade(
      dados.visibilidade ?? "TODAS_EQUIPES",
      dados.equipesVisiveisIds ?? [],
      disciplina.equipeId,
      dados.equipesDoProjetoIds,
    );
  }

  if (
    dados.criador.papel === "PROJETISTA" &&
    dados.criador.equipeId !== disciplina.equipeId &&
    !membroEnxergaApontamento(dados.criador, projetoId, disciplina.equipeId, visibilidadeNormalizada)
  ) {
    throw invalido("Você precisa manter sua própria equipe visível no apontamento que está criando.", "visibilidade");
  }

  const documentoRelacionadoId = dados.documentoRelacionadoId ?? null;
  if (documento !== null && documentoRelacionadoId !== null && documentoRelacionadoId === documento.id) {
    throw invalido("O documento relacionado não pode ser o mesmo documento principal.", "documentoRelacionadoId");
  }

  const posicao =
    dados.posicao !== undefined && dados.posicao !== null && revisao !== null
      ? lerPosicaoNaPrancha(dados.posicao, revisao.id, arquivosDaRevisao)
      : null;

  const titulo = lerTituloDoApontamento(dados.titulo);
  const descricao = lerDescricaoDoApontamento(dados.descricao);
  const pavimento = lerPavimento(dados.pavimento);
  const local = lerLocal(dados.local);
  const prioridade = lerPrioridade(dados.prioridade);
  const prazo = lerPrazo(dados.prazo);
  const responsavelId = validarResponsavelDoApontamento(
    dados.responsavel,
    projetoId,
    disciplina.equipeId,
    visibilidadeNormalizada,
  );

  return {
    id: crypto.randomUUID(),
    projetoId,
    tipo: "PROJETO",
    disciplinaId: disciplina.id,
    documentoId: documento?.id ?? null,
    revisaoId: revisao?.id ?? null,
    visibilidade: visibilidadeNormalizada.visibilidade,
    equipesVisiveisIds: visibilidadeNormalizada.equipesVisiveisIds,
    titulo,
    descricao,
    pavimento,
    local,
    prioridade,
    status: "ABERTO",
    responsavelId,
    prazo,
    posicao,
    documentoRelacionadoId,
    resolvidoNaRevisaoId: null,
    autorId: por.usuarioId,
    criadoEm: por.agora,
    atualizadoEm: por.agora,
  };
}

export interface DadosAtualizarApontamento {
  readonly titulo?: string;
  readonly descricao?: string | null;
  readonly pavimento?: string;
  readonly local?: string | null;
  readonly prioridade?: PrioridadeDoApontamento;
  readonly prazo?: string;
  readonly responsavel?: Membro | null;
  readonly posicao?: PosicaoNaPrancha | null;
  readonly arquivosDaRevisao?: readonly ArquivoDaRevisaoParaPosicao[];
  readonly documentoRelacionadoId?: string | null;
}

export function atualizarApontamentoDeProjeto(
  apontamento: ApontamentoDeProjeto,
  disciplina: Pick<Disciplina, "equipeId">,
  dados: DadosAtualizarApontamento,
  agora: Date,
): ApontamentoDeProjeto {
  if (apontamento.status === "ENCERRADO") {
    throw conflito("Apontamento encerrado não pode ser editado. Reabra-o para alterar.");
  }

  const titulo = dados.titulo !== undefined ? lerTituloDoApontamento(dados.titulo) : apontamento.titulo;
  const descricao = dados.descricao !== undefined ? lerDescricaoDoApontamento(dados.descricao) : apontamento.descricao;
  const pavimento = dados.pavimento !== undefined ? lerPavimento(dados.pavimento) : apontamento.pavimento;
  const local = dados.local !== undefined ? lerLocal(dados.local) : apontamento.local;
  const prioridade = dados.prioridade !== undefined ? lerPrioridade(dados.prioridade) : apontamento.prioridade;
  const prazo = dados.prazo !== undefined ? lerPrazo(dados.prazo) : apontamento.prazo;

  const visibilidadeAtual: VisibilidadeNormalizada = {
    visibilidade: apontamento.visibilidade,
    equipesVisiveisIds: apontamento.equipesVisiveisIds,
  };
  const responsavelId =
    dados.responsavel !== undefined
      ? validarResponsavelDoApontamento(dados.responsavel, apontamento.projetoId, disciplina.equipeId, visibilidadeAtual)
      : apontamento.responsavelId;

  let posicao = apontamento.posicao;
  if (dados.posicao !== undefined) {
    if (dados.posicao === null) {
      posicao = null;
    } else if (apontamento.revisaoId === null) {
      throw invalido("Só é possível marcar posição na prancha quando houver documento e revisão vinculados.", "posicao");
    } else {
      posicao = lerPosicaoNaPrancha(dados.posicao, apontamento.revisaoId, dados.arquivosDaRevisao ?? []);
    }
  }

  const documentoRelacionadoId =
    dados.documentoRelacionadoId !== undefined ? dados.documentoRelacionadoId : apontamento.documentoRelacionadoId;
  if (
    apontamento.documentoId !== null &&
    documentoRelacionadoId !== null &&
    documentoRelacionadoId === apontamento.documentoId
  ) {
    throw invalido("O documento relacionado não pode ser o mesmo documento principal.", "documentoRelacionadoId");
  }

  return {
    ...apontamento,
    titulo,
    descricao,
    pavimento,
    local,
    prioridade,
    prazo,
    responsavelId,
    posicao,
    documentoRelacionadoId,
    atualizadoEm: agora,
  };
}

export interface DadosVincularPrancha {
  readonly documento: DocumentoDoApontamento;
  readonly revisao: RevisaoDoApontamento;
  readonly posicao?: PosicaoNaPrancha | null;
  readonly arquivosDaRevisao?: readonly ArquivoDaRevisaoParaPosicao[];
}

export function vincularPranchaAoApontamento(
  apontamento: ApontamentoDeProjeto,
  dados: DadosVincularPrancha,
  agora: Date,
): ApontamentoDeProjeto {
  if (apontamento.status === "ENCERRADO") {
    throw conflito("Apontamento encerrado não pode receber vínculo de prancha. Reabra-o antes.");
  }
  if (apontamento.documentoId !== null || apontamento.revisaoId !== null) {
    throw conflito("Este apontamento já possui uma prancha principal vinculada.");
  }
  if (dados.documento.projetoId !== apontamento.projetoId) {
    throw invalido("O documento informado não pertence a este projeto.", "documentoId");
  }
  if (dados.revisao.documentoId !== dados.documento.id) {
    throw invalido("A revisão informada não pertence ao documento escolhido.", "revisaoId");
  }
  if (dados.documento.disciplinaId !== apontamento.disciplinaId) {
    throw conflito("A prancha vinculada precisa ser da mesma disciplina do apontamento.", "documentoId");
  }
  if (dados.revisao.estado === "ARQUIVADO") {
    throw conflito("Não é possível vincular uma revisão arquivada.", "revisaoId");
  }
  if (dados.revisao.estado === "WIP" && apontamento.visibilidade !== "INTERNO") {
    throw conflito("Não é possível vincular uma revisão em WIP a um apontamento visível para outras equipes.");
  }
  if (apontamento.documentoRelacionadoId !== null && apontamento.documentoRelacionadoId === dados.documento.id) {
    throw conflito("A prancha principal não pode ser a mesma do documento relacionado.", "documentoId");
  }

  const posicao =
    dados.posicao !== undefined && dados.posicao !== null
      ? lerPosicaoNaPrancha(dados.posicao, dados.revisao.id, dados.arquivosDaRevisao ?? [])
      : null;

  return {
    ...apontamento,
    documentoId: dados.documento.id,
    revisaoId: dados.revisao.id,
    posicao,
    atualizadoEm: agora,
  };
}

export interface DadosAlterarVisibilidade {
  readonly visibilidade: VisibilidadeDoApontamento;
  readonly equipesVisiveisIds?: readonly string[];
  readonly equipesDoProjetoIds?: ReadonlySet<string>;
  readonly estadoDaRevisaoDeOrigem: EstadoDaRevisao | null;
  readonly responsavelAtual: Membro | null;
  /** Informado apenas quando se deseja trocar o responsável junto com a visibilidade. */
  readonly novoResponsavel?: Membro | null;
}

export function alterarVisibilidadeDoApontamento(
  apontamento: ApontamentoDeProjeto,
  disciplina: Pick<Disciplina, "equipeId">,
  dados: DadosAlterarVisibilidade,
  agora: Date,
): ApontamentoDeProjeto {
  if (apontamento.status === "ENCERRADO") {
    throw conflito("Apontamento encerrado não pode ter a visibilidade alterada. Reabra-o antes.");
  }

  const normalizada = normalizarVisibilidade(
    dados.visibilidade,
    dados.equipesVisiveisIds ?? [],
    disciplina.equipeId,
    dados.equipesDoProjetoIds,
  );

  if (dados.estadoDaRevisaoDeOrigem === "WIP" && normalizada.visibilidade !== "INTERNO") {
    throw conflito("Enquanto a revisão estiver em WIP, o apontamento precisa continuar interno.", "visibilidade");
  }

  let responsavelId = apontamento.responsavelId;
  if (dados.novoResponsavel !== undefined) {
    responsavelId = validarResponsavelDoApontamento(
      dados.novoResponsavel,
      apontamento.projetoId,
      disciplina.equipeId,
      normalizada,
    );
  } else if (
    dados.responsavelAtual !== null &&
    dados.responsavelAtual.encerradoEm === null &&
    !membroEnxergaApontamento(dados.responsavelAtual, apontamento.projetoId, disciplina.equipeId, normalizada)
  ) {
    throw conflito(
      "O responsável atual deixará de ver o apontamento com essa visibilidade. Escolha outro responsável.",
      "responsavelId",
    );
  }

  return {
    ...apontamento,
    visibilidade: normalizada.visibilidade,
    equipesVisiveisIds: normalizada.equipesVisiveisIds,
    responsavelId,
    atualizadoEm: agora,
  };
}

export function iniciarApontamento(apontamento: ApontamentoDeProjeto, agora: Date): ApontamentoDeProjeto {
  if (apontamento.status !== "ABERTO") {
    throw conflito("Só um apontamento aberto pode ser iniciado.");
  }
  return { ...apontamento, status: "EM_ANDAMENTO", atualizadoEm: agora };
}

export function resolverApontamento(
  apontamento: ApontamentoDeProjeto,
  agora: Date,
  resolvidoNaRevisao: Pick<Revisao, "id" | "documentoId"> | null = null,
): ApontamentoDeProjeto {
  if (apontamento.status !== "ABERTO" && apontamento.status !== "EM_ANDAMENTO") {
    throw conflito("Só um apontamento aberto ou em andamento pode ser marcado como resolvido.");
  }
  if (resolvidoNaRevisao !== null) {
    if (apontamento.documentoId === null || resolvidoNaRevisao.documentoId !== apontamento.documentoId) {
      throw conflito("A revisão em que foi resolvido precisa pertencer ao mesmo documento do apontamento.");
    }
  }
  return {
    ...apontamento,
    status: "RESOLVIDO",
    resolvidoNaRevisaoId: resolvidoNaRevisao?.id ?? null,
    atualizadoEm: agora,
  };
}

export function encerrarApontamento(apontamento: ApontamentoDeProjeto, agora: Date): ApontamentoDeProjeto {
  if (apontamento.status === "ENCERRADO") {
    throw conflito("Este apontamento já está encerrado.");
  }
  return { ...apontamento, status: "ENCERRADO", atualizadoEm: agora };
}

export function reabrirApontamento(apontamento: ApontamentoDeProjeto, agora: Date): ApontamentoDeProjeto {
  if (apontamento.status !== "RESOLVIDO" && apontamento.status !== "ENCERRADO") {
    throw conflito("Só um apontamento resolvido ou encerrado pode ser reaberto.");
  }
  return {
    ...apontamento,
    status: "EM_ANDAMENTO",
    resolvidoNaRevisaoId: null,
    atualizadoEm: agora,
  };
}

export function novoComentarioDeApontamento(
  apontamento: Pick<Apontamento, "id" | "projetoId" | "status">,
  texto: string,
  por: Autoria,
): ComentarioDeApontamento {
  if (apontamento.status === "ENCERRADO") {
    throw conflito("Não é possível comentar em um apontamento encerrado.");
  }
  return {
    id: crypto.randomUUID(),
    projetoId: apontamento.projetoId,
    apontamentoId: apontamento.id,
    autorId: por.usuarioId,
    texto: lerTextoDoComentario(texto),
    criadoEm: por.agora,
  };
}

export function exigirAlteracaoDeImagens(apontamento: Pick<Apontamento, "status">): void {
  if (apontamento.status === "ENCERRADO") {
    throw conflito("Não é possível alterar imagens de um apontamento encerrado.");
  }
}

export interface DadosNovoEnvioDeImagem {
  readonly apontamento: Pick<Apontamento, "id" | "projetoId" | "status">;
  readonly nomeOriginal: string;
  readonly formato: FormatoDeImagem | null;
  readonly tamanho: number;
  readonly sha256: string;
  readonly md5: string;
  readonly imagensAtivas: number;
  readonly tamanhoMaximo: number;
}

const emMegabytes = (bytes: number) => `${String(Number((bytes / 1024 ** 2).toFixed(1))).replace(".", ",")} MB`;

export function novoEnvioDeImagem(dados: DadosNovoEnvioDeImagem, por: Autoria): EnvioDeImagem {
  exigirAlteracaoDeImagens(dados.apontamento);
  if (dados.imagensAtivas >= LIMITE_DE_IMAGENS_POR_APONTAMENTO) {
    throw conflito(`Cada apontamento aceita até ${LIMITE_DE_IMAGENS_POR_APONTAMENTO} imagens.`);
  }
  if (dados.formato === null || !FORMATOS_DE_IMAGEM.includes(dados.formato)) {
    throw invalido("Formato de imagem não aceito. Use PNG, JPEG ou WEBP.", "imagem");
  }
  if (!Number.isSafeInteger(dados.tamanho) || dados.tamanho <= 0) {
    throw invalido("A imagem está vazia ou tem tamanho inválido.", "imagem");
  }
  if (dados.tamanho > dados.tamanhoMaximo) {
    throw invalido(`A imagem passa do limite de ${emMegabytes(dados.tamanhoMaximo)}.`, "imagem");
  }
  if (dados.nomeOriginal.length === 0 || dados.nomeOriginal.length > TAMANHO_MAXIMO_DO_NOME_DE_IMAGEM) {
    throw invalido(`O nome da imagem deve ter até ${TAMANHO_MAXIMO_DO_NOME_DE_IMAGEM} caracteres.`, "imagem");
  }
  if (!/^[0-9a-f]{64}$/.test(dados.sha256) || !/^[0-9a-f]{32}$/.test(dados.md5)) {
    throw invalido("Não foi possível conferir o conteúdo da imagem. Escolha-a de novo.", "imagem");
  }

  return {
    id: crypto.randomUUID(),
    projetoId: dados.apontamento.projetoId,
    apontamentoId: dados.apontamento.id,
    autorId: por.usuarioId,
    formato: dados.formato,
    tamanho: dados.tamanho,
    sha256: dados.sha256,
    md5: dados.md5,
    nomeOriginal: trocarProibidos(dados.nomeOriginal),
    situacao: "AGUARDANDO",
    motivoDaRecusa: null,
    imagemId: null,
    validoAte: validadeDoEnvio(por.agora),
    criadoEm: por.agora,
  };
}

export function novaImagemDeApontamento(envio: EnvioDeImagem, agora: Date): ImagemDeApontamento {
  return {
    id: crypto.randomUUID(),
    projetoId: envio.projetoId,
    apontamentoId: envio.apontamentoId,
    formato: envio.formato,
    tamanho: envio.tamanho,
    sha256: envio.sha256,
    nomeOriginal: envio.nomeOriginal,
    chaveStorage: chaveDefinitivaDeImagem(envio),
    autorId: envio.autorId,
    criadoEm: agora,
  };
}

export type ArquivoDaPosicao = Pick<Arquivo, "id" | "revisaoId" | "formato" | "versaoInterna">;
