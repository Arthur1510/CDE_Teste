import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import {
  arquivosDaVersao,
  ESTADOS,
  ultimaAtualizacao,
  type Arquivo,
  type Documento,
  type EstadoDaRevisao,
  type Revisao,
} from "@/core/domain/documento";
import type { Envio, PranchaNaFase } from "@/core/domain/envio";
import type { FaseComDocumentos } from "@/core/domain/estrutura-pastas";
import type { ArquivoDoDocumento } from "@/core/domain/eventos";
import { FASES, fasesAnteriores, type Fase } from "@/core/domain/fase";
import type { DocumentoNoLugar } from "@/core/domain/mudanca-de-acesso";
import { falhaDoTexto, formaComparavel } from "@/core/domain/nome";
import { lerDescricao } from "@/core/domain/padrao-nomenclatura";
import type { Pasta } from "@/core/domain/pasta";
import type { SituacaoDoPedido, Submissao } from "@/core/domain/submissao";
import type { EscopoDeVisibilidade } from "@/core/domain/visibilidade";
import type {
  ArquivoAlcancado,
  ArquivoVisivel,
  ArvoreVisivel,
  ContagemDoLugar,
  DocumentoAberto,
  DocumentoVisivel,
  FilaPedida,
  FiltrosDaLista,
  IDocumentoRepository,
  LeiturasSemEscopo,
  OrdemDaLista,
  PaginaDaFila,
  PaginaDaLista,
  PaginaPedida,
  RevisaoComSubmissoes,
  RevisaoComVersoes,
  RevisaoVisivel,
  SubmissaoAlcancada,
  TipoDeDecisao,
} from "@/core/ports/documento-repository";
import type { Banco } from "../banco";
import { escopoEmSql } from "../escopo-em-sql";
import { idValido } from "../id-valido";
import { disciplina as tabelaDeDisciplinas } from "../schema/f00-fundacao";
import {
  arquivo as tabelaDeArquivos,
  documento as tabelaDeDocumentos,
  envio as tabelaDeEnvios,
  pasta as tabelaDePastas,
  revisao as tabelaDeRevisoes,
} from "../schema/f02-documentos";
import { submissao as tabelaDeSubmissoes } from "../schema/f03-fluxo";
import {
  apontamentoImagem as tabelaDeImagensDeApontamento,
  envioImagemApontamento as tabelaDeEnviosDeImagem,
} from "../schema/f04-apontamentos";

const COLUNAS_DA_REVISAO = {
  id: tabelaDeRevisoes.id,
  documentoId: tabelaDeRevisoes.documentoId,
  numero: tabelaDeRevisoes.numero,
  estado: tabelaDeRevisoes.estado,
  versaoAtual: tabelaDeRevisoes.versaoAtual,
  versaoDoPadrao: tabelaDeRevisoes.versaoDoPadrao,
  codigo: tabelaDeRevisoes.codigo,
  descricao: tabelaDeRevisoes.descricao,
  titulo: tabelaDeRevisoes.titulo,
  criadaEm: tabelaDeRevisoes.criadaEm,
  compartilhadaEm: tabelaDeRevisoes.compartilhadaEm,
  publicadaEm: tabelaDeRevisoes.publicadaEm,
  publicadaPor: tabelaDeRevisoes.publicadaPor,
  ressalvas: tabelaDeRevisoes.ressalvas,
};

/** Só o do aprovado sai do banco: assim, nenhum erro na tela mostra o de um pedido que ainda não foi decidido. */
const TEXTO_DO_PEDIDO = sql<string | null>`(
  select ${tabelaDeSubmissoes.oQueMudou} from ${tabelaDeSubmissoes}
  where ${tabelaDeSubmissoes.revisaoId} = ${tabelaDeRevisoes.id} and ${tabelaDeSubmissoes.situacao} = 'APROVADA'
)`;

const COLUNAS_DO_ARQUIVO = {
  id: tabelaDeArquivos.id,
  revisaoId: tabelaDeArquivos.revisaoId,
  versaoInterna: tabelaDeArquivos.versaoInterna,
  formato: tabelaDeArquivos.formato,
  tamanho: tabelaDeArquivos.tamanho,
  sha256: tabelaDeArquivos.sha256,
  nomeOriginal: tabelaDeArquivos.nomeOriginal,
  chaveStorage: tabelaDeArquivos.chaveStorage,
  autorId: tabelaDeArquivos.autorId,
  criadoEm: tabelaDeArquivos.criadoEm,
  oQueMudou: tabelaDeArquivos.oQueMudou,
};

const COLUNAS_DA_PASTA = {
  id: tabelaDePastas.id,
  projetoId: tabelaDePastas.projetoId,
  disciplinaId: tabelaDePastas.disciplinaId,
  fase: tabelaDePastas.fase,
  maeId: tabelaDePastas.maeId,
  nome: tabelaDePastas.nome,
  criadaEm: tabelaDePastas.criadaEm,
  excluidaEm: tabelaDePastas.excluidaEm,
};

