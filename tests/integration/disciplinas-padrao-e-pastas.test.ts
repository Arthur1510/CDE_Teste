import { describe, expect, it } from "vitest";
import { estruturaInicial, type EstruturaInformada } from "@/core/domain/estrutura-pastas";
import type { EventoDeConfiguracao } from "@/core/domain/eventos";
import { PADRAO_INICIAL, padraoInicial, type DefinicaoDoPadrao } from "@/core/domain/padrao-nomenclatura";
import { listarPessoas } from "@/core/use-cases/abrir-projeto";
import { consultarConfiguracoes } from "@/core/use-cases/consultar-configuracoes";
import type { Contexto } from "@/core/use-cases/contexto";
import { definirEstruturaPastas } from "@/core/use-cases/definir-estrutura-pastas";
import { definirPadrao } from "@/core/use-cases/definir-padrao";
import { alterarDisciplina, cadastrarDisciplinas, excluirDisciplina } from "@/core/use-cases/gerenciar-disciplinas";
import { alterarEquipe } from "@/core/use-cases/gerenciar-equipes";
import { testarNome } from "@/core/use-cases/testar-nome";
import { AGORA, codigoDoErro, diasDepois, type MontagemDeProjeto } from "../apoio/cenario";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { cenario, consultar, fotografar } = usarBancoDeTeste();

const AMANHA = diasDepois(1);
const SEM_LEGAL = ["ESTUDO_PRELIMINAR", "ANTEPROJETO", "PRE_EXECUTIVO", "EXECUTIVO"];
const COM_SUBLINHADO: DefinicaoDoPadrao = { ...PADRAO_INICIAL, separador: "_" };

const eventosDesde = (ultimo: number) =>
  consultar<{ id: number }>("SELECT * FROM cde.evento WHERE id > $1 ORDER BY id", [ultimo]);
const ultimoEvento = async () => (await eventosDesde(0)).at(-1)!.id;
const ler = (projeto: MontagemDeProjeto) => consultarConfiguracoes(projeto.coordenador.em(), projeto.id);
const daGrade = async (projeto: MontagemDeProjeto): Promise<EstruturaInformada["fasesPorDisciplina"]> =>
  Object.entries((await ler(projeto)).estrutura.fasesPorDisciplina).map(([disciplinaId, fases]) => ({ disciplinaId, fases }));
const cadastrar = (projeto: MontagemDeProjeto, ...linhas: { codigo: string; nome: string; equipeId?: string }[]) =>
  cadastrarDisciplinas(projeto.coordenador.em(AMANHA), { projetoId: projeto.id, disciplinas: linhas });

describe("projeto novo (C16)", () => {
  it("nasce com as 7 disciplinas, o padrão na versão 1 e a estrutura inicial, com um só evento", async () => {
    const ria = await cenario.projeto("RIA");
    const { disciplinas, padrao, estrutura } = await ler(ria);

    expect(disciplinas.map(({ disciplina }) => disciplina.codigo)).toEqual(["ARQ", "ELE", "EST", "FUN", "HID", "INC", "PAI"]);
    expect(padrao).toEqual(padraoInicial(ria.id));
    expect(estrutura).toEqual(estruturaInicial(ria.id, disciplinas.map(({ disciplina }) => disciplina)));
    expect(await consultar("SELECT tipo FROM cde.evento WHERE projeto_id = $1", [ria.id])).toEqual([{ tipo: "PROJETO_CRIADO" }]);
  });
});

