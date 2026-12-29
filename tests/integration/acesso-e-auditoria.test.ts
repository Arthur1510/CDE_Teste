import { randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import type { EventoDeDominio } from "@/core/domain/eventos";
import { abrirProjeto, listarPessoas } from "@/core/use-cases/abrir-projeto";
import { aceitarConvite } from "@/core/use-cases/aceitar-convite";
import { alterarMembro, removerMembro } from "@/core/use-cases/alterar-membro";
import { alterarProjeto } from "@/core/use-cases/alterar-projeto";
import { concederAdministrador } from "@/core/use-cases/conceder-administrador";
import type { Contexto } from "@/core/use-cases/contexto";
import { cancelarConvite, convidarMembro, renovarConvite } from "@/core/use-cases/convidar-membro";
import { criarProjeto } from "@/core/use-cases/criar-projeto";
import { alterarEquipe, criarEquipe, excluirEquipe } from "@/core/use-cases/gerenciar-equipes";
import { AGORA, codigoDoErro, diasDepois, VALIDADE_EM_DIAS } from "../apoio/cenario";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { cenario, consultar, fotografar, unitOfWork } = usarBancoDeTeste();

const AMANHA = diasDepois(1);
const VALIDO_ATE = diasDepois(VALIDADE_EM_DIAS).toISOString();
const VALIDO_ATE_RENOVADO = diasDepois(VALIDADE_EM_DIAS + 1).toISOString();

/** Um projeto com tudo o que as ações abaixo precisam encontrar. */
async function montar() {
  const ria = await cenario.projeto("RIA");
  const admin = await cenario.administrador();
  const estrutura = await cenario.equipe(ria, "Estrutura", ["EST", "FUN"]);
  const vazia = await cenario.equipe(ria, "Elétrica", ["ELE"]);
  const projetista = await cenario.membro(ria, "projetista", "PROJETISTA", estrutura.id);
  const { convite, token } = await cenario.convidar(ria, "bia@exemplo.com", "PROJETISTA", estrutura.id);
  const bia = await cenario.conta("bia", false);
  return { ria, admin, estrutura, vazia, projetista, bia, conviteId: convite.id, token: token! };
}
type Montagem = Awaited<ReturnType<typeof montar>>;

type AcaoDeGestor = (contexto: Contexto, projetoId: string, m: Montagem) => Promise<unknown>;

const ACOES_DE_GESTOR = {
  PROJETO_RENOMEADO: (contexto, projetoId) => alterarProjeto(contexto, { projetoId, nome: "Novo nome" }),
  EQUIPE_CRIADA: (contexto, projetoId, { ria }) =>
    criarEquipe(contexto, { projetoId, nome: "Hidráulica", disciplinas: [ria.disciplinas.HID] }),
  EQUIPE_ALTERADA: (contexto, projetoId, { ria, estrutura }) =>
    alterarEquipe(contexto, {
      projetoId,
      equipeId: estrutura.id,
      nome: "Cálculo",
      disciplinas: [ria.disciplinas.EST, ria.disciplinas.INC],
      origem: { nome: "Estrutura", disciplinas: [ria.disciplinas.EST, ria.disciplinas.FUN] },
    }),
  EQUIPE_EXCLUIDA: (contexto, projetoId, { vazia }) => excluirEquipe(contexto, { projetoId, equipeId: vazia.id }),
  CONVITE_CRIADO: (contexto, projetoId) =>
    convidarMembro(contexto, { projetoId, email: "caio@exemplo.com", papel: "OBRA", validadeEmDias: VALIDADE_EM_DIAS }),
  CONVITE_RENOVADO: (contexto, projetoId, { conviteId }) =>
    renovarConvite(contexto, { projetoId, conviteId, validadeEmDias: VALIDADE_EM_DIAS }),
  CONVITE_CANCELADO: (contexto, projetoId, { conviteId }) => cancelarConvite(contexto, { projetoId, conviteId }),
  MEMBRO_ALTERADO: (contexto, projetoId, { projetista }) =>
    alterarMembro(contexto, { projetoId, membroId: projetista.membroId, papel: "LEITOR" }),
  MEMBRO_REMOVIDO: (contexto, projetoId, { projetista }) =>
    removerMembro(contexto, { projetoId, membroId: projetista.membroId }),
} satisfies Partial<Record<EventoDeDominio["tipo"], AcaoDeGestor>>;

const doGestor = (acao: AcaoDeGestor) => (m: Montagem) => acao(m.ria.coordenador.em(AMANHA), m.ria.id, m);

/** A lista do C30. Um tipo de evento sem ação impede a compilação. */
const ACOES: Record<EventoDeDominio["tipo"], (m: Montagem) => Promise<unknown>> = {
  PROJETO_CRIADO: ({ admin }) =>
    criarProjeto(admin.em(AMANHA), {
      codigo: "IPE",
      nome: "Ipê",
      emailDoCoordenador: admin.email,
      validadeDoConviteEmDias: VALIDADE_EM_DIAS,
    }),
  PROJETO_RENOMEADO: doGestor(ACOES_DE_GESTOR.PROJETO_RENOMEADO),
  EQUIPE_CRIADA: doGestor(ACOES_DE_GESTOR.EQUIPE_CRIADA),
  EQUIPE_ALTERADA: doGestor(ACOES_DE_GESTOR.EQUIPE_ALTERADA),
  EQUIPE_EXCLUIDA: doGestor(ACOES_DE_GESTOR.EQUIPE_EXCLUIDA),
  CONVITE_CRIADO: doGestor(ACOES_DE_GESTOR.CONVITE_CRIADO),
  CONVITE_RENOVADO: doGestor(ACOES_DE_GESTOR.CONVITE_RENOVADO),
  CONVITE_CANCELADO: doGestor(ACOES_DE_GESTOR.CONVITE_CANCELADO),
  CONVITE_ACEITO: ({ bia, token }) => aceitarConvite(bia.em(AMANHA), token),
  MEMBRO_ALTERADO: doGestor(ACOES_DE_GESTOR.MEMBRO_ALTERADO),
  MEMBRO_REMOVIDO: doGestor(ACOES_DE_GESTOR.MEMBRO_REMOVIDO),
  ADMINISTRADOR_CONCEDIDO: ({ bia }) => concederAdministrador({ unitOfWork, agora: AMANHA }, bia.email),
};

type Esperado = { ator: string | null; alvo: [tipo: string, id: unknown]; antes: unknown; depois: unknown };
const ESPERADOS: Record<EventoDeDominio["tipo"], (m: Montagem) => Esperado> = {
  PROJETO_CRIADO: ({ admin }) => ({
    ator: admin.usuario.id,
    alvo: ["PROJETO", expect.any(String)],
    antes: null,
    depois: {
      codigo: "IPE",
      nome: "Ipê",
      coordenador: { forma: "MEMBRO", membroId: expect.any(String), usuarioId: admin.usuario.id },
    },
  }),
  PROJETO_RENOMEADO: ({ ria }) => ({
    ator: ria.coordenador.usuario.id,
    alvo: ["PROJETO", ria.id],
    antes: { nome: "Projeto RIA" },
    depois: { nome: "Novo nome" },
  }),
  EQUIPE_CRIADA: ({ ria }) => ({
    ator: ria.coordenador.usuario.id,
    alvo: ["EQUIPE", expect.any(String)],
    antes: null,
    depois: { nome: "Hidráulica", disciplinas: ["HID"] },
  }),
  EQUIPE_ALTERADA: ({ ria, estrutura }) => ({
    ator: ria.coordenador.usuario.id,
    alvo: ["EQUIPE", estrutura.id],
    antes: { nome: "Estrutura", disciplinas: ["EST", "FUN"] },
    depois: { nome: "Cálculo", disciplinas: ["EST", "INC"] },
  }),
  EQUIPE_EXCLUIDA: ({ ria, vazia }) => ({
    ator: ria.coordenador.usuario.id,
    alvo: ["EQUIPE", vazia.id],
    antes: { nome: "Elétrica", disciplinas: ["ELE"] },
    depois: null,
  }),
  CONVITE_CRIADO: ({ ria }) => ({
    ator: ria.coordenador.usuario.id,
    alvo: ["CONVITE", expect.any(String)],
    antes: null,
    depois: {
      email: "caio@exemplo.com",
      papel: "OBRA",
      equipeId: null,
      situacao: "PENDENTE",
      validoAte: VALIDO_ATE_RENOVADO,
    },
  }),
  CONVITE_RENOVADO: ({ ria, estrutura, conviteId }) => ({
    ator: ria.coordenador.usuario.id,
    alvo: ["CONVITE", conviteId],
    antes: conviteDaBia(estrutura.id, "PENDENTE"),
    depois: { ...conviteDaBia(estrutura.id, "PENDENTE"), validoAte: VALIDO_ATE_RENOVADO },
  }),
  CONVITE_CANCELADO: ({ ria, estrutura, conviteId }) => ({
    ator: ria.coordenador.usuario.id,
    alvo: ["CONVITE", conviteId],
    antes: conviteDaBia(estrutura.id, "PENDENTE"),
    depois: conviteDaBia(estrutura.id, "CANCELADO"),
  }),
  CONVITE_ACEITO: ({ bia, estrutura, conviteId }) => ({
    ator: bia.usuario.id,
    alvo: ["CONVITE", conviteId],
    antes: conviteDaBia(estrutura.id, "PENDENTE"),
    depois: { ...conviteDaBia(estrutura.id, "ACEITO"), membroId: expect.any(String) },
  }),
  MEMBRO_ALTERADO: ({ ria, estrutura, projetista }) => ({
    ator: ria.coordenador.usuario.id,
    alvo: ["MEMBRO", projetista.membroId],
    antes: { usuarioId: projetista.usuario.id, papel: "PROJETISTA", equipeId: estrutura.id },
    depois: { usuarioId: projetista.usuario.id, papel: "LEITOR", equipeId: null },
  }),
  MEMBRO_REMOVIDO: ({ ria, estrutura, projetista }) => ({
    ator: ria.coordenador.usuario.id,
    alvo: ["MEMBRO", projetista.membroId],
    antes: { usuarioId: projetista.usuario.id, papel: "PROJETISTA", equipeId: estrutura.id },
    depois: null,
  }),
  ADMINISTRADOR_CONCEDIDO: ({ bia }) => ({
    ator: null,
    alvo: ["USUARIO", bia.usuario.id],
    antes: { adminGeral: false },
    depois: { adminGeral: true },
  }),
};

const conviteDaBia = (equipeId: string, situacao: string) => ({
  email: "bia@exemplo.com",
  papel: "PROJETISTA",
  equipeId,
  situacao,
  validoAte: VALIDO_ATE,
});

const TIPOS = Object.keys(ACOES) as EventoDeDominio["tipo"][];
const eventosDesde = (ultimo: number) =>
  consultar<{ id: number; tipo: string }>("SELECT * FROM cde.evento WHERE id > $1 ORDER BY id", [ultimo]);
const ultimoEvento = async () => (await eventosDesde(0)).at(-1)!.id;

describe("cada ação grava exatamente um evento (C30)", () => {
  it.each(TIPOS)("%s", async (tipo) => {
    const montagem = await montar();
    const ultimo = await ultimoEvento();
    await ACOES[tipo](montagem);

    const { ator, alvo, antes, depois } = ESPERADOS[tipo](montagem);
    const eventos = await eventosDesde(ultimo);
    expect(eventos).toEqual([
      {
        id: expect.any(Number),
        tipo,
        projeto_id: tipo === "ADMINISTRADOR_CONCEDIDO" ? null : expect.any(String),
        ator_usuario_id: ator,
        alvo_tipo: alvo[0],
        alvo_id: alvo[1],
        antes,
        depois,
        ocorrido_em: AMANHA,
      },
    ]);
  });

  it("convidar quem já confirmou o e-mail grava um evento por fato: criado e aceito", async () => {
    const { ria } = await montar();
    const caio = await cenario.conta("caio");
    const ultimo = await ultimoEvento();
    await cenario.convidar(ria, caio.email);

    expect(await eventosDesde(ultimo)).toMatchObject([
      { tipo: "CONVITE_CRIADO", ator_usuario_id: ria.coordenador.usuario.id, depois: { situacao: "PENDENTE" } },
      {
        tipo: "CONVITE_ACEITO",
        ator_usuario_id: ria.coordenador.usuario.id,
        depois: { situacao: "ACEITO", membroId: await cenario.membroId(ria, caio) },
      },
    ]);
  });

  it("nenhum evento guarda token, hash ou senha", async () => {
    const montagem = await montar();
    const hashes = await consultar<{ token_hash: string }>("SELECT token_hash FROM cde.convite");
    const renovado = (await renovarConvite(montagem.ria.coordenador.em(), {
      projetoId: montagem.ria.id,
      conviteId: montagem.conviteId,
      validadeEmDias: VALIDADE_EM_DIAS,
    })).token;
    await aceitarConvite(montagem.bia.em(), renovado);

    const eventos = JSON.stringify(await eventosDesde(0));
    for (const segredo of [montagem.token, renovado, ...hashes.map(({ token_hash }) => token_hash)]) {
      expect(eventos).not.toContain(segredo);
    }
    expect(eventos).not.toMatch(/token|hash|senha/i);
  });

  it("salvar sem mudar nada, ou conceder a quem já é administrador, não grava evento", async () => {
    const { ria, estrutura, projetista, admin } = await montar();
    const ultimo = await ultimoEvento();
    const gestor = ria.coordenador.em();
    await alterarProjeto(gestor, { projetoId: ria.id, nome: "Projeto RIA" });
    await alterarEquipe(gestor, {
      projetoId: ria.id,
      equipeId: estrutura.id,
      nome: "Estrutura",
      disciplinas: [ria.disciplinas.EST, ria.disciplinas.FUN],
      origem: { nome: "Estrutura", disciplinas: [ria.disciplinas.EST, ria.disciplinas.FUN] },
    });
    await alterarMembro(gestor, {
      projetoId: ria.id,
      membroId: projetista.membroId,
      papel: "PROJETISTA",
      equipeId: estrutura.id,
    });
    await concederAdministrador({ unitOfWork, agora: AGORA }, admin.email);

    expect(await eventosDesde(ultimo)).toEqual([]);
  });
});

describe("sem evento, sem alteração (C31)", () => {
  it.each(TIPOS)("%s é desfeito se o banco recusar o evento", async (tipo) => {
    const montagem = await montar();
    const antes = await fotografar();
    await consultar("ALTER TABLE cde.evento ADD CONSTRAINT falha_provocada CHECK (false) NOT VALID");
    try {
      await expect(ACOES[tipo](montagem)).rejects.toThrow(/falha_provocada/);
    } finally {
      await consultar("ALTER TABLE cde.evento DROP CONSTRAINT falha_provocada");
    }
    expect(await fotografar()).toEqual(antes);
  });
});

describe("falha inesperada do banco", () => {
  it("chega ao log sem os dados da consulta", async () => {
    const { ria } = await montar();
    await consultar("ALTER TABLE cde.convite ADD CONSTRAINT falha_provocada CHECK (false) NOT VALID");
    const erro = await cenario
      .convidar(ria, "sigilo@exemplo.com")
      .catch((motivo: unknown) => inspect(motivo, { depth: null, showHidden: true }))
      .finally(() => consultar("ALTER TABLE cde.convite DROP CONSTRAINT falha_provocada"));

    expect(erro).toContain("falha_provocada");
    expect(erro).not.toMatch(/sigilo|[0-9a-f]{64}/);
  });
});

describe("quem pode agir (C39 e C40)", () => {
  const acoes = Object.entries(ACOES_DE_GESTOR) as [string, AcaoDeGestor][];

  it.each(acoes)("%s: visível é NEGADO, fora do alcance é NAO_ENCONTRADO, e nada é gravado", async (_, acao) => {
    const montagem = await montar();
    const { ria } = montagem;
    const ipe = await cenario.projeto("IPE");
    const membros = [
      montagem.projetista,
      await cenario.membro(ria, "obra", "OBRA"),
      await cenario.membro(ria, "leitor", "LEITOR"),
    ];
    const antes = await fotografar();

    for (const membro of membros) {
      expect(await codigoDoErro(acao(membro.em(), ria.id, montagem))).toBe("NEGADO");
    }

    const mensagens = new Set<string>();
    for (const projetoId of [ria.id, randomUUID(), "id-malformado", ""]) {
      await acao(ipe.coordenador.em(), projetoId, montagem).then(
        () => expect.unreachable(),
        (erro) => {
          expect(erro).toMatchObject({ codigo: "NAO_ENCONTRADO" });
          mensagens.add(JSON.stringify(erro.dados));
        },
      );
    }
    expect(mensagens.size).toBe(1);
    expect(await fotografar()).toEqual(antes);
  });

  it.each(acoes)("%s: o administrador que não é membro também pode", async (_, acao) => {
    const montagem = await montar();
    expect(await codigoDoErro(acao(montagem.admin.em(), montagem.ria.id, montagem))).toBeNull();
  });

  it("só o administrador cria projeto", async () => {
    const { ria } = await montar();
    const antes = await fotografar();
    const criar = criarProjeto(ria.coordenador.em(), {
      codigo: "IPE",
      nome: "Ipê",
      emailDoCoordenador: ria.coordenador.email,
      validadeDoConviteEmDias: VALIDADE_EM_DIAS,
    });
    expect(await codigoDoErro(criar)).toBe("NEGADO");
    expect(await fotografar()).toEqual(antes);
  });

  it("sessão sem conta no CDE não está autenticada", async () => {
    const montagem = await montar();
    const contexto = { unitOfWork, identidade: "desconhecida", agora: AGORA };
    for (const [, acao] of acoes) {
      expect(await codigoDoErro(acao(contexto, montagem.ria.id, montagem))).toBe("NAO_AUTENTICADO");
    }
    expect(await codigoDoErro(abrirProjeto(contexto, { projetoId: montagem.ria.id }))).toBe("NAO_AUTENTICADO");
    expect(await codigoDoErro(aceitarConvite(contexto, montagem.token))).toBe("NAO_AUTENTICADO");
  });

  it("ler um projeto alheio responde como o inexistente", async () => {
    const { ria } = await montar();
    const { coordenador } = await cenario.projeto("IPE");
    for (const projetoId of [ria.id, randomUUID(), "id-malformado"]) {
      expect(await codigoDoErro(abrirProjeto(coordenador.em(), { projetoId }))).toBe("NAO_ENCONTRADO");
      expect(await codigoDoErro(listarPessoas(coordenador.em(), projetoId))).toBe("NAO_ENCONTRADO");
    }
  });
});
