import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { consultar } = usarBancoDeTeste();

const INSTANTE = "2027-01-10T12:00:00Z";
const HASH = "a".repeat(64);

/** Grava a linha e devolve o seu `id`; nas colunas omitidas vale o padrão do banco. */
async function inserir(tabela: string, linha: Record<string, unknown>): Promise<string> {
  const completa = { id: randomUUID(), ...linha };
  const colunas = Object.keys(completa);
  const [{ id }] = await consultar<{ id: string }>(
    `INSERT INTO cde.${tabela} (${colunas.join(", ")}) VALUES (${colunas.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`,
    Object.values(completa),
  );
  return id;
}

const novoUsuario = (nome: string) =>
  inserir("usuario", { identidade_externa: nome, email: `${nome}@exemplo.com`, nome });
const novoProjeto = (codigo: string) =>
  inserir("projeto", { codigo, nome: codigo, criado_em: INSTANTE, formatos_aceitos: ["PDF"] });
const novaEquipe = (projeto_id: string, nome: string) => inserir("equipe", { projeto_id, nome });

const novoMembro = (linha: Record<string, unknown>) =>
  inserir("membro", { projeto_id: ria, usuario_id: ana, papel: "LEITOR", desde: INSTANTE, ...linha });
const novoConvite = (linha: Record<string, unknown>) =>
  inserir("convite", {
    projeto_id: ria,
    email: "bia@exemplo.com",
    papel: "LEITOR",
    token_hash: HASH,
    situacao: "PENDENTE",
    valido_ate: INSTANTE,
    criado_em: INSTANTE,
    ...linha,
  });
const novoEvento = async (linha: Record<string, unknown>) => {
  const completa = {
    tipo: "PROJETO_CRIADO",
    projeto_id: ria,
    ator_usuario_id: ana,
    alvo_tipo: "PROJETO",
    alvo_id: ria,
    ocorrido_em: INSTANTE,
    ...linha,
  };
  const colunas = Object.keys(completa);
  await consultar(
    `INSERT INTO cde.evento (${colunas.join(", ")}) VALUES (${colunas.map((_, i) => `$${i + 1}`).join(", ")})`,
    Object.values(completa),
  );
};

/** O nome da regra violada: provar só que "deu erro" deixaria passar uma recusa por outro motivo. */
const violada = (acao: Promise<unknown>): Promise<string> =>
  acao.then(
    () => "nenhuma",
    (erro: { constraint?: string; message: string }) => erro.constraint ?? erro.message,
  );

let ana: string;
let ria: string;
let ipe: string;
let estruturaDoRia: string;
let estruturaDoIpe: string;

beforeEach(async () => {
  ana = await novoUsuario("ana");
  ria = await novoProjeto("RIA");
  ipe = await novoProjeto("IPE");
  estruturaDoRia = await novaEquipe(ria, "Estrutura");
  estruturaDoIpe = await novaEquipe(ipe, "Estrutura");
});

describe("auditoria imutável (C14)", () => {
  beforeEach(() => novoEvento({}));

  it.each([
    ["UPDATE", "UPDATE cde.evento SET tipo = 'OUTRO'"],
    ["UPDATE sem linhas", "UPDATE cde.evento SET tipo = 'OUTRO' WHERE false"],
    ["DELETE", "DELETE FROM cde.evento"],
    ["TRUNCATE", "TRUNCATE cde.evento"],
    ["TRUNCATE em cascata", "TRUNCATE cde.projeto CASCADE"],
    ["DELETE do projeto", "DELETE FROM cde.projeto"],
  ])("recusa %s", async (_, comando) => {
    await expect(consultar(comando)).rejects.toThrow(/auditoria é imutável|violates foreign key/);
    expect(await consultar("SELECT tipo FROM cde.evento")).toEqual([{ tipo: "PROJETO_CRIADO" }]);
  });

  it("aceita projeto e ator nulos só na concessão de administrador", async () => {
    const deConta = { tipo: "ADMINISTRADOR_CONCEDIDO", projeto_id: null, ator_usuario_id: null };
    await novoEvento(deConta);

    expect(await violada(novoEvento({ projeto_id: null }))).toBe("evento_projeto_nulo_so_em_conta");
    expect(await violada(novoEvento({ ator_usuario_id: null }))).toBe("evento_ator_nulo_so_do_operador");
    expect(await violada(novoEvento({ ...deConta, projeto_id: ria }))).toBe("evento_projeto_nulo_so_em_conta");
    expect(await violada(novoEvento({ ...deConta, ator_usuario_id: ana }))).toBe("evento_ator_nulo_so_do_operador");
  });
});

