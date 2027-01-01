import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import type {
  ApontamentoDeProjeto,
  ComentarioDeApontamento,
  EnvioDeImagem,
  ImagemDeApontamento,
  PosicaoNaPrancha,
} from "@/core/domain/apontamento";
import { diaDoBrasil } from "@/core/domain/dia";
import { falhaDoTexto, limparNome } from "@/core/domain/nome";
import type { DestinoDeApontamentoNoPedido } from "@/core/domain/submissao";
import type { EscopoDeApontamentos } from "@/core/domain/visibilidade";
import type { ChaveDefinitiva } from "@/core/ports/storage-gateway";
import type {
  ApontamentoDetalhado,
  ApontamentoDoDocumento,
  FiltrosDeApontamentos,
  IApontamentoRepository,
  LeiturasSemEscopoDeApontamentos,
  OrdemDeApontamentos,
  PaginaDeApontamentos,
  PaginaPedidaDeApontamentos,
  RelacaoComDocumento,
} from "@/core/ports/apontamento-repository";
import type { Banco } from "../banco";
import { escopoDeApontamentosEmSql } from "../escopo-em-sql";
import { idValido } from "../id-valido";
import {
  apontamento as tabelaDeApontamentos,
  apontamentoComentario as tabelaDeComentarios,
  apontamentoEquipeVisivel as tabelaDeEquipesVisiveis,
  apontamentoFaseSeguinte as tabelaDeFasesSeguintes,
  apontamentoImagem as tabelaDeImagens,
  envioImagemApontamento as tabelaDeEnviosDeImagem,
  submissaoDestinoApontamento as tabelaDeDestinos,
} from "../schema/f04-apontamentos";

type LinhaDeApontamento = typeof tabelaDeApontamentos.$inferSelect;
type LinhaDeDestino = typeof tabelaDeDestinos.$inferSelect;

const NADA = sql`false`;

const ORDENACAO: Readonly<Record<OrdemDeApontamentos, SQL>> = {
  PRAZO: sql`${tabelaDeApontamentos.prazo}`,
  PRIORIDADE: sql`case ${tabelaDeApontamentos.prioridade} when 'ALTA' then 1 when 'MEDIA' then 2 else 3 end`,
  CRIADO_EM: sql`${tabelaDeApontamentos.criadoEm}`,
  STATUS: sql`case ${tabelaDeApontamentos.status} when 'ABERTO' then 1 when 'EM_ANDAMENTO' then 2 when 'RESOLVIDO' then 3 else 4 end`,
  TITULO: sql`${tabelaDeApontamentos.titulo} collate "und-x-icu"`,
};

function montarPosicao(linha: LinhaDeApontamento): PosicaoNaPrancha | null {
  if (
    linha.posicaoTipo === null ||
    linha.posicaoArquivoId === null ||
    linha.posicaoPagina === null ||
    linha.posicaoX === null ||
    linha.posicaoY === null
  ) {
    return null;
  }
  return {
    tipo: linha.posicaoTipo,
    arquivoId: linha.posicaoArquivoId,
    pagina: linha.posicaoPagina,
    x: linha.posicaoX,
    y: linha.posicaoY,
  };
}

function mapearApontamentoDeProjeto(
  linha: LinhaDeApontamento,
  equipesVisiveisIds: readonly string[],
): ApontamentoDeProjeto {
  return {
    id: linha.id,
    projetoId: linha.projetoId,
    tipo: "PROJETO",
    disciplinaId: linha.disciplinaId,
    documentoId: linha.documentoId,
    revisaoId: linha.revisaoId,
    visibilidade: linha.visibilidade!,
    equipesVisiveisIds,
    titulo: linha.titulo,
    descricao: linha.descricao,
    pavimento: linha.pavimento,
    local: linha.local,
    prioridade: linha.prioridade,
    status: linha.status,
    responsavelId: linha.responsavelId,
    prazo: linha.prazo,
    posicao: montarPosicao(linha),
    documentoRelacionadoId: linha.documentoRelacionadoId,
    resolvidoNaRevisaoId: linha.resolvidoNaRevisaoId,
    autorId: linha.autorId,
    criadoEm: linha.criadoEm,
    atualizadoEm: linha.atualizadoEm,
  };
}

