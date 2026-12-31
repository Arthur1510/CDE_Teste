import { describe, expect, it } from "vitest";
import { ErroDeDominio } from "@/core/domain/erros";
import { PADRAO_INICIAL } from "@/core/domain/padrao-nomenclatura";
import { consultarConfiguracoes } from "@/core/use-cases/consultar-configuracoes";
import { definirEstruturaPastas } from "@/core/use-cases/definir-estrutura-pastas";
import { definirPadrao } from "@/core/use-cases/definir-padrao";
import { cadastrarDisciplinas } from "@/core/use-cases/gerenciar-disciplinas";
import { usarServidorDeTeste } from "./apoio/servidor";

const { banco, cenario, disputarProjeto } = usarServidorDeTeste();

/** "OK" ou o código do erro de domínio; qualquer outro erro, como um deadlock, aparece inteiro. */
const desfechos = (resultados: PromiseSettledResult<unknown>[]) =>
  resultados.map((resultado) => {
    if (resultado.status === "fulfilled") return "OK";
    return resultado.reason instanceof ErroDeDominio ? resultado.reason.codigo : String(resultado.reason);
  });

const totalDeEventos = async (projetoId: string, tipo: string) =>
  (
    await banco<{ total: number }[]>`
      SELECT count(*)::int AS total FROM cde.evento WHERE projeto_id = ${projetoId} AND tipo = ${tipo}`
  )[0].total;

describe("dois coordenadores salvam ao mesmo tempo (C26)", () => {
  it("o padrão: um cria a versão, e o outro recebe CONFLITO", async () => {
    const projeto = await cenario.projeto("PADRAO");
    const ana = await cenario.membro(projeto, "padrao-ana", "COORDENADOR");
    const { id: projetoId, coordenador } = projeto;
    const definir = (pessoa: typeof coordenador, prefixo: string) =>
      definirPadrao(pessoa.em(), {
        projetoId,
        versaoBase: 1,
        definicao: { ...PADRAO_INICIAL, folha: { prefixo, digitos: 3 } },
      });

    const resultados = await disputarProjeto(projetoId, [() => definir(coordenador, "A"), () => definir(ana, "B")]);

    expect(desfechos(resultados)).toEqual(["OK", "CONFLITO"]);
    const versoes = await banco<{ versao: number; prefixo: string }[]>`
      SELECT versao, definicao->'folha'->>'prefixo' AS prefixo
      FROM cde.padrao_nomenclatura WHERE projeto_id = ${projetoId} ORDER BY versao`;
    expect(versoes.map((linha) => ({ ...linha }))).toEqual([
      { versao: 1, prefixo: "F" },
      { versao: 2, prefixo: "A" },
    ]);
    expect(await totalDeEventos(projetoId, "PADRAO_DEFINIDO")).toBe(1);
  });

  it("a grade aberta antes de uma disciplina entrar não é salva incompleta", async () => {
    const projeto = await cenario.projeto("GRADE");
    const { id: projetoId, coordenador } = projeto;
    const { estrutura } = await consultarConfiguracoes(coordenador.em(), projetoId);

    const resultados = await disputarProjeto(projetoId, [
      () => cadastrarDisciplinas(coordenador.em(), { projetoId, disciplinas: [{ codigo: "GAS", nome: "Gás" }] }),
      () =>
        definirEstruturaPastas(coordenador.em(), {
          projetoId,
          versaoBase: estrutura.versao,
          ordem: "FASE_DISCIPLINA",
          fasesDaObra: ["EXECUTIVO"],
          fasesPorDisciplina: Object.entries(estrutura.fasesPorDisciplina).map(([disciplinaId, fases]) => ({
            disciplinaId,
            fases,
          })),
        }),
    ]);

    expect(desfechos(resultados)).toEqual(["OK", "CONFLITO"]);
    expect(await totalDeEventos(projetoId, "ESTRUTURA_DEFINIDA")).toBe(0);
  });
});

describe("as tabelas novas no PostgreSQL da nuvem", () => {
  it("guardam o padrão como objeto e as fases como lista, e as versões são imutáveis", async () => {
    const { id, coordenador } = await cenario.projeto("NUVEM");
    expect((await consultarConfiguracoes(coordenador.em(), id)).padrao.definicao).toEqual(PADRAO_INICIAL);
    const [linha] = await banco`
      SELECT jsonb_typeof(p.definicao) AS formato, e.fases_da_obra AS fases
      FROM cde.padrao_nomenclatura p JOIN cde.estrutura_pastas e USING (projeto_id) WHERE projeto_id = ${id}`;
    expect({ ...linha }).toEqual({ formato: "object", fases: ["EXECUTIVO"] });
    await expect(banco`TRUNCATE cde.padrao_nomenclatura CASCADE`).rejects.toThrow(/padrão de nomes são imutáveis/);
  });
});