describe("papel e equipe coerentes (C15)", () => {
  it.each([
    ["membro", novoMembro],
    ["convite", novoConvite],
  ])("em %s, só o projetista tem equipe", async (tabela, gravar) => {
    const regra = `${tabela}_papel_e_equipe`;
    expect(await violada(gravar({ papel: "PROJETISTA" }))).toBe(regra);
    for (const papel of ["COORDENADOR", "OBRA", "LEITOR"]) {
      expect(await violada(gravar({ papel, equipe_id: estruturaDoRia }))).toBe(regra);
    }
    expect(await violada(gravar({ papel: "ADMIN" }))).toBe(`${tabela}_papel_valido`);
    expect(await violada(gravar({ papel: "PROJETISTA", equipe_id: estruturaDoRia }))).toBe("nenhuma");
  });
});

describe("nada liga projetos diferentes (C16)", () => {
  it("em disciplina, membro e convite, a equipe é do mesmo projeto", async () => {
    const projetista = { papel: "PROJETISTA", equipe_id: estruturaDoIpe };
    const disciplina = { projeto_id: ria, codigo: "EST", nome: "Estrutura" };

    expect(await violada(inserir("disciplina", { ...disciplina, equipe_id: estruturaDoIpe }))).toBe(
      "disciplina_equipe_do_projeto",
    );
    expect(await violada(novoMembro(projetista))).toBe("membro_equipe_do_projeto");
    expect(await violada(novoConvite(projetista))).toBe("convite_equipe_do_projeto");

    const id = await inserir("disciplina", { ...disciplina, equipe_id: estruturaDoRia });
    expect(await violada(consultar("UPDATE cde.disciplina SET projeto_id = $1 WHERE id = $2", [ipe, id]))).toBe(
      "disciplina_equipe_do_projeto",
    );
  });

  it("equipe com vínculos não muda de projeto", async () => {
    await novoMembro({ papel: "PROJETISTA", equipe_id: estruturaDoRia });
    const mudar = consultar("UPDATE cde.equipe SET projeto_id = $1, nome = 'Outra' WHERE id = $2", [
      ipe,
      estruturaDoRia,
    ]);
    expect(await violada(mudar)).toBe("membro_equipe_do_projeto");
  });
});

describe("um vínculo ativo por pessoa e projeto (C17)", () => {
  it("aceita um encerrado e um ativo, e recusa dois ativos", async () => {
    await novoMembro({ encerrado_em: INSTANTE });
    await novoMembro({ encerrado_em: INSTANTE });
    await novoMembro({ papel: "OBRA" });
    expect(await violada(novoMembro({}))).toBe("membro_ativo_unico");

    await novoMembro({ projeto_id: ipe });
  });
});

describe("tabelas fechadas à API de dados (C18)", () => {
  it("todas as do schema têm RLS ligada, sem políticas", async () => {
    const tabelas = await consultar<{ nome: string; rls: boolean; politicas: number }>(`
      SELECT c.relname AS nome, c.relrowsecurity AS rls,
        (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS politicas
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'cde' AND c.relkind IN ('r', 'p')`);

    expect(tabelas.map(({ nome }) => nome)).toEqual(
      expect.arrayContaining(["usuario", "projeto", "disciplina", "equipe", "membro", "convite", "evento"]),
    );
    expect(tabelas.filter(({ rls, politicas }) => !rls || politicas > 0)).toEqual([]);
  });

  it("nenhuma tabela do CDE fica em `public`, que a API expõe", async () => {
    expect(await consultar("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")).toEqual([]);
  });
});

