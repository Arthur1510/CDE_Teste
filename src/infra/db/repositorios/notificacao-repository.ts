import { and, asc, countDistinct, desc, eq, gt, gte, inArray, isNull, lt, lte, notExists, sql, type SQL } from "drizzle-orm";
import { alias, type PgSelect } from "drizzle-orm/pg-core";
import type { AvisoAgrupado, EscopoDeAvisos, GrupoDeAvisos } from "@/core/domain/aviso";
import type {
  AvisoGravado,
  AvisosParaResumo,
  AvisosPedidos,
  GrupoGravado,
  INotificacaoRepository,
  PaginaDeAvisos,
  ResumoDoDia,
} from "@/core/ports/notificacao-repository";
import type { Banco } from "../banco";
import { escopoDeAvisosEmSql } from "../escopo-em-sql";
import { idValido } from "../id-valido";
import { disciplina, membro, projeto, usuario } from "../schema/f00-fundacao";
import { documento, liberacaoPasta, revisao } from "../schema/f02-documentos";
import { submissao } from "../schema/f03-fluxo";
import { apontamento } from "../schema/f04-apontamentos";
import { notificacao as tabela, resumoEnviado } from "../schema/f05-notificacoes";

const baixada = alias(revisao, "revisao_baixada");

/** O que `escopoDeAvisosEmSql` confere. */
const comAlvos = <T extends PgSelect>(consulta: T) =>
  consulta
    .leftJoin(documento, eq(documento.id, tabela.documentoId))
    .leftJoin(revisao, eq(revisao.id, tabela.revisaoId))
    .leftJoin(submissao, eq(submissao.id, tabela.submissaoId))
    .leftJoin(apontamento, eq(apontamento.id, tabela.apontamentoId));

const NAO_LIDO = isNull(tabela.lidaEm);

const aResumir = (desde: Date): SQL => and(NAO_LIDO, isNull(tabela.resumidaEm), gte(tabela.ocorridoEm, desde))!;

export class NotificacaoRepository implements INotificacaoRepository {
  constructor(private readonly banco: Banco) {}

  async gruposRecentes(
    membroIds: readonly string[],
    { de, ate }: { readonly de: Date; readonly ate: Date },
  ): Promise<GrupoDeAvisos[]> {
    if (membroIds.length === 0) return [];
    const dasPessoas = inArray(tabela.membroId, [...membroIds]);
    const recentes = this.banco
      .select({ grupo: tabela.grupo })
      .from(tabela)
      .where(and(dasPessoas, NAO_LIDO, gt(tabela.ocorridoEm, de), lt(tabela.ocorridoEm, ate)));
    // O grupo inteiro, para saber quando começou. O autor e o apontamento só variam nos tipos que não os têm na chave.
    return this.banco
      .select({
        grupo: tabela.grupo,
        membroId: tabela.membroId,
        tipo: tabela.tipo,
        disciplinaId: tabela.disciplinaId,
        atorUsuarioId: sql<string>`(array_agg(${tabela.atorUsuarioId}))[1]`,
        apontamentoId: sql<string | null>`(array_agg(${tabela.apontamentoId}))[1]`,
        iniciadoEm: sql`min(${tabela.ocorridoEm})`.mapWith(tabela.ocorridoEm),
        lido: sql<boolean>`bool_or(${tabela.lidaEm} is not null)`,
      })
      .from(tabela)
      .where(and(dasPessoas, inArray(tabela.grupo, recentes)))
      .groupBy(tabela.grupo, tabela.membroId, tabela.tipo, tabela.disciplinaId);
  }

  async criar(avisos: readonly AvisoAgrupado[]): Promise<void> {
    if (avisos.length > 0) await this.banco.insert(tabela).values([...avisos]);
  }

  async temNaoLidos(membroId: string): Promise<boolean> {
    const achados = await this.banco
      .select({ id: tabela.id })
      .from(tabela)
      .where(and(eq(tabela.membroId, membroId), NAO_LIDO))
      .limit(1);
    return achados.length > 0;
  }

  async contarNaoLidos(escopo: EscopoDeAvisos): Promise<number> {
    return this.contar(and(escopoDeAvisosEmSql(escopo), NAO_LIDO)!);
  }

