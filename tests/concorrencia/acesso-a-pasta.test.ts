import { describe, expect, it } from "vitest";
import { ErroDeDominio } from "@/core/domain/erros";
import type { DestinatarioDaLiberacao } from "@/core/domain/liberacao-pasta";
import { consultarAcesso, liberarAcesso, removerAcesso } from "@/core/use-cases/acesso-a-pasta";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import { excluirEquipe } from "@/core/use-cases/gerenciar-equipes";
import { moverDocumento } from "@/core/use-cases/mover-documento";
import { criarSubpasta, excluirSubpasta, moverSubpasta } from "@/core/use-cases/organizar-subpastas";
import type { MontagemDeProjeto, Pessoa } from "../apoio/cenario";
import { usarArmazenamento } from "../apoio/envio";
import { usarServidorDeTeste } from "./apoio/servidor";

const { banco, cenario, disputarProjeto } = usarServidorDeTeste();
const { enviar } = usarArmazenamento();

/** "OK" ou o motivo da recusa; qualquer outro erro, como um deadlock, aparece inteiro. */
const desfechos = (resultados: PromiseSettledResult<unknown>[]) =>
  resultados.map((resultado) => {
    if (resultado.status === "fulfilled") return "OK";
    const { reason } = resultado;
    return reason instanceof ErroDeDominio ? `${reason.codigo}: ${reason.message}` : `INESPERADO: ${String(reason)}`;
  });
const INEXISTENTE = "NAO_ENCONTRADO: Não encontrado.";

interface Montagem extends MontagemDeProjeto {
  readonly projetista: Pessoa;
  readonly leitor: Pessoa & { readonly membroId: string };
  readonly paraLeitor: DestinatarioDaLiberacao;
  /** Sem membros: pode ser excluída. */
  readonly equipeVaziaId: string;
  readonly pastaId: string;
}

const criarPasta = async ({ id, coordenador, disciplinas }: MontagemDeProjeto, nome: string) =>
  (
    await criarSubpasta(coordenador.em(), {
      projetoId: id,
      disciplinaId: disciplinas.ARQ,
      fase: "EXECUTIVO",
      maeId: null,
      nome,
    })
  ).pastaId;

async function montar(codigo: string): Promise<Montagem> {
  const projeto = await cenario.projeto(codigo);
  const arquitetura = await cenario.equipe(projeto, "Arquitetura", ["ARQ"]);
  const vazia = await cenario.equipe(projeto, "Vazia", ["ELE"]);
  const leitor = await cenario.membro(projeto, `${codigo.toLowerCase()}-leitor`);
  return {
    ...projeto,
    projetista: await cenario.membro(projeto, `${codigo.toLowerCase()}-ana`, "PROJETISTA", arquitetura.id),
    leitor,
    paraLeitor: { tipo: "MEMBRO", id: leitor.membroId },
    equipeVaziaId: vazia.id,
    pastaId: await criarPasta(projeto, "Plantas"),
  };
}

const liberar = (projeto: Montagem, para = projeto.paraLeitor, pastaId = projeto.pastaId, por = projeto.coordenador) =>
  liberarAcesso(por.em(), {
    projetoId: projeto.id,
    disciplinaId: projeto.disciplinas.ARQ,
    fase: "EXECUTIVO",
    pastaId,
    para,
    estados: ["WIP"],
    ultimoDia: null,
  });
const remover = ({ id, coordenador }: Montagem, liberacaoId: string) =>
  removerAcesso(coordenador.em(), { projetoId: id, liberacaoId });
const excluirPasta = ({ id, coordenador, pastaId }: Montagem) =>
  excluirSubpasta(coordenador.em(), { projetoId: id, pastaId });

const eventosDe = async ({ id }: Montagem) => {
  const linhas = await banco<{ tipo: string }[]>`
    SELECT tipo FROM cde.evento WHERE projeto_id = ${id} AND tipo IN ('ACESSO_LIBERADO', 'ACESSO_REMOVIDO', 'PASTA_EXCLUIDA') ORDER BY id`;
  return linhas.map(({ tipo }) => tipo);
};
const emAberto = async ({ id }: Montagem) =>
  (await banco`SELECT id FROM cde.liberacao_pasta WHERE projeto_id = ${id} AND encerrada_em IS NULL`).length;
