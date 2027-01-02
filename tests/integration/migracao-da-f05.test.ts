import { randomUUID } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TIPOS_DE_AVISO, type TipoDeAviso } from "@/core/domain/aviso";
import { MIGRACOES } from "@/infra/db/banco";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { criarCenario, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { montarEmBancoAntigo } from "./apoio/banco-antigo";

const INSTANTE = "2027-01-10T12:00:00+00:00";

let pasta: string;
const pglite = new PGlite();
let ria: MontagemDeProjeto;
let ipe: MontagemDeProjeto;
let ana: Pessoa & { membroId: string };
let membroDoIpe: string;
let alvos: Record<"documento" | "revisao" | "anterior" | "submissao" | "apontamento" | "liberacao", string>;
let doIpe: typeof alvos;

const linhas = async (sql: string, parametros: unknown[] = []) =>
  (await pglite.query<Record<string, unknown>>(sql, parametros)).rows;

async function inserir(tabela: string, linha: Record<string, unknown>): Promise<string> {
  const colunas = Object.keys(linha);
  await linhas(
    `INSERT INTO cde.${tabela} (${colunas.join(", ")}) VALUES (${colunas.map((_, i) => `$${i + 1}`).join(", ")})`,
    Object.values(linha),
  );
  return linha.id as string;
}

/** Um de cada coisa de que um aviso pode falar, com os comandos do site publicado, que nomeia as colunas. */
async function gravarAlvos(projeto: MontagemDeProjeto, pessoa: Pessoa, membroId: string): Promise<typeof alvos> {
  const doProjeto = { projeto_id: projeto.id, disciplina_id: projeto.disciplinas.ARQ };
  const documento = await inserir("documento", {
    id: randomUUID(),
    ...doProjeto,
    fase: "EXECUTIVO",
    chave_prancha: "ARQ-PL-F001",
    criado_em: INSTANTE,
  });
  const revisao = (numero: number, estado: string) =>
    inserir("revisao", {
      id: randomUUID(),
      projeto_id: projeto.id,
      documento_id: documento,
      numero,
      estado,
      versao_atual: 1,
      versao_do_padrao: 1,
      codigo: "RIA-ARQ-EX-PL-F001",
      titulo: "Planta",
      criada_em: INSTANTE,
      compartilhada_em: INSTANTE,
    });
  const anterior = await revisao(0, "ARQUIVADO");
  const nova = await revisao(1, "COMPARTILHADO");
  return {
    documento,
    anterior,
    revisao: nova,
    submissao: await inserir("submissao", {
      id: randomUUID(),
      projeto_id: projeto.id,
      revisao_id: nova,
      versao: 1,
      situacao: "APROVADA",
      pedida_por: pessoa.usuario.id,
      pedida_em: INSTANTE,
      decidida_por: projeto.coordenador.usuario.id,
      decidida_em: INSTANTE,
    }),
    apontamento: await inserir("apontamento", {
      id: randomUUID(),
      ...doProjeto,
      tipo: "PROJETO",
      visibilidade: "TODAS_EQUIPES",
      titulo: "Conferir cota",
      pavimento: "Térreo",
      prioridade: "MEDIA",
      status: "ABERTO",
      responsavel_id: pessoa.usuario.id,
      prazo: "2027-02-01",
      autor_id: projeto.coordenador.usuario.id,
      criado_em: INSTANTE,
      atualizado_em: INSTANTE,
    }),
    liberacao: await inserir("liberacao_pasta", {
      id: randomUUID(),
      ...doProjeto,
      membro_id: membroId,
      estados: ["WIP"],
      liberada_por: projeto.coordenador.usuario.id,
      criada_em: INSTANTE,
    }),
  };
}

const fotografar = async () => {
  const tabelas = await linhas("SELECT tablename AS nome FROM pg_tables WHERE schemaname = 'cde' ORDER BY 1");
  const foto: Record<string, Record<string, unknown>[]> = {};
  for (const { nome } of tabelas) {
    foto[nome as string] = (
      await linhas(`SELECT to_jsonb(t) AS linha FROM cde.${nome} t ORDER BY to_jsonb(t)::text`)
    ).map(({ linha }) => linha as Record<string, unknown>);
  }
  return foto;
};

let antes: Awaited<ReturnType<typeof fotografar>>;
let depois: typeof antes;

/** Só até a 0010: o banco do site publicado antes desta feature, com dados da F00 à F04. */
beforeAll(async () => {
  pasta = await mkdtemp(join(tmpdir(), "cde-migracao-f05-"));
  await cp(MIGRACOES.migrationsFolder, pasta, { recursive: true });
  const caminho = join(pasta, "meta/_journal.json");
  const diario = JSON.parse(await readFile(caminho, "utf8")) as { entries: { idx: number }[] };
  const entries = diario.entries.filter(({ idx }) => idx < 11);
  expect(entries).toHaveLength(11);
  await writeFile(caminho, JSON.stringify({ ...diario, entries }));
  await migrate(drizzle(pglite), { migrationsFolder: pasta });

  await montarEmBancoAntigo(pglite, async () => {
    const cenario = criarCenario(criarUnitOfWork(drizzle(pglite)));
    ria = await cenario.projeto("RIA");
    ipe = await cenario.projeto("IPE");
    const { id } = await cenario.equipe(ria, "Arquitetura", ["ARQ"]);
    ana = await cenario.membro(ria, "ana", "PROJETISTA", id);
    membroDoIpe = (await cenario.membro(ipe, "bia")).membroId;
  });
  alvos = await gravarAlvos(ria, ana, ana.membroId);
  doIpe = await gravarAlvos(ipe, ipe.coordenador, membroDoIpe);

  antes = await fotografar();
  await migrate(drizzle(pglite), MIGRACOES);
  depois = await fotografar();
});
afterAll(async () => {
  await pglite.close();
  await rm(pasta, { recursive: true, force: true });
});

describe("migração 0011 sobre um banco com dados da F00 à F04 (C10)", () => {
  it("não altera nada do que havia, e quem já tem conta fica com o resumo ligado", () => {
    for (const tabela of ["documento", "revisao", "submissao", "apontamento", "liberacao_pasta", "evento"]) {
      expect(antes[tabela].length, tabela).toBeGreaterThan(0);
    }
    const { usuario, notificacao, resumo_enviado: resumos, ...resto } = depois;
    const { usuario: contas, ...restoAntes } = antes;
    expect(resto).toEqual(restoAntes);
    expect([notificacao, resumos]).toEqual([[], []]);
    expect(contas[0]).not.toHaveProperty("resumo_por_email");
    expect(usuario).toEqual(contas.map((conta) => ({ ...conta, resumo_por_email: true })));
  });

  it("o site publicado, que não conhece a coluna nova, continua gravando contas", async () => {
    const id = randomUUID();
    await linhas(
      `INSERT INTO cde.usuario (id, identidade_externa, email, nome, email_confirmado_em, admin_geral)
       VALUES ($1, 'nova', 'nova@exemplo.com', 'Nova', NULL, false)
       ON CONFLICT (id) DO UPDATE SET nome = 'Nova'`,
      [id],
    );
    expect(await linhas("SELECT resumo_por_email FROM cde.usuario WHERE id = $1", [id])).toEqual([
      { resumo_por_email: true },
    ]);
  });

  it("liga a RLS, sem políticas, nas tabelas novas", async () => {
    expect(
      await linhas(
        `SELECT c.relname AS nome, c.relrowsecurity AS rls,
           (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS politicas
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'cde' AND c.relname IN ('notificacao', 'resumo_enviado') ORDER BY 1`,
      ),
    ).toEqual([
      { nome: "notificacao", rls: true, politicas: 0 },
      { nome: "resumo_enviado", rls: true, politicas: 0 },
    ]);
  });
});

describe("o que o banco recusa (C11)", () => {
  const violada = (acao: Promise<unknown>): Promise<string> =>
    acao.then(
      () => "nenhuma",
      (erro: { constraint?: string; message: string }) => erro.constraint ?? erro.message,
    );

  type Coluna = "documento_id" | "revisao_id" | "submissao_id" | "apontamento_id" | "liberacao_id" | "revisao_baixada_id";
  const COLUNAS: readonly Coluna[] = [
    "documento_id",
    "revisao_id",
    "submissao_id",
    "apontamento_id",
    "liberacao_id",
    "revisao_baixada_id",
  ];
  const DO_PEDIDO: readonly Coluna[] = ["documento_id", "revisao_id", "submissao_id"];
  const EXIGE: Record<TipoDeAviso, readonly Coluna[]> = {
    PEDIDO_DE_APROVACAO: DO_PEDIDO,
    PEDIDO_APROVADO: DO_PEDIDO,
    PEDIDO_DEVOLVIDO: DO_PEDIDO,
    REVISAO_COMPARTILHADA: DO_PEDIDO,
    REVISAO_PUBLICADA: ["documento_id", "revisao_id"],
    REVISAO_SUBSTITUIDA: ["documento_id", "revisao_id", "revisao_baixada_id"],
    ACESSO_A_PASTA: ["liberacao_id"],
    APONTAMENTO_ATRIBUIDO: ["apontamento_id"],
    PRAZO_ALTERADO: ["apontamento_id"],
    APONTAMENTO_COMENTADO: ["apontamento_id"],
    APONTAMENTO_REABERTO: ["apontamento_id"],
    APONTAMENTO_RESOLVIDO: ["apontamento_id"],
    APONTAMENTO_ENCERRADO: ["apontamento_id"],
  };
  const idDe = (de: typeof alvos): Record<Coluna, string> => ({
    documento_id: de.documento,
    revisao_id: de.revisao,
    submissao_id: de.submissao,
    apontamento_id: de.apontamento,
    liberacao_id: de.liberacao,
    revisao_baixada_id: de.anterior,
  });
  const gravar = (tipo: string, colunas: readonly Coluna[], mudanca: Record<string, unknown> = {}) =>
    violada(
      inserir("notificacao", {
        projeto_id: ria.id,
        membro_id: ana.membroId,
        tipo,
        grupo: randomUUID(),
        ator_usuario_id: ria.coordenador.usuario.id,
        ocorrido_em: INSTANTE,
        disciplina_id: ria.disciplinas.ARQ,
        ...Object.fromEntries(colunas.map((coluna) => [coluna, idDe(alvos)[coluna]])),
        ...mudanca,
      }),
    );

  it.each(TIPOS_DE_AVISO)("%s sem algum dos alvos que exige, ou com um que não é dele", async (tipo) => {
    const exigidas = EXIGE[tipo];
    expect(await gravar(tipo, exigidas)).toBe("nenhuma");
    for (const falta of exigidas) {
      expect(await gravar(tipo, exigidas.filter((coluna) => coluna !== falta)), falta).toBe("notificacao_tipo_e_alvos");
    }
    for (const sobra of COLUNAS.filter((coluna) => !exigidas.includes(coluna))) {
      // A substituída por uma aprovação guarda também o pedido.
      const esperado = tipo === "REVISAO_SUBSTITUIDA" && sobra === "submissao_id" ? "nenhuma" : "notificacao_tipo_e_alvos";
      expect(await gravar(tipo, [...exigidas, sobra]), sobra).toBe(esperado);
    }
  });

  it("um tipo desconhecido, ou nenhuma disciplina", async () => {
    expect(await gravar("OUTRO", ["documento_id"])).toBe("notificacao_tipo_e_alvos");
    expect(await gravar("REVISAO_PUBLICADA", EXIGE.REVISAO_PUBLICADA, { disciplina_id: null })).toMatch(/disciplina_id/);
  });

  it("alvo ou membro de outro projeto", async () => {
    const outro = idDe(doIpe);
    const casos: readonly (readonly [TipoDeAviso, Record<string, unknown>, string])[] = [
      ["REVISAO_PUBLICADA", { membro_id: membroDoIpe }, "notificacao_membro_do_projeto"],
      ["REVISAO_PUBLICADA", { disciplina_id: ipe.disciplinas.ARQ }, "notificacao_disciplina_do_projeto"],
      ["REVISAO_PUBLICADA", { documento_id: outro.documento_id, revisao_id: outro.revisao_id }, "notificacao_documento_da_disciplina"],
      ["REVISAO_PUBLICADA", { revisao_id: outro.revisao_id }, "notificacao_revisao_do_documento"],
      ["REVISAO_SUBSTITUIDA", { revisao_baixada_id: outro.revisao_baixada_id }, "notificacao_revisao_baixada_do_documento"],
      ["PEDIDO_APROVADO", { submissao_id: outro.submissao_id }, "notificacao_submissao_do_projeto"],
      ["APONTAMENTO_COMENTADO", { apontamento_id: outro.apontamento_id }, "notificacao_apontamento_do_projeto"],
      ["ACESSO_A_PASTA", { liberacao_id: outro.liberacao_id }, "notificacao_liberacao_do_projeto"],
    ];
    for (const [tipo, mudanca, esperada] of casos) {
      expect(await gravar(tipo, EXIGE[tipo], mudanca), esperada).toBe(esperada);
    }
  });

  it("um segundo resumo da mesma pessoa no mesmo dia", async () => {
    const reservar = (usuarioId: string, dia: string, mudanca: Record<string, unknown> = {}) =>
      violada(
        inserir("resumo_enviado", { usuario_id: usuarioId, dia, situacao: "ENVIANDO", reservado_em: INSTANTE, ...mudanca }),
      );
    expect(await reservar(ana.usuario.id, "2027-01-10")).toBe("nenhuma");
    expect(await reservar(ana.usuario.id, "2027-01-10")).toBe("resumo_enviado_um_por_dia");
    expect(await reservar(ana.usuario.id, "2027-01-11")).toBe("nenhuma");
    expect(await reservar(ria.coordenador.usuario.id, "2027-01-10")).toBe("nenhuma");
    expect(await reservar(ana.usuario.id, "2027-01-12", { situacao: "TALVEZ", concluido_em: INSTANTE })).toBe("resumo_enviado_situacao_valida");
    expect(await reservar(ana.usuario.id, "2027-01-12", { situacao: "ENVIADO" })).toBe("resumo_enviado_conclusao");
  });
});
