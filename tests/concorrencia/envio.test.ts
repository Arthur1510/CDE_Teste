import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { ErroDeDominio } from "@/core/domain/erros";
import { PADRAO_INICIAL } from "@/core/domain/padrao-nomenclatura";
import { definirPadrao } from "@/core/use-cases/definir-padrao";
import { iniciarEnvio } from "@/core/use-cases/iniciar-envio";
import { retomarRevisao } from "@/core/use-cases/retomar-revisao";
import { AGORA, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { arquivoCom, LIMITES, usarArmazenamento } from "../apoio/envio";
import { usarServidorDeTeste } from "./apoio/servidor";

const { banco, unitOfWork, cenario, disputar, disputarProjeto } = usarServidorDeTeste();
const { aberto, contextoDe, transferido, confirmar, enviar } = usarArmazenamento();

/** "OK" ou o motivo da recusa; qualquer outro erro, como um deadlock, aparece inteiro. */
const desfechos = (resultados: PromiseSettledResult<unknown>[]) =>
  resultados.map((resultado) => {
    if (resultado.status === "fulfilled") return "OK";
    const { reason } = resultado;
    return reason instanceof ErroDeDominio ? `${reason.codigo}: ${reason.message}` : `INESPERADO: ${String(reason)}`;
  });

interface Montagem extends MontagemDeProjeto {
  readonly nomeDe: (folha: string, final: string) => string;
  readonly projetista: Pessoa;
}

async function montar(codigo: string): Promise<Montagem> {
  const projeto = await cenario.projeto(codigo);
  const equipe = await cenario.equipe(projeto, "Arquitetura", ["ARQ"]);
  const projetista = await cenario.membro(projeto, `${codigo.toLowerCase()}-ana`, "PROJETISTA", equipe.id);
  return { ...projeto, projetista, nomeDe: (folha, final) => `${codigo}-ARQ-EX-PL-${folha}-${final}` };
}

const preparar = ({ id, projetista }: Montagem, nome: string) => transferido(projetista, { projetoId: id, nome });

async function gravados(projetoId: string) {
  const linhas = await banco`
    SELECT d.id AS documento, r.numero, r.estado, r.versao_do_padrao AS padrao, a.versao_interna AS versao, a.formato
    FROM cde.documento d LEFT JOIN cde.revisao r ON r.documento_id = d.id LEFT JOIN cde.arquivo a ON a.revisao_id = r.id
    WHERE d.projeto_id = ${projetoId} ORDER BY r.numero, a.versao_interna, a.formato`;
  return linhas.map((linha) => ({ ...linha }));
}
const totalDeEventos = async (projetoId: string, tipo = "ARQUIVO_ENVIADO") =>
  (
    await banco<{ total: number }[]>`
      SELECT count(*)::int AS total FROM cde.evento WHERE projeto_id = ${projetoId} AND tipo = ${tipo}`
  )[0].total;
/** Como `R01 WIP v2`. */
const revisoesDe = async (documentoId: string) =>
  (
    await banco`SELECT numero, estado, versao_atual AS versao FROM cde.revisao WHERE documento_id = ${documentoId} ORDER BY numero`
  ).map(({ numero, estado, versao }) => `R0${numero} ${estado} v${versao}`);
const espacoEmUso = () => unitOfWork.run(({ documentos }) => documentos.semEscopo.espacoEmUso(AGORA));

describe("duas confirmações ao mesmo tempo", () => {
  it("PDF e DWG da mesma folha nova: um documento, uma R00, na mesma versão, com dois arquivos (C38)", async () => {
    const projeto = await montar("NOVA");
    const pdf = await preparar(projeto, projeto.nomeDe("F001", "R00.pdf"));
    const dwg = await preparar(projeto, projeto.nomeDe("F001", "R00.dwg"));

    // Um terceiro já criou o documento e ainda não concluiu: os dois ficam parados na criação dele.
    const resultados = await disputar(
      (transacao) => transacao`
        INSERT INTO cde.documento (id, projeto_id, disciplina_id, fase, chave_prancha, criado_em)
        SELECT ${randomUUID()}, projeto_id, disciplina_id, fase, chave_prancha, criado_em
        FROM cde.envio WHERE id = ${pdf.envioId}`,
      [() => confirmar(projeto.projetista, pdf), () => confirmar(projeto.projetista, dwg)],
    );

    expect(desfechos(resultados)).toEqual(["OK", "OK"]);
    const linhas = await gravados(projeto.id);
    expect(new Set(linhas.map(({ documento }) => documento)).size).toBe(1);
    expect(linhas).toMatchObject([
      { numero: 0, estado: "WIP", versao: 1, formato: "DWG" },
      { numero: 0, estado: "WIP", versao: 1, formato: "PDF" },
    ]);
    expect(await banco`SELECT 1 FROM cde.revisao WHERE documento_id = ${linhas[0].documento}`).toHaveLength(1);
    expect(await totalDeEventos(projeto.id)).toBe(2);
  });

  it("dois PDFs da mesma revisão: v1 e v2, sem violar a unicidade (C39)", async () => {
    const projeto = await montar("DUAS");
    const { projetista } = projeto;
    const { documentoId } = await enviar(projetista, { projetoId: projeto.id, nome: projeto.nomeDe("F001", "R00.pdf") });
    await banco`UPDATE cde.revisao SET estado = 'COMPARTILHADO', compartilhada_em = criada_em WHERE documento_id = ${documentoId}`;
    const nome = projeto.nomeDe("F001", "R01.pdf");
    const envios = [await preparar(projeto, nome), await preparar(projeto, nome)];

    const resultados = await disputar(
      (transacao) => transacao`SELECT id FROM cde.documento WHERE id = ${documentoId} FOR UPDATE`,
      envios.map((envio) => () => confirmar(projetista, envio)),
    );

    expect(desfechos(resultados)).toEqual(["OK", "OK"]);
    expect(resultados).toMatchObject([1, 2].map((versaoInterna) => ({ value: { numero: 1, versaoInterna } })));
    expect(await gravados(projeto.id)).toMatchObject([
      { numero: 0, versao: 1 },
      { numero: 1, versao: 1, formato: "PDF" },
      { numero: 1, versao: 2, formato: "PDF" },
    ]);
    expect(await banco`SELECT versao_atual FROM cde.revisao WHERE documento_id = ${documentoId} AND numero = 1`).toEqual([
      { versao_atual: 2 },
    ]);
  });

  it("do mesmo envio, em duas abas: um arquivo só, e as duas recebem o mesmo resultado (C32)", async () => {
    const projeto = await montar("ABAS");
    const envio = await preparar(projeto, projeto.nomeDe("F001", "R00.pdf"));
    const acao = () => confirmar(projeto.projetista, envio);
    const [primeira, segunda] = await disputarProjeto(projeto.id, [acao, acao]);

    expect(desfechos([primeira, segunda])).toEqual(["OK", "OK"]);
    expect(segunda).toEqual(primeira);
    expect(await gravados(projeto.id)).toHaveLength(1);
    expect(await totalDeEventos(projeto.id)).toBe(1);
  });
});

describe("uma revisão nova e outra confirmação ao mesmo tempo (F02B)", () => {
  /** Com a `R00` em `WIP`, em PDF. */
  const comR00 = async (codigo: string) => {
    const projeto = await montar(codigo);
    const { documentoId } = await enviar(projeto.projetista, { projetoId: projeto.id, nome: projeto.nomeDe("F001", "R00.pdf") });
    const juntas = (envios: { envioId: string }[]) =>
      disputar(
        (transacao) => transacao`SELECT id FROM cde.documento WHERE id = ${documentoId} FOR UPDATE`,
        envios.map((envio) => () => confirmar(projeto.projetista, envio)),
      );
    return { projeto, documentoId, juntas, preparar: (final: string) => preparar(projeto, projeto.nomeDe("F001", final)) };
  };

  it("PDF e DWG da mesma R01: uma revisão com os dois na v1, e a R00 é arquivada uma vez (C13)", async () => {
    const { projeto, documentoId, juntas, preparar: daF001 } = await comR00("REVA");
    const resultados = await juntas([await daF001("R01.pdf"), await daF001("R01.dwg")]);
    expect(desfechos(resultados)).toEqual(["OK", "OK"]);
    expect(await revisoesDe(documentoId)).toEqual(["R00 ARQUIVADO v1", "R01 WIP v1"]);
    expect(await gravados(projeto.id)).toMatchObject([
      { numero: 0, versao: 1, formato: "PDF" },
      { numero: 1, versao: 1, formato: "DWG" },
      { numero: 1, versao: 1, formato: "PDF" },
    ]);
    expect(await totalDeEventos(projeto.id, "REVISAO_ARQUIVADA")).toBe(1);
  });

  it("R00 antes da R01: entra como a v2, que é arquivada junto (C14)", async () => {
    const { projeto, documentoId, juntas, preparar: daF001 } = await comR00("REVB");
    const resultados = await juntas([await daF001("R00.pdf"), await daF001("R01.pdf")]);
    expect(desfechos(resultados)).toEqual(["OK", "OK"]);
    expect(await revisoesDe(documentoId)).toEqual(["R00 ARQUIVADO v2", "R01 WIP v1"]);
    expect(await gravados(projeto.id)).toHaveLength(3);
    expect(await totalDeEventos(projeto.id, "REVISAO_ARQUIVADA")).toBe(1);
  });

  it("R00 depois da R01: é recusada com o motivo, e nada dela fica gravado (C14)", async () => {
    const { projeto, documentoId, juntas, preparar: daF001 } = await comR00("REVC");
    const daR00 = await daF001("R00.pdf");
    const resultados = await juntas([await daF001("R01.pdf"), daR00]);
    expect(desfechos(resultados)).toEqual(["OK", expect.stringMatching(/^CONFLITO: .*Use R01 ou R02/)]);
    expect(await revisoesDe(documentoId)).toEqual(["R00 ARQUIVADO v1", "R01 WIP v1"]);
    expect(await gravados(projeto.id)).toHaveLength(2);
    expect(await totalDeEventos(projeto.id)).toBe(2);
    expect(await banco`SELECT situacao, arquivo_id FROM cde.envio WHERE id = ${daR00.envioId}`).toEqual([
      { situacao: "RECUSADO", arquivo_id: null },
    ]);
    expect(await aberto().emDisco.ler(`projetos/${projeto.id}/${daR00.envioId}`)).toBeNull();
  });
});

describe("retomar uma revisão ao mesmo tempo que outra mudança (F02B, C15)", () => {
  /** Com a `R00` e a `R01` arquivadas e a `R02` em `WIP`. */
  const comArquivadas = async (codigo: string) => {
    const projeto = await montar(codigo);
    const nome = (final: string) => projeto.nomeDe("F001", final);
    let documentoId = "";
    for (const final of ["R00.pdf", "R01.pdf", "R02.pdf"]) {
      ({ documentoId } = await enviar(projeto.projetista, { projetoId: projeto.id, nome: nome(final) }));
    }
    const ids = await banco<{ id: string }[]>`SELECT id FROM cde.revisao WHERE documento_id = ${documentoId} ORDER BY numero`;
    const retomar = (numero: number) => () =>
      retomarRevisao(projeto.projetista.em(), { projetoId: projeto.id, documentoId, revisaoId: ids[numero].id });
    const confirmarEste = async (final: string) => {
      const envio = await preparar(projeto, nome(final));
      return () => confirmar(projeto.projetista, envio);
    };
    return { projeto, documentoId, retomar, confirmarEste };
  };

  it("retomada antes do envio: a revisão nova arquiva a retomada", async () => {
    const { projeto, documentoId, retomar, confirmarEste } = await comArquivadas("RETA");
    const resultados = await disputarProjeto(projeto.id, [retomar(0), await confirmarEste("R03.pdf")]);
    expect(desfechos(resultados)).toEqual(["OK", "OK"]);
    expect(await revisoesDe(documentoId)).toEqual(["R00 ARQUIVADO v1", "R01 ARQUIVADO v1", "R02 ARQUIVADO v1", "R03 WIP v1"]);
  });

  it("envio antes da retomada: a revisão nova é a que vai para Arquivado", async () => {
    const { projeto, documentoId, retomar, confirmarEste } = await comArquivadas("RETB");
    const resultados = await disputarProjeto(projeto.id, [await confirmarEste("R03.pdf"), retomar(0)]);
    expect(desfechos(resultados)).toEqual(["OK", "OK"]);
    expect(await revisoesDe(documentoId)).toEqual(["R00 WIP v1", "R01 ARQUIVADO v1", "R02 ARQUIVADO v1", "R03 ARQUIVADO v1"]);
  });

  it("um envio para a revisão que a retomada acabou de tirar do WIP é recusado", async () => {
    const { projeto, documentoId, retomar, confirmarEste } = await comArquivadas("RETC");
    const resultados = await disputarProjeto(projeto.id, [retomar(0), await confirmarEste("R02.pdf")]);
    expect(desfechos(resultados)).toEqual(["OK", expect.stringMatching(/^CONFLITO: .*Use R00 ou R03/)]);
    expect(await revisoesDe(documentoId)).toEqual(["R00 WIP v1", "R01 ARQUIVADO v1", "R02 ARQUIVADO v1"]);
  });

  it("duas retomadas diferentes: vale a segunda; da mesma, a segunda é recusada", async () => {
    const { projeto, documentoId, retomar } = await comArquivadas("RETD");
    expect(desfechos(await disputarProjeto(projeto.id, [retomar(0), retomar(1)]))).toEqual(["OK", "OK"]);
    expect(await revisoesDe(documentoId)).toEqual(["R00 ARQUIVADO v1", "R01 WIP v1", "R02 ARQUIVADO v1"]);
    expect(desfechos(await disputarProjeto(projeto.id, [retomar(0), retomar(0)]))).toEqual([
      "OK",
      expect.stringMatching(/^CONFLITO: .*não está em Arquivado/),
    ]);
    expect(await revisoesDe(documentoId)).toEqual(["R00 WIP v1", "R01 ARQUIVADO v1", "R02 ARQUIVADO v1"]);
    expect(await totalDeEventos(projeto.id, "REVISAO_RETOMADA")).toBe(3);
  });
});

describe("dois envios que não cabem juntos (C40)", () => {
  let projetos: Montagem[];
  beforeAll(async () => {
    projetos = [await montar("COFA"), await montar("COFB")];
  });

  it.each([
    ["no mesmo projeto", [0, 0]],
    ["em projetos diferentes", [0, 1]],
  ])("%s: só um é aceito, e a soma não passa do teto", async (_, escolhidos) => {
    const tamanho = 1000;
    const espacoTotal = (await espacoEmUso()) + tamanho * 1.5;
    const iniciar = (projeto: Montagem, folha: string) =>
      iniciarEnvio(contextoDe(projeto.projetista, { limites: { ...LIMITES, espacoTotal } }), {
        projetoId: projeto.id,
        arquivo: arquivoCom(projeto.nomeDe(folha, "R00.pdf"), "x".repeat(tamanho)),
      });

    const resultados = await disputar(
      (transacao) => transacao`SELECT pg_advisory_xact_lock(7302001)`,
      escolhidos.map((qual, indice) => () => iniciar(projetos[qual], `F00${indice + 1}`)),
    );

    expect(desfechos(resultados)).toEqual(["OK", expect.stringMatching(/^CONFLITO: .*espaço/)]);
    expect(await espacoEmUso()).toBeLessThanOrEqual(espacoTotal);
  });
});

describe("o padrão muda durante a confirmação (C41)", () => {
  const cenarioDoPadrao = async (codigo: string, mudanca: Partial<typeof PADRAO_INICIAL>) => {
    const projeto = await montar(codigo);
    const envio = await preparar(projeto, projeto.nomeDe("F001", "R00.pdf"));
    return {
      projeto,
      confirmarEste: () => confirmar(projeto.projetista, envio),
      mudarPadrao: () =>
        definirPadrao(projeto.coordenador.em(), {
          projetoId: projeto.id,
          versaoBase: 1,
          definicao: { ...PADRAO_INICIAL, ...mudanca },
        }),
    };
  };

  it("salvo antes: a confirmação espera e recusa com o motivo", async () => {
    const { projeto, confirmarEste, mudarPadrao } = await cenarioDoPadrao("PADA", {
      folha: { prefixo: "F", digitos: 4 },
    });
    expect(desfechos(await disputarProjeto(projeto.id, [mudarPadrao, confirmarEste]))).toEqual([
      "OK",
      expect.stringMatching(/^CONFLITO: .*F001/),
    ]);
    expect(await gravados(projeto.id)).toEqual([]);
    expect(await banco`SELECT situacao FROM cde.envio WHERE projeto_id = ${projeto.id}`).toEqual([
      { situacao: "RECUSADO" },
    ]);
  });

  it("salvo depois: a confirmação conclui com o padrão que estava em vigor", async () => {
    // Uma mudança livre: com o documento já gravado, a da folha seria recusada.
    const { projeto, confirmarEste, mudarPadrao } = await cenarioDoPadrao("PADB", { separador: "_" });
    expect(desfechos(await disputarProjeto(projeto.id, [confirmarEste, mudarPadrao]))).toEqual(["OK", "OK"]);
    expect(await gravados(projeto.id)).toMatchObject([{ numero: 0, padrao: 1 }]);
  });
});

it("muitos envios, retomadas e mudanças de padrão juntos terminam sem deadlock", async () => {
  const projetos = [await montar("CARA"), await montar("CARB")];
  const vencidos = new Date(AGORA.getTime() + 20 * 60_000);
  const comArquivada = await Promise.all(
    projetos.map(async ({ id, projetista, nomeDe }) => {
      const { documentoId } = await enviar(projetista, { projetoId: id, nome: nomeDe("F020", "R00.pdf") });
      await enviar(projetista, { projetoId: id, nome: nomeDe("F020", "R01.pdf") });
      const [r00] = await banco<{ id: string }[]>`SELECT id FROM cde.revisao WHERE documento_id = ${documentoId} AND numero = 0`;
      return { projetoId: id, projetista, documentoId, revisaoId: r00.id };
    }),
  );
  const prontos = await Promise.all(
    projetos.flatMap((projeto) =>
      [1, 2, 3].flatMap((folha) =>
        ["R00.pdf", "R00.dwg"].map(async (final) => ({
          projeto,
          envio: await preparar(projeto, projeto.nomeDe(`F00${folha}`, final)),
        })),
      ),
    ),
  );

  const resultados = await Promise.allSettled([
    // Metade renova a reserva, que passa pela trava do espaço, enquanto os outros iniciam envios.
    ...prontos.flatMap(({ projeto, envio }, indice) => [
      confirmar(projeto.projetista, envio, indice % 2 ? vencidos : undefined),
      preparar(projeto, projeto.nomeDe(`F01${indice % 10}`, "R00.pdf")),
    ]),
    ...comArquivada.map(({ projetista, ...alvo }) => retomarRevisao(projetista.em(), alvo)),
    ...projetos.map(({ id, coordenador }) =>
      definirPadrao(coordenador.em(), {
        projetoId: id,
        versaoBase: 1,
        definicao: { ...PADRAO_INICIAL, tipos: [...PADRAO_INICIAL.tipos, { codigo: "QD", nome: "Quadro" }] },
      }),
    ),
  ]);

  expect(new Set(desfechos(resultados))).toEqual(new Set(["OK"]));
  // Os seis do lote e os dois da folha retomada.
  for (const { id } of projetos) expect(await gravados(id)).toHaveLength(8);
  for (const { documentoId } of comArquivada) expect(await revisoesDe(documentoId)).toEqual(["R00 WIP v1", "R01 ARQUIVADO v1"]);
});
