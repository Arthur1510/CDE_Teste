import { describe, expect, it } from "vitest";
import { lerEmail } from "@/core/domain/usuario";
import { abrirProjeto, listarPessoas } from "@/core/use-cases/abrir-projeto";
import { aceitarConvite, consultarConvite } from "@/core/use-cases/aceitar-convite";
import { alterarMembro, removerMembro } from "@/core/use-cases/alterar-membro";
import { alterarProjeto } from "@/core/use-cases/alterar-projeto";
import { cancelarConvite, renovarConvite } from "@/core/use-cases/convidar-membro";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { sincronizarConta } from "@/core/use-cases/sincronizar-conta";
import { AGORA, codigoDoErro, diasDepois, VALIDADE_EM_DIAS, type Pessoa } from "../apoio/cenario";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { cenario, consultar, fotografar, unitOfWork } = usarBancoDeTeste();

const codigosDosProjetos = async (pessoa: Pessoa) =>
  (await listarMeusProjetos(pessoa.em())).projetos.map(({ projeto }) => projeto.codigo);

describe("convidarMembro", () => {
  it("quem não tem conta recebe um convite pendente, com o link uma única vez (C24)", async () => {
    const ria = await cenario.projeto("RIA");
    const { convite, token } = await cenario.convidar(ria, " Ana@Exemplo.com", "OBRA");

    expect(token).toMatch(/^[\w-]{43}$/);
    expect(convite).toEqual({
      id: expect.any(String),
      email: "ana@exemplo.com",
      papel: "OBRA",
      equipeId: null,
      situacao: "PENDENTE",
      validoAte: diasDepois(VALIDADE_EM_DIAS),
    });

    const pessoas = await listarPessoas(ria.coordenador.em(), ria.id);
    expect(pessoas.convites).toHaveLength(1);
    const [{ token_hash }] = await consultar<{ token_hash: string }>("SELECT token_hash FROM cde.convite");
    const tudo = JSON.stringify([pessoas, convite, await fotografar()]);
    expect(tudo).not.toContain(token);
    expect(JSON.stringify([pessoas, convite])).not.toContain(token_hash);
    expect(JSON.stringify([pessoas, convite])).not.toMatch(/token/i);
  });

  it("quem tem e-mail confirmado vira membro na hora, com o papel e a equipe do convite (C25)", async () => {
    const ria = await cenario.projeto("RIA");
    const estrutura = await cenario.equipe(ria, "Estrutura", ["EST"]);
    const ana = await cenario.conta("ana");
    const { token, convite } = await cenario.convidar(ria, ana.email, "PROJETISTA", estrutura.id);

    expect([token, convite.situacao]).toEqual([null, "ACEITO"]);
    const { membros, convites } = await listarPessoas(ria.coordenador.em(), ria.id);
    expect(membros.find(({ pessoa }) => pessoa.email === ana.email)?.membro).toMatchObject({
      usuarioId: ana.usuario.id,
      papel: "PROJETISTA",
      equipeId: estrutura.id,
    });
    expect(convites).toEqual([]);
  });

  it("recusa membro ativo e convite pendente repetido, mesmo vencido (C27)", async () => {
    const ria = await cenario.projeto("RIA");
    const porLink = await cenario.conta("bia", false);
    const { token } = await cenario.convidar(ria, porLink.email);
    await aceitarConvite(porLink.em(), token!);
    const ana = await cenario.membro(ria, "ana");
    await cenario.convidar(ria, "caio@exemplo.com");
    const antes = await fotografar();

    for (const email of [ana.email, porLink.email, "CAIO@exemplo.com"]) {
      for (const agora of [AGORA, diasDepois(VALIDADE_EM_DIAS)]) {
        await expect(cenario.convidar(ria, email, "OBRA", null, agora)).rejects.toMatchObject({
          codigo: "CONFLITO",
          campo: "email",
        });
      }
    }
    expect(await fotografar()).toEqual(antes);
  });

  it("um convite vencido bloqueia o novo também quando a pessoa já confirmou o e-mail", async () => {
    const ria = await cenario.projeto("RIA");
    await cenario.convidar(ria, "ana@exemplo.com");
    const depois = diasDepois(VALIDADE_EM_DIAS);
    await cenario.conta("ana", true, depois);

    expect(await codigoDoErro(cenario.convidar(ria, "ana@exemplo.com", "OBRA", null, depois))).toBe("CONFLITO");
  });

  it("quem saiu pode voltar, com um vínculo novo", async () => {
    const ria = await cenario.projeto("RIA");
    const ana = await cenario.membro(ria, "ana");
    await removerMembro(ria.coordenador.em(), { projetoId: ria.id, membroId: ana.membroId });
    await cenario.convidar(ria, ana.email, "OBRA");

    expect(await cenario.membroId(ria, ana)).not.toBe(ana.membroId);
  });

  it("não aceita equipe de outro projeto", async () => {
    const ria = await cenario.projeto("RIA");
    const ipe = await cenario.projeto("IPE");
    const alheia = await cenario.equipe(ipe, "Estrutura", ["EST"]);

    for (const equipeId of [alheia.id, "id-malformado"]) {
      expect(await codigoDoErro(cenario.convidar(ria, "ana@exemplo.com", "PROJETISTA", equipeId))).toBe(
        "NAO_ENCONTRADO",
      );
    }
  });
});

