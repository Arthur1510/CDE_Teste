import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as rota from "@/app/api/rotina-diaria/route";
import { criarApontamento } from "@/core/use-cases/criar-apontamento";
import { criarContainerDaRotina, encerrarContainer } from "@/infra/container";
import { abrirBancoLocal } from "@/infra/db/conexao-local";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { criarCenario, type Pessoa } from "../apoio/cenario";
import { provedorLocal } from "./apoio/provedores-de-auth";

// Com a função real: aqui só se confere se ela foi chamada.
vi.mock("@/infra/container", async (original) => {
  const container = await original<typeof import("@/infra/container")>();
  return { ...container, criarContainerDaRotina: vi.fn(container.criarContainerDaRotina) };
});
const abrirContainer = vi.mocked(criarContainerDaRotina);

const SEGREDO = "segredo-da-rotina-de-teste-4c1d";

let provedor: Awaited<ReturnType<typeof provedorLocal>>;
let banco: Awaited<ReturnType<typeof abrirBancoLocal>>;
let ana: Pessoa;

beforeAll(async () => {
  provedor = await provedorLocal();
  for (const [nome, valor] of Object.entries({ APP_RUNTIME: "local", APP_LOCAL_DIR: provedor.pasta, VERCEL: "", VERCEL_ENV: "", APP_URL: "" })) {
    vi.stubEnv(nome, valor);
  }
  banco = await abrirBancoLocal(provedor.pasta);
  const cenario = criarCenario(criarUnitOfWork(drizzle(banco)));
  const projeto = await cenario.projeto("RIA");
  const equipe = await cenario.equipe(projeto, "Arquitetura", ["ARQ"]);
  ana = await cenario.membro(projeto, "ana", "PROJETISTA", equipe.id);
  // A rota usa o relógio de verdade: o aviso precisa ser de hoje.
  await criarApontamento(projeto.coordenador.em(new Date()), {
    projetoId: projeto.id,
    disciplinaId: projeto.disciplinas.ARQ,
    titulo: "Conferir cota",
    pavimento: "Térreo",
    responsavelId: ana.usuario.id,
    prazo: "2099-02-10",
    visibilidade: "TODAS_EQUIPES",
    equipesVisiveisIds: [],
  });
});
beforeEach(async () => {
  abrirContainer.mockClear();
  vi.stubEnv("CRON_SECRET", SEGREDO);
  await banco.query("DELETE FROM cde.resumo_enviado");
  await banco.query("UPDATE cde.notificacao SET resumida_em = NULL");
});
afterAll(async () => {
  await encerrarContainer();
  vi.unstubAllEnvs();
  await provedor.encerrar();
});

const chamar = (authorization?: string) =>
  rota.GET(new Request("http://localhost:3000/api/rotina-diaria", { headers: authorization === undefined ? {} : { authorization } }));
const mensagens = async () => {
  const pasta = join(provedor.pasta, "emails");
  const nomes = await readdir(pasta).catch(() => []);
  return Promise.all(nomes.map((nome) => readFile(join(pasta, nome), "utf8")));
};
const reservas = async () => (await banco.query("SELECT situacao FROM cde.resumo_enviado")).rows;

describe("a rotina diária (C45)", () => {
  const ERRADOS = [
    undefined,
    "",
    "Bearer",
    "Bearer ",
    "Bearer null",
    "Bearer undefined",
    SEGREDO,
    `Basic ${SEGREDO}`,
    `bearer ${SEGREDO}`,
    `Bearer ${SEGREDO.slice(0, -1)}`,
    `Bearer ${SEGREDO}x`,
    `Bearer ${SEGREDO.toUpperCase()}`,
  ];

  const recusada = async (authorization: string | undefined) => {
    const antes = await mensagens();
    const resposta = await chamar(authorization);
    expect([resposta.status, await resposta.text(), resposta.headers.get("cache-control")]).toEqual([401, "", "no-store"]);
    expect(abrirContainer).not.toHaveBeenCalled();
    expect(await reservas()).toEqual([]);
    expect(await mensagens()).toEqual(antes);
  };

  it.each(ERRADOS)("com `%s`, responde 401 sem abrir o banco nem enviar", recusada);

  it.each(["", undefined])("sem CRON_SECRET (%j), recusa qualquer chamada", async (valor) => {
    vi.stubEnv("CRON_SECRET", valor);
    for (const authorization of [...ERRADOS, `Bearer ${SEGREDO}`]) await recusada(authorization);
  });

  it("com o segredo certo, envia e responde 200 só com totais", async () => {
    const antes = (await mensagens()).length;
    const resposta = await chamar(`Bearer ${SEGREDO}`);
    expect([resposta.status, resposta.headers.get("cache-control")]).toEqual([200, "no-store"]);
    expect(await resposta.json()).toEqual({ enviados: 1, falhas: 0, paraDepois: 0 });
    const enviadas = await mensagens();
    expect(enviadas).toHaveLength(antes + 1);
    const daAna = enviadas.find((mensagem) => mensagem.includes("Conferir cota"))!;
    expect(daAna).toContain(`Para: ${ana.email}\nAssunto: CDE: 1 aviso não lido\n`);
    expect(daAna).toContain("http://localhost:3000/p/");
    expect(daAna).toContain("http://localhost:3000/perfil#avisos-por-email");

    expect(await (await chamar(`Bearer ${SEGREDO}`)).json()).toEqual({ enviados: 0, falhas: 0, paraDepois: 0 });
    expect(await mensagens()).toHaveLength(antes + 1);
  });

  it("sem e-mail configurado, responde 200 com zeros e não reserva nada", async () => {
    abrirContainer.mockResolvedValueOnce({ ...(await criarContainerDaRotina()), correio: null });
    const resposta = await chamar(`Bearer ${SEGREDO}`);
    expect([resposta.status, await resposta.json()]).toEqual([200, { enviados: 0, falhas: 0, paraDepois: 0 }]);
    expect(await reservas()).toEqual([]);
  });

  it("uma falha de envio entra só no total, e o log leva só a mensagem do erro", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const falha = Object.assign(new Error("recusada (EAUTH)"), { destinatario: ana.email });
    const container = await criarContainerDaRotina();
    abrirContainer.mockResolvedValueOnce({
      ...container,
      correio: { ...container.correio!, email: { enviar: () => Promise.reject(falha) } },
    });
    const resposta = await chamar(`Bearer ${SEGREDO}`);
    expect([resposta.status, await resposta.json()]).toEqual([200, { enviados: 0, falhas: 1, paraDepois: 0 }]);
    expect(log.mock.calls).toEqual([["Falha no resumo diário de uma pessoa:", "recusada (EAUTH)"]]);
    log.mockRestore();
  });

  it("a Vercel a chama uma vez por dia, às 10:00 UTC, com tempo para o resumo parar sozinho", async () => {
    const { crons } = JSON.parse(await readFile("vercel.json", "utf8"));
    expect(crons).toEqual([{ path: "/api/rotina-diaria", schedule: "0 10 * * *" }]);
    expect([rota.runtime, rota.dynamic, rota.maxDuration]).toEqual(["nodejs", "force-dynamic", 300]);
  });
});
