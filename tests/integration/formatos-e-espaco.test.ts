import { beforeEach, describe, expect, it } from "vitest";
import { FORMATOS_INICIAIS } from "@/core/domain/formato";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { conferirLote } from "@/core/use-cases/conferir-lote";
import { consultarArmazenamento } from "@/core/use-cases/consultar-armazenamento";
import { definirFormatos } from "@/core/use-cases/definir-formatos";
import { iniciarEnvio } from "@/core/use-cases/iniciar-envio";
import { AGORA, codigoDoErro, diasDepois, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { arquivoCom, LIMITES, usarArmazenamento } from "../apoio/envio";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { consultar, fotografar, cenario } = usarBancoDeTeste();
const { contextoDe, enviar } = usarArmazenamento();

let ria: MontagemDeProjeto;
let ana: Pessoa;

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  const { id } = await cenario.equipe(ria, "Arquitetura", ["ARQ"]);
  ana = await cenario.membro(ria, "ana", "PROJETISTA", id);
});

const definir = (formatos: readonly string[], origem: readonly string[] = FORMATOS_INICIAIS, pessoa = ria.coordenador) =>
  definirFormatos(pessoa.em(), { projetoId: ria.id, formatos, origem });
const gravados = async () => (await abrirProjeto(ria.coordenador.em(), { projetoId: ria.id })).projeto.formatosAceitos;
const eventos = () =>
  consultar(`SELECT ator_usuario_id AS autor, antes, depois FROM cde.evento WHERE tipo = 'FORMATOS_DEFINIDOS' AND projeto_id = $1`, [ria.id]);

describe("formatos aceitos (C43)", () => {
  it("a coordenação altera, com evento só quando muda", async () => {
    await definir(["SKP", "PDF"]);
    expect(await gravados()).toEqual(["PDF", "SKP"]);
    expect(await eventos()).toEqual([
      {
        autor: ria.coordenador.usuario.id,
        antes: { formatosAceitos: FORMATOS_INICIAIS },
        depois: { formatosAceitos: ["PDF", "SKP"] },
      },
    ]);

    await definir(["PDF", "SKP", "PDF"], ["SKP", "PDF"]);
    expect(await eventos()).toHaveLength(1);
  });

  it("quem não coordena recebe NEGADO, e quem é de fora, NAO_ENCONTRADO; nada é gravado", async () => {
    const negados = [
      ana,
      await cenario.membro(ria, "obra", "OBRA"),
      await cenario.membro(ria, "leitor", "LEITOR"),
      await cenario.administrador(),
    ];
    const deFora = [await cenario.conta("estranho"), (await cenario.projeto("IPE")).coordenador];
    const antes = await fotografar();
    for (const pessoa of negados) expect(await codigoDoErro(definir(["PDF"], undefined, pessoa))).toBe("NEGADO");
    for (const pessoa of deFora) expect(await codigoDoErro(definir(["PDF"], undefined, pessoa))).toBe("NAO_ENCONTRADO");
    expect(await fotografar()).toEqual(antes);
  });

  it("exige ao menos um, só do catálogo", async () => {
    const antes = await fotografar();
    for (const formatos of [[], ["EXE"], ["PDF", "pdf"], ["PDF\u0000"]]) {
      await expect(definir(formatos)).rejects.toMatchObject({ codigo: "INVALIDO", campo: "formatosAceitos" });
    }
    expect(await fotografar()).toEqual(antes);
  });

  it("recusa a tela desatualizada, sem desfazer a mudança da outra pessoa", async () => {
    await definir(["PDF"]);
    await expect(definir(["PDF", "DWG"])).rejects.toMatchObject({
      codigo: "CONFLITO",
      message: expect.stringContaining("Outra pessoa mudou os formatos"),
    });
    expect(await gravados()).toEqual(["PDF"]);
  });

  it("vale para os novos envios, e o que já foi enviado continua", async () => {
    const dwg = "RIA-ARQ-EX-PL-F001-R00.dwg";
    const skp = "RIA-ARQ-EX-PL-F002-R00.skp";
    const problemas = async (nome: string) =>
      (await conferirLote(contextoDe(ana), { projetoId: ria.id, arquivos: [{ nome, tamanho: 1 }] }))[0].problemas;
    await enviar(ana, { projetoId: ria.id, nome: dwg });
    expect(await problemas(skp)).toMatchObject([{ campo: "FORMATO" }]);

    await definir(["PDF", "SKP"]);

    expect(await problemas(skp)).toEqual([]);
    expect(await problemas(dwg)).toMatchObject([{ campo: "FORMATO" }]);
    expect(await codigoDoErro(iniciarEnvio(contextoDe(ana), { projetoId: ria.id, arquivo: arquivoCom(dwg) }))).not.toBeNull();
    expect(await consultar("SELECT formato FROM cde.arquivo")).toEqual([{ formato: "DWG" }]);
  });
});

