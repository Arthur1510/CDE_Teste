import { describe, expect, it } from "vitest";
import type { OrigemDaDisciplina } from "@/core/domain/disciplina";
import type { OrigemDaEquipe } from "@/core/domain/equipe";
import { listarPessoas } from "@/core/use-cases/abrir-projeto";
import { alterarDisciplina, cadastrarDisciplinas, excluirDisciplina } from "@/core/use-cases/gerenciar-disciplinas";
import { alterarEquipe, excluirEquipe } from "@/core/use-cases/gerenciar-equipes";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { cenario, consultar, fotografar } = usarBancoDeTeste();

const conflitoSobre = (alvo: string) => ({
  codigo: "CONFLITO",
  campo: undefined,
  message: expect.stringContaining(`Outra pessoa mudou esta ${alvo}`),
});

/** Estrutura tem EST e FUN; Instalações, HID e ELE. */
async function montar() {
  const ria = await cenario.projeto("RIA");
  const estrutura = await cenario.equipe(ria, "Estrutura", ["EST", "FUN"]);
  const instalacoes = await cenario.equipe(ria, "Instalações", ["HID", "ELE"]);
  const contexto = ria.coordenador.em();

  /** O que um painel aberto agora mostraria. */
  async function abrir() {
    const { disciplinas, equipes } = await listarPessoas(contexto, ria.id);
    return {
      disciplina(codigo: string): OrigemDaDisciplina {
        const { nome, equipeId } = disciplinas.find(({ id }) => id === ria.disciplinas[codigo])!;
        return { codigo, nome, equipeId };
      },
      equipe(equipeId: string): OrigemDaEquipe {
        const { equipe, disciplinas: dela } = equipes.find((e) => e.equipe.id === equipeId)!;
        return { nome: equipe.nome, disciplinas: dela.map(({ id }) => id) };
      },
    };
  }
  /** Muda uma parte do que o painel mostrava e envia o resto como estava, que é o que a tela faz. */
  const salvarDisciplina = (codigo: string, origem: OrigemDaDisciplina, mudanca: Partial<OrigemDaDisciplina>) =>
    alterarDisciplina(contexto, {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas[codigo],
      ...origem,
      ...mudanca,
      origem,
    });
  const salvarEquipe = (equipeId: string, origem: OrigemDaEquipe, mudanca: Partial<OrigemDaEquipe>) =>
    alterarEquipe(contexto, { projetoId: ria.id, equipeId, ...origem, ...mudanca, origem });

  return { ria, contexto, estrutura, instalacoes, abrir, salvarDisciplina, salvarEquipe };
}
type Montagem = Awaited<ReturnType<typeof montar>>;
type MudancaDeOutraPessoa = (montagem: Montagem) => Promise<unknown>;

/** Não gravar evento também aparece na fotografia, que inclui a auditoria. */
async function recusadaSemGravar(acao: () => Promise<unknown>, alvo: string) {
  const antes = await fotografar();
  await expect(acao()).rejects.toMatchObject(conflitoSobre(alvo));
  expect(await fotografar()).toEqual(antes);
}

describe("painel de disciplina desatualizado (C46)", () => {
  const MUDANCAS: [string, MudancaDeOutraPessoa][] = [
    [
      "a equipe trocada em Disciplinas",
      async ({ abrir, salvarDisciplina, instalacoes }) =>
        salvarDisciplina("FUN", (await abrir()).disciplina("FUN"), { equipeId: instalacoes.id }),
    ],
    [
      "o nome trocado em Disciplinas",
      async ({ abrir, salvarDisciplina }) =>
        salvarDisciplina("FUN", (await abrir()).disciplina("FUN"), { nome: "Contenções" }),
    ],
    [
      "o código trocado em Disciplinas",
      async ({ abrir, salvarDisciplina }) => salvarDisciplina("FUN", (await abrir()).disciplina("FUN"), { codigo: "FND" }),
    ],
    [
      "a disciplina liberada em Equipes",
      async ({ abrir, salvarEquipe, estrutura, ria }) =>
        salvarEquipe(estrutura.id, (await abrir()).equipe(estrutura.id), { disciplinas: [ria.disciplinas.EST] }),
    ],
    [
      "a equipe excluída em Equipes",
      ({ contexto, ria, estrutura }) => excluirEquipe(contexto, { projetoId: ria.id, equipeId: estrutura.id }),
    ],
  ];

  it.each(MUDANCAS)("%s não é desfeita por quem salva só o nome", async (_, mudar) => {
    const montagem = await montar();
    const origem = (await montagem.abrir()).disciplina("FUN");
    await mudar(montagem);
    await recusadaSemGravar(() => montagem.salvarDisciplina("FUN", origem, { nome: "Fundações profundas" }), "disciplina");
  });

  it("salvar sem ter mudado nada também avisa", async () => {
    const montagem = await montar();
    const origem = (await montagem.abrir()).disciplina("FUN");
    await montagem.salvarDisciplina("FUN", origem, { equipeId: montagem.instalacoes.id });
    await recusadaSemGravar(() => montagem.salvarDisciplina("FUN", origem, {}), "disciplina");
  });

  it("o conflito vem antes dos erros de campo, que tratariam do que a pessoa não está vendo", async () => {
    const montagem = await montar();
    const { ria, salvarDisciplina, salvarEquipe, estrutura } = montagem;
    const aberto = await montagem.abrir();
    await salvarEquipe(estrutura.id, aberto.equipe(estrutura.id), { disciplinas: [ria.disciplinas.EST] });
    await recusadaSemGravar(() => salvarDisciplina("FUN", aberto.disciplina("FUN"), { codigo: "x" }), "disciplina");
  });

  it("mudança em outra disciplina não atrapalha, e reabrir o painel permite salvar", async () => {
    const { abrir, salvarDisciplina, instalacoes } = await montar();
    const aberto = await abrir();
    await salvarDisciplina("EST", aberto.disciplina("EST"), { nome: "Estrutura metálica" });
    await salvarDisciplina("FUN", aberto.disciplina("FUN"), { equipeId: instalacoes.id });

    const reaberta = (await abrir()).disciplina("FUN");
    expect(reaberta.equipeId).toBe(instalacoes.id);
    expect(await salvarDisciplina("FUN", reaberta, { nome: "Fundações profundas" })).toMatchObject({
      nome: "Fundações profundas",
      equipeId: instalacoes.id,
    });
  });
});

