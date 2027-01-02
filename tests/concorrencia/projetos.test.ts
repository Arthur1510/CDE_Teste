import { describe, expect, it } from "vitest";
import { ErroDeDominio } from "@/core/domain/erros";
import { aceitarConvite } from "@/core/use-cases/aceitar-convite";
import { alterarMembro, removerMembro } from "@/core/use-cases/alterar-membro";
import { alterarPerfil, alterarResumoPorEmail } from "@/core/use-cases/alterar-perfil";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
import { cancelarConvite, renovarConvite } from "@/core/use-cases/convidar-membro";
import { criarProjeto } from "@/core/use-cases/criar-projeto";
import { excluirEquipe } from "@/core/use-cases/gerenciar-equipes";
import { abrirBancoNuvem } from "@/infra/db/conexao-nuvem";
import { AGORA, codigoDoErro, VALIDADE_EM_DIAS } from "../apoio/cenario";
import { conferirFalhasDoBanco } from "../apoio/falhas-do-banco";
import { usarServidorDeTeste } from "./apoio/servidor";

const { banco, cenario, disputarProjeto } = usarServidorDeTeste();

/** "OK" ou o código do erro de domínio; qualquer outro erro, como um deadlock, aparece inteiro. */
const desfechos = (resultados: PromiseSettledResult<unknown>[]) =>
  resultados.map((resultado) => {
    if (resultado.status === "fulfilled") return "OK";
    return resultado.reason instanceof ErroDeDominio ? resultado.reason.codigo : String(resultado.reason);
  });

const membrosAtivos = async (projetoId: string, papel: string) =>
  (
    await banco<{ email: string }[]>`
      SELECT u.email FROM cde.membro m JOIN cde.usuario u ON u.id = m.usuario_id
      WHERE m.projeto_id = ${projetoId} AND m.papel = ${papel} AND m.encerrado_em IS NULL ORDER BY 1`
  ).map(({ email }) => email);

const totalDeEventos = async (projetoId: string, tipo: string) =>
  (
    await banco<{ total: number }[]>`
      SELECT count(*)::int AS total FROM cde.evento WHERE projeto_id = ${projetoId} AND tipo = ${tipo}`
  )[0].total;

describe("os dois últimos coordenadores saem ao mesmo tempo (C32)", () => {
  it("só uma saída é aceita", async () => {
    const projeto = await cenario.projeto("SAIDA");
    const ana = await cenario.membro(projeto, "saida-ana", "COORDENADOR");
    const { coordenador, id: projetoId } = projeto;
    const membroId = await cenario.membroId(projeto, coordenador);

    const resultados = await disputarProjeto(projetoId, [
      () => removerMembro(coordenador.em(), { projetoId, membroId }),
      () => removerMembro(ana.em(), { projetoId, membroId: ana.membroId }),
    ]);

    expect(desfechos(resultados).sort()).toEqual(["CONFLITO", "OK"]);
    expect(await membrosAtivos(projetoId, "COORDENADOR")).toHaveLength(1);
    expect(await totalDeEventos(projetoId, "MEMBRO_REMOVIDO")).toBe(1);
  });

  it("nem um saindo enquanto o outro muda de papel", async () => {
    const projeto = await cenario.projeto("TROCA");
    const ana = await cenario.membro(projeto, "troca-ana", "COORDENADOR");
    const { coordenador, id: projetoId } = projeto;
    const membroId = await cenario.membroId(projeto, coordenador);

    const resultados = await disputarProjeto(projetoId, [
      () => removerMembro(coordenador.em(), { projetoId, membroId }),
      () => alterarMembro(ana.em(), { projetoId, membroId: ana.membroId, papel: "OBRA" }),
    ]);

    expect(desfechos(resultados).sort()).toEqual(["CONFLITO", "OK"]);
    expect(await membrosAtivos(projetoId, "COORDENADOR")).toHaveLength(1);
  });
});