// Campo a campo: com o resto da linha, a versão interna, o que mudou e a chave no storage iriam junto.
const mostrarRevisao = (revisao: Revisao, textoDoPedido: string | null): RevisaoVisivel => ({
  id: revisao.id,
  documentoId: revisao.documentoId,
  numero: revisao.numero,
  estado: revisao.estado,
  versaoDoPadrao: revisao.versaoDoPadrao,
  codigo: revisao.codigo,
  descricao: revisao.descricao,
  titulo: revisao.titulo,
  criadaEm: revisao.criadaEm,
  ressalvas: revisao.ressalvas,
  textoDoPedido,
});

const mostrarArquivo = (arquivo: Arquivo): ArquivoVisivel => ({
  id: arquivo.id,
  revisaoId: arquivo.revisaoId,
  formato: arquivo.formato,
  tamanho: arquivo.tamanho,
  sha256: arquivo.sha256,
  nomeOriginal: arquivo.nomeOriginal,
  autorId: arquivo.autorId,
  criadoEm: arquivo.criadoEm,
});

const NADA = sql`false`;

/** Um número qualquer, desde que só esta trava o use neste banco. */
const TRAVA_DO_ESPACO = 7_302_001;

/** As revisões que `revisaoExibida` considera. Em "Todos", a arquivada nunca representa o documento. */
const candidataEm = (estado: EstadoDaRevisao | undefined): SQL =>
  estado ? eq(tabelaDeRevisoes.estado, estado) : ne(tabelaDeRevisoes.estado, "ARQUIVADO");

/** Entre as candidatas, a primeira é a exibida: o WIP só na falta de uma vigente. */
const PREFERENCIA = [asc(sql`${tabelaDeRevisoes.estado} = 'WIP'`), desc(tabelaDeRevisoes.numero)];

/** Com a ordem de cada texto declarada, o banco local e o da nuvem listam igual. */
const ORDENACAO: Readonly<Record<OrdemDaLista, SQL>> = {
  CODIGO: sql`${tabelaDeRevisoes.codigo} collate "C"`,
  TITULO: sql`${tabelaDeRevisoes.titulo} collate "und-x-icu"`,
  REVISAO: sql`${tabelaDeRevisoes.numero}`,
  // A mesma de `ultimaAtualizacao`.
  DATA: sql`greatest(${tabelaDeRevisoes.criadaEm}, (
    select max(${tabelaDeArquivos.criadoEm}) from ${tabelaDeArquivos} where ${tabelaDeArquivos.revisaoId} = ${tabelaDeRevisoes.id}
  ))`,
};

function doLugar({ disciplinaId, fase, pastas }: FiltrosDaLista): SQL | undefined {
  return and(
    disciplinaId === undefined ? undefined : inArray(tabelaDeDocumentos.disciplinaId, [disciplinaId].filter(idValido)),
    fase && eq(tabelaDeDocumentos.fase, fase),
    pastas &&
      or(
        inArray(
          tabelaDeDocumentos.pastaId,
          pastas.filter((id) => id !== null).filter(idValido),
        ),
        pastas.includes(null) ? isNull(tabelaDeDocumentos.pastaId) : undefined,
      ),
  );
}

/** Escrito na consulta, e não passado como parâmetro: só assim o banco sempre reconhece o índice parcial da fila. */
const ESTA_PENDENTE = sql`${tabelaDeSubmissoes.situacao} = 'PENDENTE'`;

/** O equivalente de `situacaoDoPedido`, para uma revisão em `WIP`. */
const SITUACAO_DO_PEDIDO = sql<SituacaoDoPedido>`coalesce((
  select case
    when ${tabelaDeSubmissoes.situacao} = 'PENDENTE' then 'PENDENTE'
    when ${tabelaDeSubmissoes.situacao} = 'DEVOLVIDA' and ${tabelaDeSubmissoes.versao} = ${tabelaDeRevisoes.versaoAtual} then 'DEVOLVIDO'
  end
  from ${tabelaDeSubmissoes} where ${tabelaDeSubmissoes.revisaoId} = ${tabelaDeRevisoes.id}
  order by ${tabelaDeSubmissoes.situacao} = 'PENDENTE' desc, ${tabelaDeSubmissoes.pedidaEm} desc, ${tabelaDeSubmissoes.id} desc
  limit 1
), 'SEM_PEDIDO')`;

const doPedido = ({ pedido }: FiltrosDaLista): SQL | undefined =>
  pedido &&
  and(
    eq(tabelaDeRevisoes.estado, "WIP"),
    inArray(tabelaDeDocumentos.disciplinaId, [...pedido.disciplinas]),
    sql`${SITUACAO_DO_PEDIDO} = ${pedido.situacao}`,
  );