describe("sincronizarConta", () => {
  it("ao confirmar o e-mail, aceita todos os convites válidos e nenhum vencido ou cancelado (C26)", async () => {
    const [ria, ipe, sol, mar] = [
      await cenario.projeto("RIA"),
      await cenario.projeto("IPE"),
      await cenario.projeto("SOL"),
      await cenario.projeto("MAR"),
    ];
    await cenario.convidar(ria, "ana@exemplo.com");
    await cenario.convidar(ipe, "ana@exemplo.com", "OBRA");
    await cenario.convidar(sol, "ana@exemplo.com", "OBRA", null, diasDepois(-VALIDADE_EM_DIAS));
    const { convite } = await cenario.convidar(mar, "ana@exemplo.com");
    await cancelarConvite(mar.coordenador.em(), { projetoId: mar.id, conviteId: convite.id });
    await cenario.convidar(sol, "anabela@exemplo.com");

    const semProva = await cenario.conta("ana", false);
    expect(semProva.usuario.emailConfirmadoEm).toBeNull();
    expect(await codigosDosProjetos(semProva)).toEqual([]);

    const ana = await cenario.conta("ana");
    expect(ana.usuario).toEqual({ ...semProva.usuario, emailConfirmadoEm: AGORA });
    expect(await codigosDosProjetos(ana)).toEqual(["IPE", "RIA"]);
    expect(await consultar("SELECT situacao, count(*)::int AS total FROM cde.convite GROUP BY 1 ORDER BY 1")).toEqual([
      { situacao: "ACEITO", total: 2 },
      { situacao: "CANCELADO", total: 1 },
      { situacao: "PENDENTE", total: 2 },
    ]);
  });

  it("aceita na entrada seguinte o convite que ficou pendente, e repetir não muda mais nada", async () => {
    const ria = await cenario.projeto("RIA");
    await cenario.convidar(ria, "ana@exemplo.com", "LEITOR", null, diasDepois(-VALIDADE_EM_DIAS));
    const ana = await cenario.conta("ana");
    const { convites } = await listarPessoas(ria.coordenador.em(), ria.id);
    expect(convites.map(({ situacao }) => situacao)).toEqual(["VENCIDO"]);

    await renovarConvite(ria.coordenador.em(), {
      projetoId: ria.id,
      conviteId: convites[0].id,
      validadeEmDias: VALIDADE_EM_DIAS,
    });
    await cenario.conta("ana", false);
    expect(await codigosDosProjetos(ana)).toEqual(["RIA"]);

    const antes = await fotografar();
    await cenario.conta("ana", false, diasDepois(1));
    await cenario.conta("ana", true, diasDepois(1));
    expect(await fotografar()).toEqual(antes);
  });

  it("conta criada por link não aceita convites de outros projetos até confirmar o e-mail (C35)", async () => {
    const ria = await cenario.projeto("RIA");
    const ipe = await cenario.projeto("IPE");
    const { token } = await cenario.convidar(ria, "ana@exemplo.com");
    await cenario.convidar(ipe, "ana@exemplo.com");

    const ana = await cenario.conta("ana", false);
    await aceitarConvite(ana.em(), token!);
    await cenario.conta("ana", false);
    expect(await codigosDosProjetos(ana)).toEqual(["RIA"]);

    await cenario.conta("ana", true);
    expect(await codigosDosProjetos(ana)).toEqual(["IPE", "RIA"]);
  });

  it("não entrega a conta de um e-mail a outra identidade", async () => {
    await cenario.conta("ana");
    const antes = await fotografar();
    const outra = sincronizarConta(
      { unitOfWork, agora: AGORA },
      { identidade: "outra", email: lerEmail("ana@exemplo.com"), nome: "Outra", provouSerDonoDoEmail: true },
    );
    expect(await codigoDoErro(outra)).toBe("CONFLITO");
    expect(await fotografar()).toEqual(antes);
  });
});