describe("cadastrarDisciplinas (C17)", () => {
  it("grava todas, com equipe e fases iniciais, e um evento por disciplina", async () => {
    const ria = await cenario.projeto("RIA");
    const { id: equipeId } = await cenario.equipe(ria, "Instalações", ["HID"]);
    const ultimo = await ultimoEvento();
    const [gas, cli] = await cadastrar(ria, { codigo: "GAS", nome: "Gás", equipeId }, { codigo: "CLI", nome: "Climatização" });

    const { disciplinas, estrutura } = await ler(ria);
    expect(disciplinas).toHaveLength(9);
    for (const nova of [gas, cli]) {
      expect(disciplinas).toContainEqual(expect.objectContaining({ disciplina: nova }));
      expect(estrutura.fasesPorDisciplina[nova.id]).toEqual(SEM_LEGAL);
    }
    expect([gas.equipeId, cli.equipeId]).toEqual([equipeId, null]);
    expect(await eventosDesde(ultimo)).toMatchObject([
      { tipo: "DISCIPLINA_CRIADA", alvo_id: gas.id, antes: null, depois: { codigo: "GAS", nome: "Gás", equipeId } },
      { tipo: "DISCIPLINA_CRIADA", alvo_id: cli.id, antes: null, depois: { codigo: "CLI", nome: "Climatização", equipeId: null } },
    ]);
  });

  it("se uma linha falha, nenhuma é gravada", async () => {
    const ria = await cenario.projeto("RIA");
    const antes = await fotografar();
    const gas = { codigo: "GAS", nome: "Gás" };
    for (const [ruim, codigo, campo] of [
      [{ codigo: "ARQ", nome: "Outra" }, "CONFLITO", "disciplinas.1.codigo"],
      [gas, "CONFLITO", "disciplinas.1.codigo"],
      [{ codigo: "CLI", nome: " " }, "INVALIDO", "disciplinas.1.nome"],
    ] as const) {
      await expect(cadastrar(ria, gas, ruim)).rejects.toMatchObject({ codigo, campo });
    }
    expect(await fotografar()).toEqual(antes);
  });
});

describe("a disciplina é a mesma em todas as abas (C18)", () => {
  it("a cadastrada aparece em Equipes e na grade, e é aceita no teste de nome", async () => {
    const ria = await cenario.projeto("RIA");
    const testar = () => testarNome(ria.coordenador.em(), { projetoId: ria.id, nome: "RIA-GAS-EX-PL-F001-R00.pdf" });
    expect((await testar()).documento).toBeNull();
    const [gas] = await cadastrar(ria, { codigo: "GAS", nome: "Gás" });

    expect((await listarPessoas(ria.coordenador.em(), ria.id)).disciplinas).toContainEqual(gas);
    expect(Object.keys((await ler(ria)).estrutura.fasesPorDisciplina)).toContain(gas.id);
    expect((await testar()).documento).toMatchObject({ disciplina: "GAS" });
  });

  it("a equipe definida em uma aba aparece na outra", async () => {
    const ria = await cenario.projeto("RIA");
    const { id: equipeId } = await cenario.equipe(ria, "Instalações", ["HID"]);
    const [gas] = await cadastrar(ria, { codigo: "GAS", nome: "Gás", equipeId });
    const codigosDaEquipe = async () =>
      (await listarPessoas(ria.coordenador.em(), ria.id)).equipes[0].disciplinas.map(({ codigo }) => codigo);
    const equipeDe = async (codigo: string) =>
      (await ler(ria)).disciplinas.find(({ disciplina }) => disciplina.codigo === codigo)!.equipe?.nome ?? null;
    expect(await codigosDaEquipe()).toEqual(["GAS", "HID"]);

    await alterarEquipe(ria.coordenador.em(), {
      projetoId: ria.id,
      equipeId,
      nome: "Instalações",
      disciplinas: [ria.disciplinas.HID, ria.disciplinas.ELE],
      origem: { nome: "Instalações", disciplinas: [gas.id, ria.disciplinas.HID] },
    });
    expect([await equipeDe("GAS"), await equipeDe("ELE")]).toEqual([null, "Instalações"]);

    await alterarDisciplina(ria.coordenador.em(), {
      projetoId: ria.id,
      disciplinaId: gas.id,
      codigo: "GAS",
      nome: "Gás",
      equipeId,
      origem: { codigo: "GAS", nome: "Gás", equipeId: null },
    });
    expect(await codigosDaEquipe()).toEqual(["ELE", "GAS", "HID"]);
  });
});