function mapearDestino(linha: LinhaDeDestino): DestinoDeApontamentoNoPedido {
  if (linha.destino === "RESOLVER") {
    return { apontamentoId: linha.apontamentoId, destino: "RESOLVER" };
  }
  return {
    apontamentoId: linha.apontamentoId,
    destino: "LIBERAR_VISIBILIDADE",
    novaVisibilidade: linha.novaVisibilidade!,
    novasEquipesIds: linha.novasEquipesIds,
    novoResponsavelId: linha.novoResponsavelId,
  };
}

async function lerEquipesVisiveis(
  banco: Banco,
  apontamentoIds: readonly string[],
): Promise<ReadonlyMap<string, readonly string[]>> {
  if (apontamentoIds.length === 0) return new Map();
  const linhas = await banco
    .select({
      apontamentoId: tabelaDeEquipesVisiveis.apontamentoId,
      equipeId: tabelaDeEquipesVisiveis.equipeId,
    })
    .from(tabelaDeEquipesVisiveis)
    .where(inArray(tabelaDeEquipesVisiveis.apontamentoId, [...apontamentoIds]))
    .orderBy(asc(tabelaDeEquipesVisiveis.equipeId));
  return new Map(
    [...Map.groupBy(linhas, ({ apontamentoId }) => apontamentoId)].map(([id, grupo]) => [
      id,
      grupo.map(({ equipeId }) => equipeId),
    ]),
  );
}

async function hidratarApontamentos(
  banco: Banco,
  linhas: readonly LinhaDeApontamento[],
): Promise<ApontamentoDeProjeto[]> {
  if (linhas.length === 0) return [];
  const equipes = await lerEquipesVisiveis(
    banco,
    linhas.map(({ id }) => id),
  );
  return linhas.map((linha) => mapearApontamentoDeProjeto(linha, equipes.get(linha.id) ?? []));
}

async function contarComentariosEImagens(
  banco: Banco,
  apontamentoIds: readonly string[],
): Promise<{
  readonly comentarios: ReadonlyMap<string, number>;
  readonly imagens: ReadonlyMap<string, number>;
  readonly primeiraImagem: ReadonlyMap<string, ChaveDefinitiva>;
}> {
  if (apontamentoIds.length === 0) return { comentarios: new Map(), imagens: new Map(), primeiraImagem: new Map() };
  const ids = [...apontamentoIds];
  const [linhasComentarios, linhasImagens] = await Promise.all([
    banco
      .select({ apontamentoId: tabelaDeComentarios.apontamentoId, total: count() })
      .from(tabelaDeComentarios)
      .where(inArray(tabelaDeComentarios.apontamentoId, ids))
      .groupBy(tabelaDeComentarios.apontamentoId),
    banco
      .select({
        apontamentoId: tabelaDeImagens.apontamentoId,
        chaveStorage: tabelaDeImagens.chaveStorage,
      })
      .from(tabelaDeImagens)
      .where(inArray(tabelaDeImagens.apontamentoId, ids))
      .orderBy(asc(tabelaDeImagens.criadoEm), asc(tabelaDeImagens.id)),
  ]);
  const imagens = new Map<string, number>();
  const primeiraImagem = new Map<string, ChaveDefinitiva>();
  for (const { apontamentoId, chaveStorage } of linhasImagens) {
    imagens.set(apontamentoId, (imagens.get(apontamentoId) ?? 0) + 1);
    if (!primeiraImagem.has(apontamentoId)) {
      primeiraImagem.set(apontamentoId, chaveStorage as ChaveDefinitiva);
    }
  }
  return {
    comentarios: new Map(linhasComentarios.map(({ apontamentoId, total }) => [apontamentoId, total])),
    imagens,
    primeiraImagem,
  };
}

