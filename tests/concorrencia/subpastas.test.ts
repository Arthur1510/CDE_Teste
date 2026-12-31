import { describe, expect, it } from "vitest";
import { ErroDeDominio } from "@/core/domain/erros";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import { moverDocumento } from "@/core/use-cases/mover-documento";
import { criarSubpasta, excluirSubpasta, moverSubpasta, renomearSubpasta } from "@/core/use-cases/organizar-subpastas";
import type { MontagemDeProjeto, Pessoa } from "../apoio/cenario";
import { usarArmazenamento } from "../apoio/envio";
import { usarServidorDeTeste } from "./apoio/servidor";

const { banco, cenario, disputarProjeto } = usarServidorDeTeste();
const { transferido, confirmar, enviar } = usarArmazenamento();

/** "OK" ou o motivo da recusa; qualquer outro erro, como um deadlock, aparece inteiro. */
const desfechos = (resultados: PromiseSettledResult<unknown>[]) =>
  resultados.map((resultado) => {
    if (resultado.status === "fulfilled") return "OK";
    const { reason } = resultado;
    return reason instanceof ErroDeDominio ? `${reason.codigo}: ${reason.message}` : `INESPERADO: ${String(reason)}`;
  });

interface Montagem extends MontagemDeProjeto {
  readonly projetista: Pessoa & { readonly membroId: string };
  readonly nomeDe: (folha: string, final?: string) => string;
}

async function montar(codigo: string): Promise<Montagem> {
  const projeto = await cenario.projeto(codigo);
  const equipe = await cenario.equipe(projeto, "Arquitetura", ["ARQ"]);
  const projetista = await cenario.membro(projeto, `${codigo.toLowerCase()}-ana`, "PROJETISTA", equipe.id);
  return { ...projeto, projetista, nomeDe: (folha, final = "R00.pdf") => `${codigo}-ARQ-EX-PL-${folha}-${final}` };
}

const criar = async (
  { id, disciplinas, projetista }: Montagem,
  nome: string,
  maeId: string | null = null,
  pessoa: Pessoa = projetista,
) =>
  (
    await criarSubpasta(pessoa.em(), {
      projetoId: id,
      disciplinaId: disciplinas.ARQ,
      fase: "EXECUTIVO",
      maeId,
      nome,
    })
  ).pastaId;
const excluir = ({ id, coordenador }: Montagem, pastaId: string) =>
  excluirSubpasta(coordenador.em(), { projetoId: id, pastaId });
const moverPasta = ({ id, projetista }: Montagem, pastaId: string, destinoId: string | null) =>
  moverSubpasta(projetista.em(), { projetoId: id, pastaId, destinoId });
const mover = ({ id, projetista }: Montagem, documentoId: string, destinoId: string | null) =>
  moverDocumento(projetista.em(), { projetoId: id, documentoId, destinoId });

const lugarDosDocumentos = async (projetoId: string) =>
  (await banco<{ lugar: string | null }[]>`SELECT pasta_id AS lugar FROM cde.documento WHERE projeto_id = ${projetoId}`).map(
    ({ lugar }) => lugar,
  );
const eventosDe = async (projetoId: string, tipo: string) =>
  (await banco`SELECT id FROM cde.evento WHERE projeto_id = ${projetoId} AND tipo = ${tipo}`).length;

/** O que nenhuma ordem pode deixar: documento ou subpasta dentro de uma excluída, ou um ciclo. */
async function conferirArvore(projetoId: string) {
  expect(
    await banco`
      SELECT d.id FROM cde.documento d JOIN cde.pasta p ON p.id = d.pasta_id
      WHERE d.projeto_id = ${projetoId} AND p.excluida_em IS NOT NULL`,
  ).toHaveLength(0);
  expect(
    await banco`
      SELECT f.id FROM cde.pasta f JOIN cde.pasta m ON m.id = f.mae_id
      WHERE f.projeto_id = ${projetoId} AND f.excluida_em IS NULL AND m.excluida_em IS NOT NULL`,
  ).toHaveLength(0);
  const [{ alcancadas, existentes }] = await banco<{ alcancadas: number; existentes: number }[]>`
    WITH RECURSIVE arvore AS (
      SELECT id FROM cde.pasta WHERE projeto_id = ${projetoId} AND mae_id IS NULL AND excluida_em IS NULL
      UNION SELECT p.id FROM cde.pasta p JOIN arvore a ON p.mae_id = a.id WHERE p.excluida_em IS NULL
    )
    SELECT (SELECT count(*)::int FROM arvore) AS alcancadas,
           (SELECT count(*)::int FROM cde.pasta WHERE projeto_id = ${projetoId} AND excluida_em IS NULL) AS existentes`;
  expect(alcancadas).toBe(existentes);
}

