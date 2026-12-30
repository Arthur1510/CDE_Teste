import { describe, expect, it } from "vitest";
import { ErroDeDominio } from "@/core/domain/erros";
import { FORMATOS_INICIAIS } from "@/core/domain/formato";
import { PADRAO_INICIAL } from "@/core/domain/padrao-nomenclatura";
import { definirEstruturaPastas } from "@/core/use-cases/definir-estrutura-pastas";
import { definirFormatos } from "@/core/use-cases/definir-formatos";
import { definirPadrao } from "@/core/use-cases/definir-padrao";
import { alterarDisciplina, excluirDisciplina } from "@/core/use-cases/gerenciar-disciplinas";
import type { MontagemDeProjeto } from "../apoio/cenario";
import { usarArmazenamento } from "../apoio/envio";
import { usarServidorDeTeste } from "./apoio/servidor";

const { banco, cenario, disputarProjeto } = usarServidorDeTeste();
const { transferido, confirmar } = usarArmazenamento();

const desfechos = (resultados: PromiseSettledResult<unknown>[]) =>
  resultados.map((resultado) => {
    if (resultado.status === "fulfilled") return "OK";
    const { reason } = resultado;
    return reason instanceof ErroDeDominio ? `${reason.codigo}: ${reason.message}` : `INESPERADO: ${String(reason)}`;
  });

type Mudar = (projeto: MontagemDeProjeto, equipeId: string) => Promise<unknown>;

const MUDANCAS: [string, string, Mudar, RegExp][] = [
  [
    "TRVA",
    "o código da disciplina",
    ({ id, coordenador, disciplinas }, equipeId) => {
      const origem = { codigo: "ARQ", nome: "Arquitetura", equipeId };
      return alterarDisciplina(coordenador.em(), {
        projetoId: id,
        disciplinaId: disciplinas.ARQ,
        ...origem,
        codigo: "AQT",
        origem,
      });
    },
    /^CONFLITO: Arquitetura já tem documentos/,
  ],
  [
    "TRVB",
    "a exclusão da disciplina",
    ({ id, coordenador, disciplinas }) => excluirDisciplina(coordenador.em(), { projetoId: id, disciplinaId: disciplinas.ARQ }),
    /^CONFLITO: Arquitetura já tem documentos/,
  ],
  [
    "TRVC",
    "o formato da folha",
    ({ id, coordenador }) =>
      definirPadrao(coordenador.em(), {
        projetoId: id,
        versaoBase: 1,
        definicao: { ...PADRAO_INICIAL, folha: { prefixo: "F", digitos: 4 } },
      }),
    /^CONFLITO: .*formato da folha/,
  ],
  [
    "TRVD",
    "desmarcar a fase",
    ({ id, coordenador, disciplinas }) =>
      definirEstruturaPastas(coordenador.em(), {
        projetoId: id,
        versaoBase: 1,
        ordem: "DISCIPLINA_FASE",
        fasesDaObra: ["EXECUTIVO"],
        fasesPorDisciplina: Object.values(disciplinas).map((disciplinaId) => ({ disciplinaId, fases: ["ANTEPROJETO"] })),
      }),
    /^CONFLITO: A fase Executivo de Arquitetura já tem documentos/,
  ],
];

/** O documento passa a existir enquanto a mudança espera: lido antes de travar o projeto, ele não apareceria. */
describe("o primeiro documento chega durante uma mudança de configuração (C16, C17)", () => {
  it.each(MUDANCAS)("%s: %s é recusada", async (codigo, _, mudar, motivo) => {
    const projeto = await cenario.projeto(codigo);
    const equipe = await cenario.equipe(projeto, "Arquitetura", ["ARQ", "PAI"]);
    const ana = await cenario.membro(projeto, `${codigo.toLowerCase()}-ana`, "PROJETISTA", equipe.id);
    const envio = await transferido(ana, { projetoId: projeto.id, nome: `${codigo}-ARQ-EX-PL-F001-R00.pdf` });

    const resultados = await disputarProjeto(projeto.id, [() => confirmar(ana, envio), () => mudar(projeto, equipe.id)]);

    expect(desfechos(resultados)).toEqual(["OK", expect.stringMatching(motivo)]);
    expect(await banco`SELECT 1 FROM cde.documento WHERE projeto_id = ${projeto.id}`).toHaveLength(1);
  });
});

it("duas mudanças de formatos ao mesmo tempo: a segunda é recusada, sem desfazer a primeira (C43)", async () => {
  const { id, coordenador } = await cenario.projeto("FORM");
  const definir = (formatos: string[]) => () =>
    definirFormatos(coordenador.em(), { projetoId: id, formatos, origem: FORMATOS_INICIAIS });

  expect(desfechos(await disputarProjeto(id, [definir(["PDF"]), definir(["PDF", "SKP"])]))).toEqual([
    "OK",
    expect.stringMatching(/^CONFLITO: Outra pessoa mudou os formatos/),
  ]);
  expect(await banco`SELECT formatos_aceitos AS formatos FROM cde.projeto WHERE id = ${id}`).toEqual([{ formatos: ["PDF"] }]);
  expect(await banco`SELECT 1 FROM cde.evento WHERE projeto_id = ${id} AND tipo = 'FORMATOS_DEFINIDOS'`).toHaveLength(1);
});