describe("dois aceites simultâneos do mesmo convite (C33)", () => {
  it("criam um só membro", async () => {
    const projeto = await cenario.projeto("LINK");
    const { token } = await cenario.convidar(projeto, "link-ana@exemplo.com");
    const ana = await cenario.conta("link-ana", false);

    const resultados = await disputarProjeto(projeto.id, [
      () => aceitarConvite(ana.em(), token!),
      () => aceitarConvite(ana.em(), token!),
    ]);

    expect(desfechos(resultados).sort()).toEqual(["NAO_ENCONTRADO", "OK"]);
    expect(await membrosAtivos(projeto.id, "LEITOR")).toEqual([ana.email]);
    expect(await totalDeEventos(projeto.id, "CONVITE_ACEITO")).toBe(1);
  });

  it("pelo link e pela confirmação do e-mail, também", async () => {
    const projeto = await cenario.projeto("MISTO");
    const { token } = await cenario.convidar(projeto, "misto-ana@exemplo.com");
    const ana = await cenario.conta("misto-ana", false);

    const resultados = await disputarProjeto(projeto.id, [
      () => aceitarConvite(ana.em(), token!),
      () => cenario.conta("misto-ana"),
    ]);

    expect(desfechos(resultados)).toEqual(["OK", "OK"]);
    expect(await membrosAtivos(projeto.id, "LEITOR")).toEqual([ana.email]);
    expect(await totalDeEventos(projeto.id, "CONVITE_ACEITO")).toBe(1);
  });
});

describe("a permissão é conferida depois da trava", () => {
  it("quem acabou de perder o papel não conclui a ação", async () => {
    const projeto = await cenario.projeto("PERDA");
    const ana = await cenario.membro(projeto, "perda-ana", "COORDENADOR");
    const { coordenador, id: projetoId } = projeto;

    const resultados = await disputarProjeto(projetoId, [
      () => alterarMembro(coordenador.em(), { projetoId, membroId: ana.membroId, papel: "LEITOR" }),
      () => cenario.convidar({ ...projeto, coordenador: ana }, "perda-bia@exemplo.com"),
    ]);

    expect(desfechos(resultados)).toEqual(["OK", "NEGADO"]);
    expect(await banco`SELECT id FROM cde.convite WHERE email = 'perda-bia@exemplo.com'`).toHaveLength(0);
  });

  it("a equipe não é excluída enquanto recebe um convite", async () => {
    const projeto = await cenario.projeto("EQUIPE");
    const equipe = await cenario.equipe(projeto, "Estrutura", ["EST"]);

    const resultados = await disputarProjeto(projeto.id, [
      () => cenario.convidar(projeto, "equipe-ana@exemplo.com", "PROJETISTA", equipe.id),
      () => excluirEquipe(projeto.coordenador.em(), { projetoId: projeto.id, equipeId: equipe.id }),
    ]);
    expect(desfechos(resultados)).toEqual(["OK", "CONFLITO"]);
  });
});

describe("uma só ordem de travas", () => {
  it("aceitar um convite e geri-lo ao mesmo tempo não causa deadlock", async () => {
    const projeto = await cenario.projeto("ORDEM");
    const { token, convite } = await cenario.convidar(projeto, "ordem-ana@exemplo.com");
    const alvo = { projetoId: projeto.id, conviteId: convite.id };
    const ana = await cenario.conta("ordem-ana", false);

    // Quem gere fica na frente da fila: se o aceite travasse o convite primeiro, um esperaria pelo outro.
    const resultados = await disputarProjeto(projeto.id, [
      () => renovarConvite(projeto.coordenador.em(), { ...alvo, validadeEmDias: VALIDADE_EM_DIAS }),
      () => aceitarConvite(ana.em(), token!),
      () => cenario.conta("ordem-ana"),
      () => cancelarConvite(projeto.coordenador.em(), alvo),
    ]);

    expect(desfechos(resultados)).toEqual(["OK", "NAO_ENCONTRADO", "OK", "CONFLITO"]);
    expect(await membrosAtivos(projeto.id, "LEITOR")).toEqual([ana.email]);
  });

  it("confirmar o e-mail enquanto a mesma pessoa age no projeto também não", async () => {
    const projeto = await cenario.projeto("CONTA");
    const ana = await cenario.conta("conta-ana", false);
    // Administradora, ela pode agir em um projeto para o qual ainda tem um convite pendente.
    await concederAdministrador({ unitOfWork: ana.em().unitOfWork, agora: AGORA }, ana.email);
    await cenario.convidar(projeto, ana.email);

    const resultados = await disputarProjeto(projeto.id, [
      () => cenario.convidar({ ...projeto, coordenador: ana }, "conta-bia@exemplo.com"),
      () => cenario.conta("conta-ana"),
    ]);

    expect(desfechos(resultados)).toEqual(["OK", "OK"]);
    expect(await membrosAtivos(projeto.id, "LEITOR")).toEqual([ana.email]);
  });

  it("muitas ações simultâneas, em vários projetos, terminam sem deadlock e sem sobras", async () => {
    const projetos = await Promise.all(["CARGA1", "CARGA2", "CARGA3"].map((codigo) => cenario.projeto(codigo)));
    const nomes = Array.from({ length: 8 }, (_, i) => `carga-${i}`);
    const convites = await Promise.all(
      projetos.flatMap((projeto) =>
        nomes.map(async (nome) => ({ projeto, nome, ...(await cenario.convidar(projeto, `${nome}@exemplo.com`)) })),
      ),
    );
    const pessoas = new Map(
      await Promise.all(nomes.map(async (nome) => [nome, await cenario.conta(nome, false)] as const)),
    );

    const resultados = await Promise.allSettled([
      ...nomes.map((nome) => cenario.conta(nome)),
      ...convites.map(({ nome, token }) => aceitarConvite(pessoas.get(nome)!.em(), token!)),
      ...convites
        .filter((_, i) => i % 2 === 0)
        .map(({ projeto, convite }) =>
          renovarConvite(projeto.coordenador.em(), {
            projetoId: projeto.id,
            conviteId: convite.id,
            validadeEmDias: VALIDADE_EM_DIAS,
          }),
        ),
    ]);

    expect(desfechos(resultados).filter((d) => !["OK", "NAO_ENCONTRADO", "CONFLITO"].includes(d))).toEqual([]);
    for (const { id } of projetos) {
      expect(await membrosAtivos(id, "LEITOR")).toEqual(nomes.map((nome) => `${nome}@exemplo.com`));
      expect(await totalDeEventos(id, "CONVITE_ACEITO")).toBe(nomes.length);
    }
  });
});