/** Para uma consulta que junte à revisão o pedido pendente dela. */
const A_DECIDIR: Readonly<Record<TipoDeDecisao, { readonly condicao: SQL; readonly ordem: readonly SQL[] }>> = {
  PEDIDO: {
    condicao: isNotNull(tabelaDeSubmissoes.id),
    ordem: [asc(tabelaDeSubmissoes.pedidaEm), asc(tabelaDeSubmissoes.id)],
  },
  PUBLICACAO: {
    condicao: eq(tabelaDeRevisoes.estado, "COMPARTILHADO"),
    ordem: [desc(tabelaDeRevisoes.compartilhadaEm), asc(tabelaDeRevisoes.id)],
  },
};

function daBusca(busca = ""): SQL | undefined {
  const texto = lerDescricao(busca);
  if (texto === "") return undefined;
  // O PostgreSQL recusa o caractere nulo, e nenhum título ou código tem caracteres proibidos.
  if (falhaDoTexto(texto) === "PROIBIDO") return NADA;
  const padrao = `%${texto.replace(/[\\%_]/g, "\\$&")}%`;
  return or(ilike(tabelaDeRevisoes.codigo, padrao), ilike(tabelaDeRevisoes.titulo, padrao));
}

class LeiturasSemEscopoNoBanco implements LeiturasSemEscopo {
  constructor(private readonly banco: Banco) {}

  pastas(projetoId: string): Promise<Pasta[]> {
    return this.banco
      .select(COLUNAS_DA_PASTA)
      .from(tabelaDePastas)
      .where(and(eq(tabelaDePastas.projetoId, projetoId), isNull(tabelaDePastas.excluidaEm)))
      .orderBy(sql`${tabelaDePastas.nome} collate "und-x-icu"`, asc(tabelaDePastas.id));
  }

  async documento(documentoId: string): Promise<Documento | null> {
    const [achado] = await this.banco.select().from(tabelaDeDocumentos).where(eq(tabelaDeDocumentos.id, documentoId));
    return achado ?? null;
  }

  async pranchas(projetoId: string, pedidas: readonly PranchaNaFase[]) {
    if (pedidas.length === 0) return [];
    const porFase = [...Map.groupBy(pedidas, ({ fase }) => fase)].map(([fase, daFase]) =>
      and(
        eq(tabelaDeDocumentos.fase, fase),
        inArray(
          tabelaDeDocumentos.chavePrancha,
          daFase.map(({ chavePrancha }) => chavePrancha),
        ),
      ),
    );
    const linhas = await this.banco
      .select({
        id: tabelaDeDocumentos.id,
        revisaoId: tabelaDeRevisoes.id,
        fase: tabelaDeDocumentos.fase,
        chavePrancha: tabelaDeDocumentos.chavePrancha,
        numero: tabelaDeRevisoes.numero,
        estado: tabelaDeRevisoes.estado,
        descricao: tabelaDeRevisoes.descricao,
        versaoAtual: tabelaDeRevisoes.versaoAtual,
        formato: tabelaDeArquivos.formato,
      })
      .from(tabelaDeDocumentos)
      .innerJoin(tabelaDeRevisoes, eq(tabelaDeRevisoes.documentoId, tabelaDeDocumentos.id))
      .leftJoin(
        tabelaDeArquivos,
        and(
          eq(tabelaDeArquivos.revisaoId, tabelaDeRevisoes.id),
          eq(tabelaDeArquivos.versaoInterna, tabelaDeRevisoes.versaoAtual),
        ),
      )
      .where(and(eq(tabelaDeDocumentos.projetoId, projetoId), or(...porFase)))
      .orderBy(desc(tabelaDeRevisoes.numero), asc(tabelaDeArquivos.formato));
    const submissoes = await lerSubmissoes(this.banco, [...new Set(linhas.map(({ revisaoId }) => revisaoId))]);
    return [...Map.groupBy(linhas, ({ id }) => id).values()].map((doDocumento) => ({
      fase: doDocumento[0].fase,
      chavePrancha: doDocumento[0].chavePrancha,
      revisoes: [...Map.groupBy(doDocumento, ({ numero }) => numero).values()].map((daRevisao) => {
        const { revisaoId, numero, estado, descricao, versaoAtual } = daRevisao[0];
        const arquivos = daRevisao.flatMap(({ formato }) => (formato ? [{ formato, versaoInterna: versaoAtual }] : []));
        const pedidos = (submissoes.get(revisaoId) ?? []).map(({ situacao, versao }) => ({ situacao, versao }));
        return { numero, estado, descricao, versaoAtual, arquivos, submissoes: pedidos };
      }),
    }));
  }

  async documentoNaFaseAnterior(projetoId: string, chavePrancha: string, fase: Fase): Promise<Documento | null> {
    const anteriores = fasesAnteriores(fase);
    if (anteriores.length === 0) return null;
    const candidatos = await this.banco
      .select()
      .from(tabelaDeDocumentos)
      .where(
        and(
          eq(tabelaDeDocumentos.projetoId, projetoId),
          eq(tabelaDeDocumentos.chavePrancha, chavePrancha),
          inArray(tabelaDeDocumentos.fase, anteriores),
        ),
      );
    for (const faseAnterior of anteriores) {
      const encontrado = candidatos.find((item) => item.fase === faseAnterior);
      if (encontrado) return encontrado;
    }
    return null;
  }