/** O que nenhuma ordem pode deixar. */
const conferirExcluidas = async ({ id }: Montagem) =>
  expect(
    await banco`
      SELECT l.id FROM cde.liberacao_pasta l JOIN cde.pasta p ON p.id = l.pasta_id
      WHERE l.projeto_id = ${id} AND l.encerrada_em IS NULL AND p.excluida_em IS NOT NULL`,
  ).toHaveLength(0);

describe("liberar enquanto a subpasta é excluída (C58, C60)", () => {
  it("liberada antes: a exclusão a encerra", async () => {
    const projeto = await montar("LEXA");
    const resultados = await disputarProjeto(projeto.id, [() => liberar(projeto), () => excluirPasta(projeto)]);
    expect(desfechos(resultados)).toEqual(["OK", "OK"]);
    expect(await emAberto(projeto)).toBe(0);
    expect(await eventosDe(projeto)).toEqual(["ACESSO_LIBERADO", "PASTA_EXCLUIDA"]);
    await conferirExcluidas(projeto);
  });

  it("excluída antes: ela já não existe, e nada é liberado", async () => {
    const projeto = await montar("LEXB");
    const resultados = await disputarProjeto(projeto.id, [() => excluirPasta(projeto), () => liberar(projeto)]);
    expect(desfechos(resultados)).toEqual(["OK", INEXISTENTE]);
    expect(await eventosDe(projeto)).toEqual(["PASTA_EXCLUIDA"]);
    await conferirExcluidas(projeto);
  });
});

describe("remover enquanto a subpasta é excluída (C58, C60)", () => {
  it("removida antes: as duas acontecem", async () => {
    const projeto = await montar("REXA");
    const { liberacaoId } = await liberar(projeto);
    const resultados = await disputarProjeto(projeto.id, [() => remover(projeto, liberacaoId), () => excluirPasta(projeto)]);
    expect(desfechos(resultados)).toEqual(["OK", "OK"]);
    expect(await eventosDe(projeto)).toEqual(["ACESSO_LIBERADO", "ACESSO_REMOVIDO", "PASTA_EXCLUIDA"]);
    expect(await emAberto(projeto)).toBe(0);
  });

  it("excluída antes: a liberação já foi encerrada, e não é encerrada de novo", async () => {
    const projeto = await montar("REXB");
    const { liberacaoId } = await liberar(projeto);
    const resultados = await disputarProjeto(projeto.id, [() => excluirPasta(projeto), () => remover(projeto, liberacaoId)]);
    expect(desfechos(resultados)).toEqual(["OK", INEXISTENTE]);
    expect(await eventosDe(projeto)).toEqual(["ACESSO_LIBERADO", "PASTA_EXCLUIDA"]);
    expect(await emAberto(projeto)).toBe(0);
  });
});

describe("liberar enquanto quem receberia sai (C60)", () => {
  it.each(["membro", "equipe"] as const)("%s: depois da saída, é inexistente; antes, fica sem efeito", async (quem) => {
    for (const liberaAntes of [true, false]) {
      const projeto = await montar(`SAI${quem[0].toUpperCase()}${liberaAntes ? 1 : 2}`);
      const { id: projetoId, coordenador, leitor, equipeVaziaId } = projeto;
      const para = quem === "membro" ? projeto.paraLeitor : ({ tipo: "EQUIPE", id: equipeVaziaId } as const);
      const sair = () =>
        quem === "membro"
          ? removerMembro(coordenador.em(), { projetoId, membroId: leitor.membroId })
          : excluirEquipe(coordenador.em(), { projetoId, equipeId: equipeVaziaId });
      const acoes = [() => liberar(projeto, para), sair];
      const resultados = await disputarProjeto(projetoId, liberaAntes ? acoes : acoes.toReversed());
      expect(desfechos(resultados)).toEqual(liberaAntes ? ["OK", "OK"] : ["OK", INEXISTENTE]);

      const { liberacoes } = await consultarAcesso(coordenador.em(), {
        projetoId,
        disciplinaId: projeto.disciplinas.ARQ,
        fase: "EXECUTIVO",
        pastaId: projeto.pastaId,
      });
      expect(liberacoes).toEqual([]);
    }
  });
});

it("duas liberações iguais juntas: só uma é gravada, e a outra recebe o motivo (C60)", async () => {
  const projeto = await montar("IGUAIS");
  const resultados = await disputarProjeto(projeto.id, [() => liberar(projeto), () => liberar(projeto)]);
  expect(desfechos(resultados)).toEqual(["OK", expect.stringMatching(/^CONFLITO: .*remova a atual/)]);
  expect(await emAberto(projeto)).toBe(1);
  expect(await eventosDe(projeto)).toEqual(["ACESSO_LIBERADO"]);
});