describe("link do convite", () => {
  it("gerar um novo invalida o anterior (C27)", async () => {
    const ria = await cenario.projeto("RIA");
    const { convite, token: anterior } = await cenario.convidar(ria, "ana@exemplo.com");
    const depois = diasDepois(VALIDADE_EM_DIAS + 3);
    const { token, convite: renovado } = await renovarConvite(ria.coordenador.em(depois), {
      projetoId: ria.id,
      conviteId: convite.id,
      validadeEmDias: VALIDADE_EM_DIAS,
    });
    expect(renovado).toEqual({ ...convite, validoAte: diasDepois(2 * VALIDADE_EM_DIAS + 3) });

    const ana = await cenario.conta("ana", false);
    expect(await codigoDoErro(aceitarConvite(ana.em(depois), anterior!))).toBe("NAO_ENCONTRADO");
    expect(await aceitarConvite(ana.em(depois), token)).toEqual({ projetoId: ria.id });
  });

  it("vincula só ao projeto do convite, e usá-lo de novo não altera nada (C28)", async () => {
    const ria = await cenario.projeto("RIA");
    const ipe = await cenario.projeto("IPE");
    const estrutura = await cenario.equipe(ria, "Estrutura", ["EST"]);
    const { token } = await cenario.convidar(ria, "ana@exemplo.com", "PROJETISTA", estrutura.id);
    await cenario.convidar(ipe, "ana@exemplo.com");
    const ana = await cenario.conta("ana", false);

    await aceitarConvite(ana.em(), token!);
    const { projetos } = await listarMeusProjetos(ana.em());
    expect(projetos.map(({ projeto, papel, equipe }) => [projeto.codigo, papel?.valor, equipe])).toEqual([
      ["RIA", "PROJETISTA", "Estrutura"],
    ]);

    const antes = await fotografar();
    expect(await codigoDoErro(aceitarConvite(ana.em(), token!))).toBe("NAO_ENCONTRADO");
    expect(await fotografar()).toEqual(antes);

    await removerMembro(ria.coordenador.em(), { projetoId: ria.id, membroId: await cenario.membroId(ria, ana) });
    expect(await codigoDoErro(aceitarConvite(ana.em(), token!))).toBe("NAO_ENCONTRADO");
    expect(await codigosDosProjetos(ana)).toEqual([]);
  });

  it("aberto na conta de outro e-mail, é negado e não altera nada (C37)", async () => {
    const ria = await cenario.projeto("RIA");
    const { token } = await cenario.convidar(ria, "ana@exemplo.com");
    const outra = await cenario.conta("bia");
    const antes = await fotografar();

    expect(await codigoDoErro(aceitarConvite(outra.em(), token!))).toBe("NEGADO");
    expect(await fotografar()).toEqual(antes);
  });

  it("consultar mostra o convite válido; vencido, usado, cancelado e inexistente respondem o mesmo", async () => {
    const ria = await cenario.projeto("RIA");
    const estrutura = await cenario.equipe(ria, "Estrutura", ["EST"]);
    const consultarEm = (token: string, agora = AGORA) => consultarConvite({ unitOfWork, agora }, token);
    const { token } = await cenario.convidar(ria, "ana@exemplo.com", "PROJETISTA", estrutura.id);
    const cancelado = await cenario.convidar(ria, "bia@exemplo.com");
    await cancelarConvite(ria.coordenador.em(), { projetoId: ria.id, conviteId: cancelado.convite.id });

    expect(await consultarEm(token!)).toMatchObject({
      email: "ana@exemplo.com",
      projeto: "Projeto RIA",
      papel: { nome: "Projetista" },
      equipe: "Estrutura",
    });
    expect(await codigoDoErro(consultarEm(token!, diasDepois(VALIDADE_EM_DIAS)))).toBe("NAO_ENCONTRADO");
    expect(await codigoDoErro(consultarEm(cancelado.token!))).toBe("NAO_ENCONTRADO");
    expect(await codigoDoErro(consultarEm("inexistente"))).toBe("NAO_ENCONTRADO");
    await aceitarConvite((await cenario.conta("ana", false)).em(), token!);
    expect(await codigoDoErro(consultarEm(token!))).toBe("NAO_ENCONTRADO");
  });
});