function condicaoDeStatus(filtros: FiltrosDeApontamentos): SQL | undefined {
  switch (filtros.status) {
    case undefined:
    case "TODOS":
      return undefined;
    case "EM_ABERTO":
      return ne(tabelaDeApontamentos.status, "ENCERRADO");
    case "VENCIDOS": {
      const hoje = filtros.hoje ?? diaDoBrasil(new Date());
      return and(
        inArray(tabelaDeApontamentos.status, ["ABERTO", "EM_ANDAMENTO"]),
        lt(tabelaDeApontamentos.prazo, hoje),
      );
    }
    default:
      return eq(tabelaDeApontamentos.status, filtros.status);
  }
}

function condicaoDeVinculo(filtros: FiltrosDeApontamentos): SQL | undefined {
  switch (filtros.vinculo) {
    case "COM_PRANCHA":
      return isNotNull(tabelaDeApontamentos.documentoId);
    case "AVULSO":
      return isNull(tabelaDeApontamentos.documentoId);
    default:
      return undefined;
  }
}

function condicaoDeBusca(busca = ""): SQL | undefined {
  const texto = limparNome(busca);
  if (texto === "") return undefined;
  if (falhaDoTexto(texto) === "PROIBIDO") return NADA;
  const padrao = `%${texto.replace(/[\\%_]/g, "\\$&")}%`;
  return or(
    ilike(tabelaDeApontamentos.titulo, padrao),
    ilike(tabelaDeApontamentos.descricao, padrao),
    ilike(tabelaDeApontamentos.pavimento, padrao),
    ilike(tabelaDeApontamentos.local, padrao),
  );
}

function condicaoDeDocumento(documentoId: string): SQL {
  if (!idValido(documentoId)) return NADA;
  return or(
    eq(tabelaDeApontamentos.documentoId, documentoId),
    eq(tabelaDeApontamentos.documentoRelacionadoId, documentoId),
    sql`exists (
      select 1 from ${tabelaDeFasesSeguintes}
      where ${tabelaDeFasesSeguintes.apontamentoId} = ${tabelaDeApontamentos.id}
        and ${tabelaDeFasesSeguintes.documentoId} = ${documentoId}
    )`,
  )!;
}

function condicaoDeFiltros(filtros: FiltrosDeApontamentos): SQL | undefined {
  return and(
    condicaoDeStatus(filtros),
    filtros.disciplinaId === undefined
      ? undefined
      : idValido(filtros.disciplinaId)
        ? eq(tabelaDeApontamentos.disciplinaId, filtros.disciplinaId)
        : NADA,
    filtros.prioridade ? eq(tabelaDeApontamentos.prioridade, filtros.prioridade) : undefined,
    filtros.responsavelId === undefined
      ? undefined
      : idValido(filtros.responsavelId)
        ? eq(tabelaDeApontamentos.responsavelId, filtros.responsavelId)
        : NADA,
    filtros.visibilidade ? eq(tabelaDeApontamentos.visibilidade, filtros.visibilidade) : undefined,
    condicaoDeVinculo(filtros),
    filtros.documentoId !== undefined ? condicaoDeDocumento(filtros.documentoId) : undefined,
    condicaoDeBusca(filtros.busca),
  );
}

const pendenteParaUsuario = (usuarioId: string): SQL =>
  or(
    and(
      inArray(tabelaDeApontamentos.status, ["ABERTO", "EM_ANDAMENTO"]),
      eq(tabelaDeApontamentos.responsavelId, usuarioId),
    ),
    and(eq(tabelaDeApontamentos.status, "RESOLVIDO"), eq(tabelaDeApontamentos.autorId, usuarioId)),
  )!;

const origemOuFaseSeguinte = (documentoId: string): SQL =>
  or(
    eq(tabelaDeApontamentos.documentoId, documentoId),
    sql`exists (
      select 1 from ${tabelaDeFasesSeguintes}
      where ${tabelaDeFasesSeguintes.apontamentoId} = ${tabelaDeApontamentos.id}
        and ${tabelaDeFasesSeguintes.documentoId} = ${documentoId}
    )`,
  )!;