  async revisoes(documentoId: string): Promise<RevisaoComSubmissoes[]> {
    const revisoes = await this.banco
      .select(COLUNAS_DA_REVISAO)
      .from(tabelaDeRevisoes)
      .where(eq(tabelaDeRevisoes.documentoId, documentoId))
      .orderBy(desc(tabelaDeRevisoes.numero));
    return juntarSubmissoes(this.banco, revisoes);
  }

  async documentosDasPastas(pastas: readonly string[]): Promise<DocumentoNoLugar[]> {
    const linhas = await this.banco
      .select({ documento: tabelaDeDocumentos, id: tabelaDeRevisoes.id, estado: tabelaDeRevisoes.estado })
      .from(tabelaDeDocumentos)
      .leftJoin(tabelaDeRevisoes, eq(tabelaDeRevisoes.documentoId, tabelaDeDocumentos.id))
      .where(inArray(tabelaDeDocumentos.pastaId, [...pastas]));
    return [...Map.groupBy(linhas, ({ documento }) => documento.id).values()].map((doDocumento) => ({
      documento: doDocumento[0].documento,
      revisoes: doDocumento.flatMap(({ id, estado }) => (id && estado ? [{ id, estado }] : [])),
    }));
  }

  fasesComDocumentos(projetoId: string): Promise<FaseComDocumentos[]> {
    return this.banco
      .selectDistinct({ disciplinaId: tabelaDeDocumentos.disciplinaId, fase: tabelaDeDocumentos.fase })
      .from(tabelaDeDocumentos)
      .where(eq(tabelaDeDocumentos.projetoId, projetoId));
  }

  async chavesEmUso(projetoId: string): Promise<string[]> {
    const linhas = await this.banco
      .selectDistinct({ chave: tabelaDeDocumentos.chavePrancha })
      .from(tabelaDeDocumentos)
      .where(eq(tabelaDeDocumentos.projetoId, projetoId));
    return linhas.map(({ chave }) => chave);
  }

  async arquivoGravado(arquivoId: string): Promise<ArquivoDoDocumento | null> {
    const [linha] = await this.banco
      .select({ documento: tabelaDeDocumentos, revisao: COLUNAS_DA_REVISAO, arquivo: COLUNAS_DO_ARQUIVO })
      .from(tabelaDeArquivos)
      .innerJoin(tabelaDeRevisoes, eq(tabelaDeRevisoes.id, tabelaDeArquivos.revisaoId))
      .innerJoin(tabelaDeDocumentos, eq(tabelaDeDocumentos.id, tabelaDeRevisoes.documentoId))
      .where(eq(tabelaDeArquivos.id, arquivoId));
    return linha ?? null;
  }

  async pedidosPendentes(projetoId: string): Promise<number> {
    const [{ total }] = await this.banco
      .select({ total: count() })
      .from(tabelaDeSubmissoes)
      .where(and(eq(tabelaDeSubmissoes.projetoId, projetoId), ESTA_PENDENTE));
    return total;
  }

  async pedidosPendentesPorProjeto(projetoIds: readonly string[]): Promise<ReadonlyMap<string, number>> {
    if (projetoIds.length === 0) return new Map();
    const linhas = await this.banco
      .select({ projetoId: tabelaDeSubmissoes.projetoId, total: count() })
      .from(tabelaDeSubmissoes)
      .where(and(inArray(tabelaDeSubmissoes.projetoId, [...projetoIds]), ESTA_PENDENTE))
      .groupBy(tabelaDeSubmissoes.projetoId);
    return new Map(linhas.map(({ projetoId, total }) => [projetoId, total]));
  }

  async devolvidasPorEquipe(
    pares: readonly { readonly projetoId: string; readonly equipeId: string }[],
  ): Promise<ReadonlyMap<string, number>> {
    if (pares.length === 0) return new Map();
    const linhas = await this.banco
      .select({ projetoId: tabelaDeDocumentos.projetoId, total: count() })
      .from(tabelaDeDocumentos)
      .innerJoin(tabelaDeDisciplinas, eq(tabelaDeDisciplinas.id, tabelaDeDocumentos.disciplinaId))
      .innerJoin(tabelaDeRevisoes, eq(tabelaDeRevisoes.documentoId, tabelaDeDocumentos.id))
      .where(
        and(
          eq(tabelaDeRevisoes.estado, "WIP"),
          or(
            ...pares.map(({ projetoId, equipeId }) =>
              and(eq(tabelaDeDocumentos.projetoId, projetoId), eq(tabelaDeDisciplinas.equipeId, equipeId)),
            ),
          ),
          sql`${SITUACAO_DO_PEDIDO} = 'DEVOLVIDO'`,
        ),
      )
      .groupBy(tabelaDeDocumentos.projetoId);
    return new Map(linhas.map(({ projetoId, total }) => [projetoId, total]));
  }