describe("painel de equipe desatualizado (C46)", () => {
  const MUDANCAS: [string, MudancaDeOutraPessoa][] = [
    [
      "a disciplina acrescentada em Equipes",
      async ({ abrir, salvarEquipe, estrutura, ria }) => {
        const origem = (await abrir()).equipe(estrutura.id);
        await salvarEquipe(estrutura.id, origem, { disciplinas: [...origem.disciplinas, ria.disciplinas.INC] });
      },
    ],
    [
      "o nome trocado em Equipes",
      async ({ abrir, salvarEquipe, estrutura }) =>
        salvarEquipe(estrutura.id, (await abrir()).equipe(estrutura.id), { nome: "Cálculo" }),
    ],
    [
      "a disciplina acrescentada em Disciplinas",
      async ({ abrir, salvarDisciplina, estrutura }) =>
        salvarDisciplina("PAI", (await abrir()).disciplina("PAI"), { equipeId: estrutura.id }),
    ],
    [
      "a disciplina retirada em Disciplinas",
      async ({ abrir, salvarDisciplina }) => salvarDisciplina("FUN", (await abrir()).disciplina("FUN"), { equipeId: null }),
    ],
    [
      "a disciplina cadastrada já com a equipe",
      ({ contexto, ria, estrutura }) =>
        cadastrarDisciplinas(contexto, {
          projetoId: ria.id,
          disciplinas: [{ codigo: "GAS", nome: "Gás", equipeId: estrutura.id }],
        }),
    ],
    [
      "a disciplina excluída",
      ({ contexto, ria }) => excluirDisciplina(contexto, { projetoId: ria.id, disciplinaId: ria.disciplinas.FUN }),
    ],
  ];

  it.each(MUDANCAS)("%s não é desfeita por quem salva só o nome", async (_, mudar) => {
    const montagem = await montar();
    const origem = (await montagem.abrir()).equipe(montagem.estrutura.id);
    await mudar(montagem);
    await recusadaSemGravar(() => montagem.salvarEquipe(montagem.estrutura.id, origem, { nome: "Projetos" }), "equipe");
  });

  it("a disciplina livre que outra equipe recebeu é recusada no campo, e salvar sem ela funciona", async () => {
    const { ria, abrir, salvarDisciplina, salvarEquipe, estrutura, instalacoes } = await montar();
    const aberto = await abrir();
    const origem = aberto.equipe(estrutura.id);
    await salvarDisciplina("PAI", aberto.disciplina("PAI"), { equipeId: instalacoes.id });

    const antes = await fotografar();
    const comPaisagismo = { nome: "Cálculo", disciplinas: [...origem.disciplinas, ria.disciplinas.PAI] };
    await expect(salvarEquipe(estrutura.id, origem, comPaisagismo)).rejects.toMatchObject({
      codigo: "CONFLITO",
      campo: "disciplinas",
      message: expect.stringContaining("à equipe Instalações"),
    });
    expect(await fotografar()).toEqual(antes);

    await salvarEquipe(estrutura.id, origem, { nome: "Cálculo" });
    const { equipe, disciplina } = await abrir();
    expect(equipe(estrutura.id)).toEqual({ ...origem, nome: "Cálculo" });
    expect(disciplina("PAI").equipeId).toBe(instalacoes.id);
  });

  it("mudança em outra equipe ou no nome de uma disciplina não atrapalha, e reabrir o painel permite salvar", async () => {
    const { ria, abrir, salvarDisciplina, salvarEquipe, estrutura, instalacoes } = await montar();
    const aberto = await abrir();
    await salvarEquipe(instalacoes.id, aberto.equipe(instalacoes.id), { nome: "Instalações prediais" });
    await salvarDisciplina("FUN", aberto.disciplina("FUN"), { nome: "Contenções" });
    await salvarEquipe(estrutura.id, aberto.equipe(estrutura.id), {
      disciplinas: [ria.disciplinas.FUN, ria.disciplinas.EST, ria.disciplinas.PAI],
    });

    const reaberta = (await abrir()).equipe(estrutura.id);
    expect(reaberta.disciplinas).toHaveLength(3);
    const ultimoEvento = "SELECT tipo, alvo_id FROM cde.evento ORDER BY id DESC LIMIT 1";
    await salvarEquipe(estrutura.id, reaberta, { nome: "Cálculo" });
    expect((await abrir()).equipe(estrutura.id)).toEqual({ ...reaberta, nome: "Cálculo" });
    expect(await consultar(ultimoEvento)).toEqual([{ tipo: "EQUIPE_ALTERADA", alvo_id: estrutura.id }]);
  });
});