async function somarEspacoDeImagens(banco: Banco, agora: Date): Promise<number> {
  const gravadas = banco.select({ tamanho: tabelaDeImagens.tamanho }).from(tabelaDeImagens);
  const reservadas = banco
    .select({ tamanho: tabelaDeEnviosDeImagem.tamanho })
    .from(tabelaDeEnviosDeImagem)
    .where(and(eq(tabelaDeEnviosDeImagem.situacao, "AGUARDANDO"), gt(tabelaDeEnviosDeImagem.validoAte, agora)));
  const ocupadas = unionAll(gravadas, reservadas).as("imagens_ocupadas");
  const [{ total }] = await banco
    .select({ total: sql`coalesce(sum(${ocupadas.tamanho}), 0)`.mapWith(Number) })
    .from(ocupadas);
  return total;
}

class LeiturasSemEscopoDeApontamentosNoBanco implements LeiturasSemEscopoDeApontamentos {
  constructor(private readonly banco: Banco) {}

  async emAbertoDoDocumento(documentoId: string): Promise<ApontamentoDeProjeto[]> {
    if (!idValido(documentoId)) return [];
    const linhas = await this.banco
      .select()
      .from(tabelaDeApontamentos)
      .where(
        and(
          eq(tabelaDeApontamentos.tipo, "PROJETO"),
          ne(tabelaDeApontamentos.status, "ENCERRADO"),
          origemOuFaseSeguinte(documentoId),
        ),
      )
      .orderBy(asc(tabelaDeApontamentos.prazo), asc(tabelaDeApontamentos.criadoEm), asc(tabelaDeApontamentos.id));
    return hidratarApontamentos(this.banco, linhas);
  }

  async emAbertoDosDocumentos(
    documentoIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly ApontamentoDeProjeto[]>> {
    const validos = [...new Set(documentoIds.filter(idValido))];
    if (validos.length === 0) return new Map();

    const [linhasOrigem, linksFaseSeguinte] = await Promise.all([
      this.banco
        .select()
        .from(tabelaDeApontamentos)
        .where(
          and(
            eq(tabelaDeApontamentos.tipo, "PROJETO"),
            ne(tabelaDeApontamentos.status, "ENCERRADO"),
            inArray(tabelaDeApontamentos.documentoId, validos),
          ),
        ),
      this.banco
        .select({
          documentoId: tabelaDeFasesSeguintes.documentoId,
          apontamento: tabelaDeApontamentos,
        })
        .from(tabelaDeFasesSeguintes)
        .innerJoin(tabelaDeApontamentos, eq(tabelaDeApontamentos.id, tabelaDeFasesSeguintes.apontamentoId))
        .where(
          and(
            inArray(tabelaDeFasesSeguintes.documentoId, validos),
            eq(tabelaDeApontamentos.tipo, "PROJETO"),
            ne(tabelaDeApontamentos.status, "ENCERRADO"),
          ),
        ),
    ]);

    const todosPorId = new Map<string, LinhaDeApontamento>();
    for (const linha of linhasOrigem) todosPorId.set(linha.id, linha);
    for (const { apontamento } of linksFaseSeguinte) todosPorId.set(apontamento.id, apontamento);

    const hidratados = await hidratarApontamentos(this.banco, [...todosPorId.values()]);
    const porId = new Map(hidratados.map((item) => [item.id, item]));

    const porDocumento = new Map<string, ApontamentoDeProjeto[]>();
    const adicionar = (documentoId: string, item: ApontamentoDeProjeto) => {
      const lista = porDocumento.get(documentoId) ?? [];
      if (!lista.some(({ id }) => id === item.id)) {
        lista.push(item);
        porDocumento.set(documentoId, lista);
      }
    };

    for (const linha of linhasOrigem) {
      if (linha.documentoId) adicionar(linha.documentoId, porId.get(linha.id)!);
    }
    for (const { documentoId, apontamento } of linksFaseSeguinte) {
      adicionar(documentoId, porId.get(apontamento.id)!);
    }

    for (const lista of porDocumento.values()) {
      lista.sort((a, b) => a.prazo.localeCompare(b.prazo) || a.id.localeCompare(b.id));
    }
    return porDocumento;
  }

  async porIds(projetoId: string, ids: readonly string[]): Promise<ApontamentoDeProjeto[]> {
    const validos = [...new Set(ids.filter(idValido))];
    if (validos.length === 0) return [];
    const linhas = await this.banco
      .select()
      .from(tabelaDeApontamentos)
      .where(
        and(
          eq(tabelaDeApontamentos.projetoId, projetoId),
          eq(tabelaDeApontamentos.tipo, "PROJETO"),
          inArray(tabelaDeApontamentos.id, validos),
        ),
      );
    return hidratarApontamentos(this.banco, linhas);
  }

  espacoDeImagensEmUso(agora: Date): Promise<number> {
    return somarEspacoDeImagens(this.banco, agora);
  }
}

export class ApontamentoRepository implements IApontamentoRepository {
  readonly semEscopo: LeiturasSemEscopoDeApontamentos;