describe("alterarDisciplina (C19)", () => {
  it("grava um evento com os valores anterior e novo, e nenhum sem mudança", async () => {
    const ria = await cenario.projeto("RIA");
    const { id: equipeId } = await cenario.equipe(ria, "Estrutura", ["EST", "FUN"]);
    const disciplinaId = ria.disciplinas.FUN;
    const ultimo = await ultimoEvento();
    const alterar = (dados: { codigo: string; nome: string; equipeId?: string }) =>
      alterarDisciplina(ria.coordenador.em(AMANHA), {
        projetoId: ria.id,
        disciplinaId,
        origem: { codigo: "FUN", nome: "Fundações", equipeId },
        ...dados,
      });

    await alterar({ codigo: "FUN", nome: " Fundações ", equipeId });
    expect(await eventosDesde(ultimo)).toEqual([]);

    await alterar({ codigo: "FND", nome: "Fundações e contenções", equipeId: "" });
    expect(await eventosDesde(ultimo)).toEqual([
      {
        id: expect.any(Number),
        tipo: "DISCIPLINA_ALTERADA",
        projeto_id: ria.id,
        ator_usuario_id: ria.coordenador.usuario.id,
        alvo_tipo: "DISCIPLINA",
        alvo_id: disciplinaId,
        antes: { codigo: "FUN", nome: "Fundações", equipeId },
        depois: { codigo: "FND", nome: "Fundações e contenções", equipeId: null },
        ocorrido_em: AMANHA,
      },
    ]);
  });

  it("código repetido e a última disciplina da equipe são CONFLITO, no campo certo", async () => {
    const ria = await cenario.projeto("RIA");
    const { id: equipeId } = await cenario.equipe(ria, "Estrutura", ["EST"]);
    const antes = await fotografar();
    const origem = { codigo: "EST", nome: "Estrutura", equipeId };
    const dados = { projetoId: ria.id, disciplinaId: ria.disciplinas.EST, ...origem, origem };
    const alterar = (mudanca: object) => alterarDisciplina(ria.coordenador.em(), { ...dados, ...mudanca });

    await expect(alterar({ codigo: "ARQ" })).rejects.toMatchObject({ codigo: "CONFLITO", campo: "codigo" });
    await expect(alterar({ equipeId: "" })).rejects.toMatchObject({
      codigo: "CONFLITO",
      campo: "equipeId",
      message: expect.stringContaining("Estrutura"),
    });
    expect(await fotografar()).toEqual(antes);
  });
});

describe("excluirDisciplina (C20)", () => {
  it("remove a disciplina e as suas fases, e o evento guarda código e nome", async () => {
    const ria = await cenario.projeto("RIA");
    const disciplinaId = ria.disciplinas.PAI;
    const ultimo = await ultimoEvento();
    await excluirDisciplina(ria.coordenador.em(), { projetoId: ria.id, disciplinaId });

    expect((await ler(ria)).disciplinas.map(({ disciplina }) => disciplina.codigo)).not.toContain("PAI");
    expect(await consultar("SELECT fase FROM cde.disciplina_fase WHERE disciplina_id = $1", [disciplinaId])).toEqual([]);
    expect(await consultar("SELECT count(*)::int AS total FROM cde.disciplina_fase")).toEqual([{ total: 6 * 4 }]);
    expect(await eventosDesde(ultimo)).toMatchObject([
      {
        tipo: "DISCIPLINA_EXCLUIDA",
        alvo_id: disciplinaId,
        antes: { codigo: "PAI", nome: "Paisagismo", equipeId: null },
        depois: null,
      },
    ]);
  });

  it("a única de uma equipe não sai, e a tela já recebe o motivo", async () => {
    const ria = await cenario.projeto("RIA");
    await cenario.equipe(ria, "Jardins", ["PAI"]);
    const antes = await fotografar();
    const excluir = excluirDisciplina(ria.coordenador.em(), { projetoId: ria.id, disciplinaId: ria.disciplinas.PAI });
    await expect(excluir).rejects.toMatchObject({ codigo: "CONFLITO", message: expect.stringContaining("Jardins") });
    expect(await fotografar()).toEqual(antes);

    const paisagismo = (await ler(ria)).disciplinas.find(({ disciplina }) => disciplina.codigo === "PAI")!;
    expect(paisagismo.allowedActions.excluir.motivoDoBloqueio).toContain("Jardins");
  });
});

