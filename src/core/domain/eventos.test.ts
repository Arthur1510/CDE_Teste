import { describe, expect, it } from "vitest";
import { aceitarConvite, cancelarConvite, novoConvite, renovarConvite } from "./convite";
import type { Disciplina } from "./disciplina";
import type { Equipe } from "./equipe";
import {
  administradorConcedido,
  conviteAceito,
  conviteCancelado,
  conviteCriado,
  conviteRenovado,
  equipeAlterada,
  equipeCriada,
  equipeExcluida,
  membroAlterado,
  membroRemovido,
  projetoCriado,
  projetoRenomeado,
  type EventoDeDominio,
} from "./eventos";
import { alterarFuncao, novoMembro } from "./membro";
import { lerEmail, novoUsuario } from "./usuario";

const AGORA = new Date("2027-01-10T12:00:00Z");
const DEPOIS = new Date("2027-01-12T12:00:00Z");
const POR = { usuarioId: "rafael", agora: AGORA };
const COMUM = { projetoId: "p1", ator: { tipo: "USUARIO", usuarioId: "rafael" }, ocorridoEm: AGORA };
const PROJETO = { id: "p1", codigo: "RIA", nome: "Ipê", criadoEm: AGORA, formatosAceitos: ["PDF"] as const };
const EQUIPE: Equipe = { id: "eq", projetoId: "p1", nome: "Estrutura" };

const disciplinas = (codigosDaEquipe: string[]): Disciplina[] =>
  ["ARQ", "EST", "FUN"].map((codigo) => ({
    id: codigo,
    projetoId: "p1",
    codigo,
    nome: codigo,
    equipeId: codigosDaEquipe.includes(codigo) ? "eq" : null,
  }));

const convidar = () =>
  novoConvite(
    {
      projetoId: "p1",
      email: lerEmail("ana@estrutura.com"),
      funcao: { papel: "PROJETISTA", equipeId: "eq" },
      validadeEmDias: 7,
    },
    AGORA,
  );

/** A lista do C30. Um tipo a mais ou a menos na união impede a compilação. */
const TIPOS: Record<EventoDeDominio["tipo"], true> = {
  PROJETO_CRIADO: true,
  PROJETO_RENOMEADO: true,
  EQUIPE_CRIADA: true,
  EQUIPE_ALTERADA: true,
  EQUIPE_EXCLUIDA: true,
  CONVITE_CRIADO: true,
  CONVITE_RENOVADO: true,
  CONVITE_CANCELADO: true,
  CONVITE_ACEITO: true,
  MEMBRO_ALTERADO: true,
  MEMBRO_REMOVIDO: true,
  ADMINISTRADOR_CONCEDIDO: true,
};