  constructor(private readonly banco: Banco) {
    this.semEscopo = new LeiturasSemEscopoDeApontamentosNoBanco(banco);
  }

  async listar(
    escopo: EscopoDeApontamentos,
    filtros: FiltrosDeApontamentos,
    { ordem, sentido, pagina, porPagina }: PaginaPedidaDeApontamentos,
  ): Promise<PaginaDeApontamentos> {
    const condicao = and(escopoDeApontamentosEmSql(escopo), condicaoDeFiltros(filtros));
    const [{ total }] = await this.banco.select({ total: count() }).from(tabelaDeApontamentos).where(condicao);
    if (total === 0) return { total: 0, itens: [] };

    const linhas = await this.banco
      .select()
      .from(tabelaDeApontamentos)
      .where(condicao)
      .orderBy(
        sentido === "CRESCENTE" ? asc(ORDENACAO[ordem]) : desc(ORDENACAO[ordem]),
        asc(tabelaDeApontamentos.prazo),
        desc(tabelaDeApontamentos.criadoEm),
        asc(tabelaDeApontamentos.id),
      )
      .limit(porPagina)
      .offset((pagina - 1) * porPagina);

    if (linhas.length === 0) return { total, itens: [] };
    const [apontamentos, contagens] = await Promise.all([
      hidratarApontamentos(this.banco, linhas),
      contarComentariosEImagens(
        this.banco,
        linhas.map(({ id }) => id),
      ),
    ]);

    return {
      total,
      itens: apontamentos.map((item) => ({
        apontamento: item,
        totalComentarios: contagens.comentarios.get(item.id) ?? 0,
        totalImagens: contagens.imagens.get(item.id) ?? 0,
        primeiraImagemChave: contagens.primeiraImagem.get(item.id) ?? null,
      })),
    };
  }

  async abrir(escopo: EscopoDeApontamentos, apontamentoId: string): Promise<ApontamentoDetalhado | null> {
    if (!idValido(apontamentoId)) return null;
    const [linha] = await this.banco
      .select()
      .from(tabelaDeApontamentos)
      .where(and(escopoDeApontamentosEmSql(escopo), eq(tabelaDeApontamentos.id, apontamentoId)));
    if (!linha) return null;

    const [[apontamento], comentarios, imagens, fasesSeguintes] = await Promise.all([
      hidratarApontamentos(this.banco, [linha]),
      this.banco
        .select()
        .from(tabelaDeComentarios)
        .where(eq(tabelaDeComentarios.apontamentoId, apontamentoId))
        .orderBy(asc(tabelaDeComentarios.criadoEm), asc(tabelaDeComentarios.id)),
      this.banco
        .select()
        .from(tabelaDeImagens)
        .where(eq(tabelaDeImagens.apontamentoId, apontamentoId))
        .orderBy(asc(tabelaDeImagens.criadoEm), asc(tabelaDeImagens.id)),
      this.banco
        .select({ documentoId: tabelaDeFasesSeguintes.documentoId })
        .from(tabelaDeFasesSeguintes)
        .where(eq(tabelaDeFasesSeguintes.apontamentoId, apontamentoId))
        .orderBy(asc(tabelaDeFasesSeguintes.criadoEm), asc(tabelaDeFasesSeguintes.documentoId)),
    ]);

    return {
      apontamento,
      comentarios,
      imagens,
      propagadoParaDocumentosIds: fasesSeguintes.map(({ documentoId }) => documentoId),
    };
  }