describe("definirPadrao (C21)", () => {
  const definir = (projeto: MontagemDeProjeto, versaoBase: number, definicao: DefinicaoDoPadrao) =>
    definirPadrao(projeto.coordenador.em(AMANHA), { projetoId: projeto.id, versaoBase, definicao });
  const versoes = () => consultar("SELECT versao, definicao FROM cde.padrao_nomenclatura ORDER BY versao");

  it("mudar cria a versão seguinte e mantém a anterior; não mudar não cria versão nem evento", async () => {
    const ria = await cenario.projeto("RIA");
    const ultimo = await ultimoEvento();
    await definir(ria, 1, PADRAO_INICIAL);
    expect(await versoes()).toHaveLength(1);
    expect(await eventosDesde(ultimo)).toEqual([]);

    await definir(ria, 1, COM_SUBLINHADO);
    expect(await versoes()).toEqual([
      { versao: 1, definicao: PADRAO_INICIAL },
      { versao: 2, definicao: COM_SUBLINHADO },
    ]);
    expect((await ler(ria)).padrao).toEqual({ projetoId: ria.id, versao: 2, definicao: COM_SUBLINHADO });
    expect(await eventosDesde(ultimo)).toMatchObject([
      {
        tipo: "PADRAO_DEFINIDO",
        alvo_id: ria.id,
        antes: { versao: 1, definicao: PADRAO_INICIAL },
        depois: { versao: 2, definicao: COM_SUBLINHADO },
      },
    ]);

    // O que o banco devolve, com as chaves do JSON em outra ordem, também conta como "sem mudança".
    await definir(ria, 2, (await ler(ria)).padrao.definicao);
    expect(await versoes()).toHaveLength(2);
  });

  it("partir de uma versão antiga é CONFLITO, sem gravar (C25)", async () => {
    const ria = await cenario.projeto("RIA");
    await definir(ria, 1, COM_SUBLINHADO);
    const antes = await fotografar();
    await expect(definir(ria, 1, PADRAO_INICIAL)).rejects.toMatchObject({ codigo: "CONFLITO" });
    expect(await fotografar()).toEqual(antes);
  });
});

describe("testarNome", () => {
  it("usa a definição em edição, quando enviada, e não grava nada (C22)", async () => {
    const ria = await cenario.projeto("RIA");
    const antes = await fotografar();
    const testar = (nome: string, definicao?: DefinicaoDoPadrao) =>
      testarNome(ria.coordenador.em(), { projetoId: ria.id, nome, definicao });

    expect((await testar("ria-arq-ex-pl-f001-r00.pdf")).documento).toMatchObject({ codigo: "RIA-ARQ-EX-PL-F001", revisao: "R00" });
    expect((await testar("ria_arq_ex_pl_f001_r00.pdf", COM_SUBLINHADO)).documento?.codigo).toBe("RIA_ARQ_EX_PL_F001");
    expect(await testar("ria-arq-ex-pl-f001-r00.pdf", COM_SUBLINHADO)).toMatchObject({ camposEncontrados: 1, documento: null });
    await expect(testar("x", { ...PADRAO_INICIAL, tipos: [] })).rejects.toMatchObject({ codigo: "INVALIDO", campo: "tipos" });
    expect(await fotografar()).toEqual(antes);
  });

  it("avisa quando a fase não está prevista ou a disciplina está sem equipe (C23)", async () => {
    const ria = await cenario.projeto("RIA");
    await cenario.equipe(ria, "Arquitetura", ["ARQ"]);
    const avisos = async (nome: string) => (await testarNome(ria.coordenador.em(), { projetoId: ria.id, nome })).avisos;

    expect(await avisos("RIA-ARQ-EX-PL-F001-R00")).toEqual([]);
    expect(await avisos("RIA-ARQ-LG-PL-F001-R00")).toEqual([expect.stringMatching(/Legal não está prevista para Arquitetura/)]);
    expect(await avisos("RIA-EST-EX-PL-F001-R00")).toEqual([expect.stringMatching(/Estrutura está sem equipe/)]);
    expect(await avisos("RIA-EST-LG-PL-F01-R00")).toHaveLength(2);
    expect(await avisos("RIA-XXX-LG-PL-F001-R00")).toEqual([]);
  });
});