describe("espaço usado (C43)", () => {
  const consultarCom = (espacoTotal: number, pessoa = ria.coordenador, agora = AGORA) =>
    consultarArmazenamento(contextoDe(pessoa, { agora, limites: { ...LIMITES, espacoTotal } }), { projetoId: ria.id });
  const enviarOitenta = (projeto: MontagemDeProjeto, autor: Pessoa, codigo: string) =>
    enviar(autor, { projetoId: projeto.id, nome: `${codigo}-ARQ-EX-PL-F001-R00.pdf`, conteudo: "x".repeat(80) });

  it("avisa a partir de 80%, e não antes", async () => {
    expect((await consultarCom(100)).espaco).toMatchObject({ emUso: 0, percentual: 0, emAlerta: false });
    await enviarOitenta(ria, ana, "RIA");
    expect((await consultarCom(101)).espaco).toEqual({ emUso: 80, total: 101, livre: 21, percentual: 79, emAlerta: false });
    expect((await consultarCom(100)).espaco).toEqual({ emUso: 80, total: 100, livre: 20, percentual: 80, emAlerta: true });
    expect((await consultarCom(50)).espaco).toEqual({ emUso: 80, total: 50, livre: 0, percentual: 160, emAlerta: true });
  });

  it("soma todos os projetos, e conta os envios em andamento só enquanto valem", async () => {
    const ipe = await cenario.projeto("IPE");
    const { id } = await cenario.equipe(ipe, "Arquitetura", ["ARQ"]);
    await enviarOitenta(ipe, await cenario.membro(ipe, "bia", "PROJETISTA", id), "IPE");
    const arquivo = arquivoCom("RIA-ARQ-EX-PL-F001-R00.pdf", "y".repeat(20));
    await iniciarEnvio(contextoDe(ana), { projetoId: ria.id, arquivo });

    const espaco = await consultarCom(200);
    expect(espaco.espaco).toMatchObject({ emUso: 100, percentual: 50 });
    expect(JSON.stringify(espaco)).not.toContain("IPE");
    expect((await consultarCom(200, ria.coordenador, diasDepois(1))).espaco.emUso).toBe(80);
  });

  it("mostra os limites, os formatos e a permissão calculada no servidor", async () => {
    expect(await consultarCom(100)).toMatchObject({
      envio: {
        tamanhoMaximo: LIMITES.tamanhoMaximo,
        formatosAceitos: FORMATOS_INICIAIS,
        allowedActions: { definirFormatos: { permitida: true } },
      },
    });
  });

  it("o administrador geral vê o mesmo total e o mesmo alerta, sem os formatos; os demais papéis, nada", async () => {
    await enviarOitenta(ria, ana, "RIA");
    const { espaco } = await consultarCom(100);
    expect(espaco.emAlerta).toBe(true);
    expect(await consultarCom(100, await cenario.administrador())).toEqual({ espaco, envio: null });
    for (const pessoa of [ana, await cenario.membro(ria, "obra", "OBRA"), await cenario.conta("estranho")]) {
      expect(await codigoDoErro(consultarCom(100, pessoa))).toBe("NAO_ENCONTRADO");
    }
  });
});