describe("unicidade e formato", () => {
  it("um convite pendente por e-mail em cada projeto, sem limitar os já resolvidos", async () => {
    const outroHash = () => randomUUID().replaceAll("-", "").repeat(2);
    await novoConvite({ situacao: "CANCELADO", token_hash: outroHash() });
    await novoConvite({ situacao: "ACEITO", token_hash: outroHash() });
    await novoConvite({ token_hash: outroHash() });
    await novoConvite({ projeto_id: ipe });

    expect(await violada(novoConvite({ token_hash: outroHash() }))).toBe("convite_pendente_unico");
    expect(await violada(novoConvite({ email: "caio@exemplo.com" }))).toBe("convite_token_unico");
  });

  it("recusa um token gravado no lugar do hash", async () => {
    expect(await violada(novoConvite({ token_hash: "x3Jq0-token-do-link_x3Jq0-token-do-link_abc" }))).toBe(
      "convite_token_em_hash",
    );
  });

  it("conta, projeto, disciplina e equipe não se repetem", async () => {
    const disciplina = { projeto_id: ria, codigo: "EST", nome: "Estrutura" };
    await inserir("disciplina", disciplina);

    expect(await violada(inserir("disciplina", disciplina))).toBe("disciplina_codigo_unico");
    expect(await violada(novoProjeto("RIA"))).toBe("projeto_codigo_unico");
    expect(await violada(novoProjeto("ria"))).toBe("projeto_codigo_formato");
    expect(await violada(novaEquipe(ria, "Estrutura"))).toBe("equipe_nome_unico");
    expect(await violada(novoUsuario("ana"))).toBe("usuario_identidade_unica");
    const mesmoEmail = { identidade_externa: "outra", email: "ana@exemplo.com", nome: "Ana" };
    expect(await violada(inserir("usuario", mesmoEmail))).toBe("usuario_email_unico");
    expect(await violada(inserir("usuario", { ...mesmoEmail, email: "ANA@exemplo.com" }))).toBe(
      "usuario_email_minusculo",
    );
  });
});

describe("equipe encerrada", () => {
  const encerrar = (id: string) => consultar("UPDATE cde.equipe SET encerrada_em = $1 WHERE id = $2", [INSTANTE, id]);

  it("não entra em disciplina, membro ou convite, e o nome volta a ficar livre", async () => {
    await encerrar(estruturaDoRia);
    const projetista = { papel: "PROJETISTA", equipe_id: estruturaDoRia };

    expect(await violada(novoMembro(projetista))).toBe("A equipe está encerrada.");
    expect(await violada(novoConvite(projetista))).toBe("A equipe está encerrada.");
    const disciplina = { projeto_id: ria, codigo: "EST", nome: "Estrutura", equipe_id: estruturaDoRia };
    expect(await violada(inserir("disciplina", disciplina))).toBe("A equipe está encerrada.");
    expect(await violada(novaEquipe(ria, "Estrutura"))).toBe("nenhuma");
  });

  it("só se encerra vazia, e o histórico mantém a equipe que tinha", async () => {
    const projetista = { papel: "PROJETISTA", equipe_id: estruturaDoRia };
    const emUso = /ainda tem disciplinas, membros ativos ou convites pendentes/;

    const membro = await novoMembro(projetista);
    expect(await violada(encerrar(estruturaDoRia))).toMatch(emUso);
    await consultar("UPDATE cde.membro SET encerrado_em = $1 WHERE id = $2", [INSTANTE, membro]);

    const convite = await novoConvite(projetista);
    expect(await violada(encerrar(estruturaDoRia))).toMatch(emUso);
    await consultar("UPDATE cde.convite SET situacao = 'CANCELADO' WHERE id = $1", [convite]);

    const disciplina = await inserir("disciplina", {
      projeto_id: ria,
      codigo: "EST",
      nome: "Estrutura",
      equipe_id: estruturaDoRia,
    });
    expect(await violada(encerrar(estruturaDoRia))).toMatch(emUso);
    await consultar("UPDATE cde.disciplina SET equipe_id = NULL WHERE id = $1", [disciplina]);

    await encerrar(estruturaDoRia);
    const reativar = consultar("UPDATE cde.membro SET encerrado_em = NULL WHERE id = $1", [membro]);
    expect(await violada(reativar)).toBe("A equipe está encerrada.");
    expect(await consultar("SELECT equipe_id FROM cde.membro UNION ALL SELECT equipe_id FROM cde.convite")).toEqual([
      { equipe_id: estruturaDoRia },
      { equipe_id: estruturaDoRia },
    ]);
  });
});