  async espacoEmUso(agora: Date): Promise<number> {
    const gravados = this.banco.select({ tamanho: tabelaDeArquivos.tamanho }).from(tabelaDeArquivos);
    const reservados = this.banco
      .select({ tamanho: tabelaDeEnvios.tamanho })
      .from(tabelaDeEnvios)
      .where(and(eq(tabelaDeEnvios.situacao, "AGUARDANDO"), gt(tabelaDeEnvios.validoAte, agora)));
    const imagens = this.banco.select({ tamanho: tabelaDeImagensDeApontamento.tamanho }).from(tabelaDeImagensDeApontamento);
    const imagensReservadas = this.banco
      .select({ tamanho: tabelaDeEnviosDeImagem.tamanho })
      .from(tabelaDeEnviosDeImagem)
      .where(and(eq(tabelaDeEnviosDeImagem.situacao, "AGUARDANDO"), gt(tabelaDeEnviosDeImagem.validoAte, agora)));
    // Em uma só consulta: entre duas, uma confirmação faria o mesmo arquivo contar duas vezes ou nenhuma.
    const ocupados = unionAll(gravados, reservados, imagens, imagensReservadas).as("ocupados");
    const [{ total }] = await this.banco
      .select({ total: sql`coalesce(sum(${ocupados.tamanho}), 0)`.mapWith(Number) })
      .from(ocupados);
    return total;
  }
}

/** Não filtra: só recebe revisões que quem chama já pôde ler. */
async function juntarArquivos(banco: Banco, revisoes: readonly Revisao[]): Promise<RevisaoComVersoes[]> {
  if (revisoes.length === 0) return [];
  const arquivos = await banco
    .select(COLUNAS_DO_ARQUIVO)
    .from(tabelaDeArquivos)
    .where(
      inArray(
        tabelaDeArquivos.revisaoId,
        revisoes.map(({ id }) => id),
      ),
    )
    .orderBy(asc(tabelaDeArquivos.versaoInterna), asc(tabelaDeArquivos.formato));
  const porRevisao = Map.groupBy(arquivos, ({ revisaoId }) => revisaoId);
  return revisoes.map((revisao) => ({ revisao, arquivos: porRevisao.get(revisao.id) ?? [] }));
}

/** Por revisão, da mais nova à mais antiga. Não filtra: revelam o pedido, e quem chama decide o que fazer com elas. */
async function lerSubmissoes(banco: Banco, revisoes: readonly string[]): Promise<ReadonlyMap<string, Submissao[]>> {
  if (revisoes.length === 0) return new Map();
  const submissoes = await banco
    .select()
    .from(tabelaDeSubmissoes)
    .where(inArray(tabelaDeSubmissoes.revisaoId, [...revisoes]))
    .orderBy(desc(tabelaDeSubmissoes.pedidaEm), desc(tabelaDeSubmissoes.id));
  return Map.groupBy(submissoes, ({ revisaoId }) => revisaoId);
}

/** Também não filtra. Com os arquivos de todas as versões. */
async function juntarSubmissoes(banco: Banco, revisoes: readonly Revisao[]): Promise<RevisaoComSubmissoes[]> {
  const submissoes = await lerSubmissoes(
    banco,
    revisoes.map(({ id }) => id),
  );
  return (await juntarArquivos(banco, revisoes)).map((comVersoes) => ({
    ...comVersoes,
    submissoes: submissoes.get(comVersoes.revisao.id) ?? [],
  }));
}

const arquivosAtuais = ({ revisao, arquivos }: RevisaoComVersoes) => arquivosDaVersao(arquivos, revisao.versaoAtual);

/** As que têm documentos e as que as contêm. */
function comAscendentes(contagens: readonly ContagemDoLugar[], pastas: readonly Pasta[]): ReadonlySet<string> {
  const porId = new Map(pastas.map((pasta) => [pasta.id, pasta]));
  const alcancadas = new Set<string>();
  for (const { pastaId } of contagens) {
    for (let id = pastaId; id !== null && !alcancadas.has(id); id = porId.get(id)?.maeId ?? null) alcancadas.add(id);
  }
  return alcancadas;
}

export class DocumentoRepository implements IDocumentoRepository {
  readonly semEscopo: LeiturasSemEscopo;

  constructor(private readonly banco: Banco) {
    this.semEscopo = new LeiturasSemEscopoNoBanco(banco);
  }

