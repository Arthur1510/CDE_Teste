import { and, asc, count, desc, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { union } from "drizzle-orm/pg-core";
import type { IdsParaAuditoria, NomesParaAuditoria } from "@/core/domain/auditoria";
import type { RevisaoBaixada } from "@/core/domain/aviso";
import type { EventoAuditavel } from "@/core/domain/eventos";
import type {
  ConsultaDeAuditoria,
  EventoAuditado,
  EventoDoHistorico,
  HistoricoLido,
  IEventoRepository,
  PaginaDeAuditoria,
  PessoaDaAuditoria,
  TipoDoHistorico,
} from "@/core/ports/evento-repository";
import type { Banco } from "../banco";
import { idValido } from "../id-valido";
import {
  disciplina as tabelaDeDisciplinas,
  equipe as tabelaDeEquipes,
  evento as tabela,
  membro as tabelaDeMembros,
  usuario as tabelaDeUsuarios,
} from "../schema/f00-fundacao";
import {
  documento as tabelaDeDocumentos,
  pasta as tabelaDePastas,
  revisao as tabelaDeRevisoes,
} from "../schema/f02-documentos";
import { apontamento as tabelaDeApontamentos } from "../schema/f04-apontamentos";

export class EventoRepository implements IEventoRepository {
  constructor(private readonly banco: Banco) {}

  async registrar(eventos: readonly EventoAuditavel[]): Promise<void> {
    if (eventos.length === 0) return;
    await this.banco
      .insert(tabela)
      .values(
        eventos.map(({ ator, alvo, ...evento }) => ({
          ...evento,
          atorUsuarioId: ator.tipo === "USUARIO" ? ator.usuarioId : null,
          alvoTipo: alvo.tipo,
          alvoId: alvo.id,
        })),
      )
      // A única unicidade que um evento pode violar é a da prancha aberta duas vezes no dia.
      .onConflictDoNothing();
  }

  async doDocumento<T extends TipoDoHistorico>(
    documentoId: string,
    tipos: readonly T[],
    limite?: number,
  ): Promise<HistoricoLido<T>> {
    const doDocumento = and(
      eq(tabela.alvoTipo, "DOCUMENTO"),
      eq(tabela.alvoId, documentoId),
      inArray(tabela.tipo, [...tipos]),
    );
    const consulta = this.banco
      .select({
        tipo: tabela.tipo,
        antes: tabela.antes,
        depois: tabela.depois,
        ocorridoEm: tabela.ocorridoEm,
        autor: tabelaDeUsuarios.nome,
      })
      .from(tabela)
      .innerJoin(tabelaDeUsuarios, eq(tabelaDeUsuarios.id, tabela.atorUsuarioId))
      .where(doDocumento)
      .orderBy(desc(tabela.ocorridoEm), desc(tabela.id));
    const eventos = (await (limite === undefined ? consulta : consulta.limit(limite))) as EventoDoHistorico<T>[];
    if (limite === undefined) return { total: eventos.length, eventos };

    const [{ total }] = await this.banco.select({ total: count() }).from(tabela).where(doDocumento);
    return { total, eventos };
  }

  async ultimasRevisoesBaixadas(documentoId: string): Promise<ReadonlyMap<string, RevisaoBaixada>> {
    const linhas = await this.banco
      .selectDistinctOn([tabela.atorUsuarioId], {
        usuarioId: tabela.atorUsuarioId,
        revisaoId: sql<string>`${tabela.depois} ->> 'revisaoId'`,
        numero: sql<number>`(${tabela.depois} ->> 'numero')::int`,
      })
      .from(tabela)
      .where(and(eq(tabela.alvoId, documentoId), eq(tabela.alvoTipo, "DOCUMENTO"), eq(tabela.tipo, "ARQUIVO_BAIXADO")))
      .orderBy(tabela.atorUsuarioId, desc(tabela.ocorridoEm), desc(tabela.id));
    return new Map(linhas.map(({ usuarioId, ...baixada }) => [usuarioId!, baixada]));
  }

  async consultarAuditoria({
    projetoId,
    atorUsuarioId,
    tipos,
    desde,
    pagina,
    porPagina,
  }: ConsultaDeAuditoria): Promise<PaginaDeAuditoria> {
    if ((atorUsuarioId !== undefined && !idValido(atorUsuarioId)) || (tipos !== undefined && tipos.length === 0)) {
      return { total: 0, eventos: [] };
    }
    const condicao = and(
      eq(tabela.projetoId, projetoId),
      atorUsuarioId ? eq(tabela.atorUsuarioId, atorUsuarioId) : undefined,
      tipos ? inArray(tabela.tipo, [...tipos]) : undefined,
      desde ? gte(tabela.ocorridoEm, desde) : undefined,
    );
    const [{ total }] = await this.banco.select({ total: count() }).from(tabela).where(condicao);
    if (total === 0) return { total: 0, eventos: [] };

    const linhas = await this.banco
      .select({
        id: tabela.id,
        tipo: tabela.tipo,
        projetoId: tabela.projetoId,
        atorUsuarioId: tabela.atorUsuarioId,
        alvoTipo: tabela.alvoTipo,
        alvoId: tabela.alvoId,
        antes: tabela.antes,
        depois: tabela.depois,
        ocorridoEm: tabela.ocorridoEm,
        autor: tabelaDeUsuarios.nome,
      })
      .from(tabela)
      .innerJoin(tabelaDeUsuarios, eq(tabelaDeUsuarios.id, tabela.atorUsuarioId))
      .where(condicao)
      .orderBy(desc(tabela.ocorridoEm), desc(tabela.id))
      .limit(porPagina)
      .offset((pagina - 1) * porPagina);

    const eventos = linhas.map(
      ({ id, tipo, projetoId: idDoProjeto, atorUsuarioId: idDoAtor, alvoTipo, alvoId, antes, depois, ocorridoEm, autor }) =>
        ({
          id,
          tipo,
          projetoId: idDoProjeto!,
          ator: { tipo: "USUARIO" as const, usuarioId: idDoAtor! },
          alvo: { tipo: alvoTipo, id: alvoId },
          antes,
          depois,
          ocorridoEm,
          autor,
        }) as EventoAuditado,
    );
    return { total, eventos };
  }

  async pessoasDoProjeto(projetoId: string): Promise<PessoaDaAuditoria[]> {
    const membros = this.banco
      .select({ id: tabelaDeMembros.usuarioId })
      .from(tabelaDeMembros)
      .where(eq(tabelaDeMembros.projetoId, projetoId));
    const atores = this.banco
      .select({ id: sql<string>`${tabela.atorUsuarioId}`.as("id") })
      .from(tabela)
      .where(and(eq(tabela.projetoId, projetoId), isNotNull(tabela.atorUsuarioId)));
    const ids = union(membros, atores).as("pessoas_do_projeto");
    return this.banco
      .select({ id: tabelaDeUsuarios.id, nome: tabelaDeUsuarios.nome })
      .from(tabelaDeUsuarios)
      .innerJoin(ids, eq(tabelaDeUsuarios.id, ids.id))
      .orderBy(sql`${tabelaDeUsuarios.nome} collate "und-x-icu"`, asc(tabelaDeUsuarios.id));
  }

  async nomesDaAuditoria(projetoId: string, ids: IdsParaAuditoria): Promise<NomesParaAuditoria> {
    const validos = (lista: readonly string[]) => [...new Set(lista.filter(idValido))];
    const usuarioIds = validos(ids.usuarios);
    const membroIds = validos(ids.membros);
    const equipeIds = validos(ids.equipes);
    const disciplinaIds = validos(ids.disciplinas);
    const pastaIds = validos(ids.pastas);
    const documentoIds = validos(ids.documentos);
    const apontamentoIds = validos(ids.apontamentos);

    const usuarios = new Map<string, string>();
    if (usuarioIds.length > 0) {
      const linhas = await this.banco
        .select({ id: tabelaDeUsuarios.id, nome: tabelaDeUsuarios.nome })
        .from(tabelaDeUsuarios)
        .where(inArray(tabelaDeUsuarios.id, usuarioIds));
      for (const { id, nome } of linhas) usuarios.set(id, nome);
    }

    const membros = new Map<string, string>();
    if (membroIds.length > 0) {
      const linhas = await this.banco
        .select({ id: tabelaDeMembros.id, nome: tabelaDeUsuarios.nome })
        .from(tabelaDeMembros)
        .innerJoin(tabelaDeUsuarios, eq(tabelaDeUsuarios.id, tabelaDeMembros.usuarioId))
        .where(and(eq(tabelaDeMembros.projetoId, projetoId), inArray(tabelaDeMembros.id, membroIds)));
      for (const { id, nome } of linhas) membros.set(id, nome);
    }

    const equipes = new Map<string, string>();
    if (equipeIds.length > 0) {
      const linhas = await this.banco
        .select({ id: tabelaDeEquipes.id, nome: tabelaDeEquipes.nome })
        .from(tabelaDeEquipes)
        .where(and(eq(tabelaDeEquipes.projetoId, projetoId), inArray(tabelaDeEquipes.id, equipeIds)));
      for (const { id, nome } of linhas) equipes.set(id, nome);
    }

    const disciplinas = new Map<string, { readonly codigo: string; readonly nome: string }>();
    if (disciplinaIds.length > 0) {
      const linhas = await this.banco
        .select({ id: tabelaDeDisciplinas.id, codigo: tabelaDeDisciplinas.codigo, nome: tabelaDeDisciplinas.nome })
        .from(tabelaDeDisciplinas)
        .where(and(eq(tabelaDeDisciplinas.projetoId, projetoId), inArray(tabelaDeDisciplinas.id, disciplinaIds)));
      for (const { id, codigo, nome } of linhas) disciplinas.set(id, { codigo, nome });

      const excluidas = disciplinaIds.filter((id) => !disciplinas.has(id));
      if (excluidas.length > 0) {
        const historicas = await this.banco
          .selectDistinctOn([tabela.alvoId], { id: tabela.alvoId, antes: tabela.antes, depois: tabela.depois })
          .from(tabela)
          .where(
            and(
              eq(tabela.projetoId, projetoId),
              eq(tabela.alvoTipo, "DISCIPLINA"),
              inArray(tabela.alvoId, excluidas),
            ),
          )
          .orderBy(asc(tabela.alvoId), desc(tabela.ocorridoEm), desc(tabela.id));
        for (const { id, antes, depois } of historicas) {
          const dados = (depois ?? antes) as { codigo?: string; nome?: string } | null;
          if (dados?.codigo && dados?.nome) disciplinas.set(id, { codigo: dados.codigo, nome: dados.nome });
        }
      }
    }

    const pastas = new Map<string, string>();
    if (pastaIds.length > 0) {
      const linhas = await this.banco
        .select({ id: tabelaDePastas.id, nome: tabelaDePastas.nome })
        .from(tabelaDePastas)
        .where(and(eq(tabelaDePastas.projetoId, projetoId), inArray(tabelaDePastas.id, pastaIds)));
      for (const { id, nome } of linhas) pastas.set(id, nome);

      // Subpastas removidas em cascata com a disciplina ou a fase ainda têm o nome nos seus eventos.
      const apagadas = pastaIds.filter((id) => !pastas.has(id));
      if (apagadas.length > 0) {
        const historicas = await this.banco
          .selectDistinctOn([tabela.alvoId], { id: tabela.alvoId, antes: tabela.antes, depois: tabela.depois })
          .from(tabela)
          .where(
            and(eq(tabela.projetoId, projetoId), eq(tabela.alvoTipo, "PASTA"), inArray(tabela.alvoId, apagadas)),
          )
          .orderBy(asc(tabela.alvoId), desc(tabela.ocorridoEm), desc(tabela.id));
        for (const { id, antes, depois } of historicas) {
          const dados = (depois ?? antes) as { nome?: string } | null;
          if (dados?.nome) pastas.set(id, dados.nome);
        }
      }
    }

    const documentos = new Map<string, string>();
    if (documentoIds.length > 0) {
      const linhas = await this.banco
        .selectDistinctOn([tabelaDeRevisoes.documentoId], {
          documentoId: tabelaDeRevisoes.documentoId,
          codigo: tabelaDeRevisoes.codigo,
        })
        .from(tabelaDeRevisoes)
        .where(and(eq(tabelaDeRevisoes.projetoId, projetoId), inArray(tabelaDeRevisoes.documentoId, documentoIds)))
        .orderBy(asc(tabelaDeRevisoes.documentoId), desc(tabelaDeRevisoes.numero));
      for (const { documentoId, codigo } of linhas) documentos.set(documentoId, codigo);

      const semRevisao = documentoIds.filter((id) => !documentos.has(id));
      if (semRevisao.length > 0) {
        const chaves = await this.banco
          .select({ id: tabelaDeDocumentos.id, chavePrancha: tabelaDeDocumentos.chavePrancha })
          .from(tabelaDeDocumentos)
          .where(and(eq(tabelaDeDocumentos.projetoId, projetoId), inArray(tabelaDeDocumentos.id, semRevisao)));
        for (const { id, chavePrancha } of chaves) documentos.set(id, chavePrancha);
      }
    }

    const apontamentos = new Map<string, string>();
    if (apontamentoIds.length > 0) {
      const linhas = await this.banco
        .select({ id: tabelaDeApontamentos.id, titulo: tabelaDeApontamentos.titulo })
        .from(tabelaDeApontamentos)
        .where(and(eq(tabelaDeApontamentos.projetoId, projetoId), inArray(tabelaDeApontamentos.id, apontamentoIds)));
      for (const { id, titulo } of linhas) apontamentos.set(id, titulo);
    }

    return { usuarios, membros, equipes, disciplinas, pastas, documentos, apontamentos };
  }
}