describe("contas", () => {
  it("duas requisições simultâneas da mesma conta nova criam um só usuário", async () => {
    const contas = await Promise.all(Array.from({ length: 5 }, () => cenario.conta("gemea")));
    expect(new Set(contas.map(({ usuario }) => usuario.id)).size).toBe(1);
  });

  it("alterar o perfil não desfaz a marca de administrador concedida ao mesmo tempo", async () => {
    for (let i = 0; i < 10; i++) {
      const pessoa = await cenario.conta(`perfil-${i}`);
      const contexto = pessoa.em();
      await Promise.all([
        alterarPerfil(contexto, { nome: "Novo nome" }),
        concederAdministrador({ unitOfWork: contexto.unitOfWork, agora: AGORA }, pessoa.email),
      ]);
      const [linha] = await banco`SELECT nome, admin_geral FROM cde.usuario WHERE id = ${pessoa.usuario.id}`;
      expect(linha).toEqual({ nome: "Novo nome", admin_geral: true });
    }
  });

  it("o nome e a preferência do resumo, salvos ao mesmo tempo, ficam os dois", async () => {
    for (let i = 0; i < 10; i++) {
      const pessoa = await cenario.conta(`preferencia-${i}`);
      await Promise.all([
        alterarPerfil(pessoa.em(), { nome: "Novo nome" }),
        alterarResumoPorEmail(pessoa.em(), { resumoPorEmail: false }),
      ]);
      const [linha] = await banco`SELECT nome, resumo_por_email FROM cde.usuario WHERE id = ${pessoa.usuario.id}`;
      expect(linha).toEqual({ nome: "Novo nome", resumo_por_email: false });
    }
  });
});

describe("os mesmos repositórios no PostgreSQL da nuvem", () => {
  it("unicidade vira CONFLITO, e a auditoria é gravada como objeto e é imutável", async () => {
    const { id } = await cenario.projeto("NUVEM");
    const admin = await cenario.administrador();
    const repetido = criarProjeto(admin.em(), {
      codigo: "NUVEM",
      nome: "Outro",
      emailDoCoordenador: admin.email,
      validadeDoConviteEmDias: VALIDADE_EM_DIAS,
    });
    expect(await codigoDoErro(repetido)).toBe("CONFLITO");

    const eventos = await banco`
      SELECT jsonb_typeof(depois) AS formato, depois->>'codigo' AS codigo, ocorrido_em::text AS instante
      FROM cde.evento WHERE projeto_id = ${id}`;
    expect(eventos.map((evento) => ({ ...evento }))).toEqual([
      { formato: "object", codigo: "NUVEM", instante: expect.stringMatching(/^2027-01-10/) },
    ]);
    await expect(banco`TRUNCATE cde.evento`).rejects.toThrow(/auditoria é imutável/);
  });

  it("a falha do banco diz o que falhou, sem os valores recebidos", async () => {
    await conferirFalhasDoBanco((await cenario.administrador()).em().unitOfWork);
  });

  it("sem `sslmode` na URL, exige TLS em vez de enviar a senha em texto aberto", async () => {
    const semTls = new URL(process.env.TEST_DATABASE_URL!);
    semTls.searchParams.delete("sslmode");
    const conexao = abrirBancoNuvem(semTls.href);
    await expect(conexao`SELECT 1`).rejects.toThrow();
    await conexao.end();
  });
});