  async listar(
    escopo: EscopoDeVisibilidade,
    filtros: FiltrosDaLista,
    { ordem, sentido, pagina, porPagina }: PaginaPedida,
  ): Promise<PaginaDaLista> {
    const exibida = this.banco
      .selectDistinctOn([tabelaDeDocumentos.id], { id: sql<string>`${tabelaDeRevisoes.id}`.as("revisao_exibida") })
      .from(tabelaDeDocumentos)
      .innerJoin(tabelaDeRevisoes, eq(tabelaDeRevisoes.documentoId, tabelaDeDocumentos.id))
      .where(and(escopoEmSql(escopo), candidataEm(filtros.estado), doLugar(filtros), doPedido(filtros)))
      .orderBy(asc(tabelaDeDocumentos.id), ...PREFERENCIA)
      .as("exibida");
    // Só depois de escolhida a exibida: antes, a busca acharia o documento por outra revisão dele.
    const encontrada = daBusca(filtros.busca);

    const [{ total }] = await this.banco
      .select({ total: count() })
      .from(exibida)
      .innerJoin(tabelaDeRevisoes, eq(tabelaDeRevisoes.id, exibida.id))
      .where(encontrada);
    const linhas = await this.banco
      .select({ documento: tabelaDeDocumentos, revisao: COLUNAS_DA_REVISAO, textoDoPedido: TEXTO_DO_PEDIDO })
      .from(exibida)
      .innerJoin(tabelaDeRevisoes, eq(tabelaDeRevisoes.id, exibida.id))
      .innerJoin(tabelaDeDocumentos, eq(tabelaDeDocumentos.id, tabelaDeRevisoes.documentoId))
      .where(encontrada)
      .orderBy(
        sentido === "CRESCENTE" ? asc(ORDENACAO[ordem]) : desc(ORDENACAO[ordem]),
        asc(ORDENACAO.CODIGO),
        asc(tabelaDeDocumentos.id),
      )
      .limit(porPagina)
      .offset((pagina - 1) * porPagina);
    if (linhas.length === 0) return { total, linhas: [] };

    const daPagina = linhas.map(({ documento }) => documento.id);
    const visiveis = await this.visiveis(escopo, inArray(tabelaDeDocumentos.id, daPagina));
    const submissoes = await lerSubmissoes(
      this.banco,
      visiveis.map(({ revisao }) => revisao.id),
    );
    const porDocumento = Map.groupBy(visiveis, ({ documento }) => documento.id);
    const comArquivos = await juntarArquivos(
      this.banco,
      linhas.map(({ revisao }) => revisao),
    );
    return {
      total,
      linhas: linhas.map(({ documento, revisao, textoDoPedido }, indice) => {
        const doDocumento = (porDocumento.get(documento.id) ?? []).map((visivel) => visivel.revisao);
        return {
          documento,
          exibida: mostrarRevisao(revisao, textoDoPedido),
          versaoAtual: revisao.versaoAtual,
          atualizadaEm: ultimaAtualizacao(revisao, comArquivos[indice].arquivos),
          formatos: arquivosAtuais(comArquivos[indice]).map(({ formato }) => formato),
          visiveis: doDocumento.map(({ numero, estado }) => ({ numero, estado })),
          comPedidos: doDocumento.map(({ id, numero, estado, versaoAtual }) => ({
            numero,
            estado,
            versaoAtual,
            submissoes: submissoes.get(id) ?? [],
          })),
        };
      }),
    };
  }

  async arvore(escopo: EscopoDeVisibilidade, vaziasDe: readonly string[]): Promise<ArvoreVisivel> {
    const contar = (estado?: EstadoDaRevisao) =>
      sql`${countDistinct(tabelaDeDocumentos.id)} filter (where ${candidataEm(estado)})`.mapWith(Number);
    const contagens = await this.banco
      .select({
        disciplinaId: tabelaDeDocumentos.disciplinaId,
        fase: tabelaDeDocumentos.fase,
        pastaId: tabelaDeDocumentos.pastaId,
        todos: contar(),
        porEstado: Object.fromEntries(ESTADOS.map((estado) => [estado, contar(estado)])) as Record<
          EstadoDaRevisao,
          ReturnType<typeof contar>
        >,
      })
      .from(tabelaDeDocumentos)
      .innerJoin(tabelaDeRevisoes, eq(tabelaDeRevisoes.documentoId, tabelaDeDocumentos.id))
      .where(escopoEmSql(escopo))
      .groupBy(tabelaDeDocumentos.disciplinaId, tabelaDeDocumentos.fase, tabelaDeDocumentos.pastaId);

    const pastas = await this.semEscopo.pastas(escopo.projetoId);
    const comDocumentos = comAscendentes(contagens, pastas);
    return {
      contagens,
      pastas: pastas.filter(({ id, disciplinaId }) => comDocumentos.has(id) || vaziasDe.includes(disciplinaId)),
    };
  }

  async abrir(escopo: EscopoDeVisibilidade, documentoId: string): Promise<DocumentoAberto | null> {
    const visiveis = await this.doDocumento(escopo, documentoId);
    if (visiveis.length === 0) return null;
    const comArquivos = await juntarArquivos(
      this.banco,
      visiveis.map(({ revisao }) => revisao),
    );
    return {
      documento: visiveis[0].documento,
      revisoes: comArquivos.map((comVersoes, indice) => ({
        ...mostrarRevisao(comVersoes.revisao, visiveis[indice].textoDoPedido),
        arquivos: arquivosAtuais(comVersoes).map(mostrarArquivo),
      })),
    };
  }

