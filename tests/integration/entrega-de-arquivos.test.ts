import { beforeEach, describe, expect, it, vi } from "vitest";
import type { IUnitOfWork, Repositorios } from "@/core/ports/unit-of-work";
import type { ArquivoConfirmado } from "@/core/use-cases/confirmar-envio";
import { abrirPrancha, emitirDownload } from "@/core/use-cases/emitir-download";
import { AGORA, codigoDoErro, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { usarArmazenamento } from "../apoio/envio";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { consultar, fotografar, unitOfWork, cenario } = usarBancoDeTeste();
const { aberto, contextoDe, enviar } = usarArmazenamento();

const CONTEUDO = "%PDF de mentira";

let ria: MontagemDeProjeto;
let ana: Pessoa;
let leitor: Pessoa;
let pdf: ArquivoConfirmado;

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  const { id } = await cenario.equipe(ria, "Arquitetura", ["ARQ"]);
  ana = await cenario.membro(ria, "ana", "PROJETISTA", id);
  leitor = await cenario.membro(ria, "leitor", "LEITOR");
  pdf = await enviar(ana, { projetoId: ria.id, nome: "ria-arq-ex-pl-f001-r00.PDF", conteudo: CONTEUDO });
  await consultar("UPDATE cde.revisao SET estado = 'PUBLICADO', compartilhada_em = criada_em, publicada_em = criada_em");
});

type Opcoes = Parameters<typeof contextoDe>[1];
const baixar = (pessoa: Pessoa, arquivoId = pdf.arquivoId, opcoes?: Opcoes) =>
  emitirDownload(contextoDe(pessoa, opcoes), { projetoId: ria.id, arquivoId });
const abrir = (pessoa: Pessoa, arquivoId = pdf.arquivoId, opcoes?: Opcoes) =>
  abrirPrancha(contextoDe(pessoa, opcoes), { projetoId: ria.id, arquivoId });

const acessos = () =>
  consultar(`
    SELECT tipo, ator_usuario_id AS quem, alvo_tipo, alvo_id, antes, depois, ocorrido_em AS quando
    FROM cde.evento WHERE tipo IN ('ARQUIVO_BAIXADO', 'PRANCHA_ABERTA') ORDER BY id`);
const tipos = async () => (await acessos()).map(({ tipo }) => tipo);

const espiarUrl = () => vi.spyOn(aberto().storage, "createDownloadUrl");

describe("baixar", () => {
  it("registra quem, qual arquivo e quando antes de criar a URL, que vale por cinco minutos (C48)", async () => {
    const criar = espiarUrl();
    let registradosAntes: unknown[] = [];
    criar.mockImplementationOnce(async (chave, validade) => {
      registradosAntes = await acessos();
      return `${chave} por ${validade}`;
    });
    try {
      const { url } = await baixar(leitor);
      expect(url).toMatch(/^projetos\/.* por 300$/);
    } finally {
      criar.mockRestore();
    }
    const [revisao] = await consultar("SELECT id FROM cde.revisao");
    expect(registradosAntes).toEqual([
      {
        tipo: "ARQUIVO_BAIXADO",
        quem: leitor.usuario.id,
        alvo_tipo: "DOCUMENTO",
        alvo_id: pdf.documentoId,
        antes: null,
        depois: {
          revisaoId: revisao.id,
          codigo: "RIA-ARQ-EX-PL-F001",
          numero: 0,
          arquivoId: pdf.arquivoId,
          versaoInterna: 1,
          formato: "PDF",
        },
        quando: AGORA,
      },
    ]);
  });

  it("se o registro falhar, não há URL (C48)", async () => {
    const semRegistro: IUnitOfWork = {
      run: (fn) =>
        unitOfWork.run((repositorios) =>
          fn({
            ...repositorios,
            eventos: { ...repositorios.eventos, registrar: () => Promise.reject(new Error("caiu")) },
          } satisfies Repositorios),
        ),
    };
    const criar = espiarUrl();
    try {
      for (const entregar of [emitirDownload, abrirPrancha]) {
        const contexto = { ...contextoDe(leitor), unitOfWork: semRegistro };
        await expect(entregar(contexto, { projetoId: ria.id, arquivoId: pdf.arquivoId })).rejects.toThrow("caiu");
      }
      expect(criar).not.toHaveBeenCalled();
    } finally {
      criar.mockRestore();
    }
    expect(await acessos()).toEqual([]);
  });

  it("um evento por clique", async () => {
    await baixar(leitor);
    await baixar(leitor);
    expect(await tipos()).toEqual(["ARQUIVO_BAIXADO", "ARQUIVO_BAIXADO"]);
  });

  it("o arquivo chega inteiro, com o nome CODIGO-RXX.ext (C50)", async () => {
    const dwg = await enviar(ana, { projetoId: ria.id, nome: "RIA-ARQ-EX-PL-F001-R01.dwg", conteudo: "dwg" });
    for (const [pessoa, { arquivoId }, nome, conteudo] of [
      [leitor, pdf, "RIA-ARQ-EX-PL-F001-R00.pdf", CONTEUDO],
      [ana, dwg, "RIA-ARQ-EX-PL-F001-R01.dwg", "dwg"],
    ] as const) {
      const resposta = await fetch((await baixar(pessoa, arquivoId)).url);
      expect(resposta.status).toBe(200);
      expect(resposta.headers.get("content-disposition")).toContain(`attachment; filename="${nome}"`);
      expect(await resposta.text()).toBe(conteudo);
    }
  });

  it("sem armazenamento no ambiente, avisa e não registra; o que está oculto continua inexistente", async () => {
    const sem = (pessoa: Pessoa) => ({ ...contextoDe(pessoa), armazenamento: null });
    const dados = { projetoId: ria.id, arquivoId: pdf.arquivoId };
    const estranho = await cenario.conta("estranho");
    const antes = await fotografar();
    for (const entregar of [emitirDownload, abrirPrancha]) {
      expect(await codigoDoErro(entregar(sem(leitor), dados))).toBe("CONFLITO");
      expect(await codigoDoErro(entregar(sem(estranho), dados))).toBe("NAO_ENCONTRADO");
    }
    expect(await fotografar()).toEqual(antes);
  });
});