  async doDocumento(escopo: EscopoDeApontamentos, documentoId: string): Promise<ApontamentoDoDocumento[]> {
    if (!idValido(documentoId)) return [];
    const linhas = await this.banco
      .select()
      .from(tabelaDeApontamentos)
      .where(and(escopoDeApontamentosEmSql(escopo), condicaoDeDocumento(documentoId)))
      .orderBy(
        asc(sql`${tabelaDeApontamentos.status} = 'ENCERRADO'`),
        asc(tabelaDeApontamentos.prazo),
        desc(tabelaDeApontamentos.criadoEm),
        asc(tabelaDeApontamentos.id),
      );
    if (linhas.length === 0) return [];

    const ids = linhas.map(({ id }) => id);
    const [apontamentos, contagens, propagados] = await Promise.all([
      hidratarApontamentos(this.banco, linhas),
      contarComentariosEImagens(this.banco, ids),
      this.banco
        .select({ apontamentoId: tabelaDeFasesSeguintes.apontamentoId })
        .from(tabelaDeFasesSeguintes)
        .where(
          and(
            eq(tabelaDeFasesSeguintes.documentoId, documentoId),
            inArray(tabelaDeFasesSeguintes.apontamentoId, ids),
          ),
        ),
    ]);
    const propagadosSet = new Set(propagados.map(({ apontamentoId }) => apontamentoId));

    return apontamentos.map((item) => {
      const relacao: RelacaoComDocumento =
        item.documentoId === documentoId ? "ORIGEM" : propagadosSet.has(item.id) ? "FASE_SEGUINTE" : "RELACIONADO";
      return {
        apontamento: item,
        relacao,
        totalComentarios: contagens.comentarios.get(item.id) ?? 0,
        totalImagens: contagens.imagens.get(item.id) ?? 0,
      };
    });
  }

  async emAbertoDoDocumento(escopo: EscopoDeApontamentos, documentoId: string): Promise<ApontamentoDeProjeto[]> {
    if (!idValido(documentoId)) return [];
    const linhas = await this.banco
      .select()
      .from(tabelaDeApontamentos)
      .where(
        and(
          escopoDeApontamentosEmSql(escopo),
          ne(tabelaDeApontamentos.status, "ENCERRADO"),
          origemOuFaseSeguinte(documentoId),
        ),
      )
      .orderBy(asc(tabelaDeApontamentos.prazo), asc(tabelaDeApontamentos.criadoEm), asc(tabelaDeApontamentos.id));
    return hidratarApontamentos(this.banco, linhas);
  }

