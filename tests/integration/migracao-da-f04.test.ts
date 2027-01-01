import { randomUUID } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MIGRACOES } from "@/infra/db/banco";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { criarCenario, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { montarEmBancoAntigo } from "./apoio/banco-antigo";

const INSTANTE = "2027-01-10T12:00:00+00:00";
const HASH = "a".repeat(64);
const MD5 = "b".repeat(32);

let pasta: string;
let pglite: PGlite;
let ria: MontagemDeProjeto;
let ipe: MontagemDeProjeto;
let ana: Pessoa;
let bruno: Pessoa;
let equipeArqId: string;
let equipeEstId: string;

/** Só até a 0009: o banco da F00–F03 antes desta feature. */
beforeEach(async () => {
  pasta = await mkdtemp(join(tmpdir(), "cde-migracao-f04-"));
  await cp(MIGRACOES.migrationsFolder, pasta, { recursive: true });
  const caminho = join(pasta, "meta/_journal.json");
  const diario = JSON.parse(await readFile(caminho, "utf8")) as { entries: { idx: number }[] };
  const entries = diario.entries.filter(({ idx }) => idx < 10);
  expect(entries).toHaveLength(10);
  await writeFile(caminho, JSON.stringify({ ...diario, entries }));
  pglite = new PGlite();
  await migrate(drizzle(pglite), { migrationsFolder: pasta });

  await montarEmBancoAntigo(pglite, async () => {
    const cenario = criarCenario(criarUnitOfWork(drizzle(pglite)));
    ria = await cenario.projeto("RIA");
    ipe = await cenario.projeto("IPE");
    equipeArqId = (await cenario.equipe(ria, "Arquitetura", ["ARQ"])).id;
    equipeEstId = (await cenario.equipe(ria, "Estrutura", ["EST"])).id;
    ana = await cenario.membro(ria, "ana", "PROJETISTA", equipeArqId);
    bruno = await cenario.membro(ria, "bruno", "PROJETISTA", equipeEstId);
  });
});

afterEach(async () => {
  await pglite.close();
  await rm(pasta, { recursive: true, force: true });
});

const linhas = async (sql: string, parametros: unknown[] = []) =>
  (await pglite.query<Record<string, unknown>>(sql, parametros)).rows;

const violada = (acao: Promise<unknown>): Promise<string> =>
  acao.then(
    () => "nenhuma",
    (erro: { constraint?: string; message: string }) => erro.constraint ?? erro.message,
  );

const gravarDocumento = async (projetoId: string, disciplinaId: string, chave: string) => {
  const id = randomUUID();
  await linhas(
    `INSERT INTO cde.documento (id, projeto_id, disciplina_id, fase, chave_prancha, pasta_id, criado_em)
     VALUES ($1, $2, $3, 'EXECUTIVO', $4, NULL, $5)`,
    [id, projetoId, disciplinaId, chave, INSTANTE],
  );
  return id;
};

const gravarRevisao = async (projetoId: string, documentoId: string, numero: number, estado: string) => {
  const id = randomUUID();
  await linhas(
    `INSERT INTO cde.revisao (id, projeto_id, documento_id, numero, estado, versao_atual, versao_do_padrao, codigo, descricao, titulo,
       criada_em, compartilhada_em, publicada_em, publicada_por, ressalvas)
     VALUES ($1, $2, $3, $4, $5, 1, 1, 'RIA-ARQ-EX-PL-F001', NULL, 'Planta F001', $6, $7, $8, $9, NULL)`,
    [
      id,
      projetoId,
      documentoId,
      numero,
      estado,
      INSTANTE,
      estado === "WIP" ? null : INSTANTE,
      estado === "PUBLICADO" ? INSTANTE : null,
      estado === "PUBLICADO" ? ria.coordenador.usuario.id : null,
    ],
  );
  return id;
};

const gravarArquivo = async (projetoId: string, revisaoId: string, formato = "PDF") => {
  const id = randomUUID();
  await linhas(
    `INSERT INTO cde.arquivo (id, projeto_id, revisao_id, versao_interna, formato, tamanho, sha256, nome_original, chave_storage,
       autor_id, criado_em, o_que_mudou)
     VALUES ($1, $2, $3, 1, $4, 100, $5, 'planta.pdf', $6, $7, $8, NULL)`,
    [id, projetoId, revisaoId, formato, HASH, `projetos/${projetoId}/${id}`, ana.usuario.id, INSTANTE],
  );
  return id;
};

const gravarSubmissao = async (projetoId: string, revisaoId: string, situacao = "PENDENTE") => {
  const id = randomUUID();
  await linhas(
    `INSERT INTO cde.submissao (id, projeto_id, revisao_id, versao, situacao, o_que_mudou, pedida_por, pedida_em, decidida_por, decidida_em, motivo)
     VALUES ($1, $2, $3, 1, $4, NULL, $5, $6, $7, $8, $9)`,
    [
      id,
      projetoId,
      revisaoId,
      situacao,
      ana.usuario.id,
      INSTANTE,
      situacao === "PENDENTE" ? null : ria.coordenador.usuario.id,
      situacao === "PENDENTE" ? null : INSTANTE,
      situacao === "DEVOLVIDA" ? "Corrigir" : null,
    ],
  );
  return id;
};

const inserirApontamento = async (dados: Record<string, unknown>) => {
  const completo = {
    id: randomUUID(),
    projeto_id: ria.id,
    tipo: "PROJETO",
    disciplina_id: ria.disciplinas.ARQ,
    documento_id: null,
    revisao_id: null,
    visibilidade: "TODAS_EQUIPES",
    numero: null,
    servico_parado: null,
    titulo: "Conferir cota",
    descricao: null,
    pavimento: "Térreo",
    local: null,
    prioridade: "MEDIA",
    status: "ABERTO",
    responsavel_id: ana.usuario.id,
    prazo: "2027-02-01",
    posicao_tipo: null,
    posicao_arquivo_id: null,
    posicao_pagina: null,
    posicao_x: null,
    posicao_y: null,
    documento_relacionado_id: null,
    resolvido_na_revisao_id: null,
    autor_id: ria.coordenador.usuario.id,
    criado_em: INSTANTE,
    atualizado_em: INSTANTE,
    ...dados,
  };
  const colunas = Object.keys(completo);
  await linhas(
    `INSERT INTO cde.apontamento (${colunas.join(", ")}) VALUES (${colunas.map((_, i) => `$${i + 1}`).join(", ")})`,
    Object.values(completo),
  );
  return completo.id as string;
};

const fotografar = async (tabela: string) =>
  (await linhas(`SELECT to_jsonb(t) AS linha FROM cde.${tabela} t ORDER BY t.id`)).map(
    ({ linha }) => linha as Record<string, unknown>,
  );

describe("migração 0010 da F04 e constraints do banco (C15)", () => {
  it("aplica limpa sobre banco com dados F00–F03 preservando dados e habilitando RLS sem políticas", async () => {
    const docId = await gravarDocumento(ria.id, ria.disciplinas.ARQ, "ARQ-PL-F001");
    const revPub = await gravarRevisao(ria.id, docId, 0, "PUBLICADO");
    const revWip = await gravarRevisao(ria.id, docId, 1, "WIP");
    await gravarArquivo(ria.id, revPub);
    await gravarArquivo(ria.id, revWip);
    await gravarSubmissao(ria.id, revPub, "APROVADA");
    await gravarSubmissao(ria.id, revWip, "PENDENTE");

    const tabelasAnteriores = ["projeto", "disciplina", "equipe", "membro", "documento", "revisao", "arquivo", "submissao", "evento"];
    const antes: Record<string, Record<string, unknown>[]> = {};
    for (const tabela of tabelasAnteriores) antes[tabela] = await fotografar(tabela);

    await migrate(drizzle(pglite), MIGRACOES);

    for (const tabela of tabelasAnteriores) {
      expect(await fotografar(tabela), tabela).toEqual(antes[tabela]);
    }

    const rlsTabelas = await linhas(`
      SELECT c.relname AS nome, c.relrowsecurity AS rls,
        (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS politicas
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'cde' AND c.relkind IN ('r', 'p')
    `);
    const novas = [
      "apontamento",
      "apontamento_equipe_visivel",
      "apontamento_fase_seguinte",
      "apontamento_comentario",
      "apontamento_imagem",
      "envio_imagem_apontamento",
      "submissao_destino_apontamento",
    ];
    expect(rlsTabelas.map(({ nome }) => nome)).toEqual(expect.arrayContaining(novas));
    expect(rlsTabelas.filter(({ rls, politicas }) => !rls || (politicas as number) > 0)).toEqual([]);
    expect(await linhas("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")).toEqual([]);
  });

  it("valida discriminated union, par prancha, FK composta de disciplina, posição, relacionado e comentário", async () => {
    const docArq = await gravarDocumento(ria.id, ria.disciplinas.ARQ, "ARQ-PL-F001");
    const docEst = await gravarDocumento(ria.id, ria.disciplinas.EST, "EST-PL-F001");
    const docIpe = await gravarDocumento(ipe.id, ipe.disciplinas.ARQ, "ARQ-PL-F001");
    const revArq = await gravarRevisao(ria.id, docArq, 0, "COMPARTILHADO");
    const revEst = await gravarRevisao(ria.id, docEst, 0, "COMPARTILHADO");
    const arqArq = await gravarArquivo(ria.id, revArq, "PDF");
    const arqEst = await gravarArquivo(ria.id, revEst, "PDF");

    await migrate(drizzle(pglite), MIGRACOES);

    // Discriminated union PROJETO vs RFI
    expect(await violada(inserirApontamento({ visibilidade: null }))).toBe("apontamento_tipo_campos");
    expect(await violada(inserirApontamento({ numero: 1 }))).toBe("apontamento_tipo_campos");
    expect(await violada(inserirApontamento({ servico_parado: false }))).toBe("apontamento_tipo_campos");
    expect(
      await violada(
        inserirApontamento({
          tipo: "RFI",
          visibilidade: "INTERNO",
          documento_id: docArq,
          revisao_id: revArq,
          numero: 1,
          servico_parado: false,
        }),
      ),
    ).toBe("apontamento_tipo_campos");
    expect(
      await violada(
        inserirApontamento({ tipo: "RFI", visibilidade: null, numero: 1, servico_parado: false }),
      ),
    ).toBe("apontamento_tipo_campos");
    expect(
      await violada(
        inserirApontamento({
          tipo: "RFI",
          visibilidade: null,
          documento_id: docArq,
          revisao_id: revArq,
          numero: 0,
          servico_parado: false,
        }),
      ),
    ).toBe("apontamento_tipo_campos");
    // RFI válido passa
    expect(
      await violada(
        inserirApontamento({
          tipo: "RFI",
          visibilidade: null,
          documento_id: docArq,
          revisao_id: revArq,
          numero: 1,
          servico_parado: true,
        }),
      ),
    ).toBe("nenhuma");

    // Par prancha: documento_id sem revisao_id e vice-versa
    expect(await violada(inserirApontamento({ documento_id: docArq, revisao_id: null }))).toBe("apontamento_par_prancha");
    expect(await violada(inserirApontamento({ documento_id: null, revisao_id: revArq }))).toBe("apontamento_par_prancha");

    // FK composta (projeto_id, disciplina_id, documento_id) -> documento
    expect(
      await violada(
        inserirApontamento({ disciplina_id: ria.disciplinas.EST, documento_id: docArq, revisao_id: revArq }),
      ),
    ).toBe("apontamento_documento_da_disciplina");

    // Revisão de outro documento
    expect(
      await violada(
        inserirApontamento({ disciplina_id: ria.disciplinas.ARQ, documento_id: docArq, revisao_id: revEst }),
      ),
    ).toBe("apontamento_revisao_do_documento");

    // Posição sem prancha ou fora da faixa [0, 1] ou página < 1
    expect(
      await violada(
        inserirApontamento({
          posicao_tipo: "PRANCHA",
          posicao_arquivo_id: arqArq,
          posicao_pagina: 1,
          posicao_x: 0.5,
          posicao_y: 0.5,
        }),
      ),
    ).toBe("apontamento_posicao_valida");
    expect(
      await violada(
        inserirApontamento({
          documento_id: docArq,
          revisao_id: revArq,
          posicao_tipo: "PRANCHA",
          posicao_arquivo_id: arqArq,
          posicao_pagina: 0,
          posicao_x: 0.5,
          posicao_y: 0.5,
        }),
      ),
    ).toBe("apontamento_posicao_valida");
    expect(
      await violada(
        inserirApontamento({
          documento_id: docArq,
          revisao_id: revArq,
          posicao_tipo: "PRANCHA",
          posicao_arquivo_id: arqArq,
          posicao_pagina: 1,
          posicao_x: 1.01,
          posicao_y: 0.5,
        }),
      ),
    ).toBe("apontamento_posicao_valida");
    expect(
      await violada(
        inserirApontamento({
          documento_id: docArq,
          revisao_id: revArq,
          posicao_tipo: "PRANCHA",
          posicao_arquivo_id: arqArq,
          posicao_pagina: 1,
          posicao_x: 0.5,
          posicao_y: -0.01,
        }),
      ),
    ).toBe("apontamento_posicao_valida");
    expect(
      await violada(
        inserirApontamento({
          documento_id: docArq,
          revisao_id: revArq,
          posicao_tipo: "PRANCHA",
          posicao_arquivo_id: arqEst,
          posicao_pagina: 1,
          posicao_x: 0.5,
          posicao_y: 0.5,
        }),
      ),
    ).toBe("apontamento_posicao_arquivo_da_revisao");

    // Documento relacionado = documento principal ou de outro projeto
    expect(
      await violada(
        inserirApontamento({ documento_id: docArq, revisao_id: revArq, documento_relacionado_id: docArq }),
      ),
    ).toBe("apontamento_documento_relacionado_diferente");
    expect(await violada(inserirApontamento({ documento_relacionado_id: docIpe }))).toBe(
      "apontamento_documento_relacionado_do_projeto",
    );

    // Apontamento válido para testar comentário, imagem e envio de imagem
    const apId = await inserirApontamento({
      documento_id: docArq,
      revisao_id: revArq,
      documento_relacionado_id: docEst,
      posicao_tipo: "PRANCHA",
      posicao_arquivo_id: arqArq,
      posicao_pagina: 1,
      posicao_x: 0.25,
      posicao_y: 0.75,
    });

    // Comentário vazio ou acima de 1000 chars
    const inserirComentario = (texto: string) =>
      linhas(
        `INSERT INTO cde.apontamento_comentario (id, projeto_id, apontamento_id, autor_id, texto, criado_em)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [randomUUID(), ria.id, apId, ana.usuario.id, texto, INSTANTE],
      );
    expect(await violada(inserirComentario(""))).toBe("apontamento_comentario_texto_valido");
    expect(await violada(inserirComentario("x".repeat(1001)))).toBe("apontamento_comentario_texto_valido");
    expect(await violada(inserirComentario("Comentário válido"))).toBe("nenhuma");

    // Imagem e envio de imagem
    expect(
      await violada(
        linhas(
          `INSERT INTO cde.apontamento_imagem (id, projeto_id, apontamento_id, formato, tamanho, sha256, nome_original, chave_storage, autor_id, criado_em)
           VALUES ($1, $2, $3, 'GIF', 100, $4, 'a.gif', 'k1', $5, $6)`,
          [randomUUID(), ria.id, apId, HASH, ana.usuario.id, INSTANTE],
        ),
      ),
    ).toBe("apontamento_imagem_formato_valido");
    expect(
      await violada(
        linhas(
          `INSERT INTO cde.envio_imagem_apontamento (id, projeto_id, apontamento_id, autor_id, formato, tamanho, sha256, md5, nome_original, situacao, motivo_da_recusa, imagem_id, valido_ate, criado_em)
           VALUES ($1, $2, $3, $4, 'PNG', 100, $5, $6, 'a.png', 'CONFIRMADO', NULL, NULL, $7, $7)`,
          [randomUUID(), ria.id, apId, ana.usuario.id, HASH, MD5, INSTANTE],
        ),
      ),
    ).toBe("envio_imagem_imagem_so_confirmado");

    // Destino com campos incoerentes
    const revWip = await gravarRevisao(ria.id, docArq, 1, "WIP");
    const subPendente = await gravarSubmissao(ria.id, revWip, "PENDENTE");
    expect(
      await violada(
        linhas(
          `INSERT INTO cde.submissao_destino_apontamento (projeto_id, submissao_id, apontamento_id, destino, nova_visibilidade, novas_equipes_ids, novo_responsavel_id)
           VALUES ($1, $2, $3, 'RESOLVER', 'TODAS_EQUIPES', '{}'::uuid[], NULL)`,
          [ria.id, subPendente, apId],
        ),
      ),
    ).toBe("submissao_destino_campos");
    expect(
      await violada(
        linhas(
          `INSERT INTO cde.submissao_destino_apontamento (projeto_id, submissao_id, apontamento_id, destino, nova_visibilidade, novas_equipes_ids, novo_responsavel_id)
           VALUES ($1, $2, $3, 'LIBERAR_VISIBILIDADE', 'EQUIPES_SELECIONADAS', '{}'::uuid[], NULL)`,
          [ria.id, subPendente, apId],
        ),
      ),
    ).toBe("submissao_destino_campos");
  });
});

describe("triggers de imutabilidade da F04 (C16)", () => {
  let docArq: string;
  let revWip: string;
  let apId: string;
  let comentarioId: string;
  let subPendente: string;

  beforeEach(async () => {
    docArq = await gravarDocumento(ria.id, ria.disciplinas.ARQ, "ARQ-PL-F001");
    revWip = await gravarRevisao(ria.id, docArq, 0, "WIP");
    subPendente = await gravarSubmissao(ria.id, revWip, "PENDENTE");

    await migrate(drizzle(pglite), MIGRACOES);

    apId = await inserirApontamento({
      documento_id: docArq,
      revisao_id: revWip,
      visibilidade: "INTERNO",
    });
    comentarioId = randomUUID();
    await linhas(
      `INSERT INTO cde.apontamento_comentario (id, projeto_id, apontamento_id, autor_id, texto, criado_em)
       VALUES ($1, $2, $3, $4, 'Texto inicial', $5)`,
      [comentarioId, ria.id, apId, ana.usuario.id, INSTANTE],
    );
  });

  it("recusa DELETE e TRUNCATE em apontamento", async () => {
    await expect(linhas("DELETE FROM cde.apontamento WHERE id = $1", [apId])).rejects.toThrow(
      /Os apontamentos ficam registrados/,
    );
    await expect(linhas("TRUNCATE cde.apontamento CASCADE")).rejects.toThrow(/Os apontamentos ficam registrados/);
    expect(await linhas("SELECT id FROM cde.apontamento")).toEqual([{ id: apId }]);
  });

  it("recusa UPDATE, DELETE e TRUNCATE em apontamento_comentario", async () => {
    await expect(
      linhas("UPDATE cde.apontamento_comentario SET texto = 'Alterado' WHERE id = $1", [comentarioId]),
    ).rejects.toThrow(/comentários de apontamentos são imutáveis/);
    await expect(linhas("DELETE FROM cde.apontamento_comentario WHERE id = $1", [comentarioId])).rejects.toThrow(
      /comentários de apontamentos são imutáveis/,
    );
    await expect(linhas("TRUNCATE cde.apontamento_comentario")).rejects.toThrow(
      /comentários de apontamentos são imutáveis/,
    );
    expect(await linhas("SELECT texto FROM cde.apontamento_comentario WHERE id = $1", [comentarioId])).toEqual([
      { texto: "Texto inicial" },
    ]);
  });

  it("recusa INSERT, UPDATE, DELETE e TRUNCATE em submissao_destino_apontamento quando submissão não está PENDENTE", async () => {
    // Enquanto PENDENTE, INSERT/UPDATE funcionam
    await linhas(
      `INSERT INTO cde.submissao_destino_apontamento (projeto_id, submissao_id, apontamento_id, destino, nova_visibilidade, novas_equipes_ids, novo_responsavel_id)
       VALUES ($1, $2, $3, 'LIBERAR_VISIBILIDADE', 'EQUIPES_SELECIONADAS', $4::uuid[], $5)`,
      [ria.id, subPendente, apId, [equipeEstId], bruno.usuario.id],
    );
    await linhas(
      `UPDATE cde.submissao_destino_apontamento SET destino = 'RESOLVER', nova_visibilidade = NULL, novas_equipes_ids = '{}'::uuid[], novo_responsavel_id = NULL
       WHERE submissao_id = $1 AND apontamento_id = $2`,
      [subPendente, apId],
    );
    await expect(linhas("TRUNCATE cde.submissao_destino_apontamento")).rejects.toThrow(/não podem ser truncados/);

    // Decide a submissão (APROVADA)
    await linhas(
      `UPDATE cde.submissao SET situacao = 'APROVADA', decidida_por = $1, decidida_em = $2 WHERE id = $3`,
      [ria.coordenador.usuario.id, INSTANTE, subPendente],
    );

    const outroApId = await inserirApontamento({ visibilidade: "INTERNO" });
    await expect(
      linhas(
        `INSERT INTO cde.submissao_destino_apontamento (projeto_id, submissao_id, apontamento_id, destino)
         VALUES ($1, $2, $3, 'RESOLVER')`,
        [ria.id, subPendente, outroApId],
      ),
    ).rejects.toThrow(/só podem ser gravados em um pedido pendente/);

    await expect(
      linhas(
        `UPDATE cde.submissao_destino_apontamento SET destino = 'LIBERAR_VISIBILIDADE', nova_visibilidade = 'TODAS_EQUIPES'
         WHERE submissao_id = $1 AND apontamento_id = $2`,
        [subPendente, apId],
      ),
    ).rejects.toThrow(/pedido já decidido não mudam/);

    await expect(
      linhas(
        `DELETE FROM cde.submissao_destino_apontamento WHERE submissao_id = $1 AND apontamento_id = $2`,
        [subPendente, apId],
      ),
    ).rejects.toThrow(/pedido já decidido não mudam/);
  });
});
