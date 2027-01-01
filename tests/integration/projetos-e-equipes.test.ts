import { describe, expect, it } from "vitest";
import { lerEmail } from "@/core/domain/usuario";
import { abrirProjeto, listarPessoas } from "@/core/use-cases/abrir-projeto";
import { alterarPerfil } from "@/core/use-cases/alterar-perfil";
import { criarProjeto } from "@/core/use-cases/criar-projeto";
import { alterarEquipe, criarEquipe, excluirEquipe } from "@/core/use-cases/gerenciar-equipes";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import { cancelarConvite } from "@/core/use-cases/convidar-membro";
import { codigoDoErro, diasDepois, VALIDADE_EM_DIAS } from "../apoio/cenario";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { cenario, consultar, fotografar } = usarBancoDeTeste();

const dadosDoProjeto = (emailDoCoordenador: string) => ({
  codigo: "RIA",
  nome: "Residencial Ipê",
  emailDoCoordenador,
  validadeDoConviteEmDias: VALIDADE_EM_DIAS,
});

describe("criarProjeto", () => {
  it("indicando a si mesmo, o administrador se torna coordenador, com as 7 disciplinas padrão (C19)", async () => {
    const admin = await cenario.administrador();
    const { projeto, tokenDoConvite } = await criarProjeto(admin.em(), dadosDoProjeto(" ADMIN@exemplo.com "));

    expect(tokenDoConvite).toBeNull();
    const { disciplinas, membros, convites } = await listarPessoas(admin.em(), projeto.id);
    expect(disciplinas.map(({ codigo, equipeId }) => [codigo, equipeId])).toEqual(
      ["ARQ", "ELE", "EST", "FUN", "HID", "INC", "PAI"].map((codigo) => [codigo, null]),
    );
    expect(membros.map(({ membro }) => [membro.usuarioId, membro.papel])).toEqual([[admin.usuario.id, "COORDENADOR"]]);
    expect(convites).toEqual([]);
  });

  it.each([
    ["sem conta", async () => undefined],
    ["com conta de e-mail não confirmado", () => cenario.conta("ana", false)],
  ])("indicando outro e-mail, %s, há um convite, e o administrador não vira membro (C19)", async (_, preparar) => {
    const admin = await cenario.administrador();
    await preparar();
    const { projeto, tokenDoConvite } = await criarProjeto(admin.em(), dadosDoProjeto("Ana@exemplo.com"));

    expect(tokenDoConvite).toMatch(/^[\w-]{43}$/);
    const { membros, convites } = await listarPessoas(admin.em(), projeto.id);
    expect(membros).toEqual([]);
    expect(convites).toMatchObject([
      { email: "ana@exemplo.com", papel: "COORDENADOR", equipeId: null, validoAte: diasDepois(VALIDADE_EM_DIAS) },
    ]);
  });

  it("indicando quem já tem e-mail confirmado, a pessoa entra na hora", async () => {
    const admin = await cenario.administrador();
    const ana = await cenario.conta("ana");
    const { projeto, tokenDoConvite } = await criarProjeto(admin.em(), dadosDoProjeto(ana.email));

    expect(tokenDoConvite).toBeNull();
    const { membros, convites } = await listarPessoas(ana.em(), projeto.id);
    expect(membros.map(({ membro }) => membro.usuarioId)).toEqual([ana.usuario.id]);
    expect(convites).toEqual([]);
  });

  it("recusa código repetido, sem gravar nada (C20)", async () => {
    const { em, email } = await cenario.administrador();
    await criarProjeto(em(), dadosDoProjeto(email));
    const antes = await fotografar();

    await expect(criarProjeto(em(), { ...dadosDoProjeto(email), nome: "Outro" })).rejects.toMatchObject({
      codigo: "CONFLITO",
      campo: "codigo",
    });
    expect(await fotografar()).toEqual(antes);
  });
});