  async fasesDaPrancha(escopo: EscopoDeVisibilidade, chavePrancha: string): Promise<DocumentoVisivel[]> {
    const visiveis = await this.visiveis(escopo, eq(tabelaDeDocumentos.chavePrancha, chavePrancha));
    const porFase = Map.groupBy(visiveis, ({ documento }) => documento.fase);
    return FASES.flatMap((fase) => {
      const daFase = porFase.get(fase);
      if (!daFase) return [];
      return [{ documento: daFase[0].documento, revisoes: daFase.map(({ revisao, textoDoPedido }) => mostrarRevisao(revisao, textoDoPedido)) }];
    });
  }

  async versoesInternas(escopo: EscopoDeVisibilidade, documentoId: string): Promise<RevisaoComSubmissoes[]> {
    const visiveis = await this.doDocumento(escopo, documentoId);
    return juntarSubmissoes(
      this.banco,
      visiveis.map(({ revisao }) => revisao),
    );
  }

  async fila(escopo: EscopoDeVisibilidade, pedida: FilaPedida): Promise<PaginaDaFila> {
    const { tipo, disciplinaId, pagina, porPagina } = pedida;
    const pendenteDela = and(eq(tabelaDeSubmissoes.revisaoId, tabelaDeRevisoes.id), ESTA_PENDENTE);
    const alcance = and(escopoEmSql(escopo), doLugar({ disciplinaId }));
    const contar = ({ condicao }: { readonly condicao: SQL }) =>
      sql`count(*) filter (where ${condicao})`.mapWith(Number);
    const [totais] = await this.banco
      .select({ PEDIDO: contar(A_DECIDIR.PEDIDO), PUBLICACAO: contar(A_DECIDIR.PUBLICACAO) })
      .from(tabelaDeDocumentos)
      .innerJoin(tabelaDeRevisoes, eq(tabelaDeRevisoes.documentoId, tabelaDeDocumentos.id))
      .leftJoin(tabelaDeSubmissoes, pendenteDela)
      .where(alcance);
    const linhas = await this.banco
      .select({ documento: tabelaDeDocumentos, revisaoId: tabelaDeRevisoes.id })
      .from(tabelaDeDocumentos)
      .innerJoin(tabelaDeRevisoes, eq(tabelaDeRevisoes.documentoId, tabelaDeDocumentos.id))
      .leftJoin(tabelaDeSubmissoes, pendenteDela)
      .where(and(alcance, A_DECIDIR[tipo].condicao))
      .orderBy(...A_DECIDIR[tipo].ordem)
      .limit(porPagina)
      .offset((pagina - 1) * porPagina);
    if (linhas.length === 0) return { totais, linhas: [] };

    const daPagina = linhas.map(({ documento }) => documento.id);
    const visiveis = await this.visiveis(escopo, inArray(tabelaDeDocumentos.id, daPagina));
    const revisoes = await juntarSubmissoes(
      this.banco,
      visiveis.map(({ revisao }) => revisao),
    );
    const porDocumento = Map.groupBy(revisoes, ({ revisao }) => revisao.documentoId);
    return { totais, linhas: linhas.map((linha) => ({ ...linha, revisoes: porDocumento.get(linha.documento.id)! })) };
  }

  async documentoDaRevisao(escopo: EscopoDeVisibilidade, revisaoId: string): Promise<Documento | null> {
    if (!idValido(revisaoId)) return null;
    const [visivel] = await this.visiveis(escopo, eq(tabelaDeRevisoes.id, revisaoId));
    return visivel?.documento ?? null;
  }

  async arquivo(escopo: EscopoDeVisibilidade, arquivoId: string): Promise<ArquivoAlcancado | null> {
    if (!idValido(arquivoId)) return null;
    const revisaoDele = this.banco
      .select({ id: tabelaDeArquivos.revisaoId })
      .from(tabelaDeArquivos)
      .where(eq(tabelaDeArquivos.id, arquivoId));
    const [visivel] = await this.visiveis(escopo, inArray(tabelaDeRevisoes.id, revisaoDele));
    if (!visivel) return null;
    const { documento, revisao } = visivel;
    const [comVersoes] = await juntarArquivos(this.banco, [revisao]);
    return {
      documento,
      revisao,
      arquivo: comVersoes.arquivos.find(({ id }) => id === arquivoId)!,
      daVersaoAtual: arquivosAtuais(comVersoes).some(({ id }) => id === arquivoId),
    };
  }