it("duas remoções da mesma: um só evento (C60)", async () => {
  const projeto = await montar("REMDUO");
  const { liberacaoId } = await liberar(projeto);
  const resultados = await disputarProjeto(projeto.id, [
    () => remover(projeto, liberacaoId),
    () => remover(projeto, liberacaoId),
  ]);
  expect(desfechos(resultados)).toEqual(["OK", INEXISTENTE]);
  expect(await eventosDe(projeto)).toEqual(["ACESSO_LIBERADO", "ACESSO_REMOVIDO"]);
});

it("quem acabou de deixar a coordenação não conclui a liberação que estava esperando (C53)", async () => {
  const projeto = await montar("SAIUCO");
  const outro = await cenario.membro(projeto, "saiuco-outro", "COORDENADOR");
  const resultados = await disputarProjeto(projeto.id, [
    () => removerMembro(projeto.coordenador.em(), { projetoId: projeto.id, membroId: outro.membroId }),
    () => liberar(projeto, projeto.paraLeitor, projeto.pastaId, outro),
  ]);
  expect(desfechos(resultados)).toEqual(["OK", INEXISTENTE]);
  expect(await emAberto(projeto)).toBe(0);
});

describe("mover um documento enquanto a liberação do destino é removida (C59, C60)", () => {
  const preparar = async (codigo: string) => {
    const projeto = await montar(codigo);
    const { liberacaoId } = await liberar(projeto);
    const { documentoId } = await enviar(projeto.projetista, { projetoId: projeto.id, nome: `${codigo}-ARQ-EX-PL-F001-R00.pdf` });
    const mover = () =>
      moverDocumento(projeto.projetista.em(), { projetoId: projeto.id, documentoId, destinoId: projeto.pastaId });
    return { projeto, mover, removerEsta: () => remover(projeto, liberacaoId) };
  };

  it("movido antes: diz quem ganhou acesso naquele momento", async () => {
    const { projeto, mover, removerEsta } = await preparar("MREMA");
    const [movido, removida] = await disputarProjeto(projeto.id, [mover, removerEsta]);
    const { nome } = projeto.leitor.usuario;
    expect(movido).toEqual({ status: "fulfilled", value: { ganham: [{ nome, equipe: null, estados: ["WIP"] }], perdem: [] } });
    expect(removida.status).toBe("fulfilled");
  });

  it("removida antes: ninguém ganha acesso", async () => {
    const { projeto, mover, removerEsta } = await preparar("MREMB");
    const [removida, movido] = await disputarProjeto(projeto.id, [removerEsta, mover]);
    expect(removida.status).toBe("fulfilled");
    expect(movido).toEqual({ status: "fulfilled", value: { ganham: [], perdem: [] } });
  });
});

it("muitas mudanças de acesso, de pastas e de documentos juntas terminam sem deadlock", async () => {
  const projeto = await montar("MISTO");
  const { id: projetoId, coordenador, projetista, paraLeitor } = projeto;
  const pastas = [projeto.pastaId, await criarPasta(projeto, "B"), await criarPasta(projeto, "C")];
  const { documentoId } = await enviar(projetista, { projetoId, nome: "MISTO-ARQ-EX-PL-F001-R00.pdf" });
  const antigas = [];
  for (const pastaId of pastas) antigas.push((await liberar(projeto, paraLeitor, pastaId)).liberacaoId);

  const resultados = await Promise.allSettled([
    ...pastas.map((pastaId) => liberar(projeto, { tipo: "EQUIPE", id: projeto.equipeVaziaId }, pastaId)),
    ...antigas.map((liberacaoId) => remover(projeto, liberacaoId)),
    moverDocumento(projetista.em(), { projetoId, documentoId, destinoId: pastas[1] }),
    moverSubpasta(coordenador.em(), { projetoId, pastaId: pastas[2], destinoId: pastas[1] }),
    ...pastas.map((pastaId) => excluirSubpasta(coordenador.em(), { projetoId, pastaId })),
    removerMembro(coordenador.em(), { projetoId, membroId: projeto.leitor.membroId }),
    excluirEquipe(coordenador.em(), { projetoId, equipeId: projeto.equipeVaziaId }),
  ]);
  expect(desfechos(resultados).filter((desfecho) => desfecho.startsWith("INESPERADO"))).toEqual([]);
  await conferirExcluidas(projeto);
});