describe("definirEstruturaPastas", () => {
  it("grava ordem, fases por disciplina e fases da obra, com um evento (C24)", async () => {
    const ria = await cenario.projeto("RIA");
    const ultimo = await ultimoEvento();
    const grade = (await daGrade(ria)).map((linha) =>
      linha.disciplinaId === ria.disciplinas.ARQ ? { ...linha, fases: ["EXECUTIVO", "LEGAL"] } : linha,
    );
    const definir = (versaoBase: number) =>
      definirEstruturaPastas(ria.coordenador.em(), {
        projetoId: ria.id,
        versaoBase,
        ordem: "FASE_DISCIPLINA",
        fasesDaObra: ["EXECUTIVO", "PRE_EXECUTIVO"],
        fasesPorDisciplina: grade,
      });
    await definir(1);

    const { estrutura } = await ler(ria);
    expect(estrutura).toMatchObject({ versao: 2, ordem: "FASE_DISCIPLINA", fasesDaObra: ["PRE_EXECUTIVO", "EXECUTIVO"] });
    expect(estrutura.fasesPorDisciplina[ria.disciplinas.ARQ]).toEqual(["LEGAL", "EXECUTIVO"]);
    expect(estrutura.fasesPorDisciplina[ria.disciplinas.EST]).toEqual(SEM_LEGAL);
    expect(await eventosDesde(ultimo)).toMatchObject([
      {
        tipo: "ESTRUTURA_DEFINIDA",
        alvo_id: ria.id,
        antes: { versao: 1, ordem: "DISCIPLINA_FASE", fasesDaObra: ["EXECUTIVO"], fasesPorDisciplina: { ARQ: SEM_LEGAL } },
        depois: {
          versao: 2,
          ordem: "FASE_DISCIPLINA",
          fasesDaObra: ["PRE_EXECUTIVO", "EXECUTIVO"],
          fasesPorDisciplina: { ARQ: ["LEGAL", "EXECUTIVO"], EST: SEM_LEGAL },
        },
      },
    ]);

    await definir(2);
    expect((await ler(ria)).estrutura.versao).toBe(2);
    expect(await eventosDesde(ultimo)).toHaveLength(1);
  });

  it("cadastrar ou excluir disciplina torna antiga a grade aberta antes disso (C25)", async () => {
    const ria = await cenario.projeto("RIA");
    const aberta = {
      projetoId: ria.id,
      versaoBase: 1,
      ordem: "FASE_DISCIPLINA",
      fasesDaObra: ["EXECUTIVO"],
      fasesPorDisciplina: await daGrade(ria),
    };
    const recusada = async (versaoBase: number) => {
      const antes = await fotografar();
      const definir = definirEstruturaPastas(ria.coordenador.em(), { ...aberta, versaoBase });
      expect(await codigoDoErro(definir)).toBe("CONFLITO");
      expect(await fotografar()).toEqual(antes);
    };

    const [gas] = await cadastrar(ria, { codigo: "GAS", nome: "Gás" });
    await recusada(1);
    await excluirDisciplina(ria.coordenador.em(), { projetoId: ria.id, disciplinaId: gas.id });
    await recusada(1);
    await recusada(2);
    const definir = definirEstruturaPastas(ria.coordenador.em(), { ...aberta, versaoBase: 3 });
    expect(await codigoDoErro(definir)).toBeNull();
  });
});

interface Montagem {
  readonly ria: MontagemDeProjeto;
  readonly equipeId: string;
  readonly grade: EstruturaInformada["fasesPorDisciplina"];
}
type Acao = (contexto: Contexto, projetoId: string, m: Montagem) => Promise<unknown>;

/** Um evento de configuração sem ação impede a compilação. */
const ACOES: Record<EventoDeConfiguracao["tipo"], Acao> = {
  DISCIPLINA_CRIADA: (contexto, projetoId, { equipeId }) =>
    cadastrarDisciplinas(contexto, { projetoId, disciplinas: [{ codigo: "GAS", nome: "Gás", equipeId }] }),
  DISCIPLINA_ALTERADA: (contexto, projetoId, { ria }) =>
    alterarDisciplina(contexto, {
      projetoId,
      disciplinaId: ria.disciplinas.PAI,
      codigo: "JAR",
      nome: "Jardins",
      origem: { codigo: "PAI", nome: "Paisagismo", equipeId: null },
    }),
  DISCIPLINA_EXCLUIDA: (contexto, projetoId, { ria }) =>
    excluirDisciplina(contexto, { projetoId, disciplinaId: ria.disciplinas.PAI }),
  PADRAO_DEFINIDO: (contexto, projetoId) => definirPadrao(contexto, { projetoId, versaoBase: 1, definicao: COM_SUBLINHADO }),
  ESTRUTURA_DEFINIDA: (contexto, projetoId, { grade }) =>
    definirEstruturaPastas(contexto, {
      projetoId,
      versaoBase: 1,
      ordem: "FASE_DISCIPLINA",
      fasesDaObra: ["EXECUTIVO"],
      fasesPorDisciplina: grade,
    }),
};
const TODAS: [string, Acao][] = [
  ...Object.entries(ACOES),
  ["testarNome", (contexto, projetoId) => testarNome(contexto, { projetoId, nome: "RIA-ARQ-EX-PL-F001-R00" })],
];