describe("abrir a prancha (C49)", () => {
  it("entrega o mesmo arquivo e grava só PRANCHA_ABERTA, uma vez por pessoa, arquivo e dia", async () => {
    const outro = await enviar(ana, { projetoId: ria.id, nome: "RIA-ARQ-EX-PL-F002-R00.pdf" });
    const primeira = await abrir(ana);
    expect(await (await fetch(primeira.url)).text()).toBe(CONTEUDO);
    // A segunda também recebe a URL: só o registro não se repete.
    expect((await fetch((await abrir(ana)).url)).status).toBe(200);
    await abrir(leitor);
    await abrir(ana, outro.arquivoId);
    await abrir(ana, outro.arquivoId);
    expect((await acessos()).map(({ tipo, quem, depois }) => [tipo, quem, (depois as { arquivoId: string }).arquivoId])).toEqual([
      ["PRANCHA_ABERTA", ana.usuario.id, pdf.arquivoId],
      ["PRANCHA_ABERTA", leitor.usuario.id, pdf.arquivoId],
      ["PRANCHA_ABERTA", ana.usuario.id, outro.arquivoId],
    ]);
  });

  it("o dia vira à meia-noite de Brasília, e não na do servidor", async () => {
    const em = (instante: string) => abrir(leitor, pdf.arquivoId, { agora: new Date(instante) });
    await em("2027-01-10T03:00:00.000Z");
    await em("2027-01-10T23:59:59.999Z");
    // Já é dia 11 em UTC, mas ainda dia 10 no Brasil.
    await em("2027-01-11T00:00:00.000Z");
    await em("2027-01-11T02:59:59.999Z");
    expect(await tipos()).toHaveLength(1);
    await em("2027-01-11T03:00:00.000Z");
    expect(await tipos()).toHaveLength(2);
    // Um relógio atrasado não abre o dia anterior de novo.
    await em("2027-01-10T12:00:00.000Z");
    expect(await tipos()).toHaveLength(2);
  });

  it("baixar no mesmo dia continua registrado, antes e depois de abrir", async () => {
    await baixar(leitor);
    await abrir(leitor);
    await baixar(leitor);
    expect(await tipos()).toEqual(["ARQUIVO_BAIXADO", "PRANCHA_ABERTA", "ARQUIVO_BAIXADO"]);
  });

  it("só serve para PDF, sem registrar nada nos outros formatos", async () => {
    const dwg = await enviar(ana, { projetoId: ria.id, nome: "RIA-ARQ-EX-PL-F002-R00.dwg" });
    const antes = await fotografar();
    expect(await codigoDoErro(abrir(ana, dwg.arquivoId))).toBe("INVALIDO");
    // Para quem não o vê, ele nem existe.
    expect(await codigoDoErro(abrir(leitor, dwg.arquivoId))).toBe("NAO_ENCONTRADO");
    expect(await fotografar()).toEqual(antes);
  });
});