describe("eventos de domínio (base do C30)", () => {
  it("projeto criado registra quem o coordena, por vínculo ou por convite", async () => {
    const membro = novoMembro(
      { projetoId: "p1", usuarioId: "rafael", funcao: { papel: "COORDENADOR", equipeId: null } },
      AGORA,
    );
    const { convite } = await convidar();

    expect(projetoCriado(PROJETO, { membro }, POR)).toEqual({
      ...COMUM,
      tipo: "PROJETO_CRIADO",
      alvo: { tipo: "PROJETO", id: "p1" },
      antes: null,
      depois: {
        codigo: "RIA",
        nome: "Ipê",
        coordenador: { forma: "MEMBRO", membroId: membro.id, usuarioId: "rafael" },
      },
    });
    expect(projetoCriado(PROJETO, { convite }, POR).depois).toEqual({
      codigo: "RIA",
      nome: "Ipê",
      coordenador: { forma: "CONVITE", conviteId: convite.id, email: "ana@estrutura.com" },
    });
  });

  it("projeto renomeado", () => {
    expect(projetoRenomeado(PROJETO, { ...PROJETO, nome: "Ipê II" }, POR)).toEqual({
      ...COMUM,
      tipo: "PROJETO_RENOMEADO",
      alvo: { tipo: "PROJETO", id: "p1" },
      antes: { nome: "Ipê" },
      depois: { nome: "Ipê II" },
    });
  });

  it("equipe criada, alterada e excluída", () => {
    const antes = { equipe: EQUIPE, disciplinasDoProjeto: disciplinas(["EST"]) };
    const depois = {
      equipe: { ...EQUIPE, nome: "Estrutura e Fundações" },
      disciplinasDoProjeto: disciplinas(["EST", "FUN"]),
    };
    const alvo = { tipo: "EQUIPE", id: "eq" };
    const dadosAntes = { nome: "Estrutura", disciplinas: ["EST"] };

    expect(equipeCriada(antes, POR)).toEqual({ ...COMUM, tipo: "EQUIPE_CRIADA", alvo, antes: null, depois: dadosAntes });
    expect(equipeAlterada(antes, depois, POR)).toEqual({
      ...COMUM,
      tipo: "EQUIPE_ALTERADA",
      alvo,
      antes: dadosAntes,
      depois: { nome: "Estrutura e Fundações", disciplinas: ["EST", "FUN"] },
    });
    expect(equipeExcluida(antes, POR)).toEqual({ ...COMUM, tipo: "EQUIPE_EXCLUIDA", alvo, antes: dadosAntes, depois: null });
  });

  it("convite criado, renovado, cancelado e aceito, sem token nem hash", async () => {
    const criado = await convidar();
    const renovado = await renovarConvite(criado.convite, 7, DEPOIS);
    const ana = novoUsuario({ identidade: "ext", email: criado.convite.email, nome: "Ana" });
    const aceite = aceitarConvite(criado.convite, ana, AGORA);
    const alvo = { tipo: "CONVITE", id: criado.convite.id };
    const pendente = {
      email: "ana@estrutura.com",
      papel: "PROJETISTA",
      equipeId: "eq",
      situacao: "PENDENTE",
      validoAte: new Date("2027-01-17T12:00:00Z"),
    };

    const eventos = [
      conviteCriado(criado.convite, POR),
      conviteRenovado(criado.convite, renovado.convite, POR),
      conviteCancelado(criado.convite, cancelarConvite(criado.convite), POR),
      conviteAceito(criado.convite, aceite, POR),
    ];

    expect(eventos).toEqual([
      { ...COMUM, tipo: "CONVITE_CRIADO", alvo, antes: null, depois: pendente },
      {
        ...COMUM,
        tipo: "CONVITE_RENOVADO",
        alvo,
        antes: pendente,
        depois: { ...pendente, validoAte: new Date("2027-01-19T12:00:00Z") },
      },
      { ...COMUM, tipo: "CONVITE_CANCELADO", alvo, antes: pendente, depois: { ...pendente, situacao: "CANCELADO" } },
      {
        ...COMUM,
        tipo: "CONVITE_ACEITO",
        alvo,
        antes: pendente,
        depois: { ...pendente, situacao: "ACEITO", membroId: aceite.membro.id },
      },
    ]);
    for (const segredo of [criado.token, renovado.token, criado.convite.tokenHash, renovado.convite.tokenHash]) {
      expect(JSON.stringify(eventos)).not.toContain(segredo);
    }
  });

  it("membro alterado e removido", () => {
    const antes = novoMembro(
      { projetoId: "p1", usuarioId: "ana", funcao: { papel: "PROJETISTA", equipeId: "eq" } },
      AGORA,
    );
    const alvo = { tipo: "MEMBRO", id: antes.id };
    const dadosAntes = { usuarioId: "ana", papel: "PROJETISTA", equipeId: "eq" };

    expect(membroAlterado(antes, alterarFuncao(antes, { papel: "LEITOR", equipeId: null }, []), POR)).toEqual({
      ...COMUM,
      tipo: "MEMBRO_ALTERADO",
      alvo,
      antes: dadosAntes,
      depois: { usuarioId: "ana", papel: "LEITOR", equipeId: null },
    });
    expect(membroRemovido(antes, POR)).toEqual({ ...COMUM, tipo: "MEMBRO_REMOVIDO", alvo, antes: dadosAntes, depois: null });
  });

  it("administrador concedido não pertence a projeto e tem o operador como ator", () => {
    const ana = novoUsuario({ identidade: "ext", email: lerEmail("ana@estrutura.com"), nome: "Ana" });

    expect(administradorConcedido(ana, AGORA)).toEqual({
      tipo: "ADMINISTRADOR_CONCEDIDO",
      projetoId: null,
      ator: { tipo: "OPERADOR" },
      alvo: { tipo: "USUARIO", id: ana.id },
      antes: { adminGeral: false },
      depois: { adminGeral: true },
      ocorridoEm: AGORA,
    });
  });

  it("a união cobre exatamente a lista do contrato", () => {
    expect(Object.keys(TIPOS)).toHaveLength(12);
  });
});