async function montar(): Promise<Montagem> {
  const ria = await cenario.projeto("RIA");
  const { id: equipeId } = await cenario.equipe(ria, "Estrutura", ["EST", "FUN"]);
  return { ria, equipeId, grade: await daGrade(ria) };
}

describe("quem pode configurar (C28)", () => {
  it.each(TODAS)("%s: só quem coordena; visível é NEGADO, e fora do alcance, NAO_ENCONTRADO", async (_, acao) => {
    const montagem = await montar();
    const { ria, equipeId } = montagem;
    const ipe = await cenario.projeto("IPE");
    const negados = [
      await cenario.membro(ria, "projetista", "PROJETISTA", equipeId),
      await cenario.membro(ria, "obra", "OBRA"),
      await cenario.membro(ria, "leitor", "LEITOR"),
      await cenario.administrador(),
    ];
    const antes = await fotografar();
    for (const pessoa of negados) {
      expect(await codigoDoErro(acao(pessoa.em(), ria.id, montagem)), pessoa.usuario.nome).toBe("NEGADO");
    }
    for (const projetoId of [ria.id, "id-malformado"]) {
      expect(await codigoDoErro(acao(ipe.coordenador.em(), projetoId, montagem))).toBe("NAO_ENCONTRADO");
    }
    expect(await fotografar()).toEqual(antes);
    expect(await codigoDoErro(acao(ria.coordenador.em(), ria.id, montagem))).toBeNull();
  });

  it("a leitura das três abas é inexistente para quem não coordena", async () => {
    const { ria } = await montar();
    for (const pessoa of [await cenario.membro(ria, "leitor", "LEITOR"), await cenario.administrador()]) {
      expect(await codigoDoErro(consultarConfiguracoes(pessoa.em(), ria.id))).toBe("NAO_ENCONTRADO");
    }
  });

  it.each(Object.entries(ACOES))("%s é desfeita se o banco recusar o evento", async (_, acao) => {
    const montagem = await montar();
    const antes = await fotografar();
    await consultar("ALTER TABLE cde.evento ADD CONSTRAINT falha_provocada CHECK (false) NOT VALID");
    try {
      await expect(acao(montagem.ria.coordenador.em(AGORA), montagem.ria.id, montagem)).rejects.toThrow(/falha_provocada/);
    } finally {
      await consultar("ALTER TABLE cde.evento DROP CONSTRAINT falha_provocada");
    }
    expect(await fotografar()).toEqual(antes);
  });
});

describe("nada liga projetos diferentes (C29)", () => {
  it("disciplina ou equipe de outro projeto é NAO_ENCONTRADO, sem gravar", async () => {
    const { ria, grade } = await montar();
    const ipe = await cenario.projeto("IPE");
    const { id: equipeDoIpe } = await cenario.equipe(ipe, "Arquitetura", ["ARQ"]);
    const contexto = ria.coordenador.em();
    const origem = { codigo: "PAI", nome: "Paisagismo", equipeId: null };
    const daRia = { projetoId: ria.id, disciplinaId: ria.disciplinas.PAI, codigo: "PAI", nome: "Paisagismo", origem };
    const doIpe = { ...daRia, disciplinaId: ipe.disciplinas.PAI };
    const antes = await fotografar();

    for (const acao of [
      cadastrar(ria, { codigo: "GAS", nome: "Gás", equipeId: equipeDoIpe }),
      alterarDisciplina(contexto, { ...daRia, equipeId: equipeDoIpe }),
      alterarDisciplina(contexto, doIpe),
      excluirDisciplina(contexto, doIpe),
      definirEstruturaPastas(contexto, {
        projetoId: ria.id,
        versaoBase: 1,
        ordem: "DISCIPLINA_FASE",
        fasesDaObra: ["EXECUTIVO"],
        fasesPorDisciplina: [...grade, { disciplinaId: ipe.disciplinas.PAI, fases: ["LEGAL"] }],
      }),
    ]) {
      expect(await codigoDoErro(acao)).toBe("NAO_ENCONTRADO");
    }
    expect(await fotografar()).toEqual(antes);
  });
});