describe("listarMeusProjetos (C21)", () => {
  it("devolve só os projetos com vínculo ativo, com papel e equipe", async () => {
    const ria = await cenario.projeto("RIA");
    const ipe = await cenario.projeto("IPE");
    const sol = await cenario.projeto("SOL");
    const estrutura = await cenario.equipe(ria, "Estrutura", ["EST"]);
    const ana = await cenario.membro(ria, "ana", "PROJETISTA", estrutura.id);
    await cenario.convidar(ipe, ana.email, "OBRA");
    await cenario.convidar(sol, ana.email);
    await removerMembro(sol.coordenador.em(), { projetoId: sol.id, membroId: await cenario.membroId(sol, ana) });

    const { projetos, podeCriarProjeto } = await listarMeusProjetos(ana.em());
    expect(podeCriarProjeto).toBe(false);
    expect(projetos.map(({ projeto, papel, equipe }) => [projeto.codigo, papel?.nome, equipe])).toEqual([
      ["IPE", "Obra", null],
      ["RIA", "Projetista", "Estrutura"],
    ]);
  });

  it("para o administrador, devolve todos, com o papel vazio onde não é membro", async () => {
    await cenario.projeto("RIA");
    const admin = await cenario.administrador();
    await criarProjeto(admin.em(), { ...dadosDoProjeto(admin.email), codigo: "IPE" });

    const { projetos, podeCriarProjeto } = await listarMeusProjetos(admin.em());
    expect(podeCriarProjeto).toBe(true);
    expect(projetos.map(({ projeto, papel }) => [projeto.codigo, papel?.nome ?? null])).toEqual([
      ["RIA", null],
      ["IPE", "Coordenador"],
    ]);
  });

  it("conta sem convite não vê nenhum", async () => {
    await cenario.projeto("RIA");
    expect(await listarMeusProjetos((await cenario.conta("ana")).em())).toEqual({
      projetos: [],
      podeCriarProjeto: false,
    });
  });
});

describe("gerenciarEquipes", () => {
  it("criar exige disciplina, e a de outra equipe devolve CONFLITO com o nome dela (C22)", async () => {
    const ria = await cenario.projeto("RIA");
    await cenario.equipe(ria, "Estrutura", ["EST", "FUN"]);
    const antes = await fotografar();
    const criar = (disciplinas: string[], nome = "Fundações") =>
      criarEquipe(ria.coordenador.em(), { projetoId: ria.id, nome, disciplinas });

    await expect(criar([])).rejects.toMatchObject({ codigo: "INVALIDO", campo: "disciplinas" });
    await expect(criar([ria.disciplinas.ARQ, ria.disciplinas.FUN])).rejects.toMatchObject({
      codigo: "CONFLITO",
      campo: "disciplinas",
      message: expect.stringContaining("à equipe Estrutura"),
    });
    await expect(criar([ria.disciplinas.ARQ], "Estrutura")).rejects.toMatchObject({
      codigo: "CONFLITO",
      campo: "nome",
    });
    expect(await fotografar()).toEqual(antes);
  });

  it("não aceita disciplina de outro projeto", async () => {
    const ria = await cenario.projeto("RIA");
    const ipe = await cenario.projeto("IPE");
    const criar = criarEquipe(ria.coordenador.em(), {
      projetoId: ria.id,
      nome: "Estrutura",
      disciplinas: [ipe.disciplinas.EST],
    });
    expect(await codigoDoErro(criar)).toBe("NAO_ENCONTRADO");
  });

  it("alterar troca o nome e as disciplinas, e libera as que saem", async () => {
    const ria = await cenario.projeto("RIA");
    const { id: equipeId } = await cenario.equipe(ria, "Estrutura", ["EST", "FUN"]);
    await alterarEquipe(ria.coordenador.em(), {
      projetoId: ria.id,
      equipeId,
      nome: "Cálculo",
      disciplinas: [ria.disciplinas.EST, ria.disciplinas.INC],
      origem: { nome: "Estrutura", disciplinas: [ria.disciplinas.EST, ria.disciplinas.FUN] },
    });

    const { equipes, disciplinas } = await listarPessoas(ria.coordenador.em(), ria.id);
    expect(equipes.map(({ equipe }) => equipe.nome)).toEqual(["Cálculo"]);
    expect(equipes[0].disciplinas.map(({ codigo }) => codigo)).toEqual(["EST", "INC"]);
    expect(disciplinas.find(({ codigo }) => codigo === "FUN")?.equipeId).toBeNull();
  });

  it("não exclui com membro ativo ou convite pendente, mesmo vencido (C23)", async () => {
    const ria = await cenario.projeto("RIA");
    const { id: equipeId } = await cenario.equipe(ria, "Estrutura", ["EST", "FUN"]);
    const vencido = ria.coordenador.em(diasDepois(VALIDADE_EM_DIAS));
    const excluir = () => codigoDoErro(excluirEquipe(vencido, { projetoId: ria.id, equipeId }));

    const ana = await cenario.membro(ria, "ana", "PROJETISTA", equipeId);
    expect(await excluir()).toBe("CONFLITO");
    await removerMembro(ria.coordenador.em(), { projetoId: ria.id, membroId: ana.membroId });

    const { convite } = await cenario.convidar(ria, "bia@exemplo.com", "PROJETISTA", equipeId);
    expect(await excluir()).toBe("CONFLITO");
    await cancelarConvite(ria.coordenador.em(), { projetoId: ria.id, conviteId: convite.id });

    expect(await excluir()).toBeNull();
    const { equipes, disciplinas } = await listarPessoas(ria.coordenador.em(), ria.id);
    expect(equipes).toEqual([]);
    expect(disciplinas.filter((d) => d.equipeId !== null)).toEqual([]);

    expect(await consultar("SELECT nome, encerrada_em FROM cde.equipe")).toEqual([
      { nome: "Estrutura", encerrada_em: diasDepois(VALIDADE_EM_DIAS) },
    ]);
    expect(await consultar("SELECT equipe_id FROM cde.membro WHERE id = $1", [ana.membroId])).toEqual([
      { equipe_id: equipeId },
    ]);
  });

  it("equipe excluída some das escolhas, e o nome pode ser usado de novo", async () => {
    const ria = await cenario.projeto("RIA");
    const { id: equipeId } = await cenario.equipe(ria, "Estrutura", ["EST"]);
    await excluirEquipe(ria.coordenador.em(), { projetoId: ria.id, equipeId });

    expect(await codigoDoErro(cenario.convidar(ria, "ana@exemplo.com", "PROJETISTA", equipeId))).toBe("NAO_ENCONTRADO");
    expect(await codigoDoErro(excluirEquipe(ria.coordenador.em(), { projetoId: ria.id, equipeId }))).toBe(
      "NAO_ENCONTRADO",
    );
    expect(await codigoDoErro(cenario.equipe(ria, "Estrutura", ["EST"]))).toBeNull();
  });
});