describe("mover um documento enquanto o destino é excluído (C58, C59)", () => {
  const preparar = async (codigo: string) => {
    const projeto = await montar(codigo);
    const destino = await criar(projeto, "Destino");
    const { documentoId } = await enviar(projeto.projetista, { projetoId: projeto.id, nome: projeto.nomeDe("F001") });
    return { projeto, destino, documentoId };
  };

  it("movido antes: a exclusão espera e é recusada, porque a pasta deixou de estar vazia", async () => {
    const { projeto, destino, documentoId } = await preparar("MOVA");
    const resultados = await disputarProjeto(projeto.id, [
      () => mover(projeto, documentoId, destino),
      () => excluir(projeto, destino),
    ]);
    expect(desfechos(resultados)).toEqual(["OK", expect.stringMatching(/^CONFLITO: .*documentos/)]);
    expect(await lugarDosDocumentos(projeto.id)).toEqual([destino]);
    await conferirArvore(projeto.id);
  });

  it("excluída antes: o destino já não existe, e o documento fica onde estava", async () => {
    const { projeto, destino, documentoId } = await preparar("MOVB");
    const resultados = await disputarProjeto(projeto.id, [
      () => excluir(projeto, destino),
      () => mover(projeto, documentoId, destino),
    ]);
    expect(desfechos(resultados)).toEqual(["OK", "NAO_ENCONTRADO: Não encontrado."]);
    expect(await lugarDosDocumentos(projeto.id)).toEqual([null]);
    expect(await eventosDe(projeto.id, "DOCUMENTO_MOVIDO")).toBe(0);
    await conferirArvore(projeto.id);
  });
});

describe("excluir a subpasta enquanto um envio entraria nela (C58)", () => {
  const preparar = async (codigo: string) => {
    const projeto = await montar(codigo);
    const aberta = await criar(projeto, "Aberta");
    const envio = await transferido(projeto.projetista, {
      projetoId: projeto.id,
      nome: projeto.nomeDe("F001"),
      pastaId: aberta,
    });
    return { projeto, aberta, confirmarEste: () => confirmar(projeto.projetista, envio) };
  };

  it("confirmado antes: o documento entra nela, e a exclusão é recusada", async () => {
    const { projeto, aberta, confirmarEste } = await preparar("ENVA");
    const resultados = await disputarProjeto(projeto.id, [confirmarEste, () => excluir(projeto, aberta)]);
    expect(desfechos(resultados)).toEqual(["OK", expect.stringMatching(/^CONFLITO: .*documentos/)]);
    expect(await lugarDosDocumentos(projeto.id)).toEqual([aberta]);
    await conferirArvore(projeto.id);
  });

  it("excluída antes: o envio é confirmado, e o documento fica solto na fase", async () => {
    const { projeto, aberta, confirmarEste } = await preparar("ENVB");
    const resultados = await disputarProjeto(projeto.id, [() => excluir(projeto, aberta), confirmarEste]);
    expect(desfechos(resultados)).toEqual(["OK", "OK"]);
    expect(await lugarDosDocumentos(projeto.id)).toEqual([null]);
    await conferirArvore(projeto.id);
  });
});

it("uma nova revisão confirmada durante a mudança vai junto para o lugar novo (C59)", async () => {
  const projeto = await montar("REVI");
  const destino = await criar(projeto, "Destino");
  const { documentoId } = await enviar(projeto.projetista, { projetoId: projeto.id, nome: projeto.nomeDe("F001") });
  await banco`UPDATE cde.revisao SET estado = 'COMPARTILHADO', compartilhada_em = criada_em WHERE documento_id = ${documentoId}`;
  const nova = await transferido(projeto.projetista, {
    projetoId: projeto.id,
    nome: projeto.nomeDe("F001", "R01.pdf"),
  });
  const resultados = await disputarProjeto(projeto.id, [
    () => mover(projeto, documentoId, destino),
    () => confirmar(projeto.projetista, nova),
  ]);
  expect(desfechos(resultados)).toEqual(["OK", "OK"]);
  expect(await lugarDosDocumentos(projeto.id)).toEqual([destino]);
  expect(await banco`SELECT id FROM cde.revisao WHERE documento_id = ${documentoId}`).toHaveLength(2);
});