  async submissao(escopo: EscopoDeVisibilidade, submissaoId: string): Promise<SubmissaoAlcancada | null> {
    if (!idValido(submissaoId)) return null;
    const [submissao] = await this.banco
      .select()
      .from(tabelaDeSubmissoes)
      .where(eq(tabelaDeSubmissoes.id, submissaoId));
    if (!submissao) return null;
    const [visivel] = await this.visiveis(escopo, eq(tabelaDeRevisoes.id, submissao.revisaoId));
    return visivel ? { documento: visivel.documento, submissao } : null;
  }

  async criarOuBloquear(documento: Documento): Promise<Documento> {
    const { projetoId, fase, chavePrancha } = tabelaDeDocumentos;
    await this.banco
      .insert(tabelaDeDocumentos)
      .values(documento)
      .onConflictDoNothing({ target: [projetoId, fase, chavePrancha] });
    const [gravado] = await this.banco
      .select()
      .from(tabelaDeDocumentos)
      .where(
        and(
          eq(projetoId, documento.projetoId),
          eq(fase, documento.fase),
          eq(chavePrancha, documento.chavePrancha),
        ),
      )
      .for("update");
    return gravado;
  }

  async moverDocumento({ id, pastaId }: Documento): Promise<void> {
    await this.banco.update(tabelaDeDocumentos).set({ pastaId }).where(eq(tabelaDeDocumentos.id, id));
  }

  async salvarRevisao({ projetoId }: Documento, revisao: Revisao): Promise<void> {
    const { estado, versaoAtual, versaoDoPadrao, codigo, descricao, titulo, compartilhadaEm } = revisao;
    const { publicadaEm, publicadaPor, ressalvas } = revisao;
    await this.banco
      .insert(tabelaDeRevisoes)
      .values({ ...revisao, projetoId })
      .onConflictDoUpdate({
        target: tabelaDeRevisoes.id,
        set: {
          estado,
          versaoAtual,
          versaoDoPadrao,
          codigo,
          descricao,
          titulo,
          compartilhadaEm,
          publicadaEm,
          publicadaPor,
          ressalvas,
        },
      });
  }

  async salvarSubmissao(submissao: Submissao): Promise<void> {
    const { situacao, decididaPor, decididaEm, motivo } = submissao;
    await this.banco
      .insert(tabelaDeSubmissoes)
      .values(submissao)
      .onConflictDoUpdate({ target: tabelaDeSubmissoes.id, set: { situacao, decididaPor, decididaEm, motivo } });
  }

  async acrescentarArquivo({ projetoId }: Documento, arquivo: Arquivo): Promise<void> {
    await this.banco.insert(tabelaDeArquivos).values({ ...arquivo, projetoId });
  }

  async salvarPasta(pasta: Pasta): Promise<void> {
    const { maeId, nome, excluidaEm } = pasta;
    const nomeComparavel = formaComparavel(nome);
    await this.banco
      .insert(tabelaDePastas)
      .values({ ...pasta, nomeComparavel })
      .onConflictDoUpdate({ target: tabelaDePastas.id, set: { maeId, nome, nomeComparavel, excluidaEm } });
  }

  async bloquearEspaco(): Promise<void> {
    await this.banco.execute(sql`select pg_advisory_xact_lock(${TRAVA_DO_ESPACO})`);
  }

  async envioDoAutor(autorId: string, envioId: string): Promise<Envio | null> {
    if (!idValido(envioId)) return null;
    const [envio] = await this.banco
      .select()
      .from(tabelaDeEnvios)
      .where(and(eq(tabelaDeEnvios.id, envioId), eq(tabelaDeEnvios.autorId, autorId)));
    return envio ?? null;
  }

  async bloquearEnvio({ id }: Pick<Envio, "id">): Promise<Envio> {
    const [envio] = await this.banco.select().from(tabelaDeEnvios).where(eq(tabelaDeEnvios.id, id)).for("update");
    return envio;
  }

  async salvarEnvio(envio: Envio): Promise<void> {
    const { situacao, motivoDaRecusa, arquivoId, validoAte } = envio;
    await this.banco
      .insert(tabelaDeEnvios)
      .values(envio)
      .onConflictDoUpdate({ target: tabelaDeEnvios.id, set: { situacao, motivoDaRecusa, arquivoId, validoAte } });
  }

  private readonly doDocumento = async (escopo: EscopoDeVisibilidade, documentoId: string) =>
    idValido(documentoId) ? this.visiveis(escopo, eq(tabelaDeDocumentos.id, documentoId)) : [];

  /** Cada revisão que a pessoa vê, da mais nova à mais antiga em cada documento. */
  private readonly visiveis = (escopo: EscopoDeVisibilidade, condicao: SQL) =>
    this.banco
      .select({ documento: tabelaDeDocumentos, revisao: COLUNAS_DA_REVISAO, textoDoPedido: TEXTO_DO_PEDIDO })
      .from(tabelaDeDocumentos)
      .innerJoin(tabelaDeRevisoes, eq(tabelaDeRevisoes.documentoId, tabelaDeDocumentos.id))
      .where(and(escopoEmSql(escopo), condicao))
      .orderBy(desc(tabelaDeRevisoes.numero));
}