  async salvar(item: ApontamentoDeProjeto): Promise<void> {
    const valores = {
      id: item.id,
      projetoId: item.projetoId,
      tipo: item.tipo,
      disciplinaId: item.disciplinaId,
      documentoId: item.documentoId,
      revisaoId: item.revisaoId,
      visibilidade: item.visibilidade,
      numero: null,
      servicoParado: null,
      titulo: item.titulo,
      descricao: item.descricao,
      pavimento: item.pavimento,
      local: item.local,
      prioridade: item.prioridade,
      status: item.status,
      responsavelId: item.responsavelId,
      prazo: item.prazo,
      posicaoTipo: item.posicao?.tipo ?? null,
      posicaoArquivoId: item.posicao?.arquivoId ?? null,
      posicaoPagina: item.posicao?.pagina ?? null,
      posicaoX: item.posicao?.x ?? null,
      posicaoY: item.posicao?.y ?? null,
      documentoRelacionadoId: item.documentoRelacionadoId,
      resolvidoNaRevisaoId: item.resolvidoNaRevisaoId,
      autorId: item.autorId,
      criadoEm: item.criadoEm,
      atualizadoEm: item.atualizadoEm,
    };

    await this.banco
      .insert(tabelaDeApontamentos)
      .values(valores)
      .onConflictDoUpdate({
        target: tabelaDeApontamentos.id,
        set: {
          documentoId: valores.documentoId,
          revisaoId: valores.revisaoId,
          visibilidade: valores.visibilidade,
          titulo: valores.titulo,
          descricao: valores.descricao,
          pavimento: valores.pavimento,
          local: valores.local,
          prioridade: valores.prioridade,
          status: valores.status,
          responsavelId: valores.responsavelId,
          prazo: valores.prazo,
          posicaoTipo: valores.posicaoTipo,
          posicaoArquivoId: valores.posicaoArquivoId,
          posicaoPagina: valores.posicaoPagina,
          posicaoX: valores.posicaoX,
          posicaoY: valores.posicaoY,
          documentoRelacionadoId: valores.documentoRelacionadoId,
          resolvidoNaRevisaoId: valores.resolvidoNaRevisaoId,
          atualizadoEm: valores.atualizadoEm,
        },
      });

    await this.banco
      .delete(tabelaDeEquipesVisiveis)
      .where(eq(tabelaDeEquipesVisiveis.apontamentoId, item.id));

    if (item.visibilidade === "EQUIPES_SELECIONADAS" && item.equipesVisiveisIds.length > 0) {
      await this.banco.insert(tabelaDeEquipesVisiveis).values(
        item.equipesVisiveisIds.map((equipeId) => ({
          projetoId: item.projetoId,
          apontamentoId: item.id,
          equipeId,
        })),
      );
    }
  }

  async acrescentarComentario(comentario: ComentarioDeApontamento): Promise<void> {
    await this.banco.insert(tabelaDeComentarios).values(comentario);
  }

  async envioImagemDoAutor(autorId: string, envioId: string): Promise<EnvioDeImagem | null> {
    if (!idValido(envioId)) return null;
    const [envio] = await this.banco
      .select()
      .from(tabelaDeEnviosDeImagem)
      .where(and(eq(tabelaDeEnviosDeImagem.id, envioId), eq(tabelaDeEnviosDeImagem.autorId, autorId)));
    return envio ?? null;
  }

  async salvarEnvioImagem(envio: EnvioDeImagem): Promise<void> {
    const { situacao, motivoDaRecusa, imagemId, validoAte } = envio;
    await this.banco
      .insert(tabelaDeEnviosDeImagem)
      .values(envio)
      .onConflictDoUpdate({
        target: tabelaDeEnviosDeImagem.id,
        set: { situacao, motivoDaRecusa, imagemId, validoAte },
      });
  }

  async bloquearEnvioImagem({ id }: Pick<EnvioDeImagem, "id">): Promise<EnvioDeImagem> {
    const [envio] = await this.banco
      .select()
      .from(tabelaDeEnviosDeImagem)
      .where(eq(tabelaDeEnviosDeImagem.id, id))
      .for("update");
    return envio;
  }

  async acrescentarImagem(imagem: ImagemDeApontamento): Promise<void> {
    await this.banco.insert(tabelaDeImagens).values(imagem);
  }

  async removerImagem(projetoId: string, apontamentoId: string, imagemId: string): Promise<ImagemDeApontamento | null> {
    if (!idValido(apontamentoId) || !idValido(imagemId)) return null;
    const [removida] = await this.banco
      .delete(tabelaDeImagens)
      .where(
        and(
          eq(tabelaDeImagens.projetoId, projetoId),
          eq(tabelaDeImagens.apontamentoId, apontamentoId),
          eq(tabelaDeImagens.id, imagemId),
        ),
      )
      .returning();
    return removida ?? null;
  }

  async seguirParaFase(
    projetoId: string,
    apontamentoIds: readonly string[],
    documentoDestinoId: string,
    criadoEm: Date,
  ): Promise<void> {
    if (apontamentoIds.length === 0) return;
    await this.banco
      .insert(tabelaDeFasesSeguintes)
      .values(
        apontamentoIds.map((apontamentoId) => ({
          projetoId,
          apontamentoId,
          documentoId: documentoDestinoId,
          criadoEm,
        })),
      )
      .onConflictDoNothing();
  }