  async listar(escopo: EscopoDeAvisos, { filtro, pagina, porPagina }: AvisosPedidos): Promise<PaginaDeAvisos> {
    const visivel = escopoDeAvisosEmSql(escopo);
    const soNaoLidos = filtro === "NAO_LIDOS";
    const total = await this.contar(soNaoLidos ? and(visivel, NAO_LIDO)! : visivel);
    const [ultimo] = await comAlvos(this.banco.select({ id: tabela.id }).from(tabela).$dynamic())
      .where(visivel)
      .orderBy(desc(tabela.ordem))
      .limit(1);

    // Um grupo lido em parte conta como não lido e aparece com todos os itens que a pessoa vê.
    const daPagina = await comAlvos(this.banco.select({ grupo: tabela.grupo }).from(tabela).$dynamic())
      .where(visivel)
      .groupBy(tabela.grupo)
      .having(soNaoLidos ? sql`bool_or(${NAO_LIDO})` : undefined)
      .orderBy(desc(sql`max(${tabela.ocorridoEm})`), desc(sql`max(${tabela.ordem})`))
      .limit(porPagina)
      .offset((pagina - 1) * porPagina);
    const grupos = await this.montarGrupos(
      visivel,
      daPagina.map(({ grupo }) => grupo),
    );
    return { total, grupos, ultimoId: ultimo?.id ?? null };
  }

  async marcarGrupoLido(
    escopo: EscopoDeAvisos,
    { grupo, ultimoId }: { readonly grupo: string; readonly ultimoId: string },
    agora: Date,
  ): Promise<boolean> {
    if (!idValido(grupo)) return false;
    const mostrados = await this.visiveisAte(escopo, ultimoId);
    if (!mostrados) return false;
    const doGrupo = and(mostrados, eq(tabela.grupo, grupo))!;
    if ((await this.contar(doGrupo)) === 0) return false;
    await this.marcarLidos(doGrupo, agora);
    return true;
  }

  async marcarTodosLidos(escopo: EscopoDeAvisos, ultimoId: string, agora: Date): Promise<boolean> {
    const mostrados = await this.visiveisAte(escopo, ultimoId);
    if (!mostrados) return false;
    await this.marcarLidos(mostrados, agora);
    return true;
  }

  async pessoasAResumir({ dia, desde }: { readonly dia: string; readonly desde: Date }): Promise<string[]> {
    const doDia = this.banco
      .select({ dia: resumoEnviado.dia })
      .from(resumoEnviado)
      .where(and(eq(resumoEnviado.usuarioId, usuario.id), eq(resumoEnviado.dia, dia)));
    const ultimoResumo = sql`(
      select max(${resumoEnviado.reservadoEm}) from ${resumoEnviado} where ${resumoEnviado.usuarioId} = ${usuario.id}
    )`;
    const pessoas = await this.banco
      .select({ id: usuario.id })
      .from(tabela)
      .innerJoin(membro, and(eq(membro.id, tabela.membroId), isNull(membro.encerradoEm)))
      .innerJoin(usuario, and(eq(usuario.id, membro.usuarioId), usuario.resumoPorEmail))
      .where(and(aResumir(desde), notExists(doDia)))
      .groupBy(usuario.id)
      // `greatest` ignora o nulo de quem nunca teve um resumo.
      .orderBy(asc(sql`greatest(${ultimoResumo}, min(${tabela.ocorridoEm}))`), asc(usuario.id));
    return pessoas.map(({ id }) => id);
  }

  async projetosAResumir(usuarioId: string, desde: Date): Promise<string[]> {
    const projetos = await this.banco
      .select({ id: projeto.id })
      .from(tabela)
      .innerJoin(membro, and(eq(membro.id, tabela.membroId), isNull(membro.encerradoEm)))
      .innerJoin(projeto, eq(projeto.id, membro.projetoId))
      .where(and(eq(membro.usuarioId, usuarioId), aResumir(desde)))
      .groupBy(projeto.id)
      .orderBy(asc(projeto.codigo));
    return projetos.map(({ id }) => id);
  }

  async listarParaResumo(
    escopo: EscopoDeAvisos,
    { desde, maximoDeGrupos }: { readonly desde: Date; readonly maximoDeGrupos: number },
  ): Promise<AvisosParaResumo> {
    const queEntram = and(escopoDeAvisosEmSql(escopo), aResumir(desde))!;
    const linhas = await comAlvos(this.banco.select({ id: tabela.id, grupo: tabela.grupo }).from(tabela).$dynamic())
      .where(queEntram)
      .orderBy(desc(tabela.ocorridoEm), desc(tabela.ordem));
    const grupos = [...new Set(linhas.map(({ grupo }) => grupo))];
    return {
      total: grupos.length,
      grupos: await this.montarGrupos(queEntram, grupos.slice(0, maximoDeGrupos)),
      ids: linhas.map(({ id }) => id),
    };
  }

  async reservarResumo({ usuarioId, dia }: ResumoDoDia, agora: Date): Promise<boolean> {
    const reservas = await this.banco
      .insert(resumoEnviado)
      .values({ usuarioId, dia, situacao: "ENVIANDO", reservadoEm: agora })
      .onConflictDoNothing()
      .returning({ dia: resumoEnviado.dia });
    return reservas.length > 0;
  }

