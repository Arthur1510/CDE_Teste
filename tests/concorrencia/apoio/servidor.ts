import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import type { Sql, TransactionSql } from "postgres";
import { afterAll, beforeAll } from "vitest";
import { abrirBancoNuvem, migrarBancoNuvem } from "@/infra/db/conexao-nuvem";
import { criarUnitOfWork } from "@/infra/db/unit-of-work";
import { criarCenario } from "../../apoio/cenario";

function lerUrlDoServidor(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (url) return url;
  throw new Error(
    "test:concorrencia precisa de um PostgreSQL real: o PGlite só aceita uma conexão. " +
      "Informe em TEST_DATABASE_URL um servidor de teste em que se possa criar um banco temporário.",
  );
}

/** Cria um banco vazio no servidor informado, aplica as migrações como na nuvem e o apaga no fim. */
export function usarServidorDeTeste() {
  const servidor = abrirBancoNuvem(lerUrlDoServidor());
  const nome = `cde_teste_${randomUUID().replaceAll("-", "")}`;
  const url = new URL(lerUrlDoServidor());
  url.pathname = `/${nome}`;
  const banco = abrirBancoNuvem(url.href);

  beforeAll(async () => {
    await servidor`CREATE DATABASE ${servidor(nome)}`;
    await migrarBancoNuvem(url.href);
  });
  afterAll(async () => {
    await banco.end();
    await servidor`DROP DATABASE IF EXISTS ${servidor(nome)}`;
    await servidor.end();
  });

  const unitOfWork = criarUnitOfWork(drizzle(banco));
  const disputar = criarDisputa(servidor, banco, nome);
  const disputarProjeto = (projetoId: string, acoes: readonly Acao[]) =>
    disputar((transacao) => transacao`SELECT id FROM cde.projeto WHERE id = ${projetoId} FOR UPDATE`, acoes);
  return { banco, unitOfWork, cenario: criarCenario(unitOfWork), disputar, disputarProjeto };
}

type Acao = () => Promise<unknown>;

class Desfazer extends Error {}

/**
 * Segura o que `travar` travar, inicia as ações na ordem dada, espera cada uma ficar parada à espera de uma
 * trava e só então as solta. Assim todas estão no meio do caminho ao mesmo tempo, sem depender de sorte.
 * O que `travar` gravou é sempre desfeito.
 */
const criarDisputa =
  (servidor: Sql, banco: Sql, nome: string) =>
  async (
    travar: (transacao: TransactionSql) => Promise<unknown>,
    acoes: readonly Acao[],
  ): Promise<PromiseSettledResult<unknown>[]> => {
    const emAndamento: Promise<unknown>[] = [];
    const segurar = banco.begin(async (transacao) => {
      await travar(transacao);
      for (const acao of acoes) {
        const promessa = acao();
        promessa.catch(() => undefined);
        emAndamento.push(promessa);
        await esperarParadas(servidor, nome, emAndamento.length);
      }
      throw new Desfazer();
    });
    await segurar.catch((erro: unknown) => {
      if (!(erro instanceof Desfazer)) throw erro;
    });
    return Promise.allSettled(emAndamento);
  };

async function esperarParadas(servidor: Sql, nome: string, quantidade: number): Promise<void> {
  const limite = Date.now() + 10_000;
  for (;;) {
    const [{ paradas }] = await servidor<{ paradas: number }[]>`
      SELECT count(*)::int AS paradas FROM pg_stat_activity WHERE datname = ${nome} AND wait_event_type = 'Lock'`;
    if (paradas >= quantidade) return;
    if (Date.now() > limite) throw new Error(`Só ${paradas} de ${quantidade} ações chegaram a esperar por uma trava.`);
    await new Promise((resolver) => setTimeout(resolver, 20));
  }
}