  async pavimentosUsados(escopo: EscopoDeApontamentos): Promise<string[]> {
    const linhas = await this.banco
      .select({ pavimento: tabelaDeApontamentos.pavimento })
      .from(tabelaDeApontamentos)
      .where(escopoDeApontamentosEmSql(escopo))
      .groupBy(tabelaDeApontamentos.pavimento)
      .orderBy(sql`${tabelaDeApontamentos.pavimento} collate "und-x-icu"`);
    return linhas.map(({ pavimento }) => pavimento);
  }

  async contarPendentes(escopo: EscopoDeApontamentos, usuarioId: string): Promise<number> {
    if (escopo.acesso === "NENHUM") return 0;
    const [{ total }] = await this.banco
      .select({ total: count() })
      .from(tabelaDeApontamentos)
      .where(and(escopoDeApontamentosEmSql(escopo), pendenteParaUsuario(usuarioId)));
    return total;
  }

  async contarPendentesPorProjeto(
    escopos: readonly EscopoDeApontamentos[],
    usuarioId: string,
  ): Promise<ReadonlyMap<string, number>> {
    const validos = escopos.filter((escopo) => escopo.acesso !== "NENHUM");
    if (validos.length === 0) return new Map();
    const linhas = await this.banco
      .select({ projetoId: tabelaDeApontamentos.projetoId, total: count() })
      .from(tabelaDeApontamentos)
      .where(and(or(...validos.map(escopoDeApontamentosEmSql)), pendenteParaUsuario(usuarioId)))
      .groupBy(tabelaDeApontamentos.projetoId);
    return new Map(linhas.map(({ projetoId, total }) => [projetoId, total]));
  }

  async salvarDestinosDoPedido(
    projetoId: string,
    submissaoId: string,
    destinos: readonly DestinoDeApontamentoNoPedido[],
  ): Promise<void> {
    if (destinos.length === 0) return;
    await this.banco.insert(tabelaDeDestinos).values(
      destinos.map((item) =>
        item.destino === "RESOLVER"
          ? {
              projetoId,
              submissaoId,
              apontamentoId: item.apontamentoId,
              destino: "RESOLVER" as const,
              novaVisibilidade: null,
              novasEquipesIds: [],
              novoResponsavelId: null,
            }
          : {
              projetoId,
              submissaoId,
              apontamentoId: item.apontamentoId,
              destino: "LIBERAR_VISIBILIDADE" as const,
              novaVisibilidade: item.novaVisibilidade,
              novasEquipesIds: [...item.novasEquipesIds],
              novoResponsavelId: item.novoResponsavelId,
            },
      ),
    );
  }

  async destinosDoPedido(submissaoId: string): Promise<DestinoDeApontamentoNoPedido[]> {
    if (!idValido(submissaoId)) return [];
    const linhas = await this.banco
      .select()
      .from(tabelaDeDestinos)
      .where(eq(tabelaDeDestinos.submissaoId, submissaoId))
      .orderBy(asc(tabelaDeDestinos.apontamentoId));
    return linhas.map(mapearDestino);
  }

  async destinosDosPedidos(
    submissaoIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly DestinoDeApontamentoNoPedido[]>> {
    const validos = [...new Set(submissaoIds.filter(idValido))];
    if (validos.length === 0) return new Map();
    const linhas = await this.banco
      .select()
      .from(tabelaDeDestinos)
      .where(inArray(tabelaDeDestinos.submissaoId, validos))
      .orderBy(asc(tabelaDeDestinos.apontamentoId));
    return new Map(
      [...Map.groupBy(linhas, ({ submissaoId }) => submissaoId)].map(([id, grupo]) => [id, grupo.map(mapearDestino)]),
    );
  }

  espacoDeImagensEmUso(agora: Date): Promise<number> {
    return somarEspacoDeImagens(this.banco, agora);
  }
}