  async concluirResumo({ usuarioId, dia }: ResumoDoDia, situacao: "ENVIADO" | "FALHOU", agora: Date): Promise<void> {
    await this.banco
      .update(resumoEnviado)
      .set({ situacao, concluidoEm: agora })
      .where(and(eq(resumoEnviado.usuarioId, usuarioId), eq(resumoEnviado.dia, dia)));
  }

  async marcarResumidos(ids: readonly string[], agora: Date): Promise<void> {
    await this.banco
      .update(tabela)
      .set({ resumidaEm: agora })
      .where(inArray(tabela.id, [...ids]));
  }

  /**
   * O que a pessoa vê, gravado até ele, inclusive. Nulo se não é dela. O próprio `ultimoId` pode já não ser visível: um
   * pedido que outro coordenador decidiu com a página aberta continua a dizer até onde ela ia.
   */
  private async visiveisAte(escopo: EscopoDeAvisos, ultimoId: string): Promise<SQL | null> {
    if (!idValido(ultimoId)) return null;
    const [ultimo] = await this.banco
      .select({ ordem: tabela.ordem })
      .from(tabela)
      .where(and(eq(tabela.id, ultimoId), eq(tabela.membroId, escopo.membroId)));
    return ultimo ? and(escopoDeAvisosEmSql(escopo), lte(tabela.ordem, ultimo.ordem))! : null;
  }

  private async marcarLidos(condicao: SQL, agora: Date): Promise<void> {
    const alvos = comAlvos(this.banco.select({ id: tabela.id }).from(tabela).$dynamic()).where(condicao);
    await this.banco
      .update(tabela)
      .set({ lidaEm: agora })
      .where(and(NAO_LIDO, inArray(tabela.id, alvos)));
  }

  private async contar(condicao: SQL): Promise<number> {
    const [{ total }] = await comAlvos(
      this.banco.select({ total: countDistinct(tabela.grupo) }).from(tabela).$dynamic(),
    ).where(condicao);
    return total;
  }

  private async montarGrupos(visivel: SQL, grupos: readonly string[]): Promise<GrupoGravado[]> {
    if (grupos.length === 0) return [];
    const linhas = await comAlvos(
      this.banco
        .select({
          grupo: tabela.grupo,
          tipo: tabela.tipo,
          disciplina: { id: disciplina.id, nome: disciplina.nome },
          id: tabela.id,
          ocorridoEm: tabela.ocorridoEm,
          lidaEm: tabela.lidaEm,
          quem: usuario.nome,
          revisao: {
            id: revisao.id,
            documentoId: revisao.documentoId,
            codigo: revisao.codigo,
            numero: revisao.numero,
            titulo: revisao.titulo,
            ressalvas: revisao.ressalvas,
          },
          numeroDaBaixada: baixada.numero,
          submissaoId: submissao.id,
          motivo: submissao.motivo,
          apontamento: { id: apontamento.id, titulo: apontamento.titulo },
          liberacao: {
            disciplinaId: liberacaoPasta.disciplinaId,
            fase: liberacaoPasta.fase,
            pastaId: liberacaoPasta.pastaId,
          },
        })
        .from(tabela)
        .innerJoin(disciplina, eq(disciplina.id, tabela.disciplinaId))
        .innerJoin(usuario, eq(usuario.id, tabela.atorUsuarioId))
        .leftJoin(baixada, eq(baixada.id, tabela.revisaoBaixadaId))
        .leftJoin(liberacaoPasta, eq(liberacaoPasta.id, tabela.liberacaoId))
        .$dynamic(),
    )
      .where(and(visivel, inArray(tabela.grupo, [...grupos])))
      .orderBy(desc(tabela.ocorridoEm), desc(tabela.ordem));

    const porGrupo = Map.groupBy(linhas, ({ grupo }) => grupo);
    return grupos.flatMap((grupo) => {
      const doGrupo = porGrupo.get(grupo) ?? [];
      if (doGrupo.length === 0) return [];
      const [{ tipo, disciplina: daDisciplina }] = doGrupo;
      const avisos = doGrupo.map(
        ({ id, ocorridoEm, lidaEm, quem, numeroDaBaixada, submissaoId, motivo, ...alvos }): AvisoGravado => ({
          id,
          ocorridoEm,
          lido: lidaEm !== null,
          quem,
          revisao: alvos.revisao,
          numeroDaBaixada,
          submissao: submissaoId === null ? null : { motivo },
          apontamento: alvos.apontamento,
          liberacao: alvos.liberacao,
        }),
      );
      return [{ grupo, tipo, disciplina: daDisciplina, avisos }];
    });
  }
}