describe("abrirProjeto", () => {
  it("resolve papel, menu, abas e ações de quem abre", async () => {
    const ria = await cenario.projeto("RIA");
    const leitor = await cenario.membro(ria, "leitor");
    const admin = await cenario.administrador();
    const abrir = async (pessoa: typeof admin) => {
      const { papel, menu, abas, allowedActions } = await abrirProjeto(pessoa.em(), { projetoId: ria.id });
      return [papel?.valor ?? null, menu.map(({ tela }) => tela), abas.length, allowedActions.convidar.permitida];
    };

    expect(await abrir(ria.coordenador)).toEqual([
      "COORDENADOR",
      ["DOCUMENTOS", "APROVACOES", "APONTAMENTOS", "AUDITORIA", "CONFIGURACOES"],
      7,
      true,
    ]);
    expect(await abrir(leitor)).toEqual(["LEITOR", ["DOCUMENTOS"], 0, false]);
    expect(await abrir(admin)).toEqual([null, ["CONFIGURACOES"], 3, true]);
  });

  it("tela fora do alcance é inexistente", async () => {
    const ria = await cenario.projeto("RIA");
    const leitor = await cenario.membro(ria, "leitor");
    const admin = await cenario.administrador();
    const abrir = (pessoa: typeof admin, tela: "DOCUMENTOS" | "PROJETO" | "PERMISSOES") =>
      codigoDoErro(abrirProjeto(pessoa.em(), { projetoId: ria.id, tela }));

    expect(await abrir(leitor, "DOCUMENTOS")).toBeNull();
    expect(await abrir(leitor, "PROJETO")).toBe("NAO_ENCONTRADO");
    expect(await abrir(admin, "PROJETO")).toBeNull();
    expect(await abrir(admin, "PERMISSOES")).toBe("NAO_ENCONTRADO");
    expect(await abrir(admin, "DOCUMENTOS")).toBe("NAO_ENCONTRADO");
    expect(await codigoDoErro(listarPessoas(leitor.em(), ria.id))).toBe("NAO_ENCONTRADO");
  });
});

describe("alterarPerfil", () => {
  it("muda só o nome", async () => {
    const ana = await cenario.conta("ana");
    expect(await alterarPerfil(ana.em(), { nome: "  Ana   Lima " })).toEqual({ ...ana.usuario, nome: "Ana Lima" });
    expect(await consultar("SELECT nome, email FROM cde.usuario")).toEqual([
      { nome: "Ana Lima", email: lerEmail(ana.email) },
    ]);
    expect(await codigoDoErro(alterarPerfil(ana.em(), { nome: " " }))).toBe("INVALIDO");
  });
});