it("dois movimentos que juntos fariam um ciclo: o segundo é recusado (C58)", async () => {
  const projeto = await montar("CICLO");
  const [uma, outra] = [await criar(projeto, "Uma"), await criar(projeto, "Outra")];
  const resultados = await disputarProjeto(projeto.id, [
    () => moverPasta(projeto, uma, outra),
    () => moverPasta(projeto, outra, uma),
  ]);
  expect(desfechos(resultados)).toEqual(["OK", expect.stringMatching(/^INVALIDO: .*dentro dela mesma/)]);
  expect(await eventosDe(projeto.id, "PASTA_MOVIDA")).toBe(1);
  await conferirArvore(projeto.id);
});

describe("dois nomes iguais ao mesmo tempo (C58)", () => {
  it("criando: só uma nasce, e a outra recebe o motivo", async () => {
    const projeto = await montar("NOMEA");
    const resultados = await disputarProjeto(projeto.id, [
      () => criar(projeto, "Plantas"),
      () => criar(projeto, " PLANTAS ", null, projeto.coordenador),
    ]);
    expect(desfechos(resultados)).toEqual(["OK", expect.stringMatching(/^CONFLITO: Já existe uma subpasta/)]);
    expect(await eventosDe(projeto.id, "PASTA_CRIADA")).toBe(1);
  });

  it("uma renomeada e outra movida para o mesmo lugar", async () => {
    const projeto = await montar("NOMEB");
    const mae = await criar(projeto, "Mãe");
    const [dentro, fora] = [await criar(projeto, "Dentro", mae), await criar(projeto, "Plantas")];
    const resultados = await disputarProjeto(projeto.id, [
      () => renomearSubpasta(projeto.coordenador.em(), { projetoId: projeto.id, pastaId: dentro, nome: "plantas" }),
      () => moverPasta(projeto, fora, mae),
    ]);
    expect(desfechos(resultados)).toEqual(["OK", expect.stringMatching(/^CONFLITO: Já existe uma subpasta/)]);
  });
});

it("quem acabou de sair do projeto não conclui a mudança que estava esperando (C53)", async () => {
  const projeto = await montar("SAIU");
  const { id: projetoId, coordenador, projetista } = projeto;
  const destino = await criar(projeto, "Destino");
  const { documentoId } = await enviar(projetista, { projetoId, nome: projeto.nomeDe("F001") });
  const resultados = await disputarProjeto(projetoId, [
    () => removerMembro(coordenador.em(), { projetoId, membroId: projetista.membroId }),
    () => mover(projeto, documentoId, destino),
  ]);
  expect(desfechos(resultados)).toEqual(["OK", "NAO_ENCONTRADO: Não encontrado."]);
  expect(await lugarDosDocumentos(projetoId)).toEqual([null]);
});

it("muitas mudanças e envios juntos terminam sem deadlock, e a árvore continua inteira", async () => {
  const projeto = await montar("MUITOS");
  const { id: projetoId, projetista } = projeto;
  const pastas = [await criar(projeto, "A"), await criar(projeto, "B"), await criar(projeto, "C")];
  const documentos = [];
  for (const folha of ["F001", "F002", "F003"]) {
    documentos.push((await enviar(projetista, { projetoId, nome: projeto.nomeDe(folha), pastaId: pastas[0] })).documentoId);
  }
  const prontos = [];
  for (const [indice, folha] of ["F011", "F012", "F013", "F014"].entries()) {
    prontos.push(await transferido(projetista, { projetoId, nome: projeto.nomeDe(folha), pastaId: pastas[indice % 3] }));
  }

  const resultados = await Promise.allSettled([
    ...prontos.map((envio) => confirmar(projetista, envio)),
    ...documentos.map((documentoId, indice) => mover(projeto, documentoId, pastas[(indice + 1) % 3])),
    ...pastas.map((pastaId, indice) => moverPasta(projeto, pastaId, pastas[(indice + 1) % 3])),
    ...pastas.map((pastaId) => excluir(projeto, pastaId)),
    criar(projeto, "D", pastas[1]),
  ]);

  expect(desfechos(resultados).filter((desfecho) => desfecho.startsWith("INESPERADO"))).toEqual([]);
  expect(desfechos(resultados).slice(0, prontos.length)).toEqual(prontos.map(() => "OK"));
  expect(await lugarDosDocumentos(projetoId)).toHaveLength(documentos.length + prontos.length);
  await conferirArvore(projetoId);
});