describe("alterarMembro (C29)", () => {
  it("papel, equipe e remoção valem já na requisição seguinte da pessoa", async () => {
    const ria = await cenario.projeto("RIA");
    const estrutura = await cenario.equipe(ria, "Estrutura", ["EST"]);
    const ana = await cenario.membro(ria, "ana", "COORDENADOR");
    // O mesmo contexto do início ao fim: se algo do vínculo ficasse guardado, apareceria aqui.
    const requisicao = ana.em();
    const renomear = (nome: string) => codigoDoErro(alterarProjeto(requisicao, { projetoId: ria.id, nome }));
    const mudar = (papel: string, equipeId?: string) =>
      alterarMembro(ria.coordenador.em(), { projetoId: ria.id, membroId: ana.membroId, papel, equipeId });

    expect(await renomear("Primeiro")).toBeNull();

    await mudar("PROJETISTA", estrutura.id);
    expect(await renomear("Segundo")).toBe("NEGADO");
    expect((await listarMeusProjetos(requisicao)).projetos).toMatchObject([
      { projeto: { nome: "Primeiro" }, papel: { valor: "PROJETISTA" }, equipe: "Estrutura" },
    ]);

    const outra = await cenario.equipe(ria, "Elétrica", ["ELE"]);
    await mudar("PROJETISTA", outra.id);
    expect((await listarMeusProjetos(requisicao)).projetos).toMatchObject([{ equipe: "Elétrica" }]);

    await removerMembro(ria.coordenador.em(), { projetoId: ria.id, membroId: ana.membroId });
    expect(await renomear("Terceiro")).toBe("NAO_ENCONTRADO");
    expect(await codigoDoErro(abrirProjeto(requisicao, { projetoId: ria.id }))).toBe("NAO_ENCONTRADO");
    expect((await listarMeusProjetos(requisicao)).projetos).toEqual([]);
  });

  it("o único coordenador não sai nem muda de papel, nem por ação do administrador", async () => {
    const ria = await cenario.projeto("RIA");
    const admin = await cenario.administrador();
    const alvo = { projetoId: ria.id, membroId: await cenario.membroId(ria, ria.coordenador) };
    const antes = await fotografar();

    for (const pessoa of [admin, ria.coordenador]) {
      expect(await codigoDoErro(removerMembro(pessoa.em(), alvo))).toBe("CONFLITO");
      expect(await codigoDoErro(alterarMembro(pessoa.em(), { ...alvo, papel: "OBRA" }))).toBe("CONFLITO");
    }
    expect(await fotografar()).toEqual(antes);
  });

  it("não alcança membro de outro projeto", async () => {
    const ria = await cenario.projeto("RIA");
    const ipe = await cenario.projeto("IPE");
    const { membroId } = await cenario.membro(ipe, "ana");
    const alvo = { projetoId: ria.id, membroId };

    expect(await codigoDoErro(removerMembro(ria.coordenador.em(), alvo))).toBe("NAO_ENCONTRADO");
    expect(await codigoDoErro(alterarMembro(ria.coordenador.em(), { ...alvo, papel: "OBRA" }))).toBe("NAO_ENCONTRADO");
  });
});
