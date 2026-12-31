import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { arquivoBaixado, arquivoEnviado, documentoMovido } from "@/core/domain/eventos";
import type { LiberacaoPasta } from "@/core/domain/liberacao-pasta";
import { excluirPasta, novaPasta, renomearPasta, type Pasta } from "@/core/domain/pasta";
import { abrirDocumento } from "@/core/use-cases/abrir-documento";
import { removerMembro } from "@/core/use-cases/alterar-membro";
import { DOCUMENTOS_POR_PAGINA, listarDocumentos, type ParametrosDaLista } from "@/core/use-cases/listar-documentos";
import { ACESSOS_RECENTES, obterHistorico } from "@/core/use-cases/obter-historico";
import { AGORA, codigoDoErro, diasDepois, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { usarArmazenamento } from "../apoio/envio";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { gravarDocumento, type DocumentoAGravar } from "./apoio/documentos";

const { consultar, unitOfWork, cenario } = usarBancoDeTeste();
const { enviar } = usarArmazenamento();

let ria: MontagemDeProjeto;
let ana: Pessoa & { membroId: string };
let edu: Pessoa & { membroId: string };
let obra: Pessoa;
let leitor: Pessoa & { membroId: string };

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  const arquitetura = await cenario.equipe(ria, "Arquitetura", ["ARQ"]);
  const estrutura = await cenario.equipe(ria, "Estrutura", ["EST"]);
  ana = await cenario.membro(ria, "ana", "PROJETISTA", arquitetura.id);
  edu = await cenario.membro(ria, "edu", "PROJETISTA", estrutura.id);
  obra = await cenario.membro(ria, "obra", "OBRA");
  leitor = await cenario.membro(ria, "leitor", "LEITOR");
});

const gravar = (dados: Partial<DocumentoAGravar> & Pick<DocumentoAGravar, "chavePrancha" | "revisoes">) =>
  gravarDocumento(unitOfWork, {
    projetoId: ria.id,
    disciplinaId: ria.disciplinas.ARQ,
    autorId: ana.usuario.id,
    ...dados,
  });

const listar = (pessoa: Pessoa, parametros: ParametrosDaLista = {}, agora = AGORA) =>
  listarDocumentos(pessoa.em(agora), { projetoId: ria.id, parametros });
const abrir = (pessoa: Pessoa, documentoId: string) => abrirDocumento(pessoa.em(), { projetoId: ria.id, documentoId });
const historico = (pessoa: Pessoa, documentoId: string) =>
  obterHistorico(pessoa.em(), { projetoId: ria.id, documentoId });
const codigos = async (pessoa: Pessoa, parametros?: ParametrosDaLista) =>
  (await listar(pessoa, parametros)).linhas.map(({ codigo }) => codigo);

async function criarPasta(nome: string, mae: Pasta | null = null): Promise<Pasta> {
  const dados = { projetoId: ria.id, disciplinaId: ria.disciplinas.ARQ, fase: "EXECUTIVO", maeId: mae?.id ?? null, nome } as const;
  const pasta = novaPasta(dados, mae ? [mae] : [], AGORA);
  await unitOfWork.run(({ documentos }) => documentos.salvarPasta(pasta));
  return pasta;
}

const liberar = (mudanca: Partial<LiberacaoPasta>) =>
  unitOfWork.run(({ projetos }) =>
    projetos.salvarLiberacao({
      id: randomUUID(),
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      fase: null,
      pastaId: null,
      para: { tipo: "MEMBRO", id: edu.membroId },
      estados: ["WIP"],
      validoAte: null,
      liberadaPor: ria.coordenador.usuario.id,
      criadaEm: AGORA,
      encerradaEm: null,
      ...mudanca,
    }),
  );

const NEGADAS = { permitida: false, motivoDoBloqueio: null };

describe("a linha da lista", () => {
  it("traz a revisão exibida e tudo o que a tela mostra; R02 em WIP só para quem vê esse WIP (C45)", async () => {
    const { documento } = await gravar({
      chavePrancha: "F001",
      revisoes: [
        { estado: "PUBLICADO", codigo: "RIA-A0", titulo: "Térreo", versoes: [["PDF", "DWG"]] },
        { estado: "COMPARTILHADO", codigo: "RIA-A1", titulo: "Térreo revisto" },
        { estado: "WIP", codigo: "RIA-A2", titulo: "Térreo em estudo" },
      ],
    });
    const { ARQ } = ria.disciplinas;
    const doProjetista = {
      documentoId: documento.id,
      disciplina: { id: ARQ, codigo: "ARQ", nome: "Arquitetura" },
      fase: { valor: "EXECUTIVO", nome: "Executivo", publicado: "Pode ser executado" },
      equipe: "Arquitetura",
      pastaId: null,
      codigo: "RIA-A1",
      titulo: "Térreo revisto",
      numero: 1,
      rxx: "R01",
      estado: "COMPARTILHADO",
      vigencia: "VIGENTE",
      formatos: ["PDF"],
      atualizadaEm: AGORA,
      versaoInterna: null,
      wipMaisNovo: null,
      outrosEstados: [{ numero: 0, rxx: "R00", estado: "PUBLICADO" }],
      pedido: null,
      comRessalvas: false,
      allowedActions: { enviarRevisao: NEGADAS, mover: NEGADAS },
    };
    expect((await listar(edu)).linhas).toEqual([doProjetista]);
    const permitida = { permitida: true, motivoDoBloqueio: null };
    expect((await listar(ana)).linhas).toEqual([
      {
        ...doProjetista,
        versaoInterna: 1,
        wipMaisNovo: "R02",
        outrosEstados: [{ numero: 2, rxx: "R02", estado: "WIP" }, ...doProjetista.outrosEstados],
        pedido: "SEM_PEDIDO",
        allowedActions: { enviarRevisao: permitida, mover: permitida },
      },
    ]);
    // A obra não sabe da R01, e a R00 dela é a vigente.
    expect((await listar(obra)).linhas).toEqual([
      {
        ...doProjetista,
        codigo: "RIA-A0",
        titulo: "Térreo",
        numero: 0,
        rxx: "R00",
        estado: "PUBLICADO",
        formatos: ["PDF", "DWG"],
        outrosEstados: [],
      },
    ]);
    expect((await listar(ria.coordenador)).linhas[0].allowedActions).toEqual({ enviarRevisao: NEGADAS, mover: permitida });
  });

  it("só com WIP, a linha aparece sem vigência para quem o vê; sem equipe, a coluna fica nula", async () => {
    await gravar({ chavePrancha: "F001", revisoes: [{ estado: "WIP" }], disciplinaId: ria.disciplinas.PAI });
    expect((await listar(ria.coordenador)).linhas).toMatchObject([
      { rxx: "R00", vigencia: null, wipMaisNovo: null, equipe: null, outrosEstados: [] },
    ]);
    expect(await codigos(ana)).toEqual([]);
  });

  it("em uma pasta de estado, traz a revisão daquele estado e os outros estados visíveis (C46)", async () => {
    await gravar({
      chavePrancha: "F001",
      revisoes: [
        { estado: "ARQUIVADO" },
        { estado: "ARQUIVADO" },
        { estado: "PUBLICADO" },
        { estado: "COMPARTILHADO" },
        { estado: "WIP" },
      ],
    });
    const linhaEm = async (pessoa: Pessoa, estado: string) => {
      const { linhas } = await listar(pessoa, { estado });
      return linhas.map(({ rxx, vigencia, wipMaisNovo, outrosEstados }) => ({
        rxx,
        vigencia,
        wipMaisNovo,
        outros: outrosEstados.map((outro) => `${outro.rxx} ${outro.estado}`),
      }));
    };
    const [wip, compartilhada, publicada, arquivada] = ["R04 WIP", "R03 COMPARTILHADO", "R02 PUBLICADO", "R01 ARQUIVADO"];
    expect(await linhaEm(ana, "PUBLICADO")).toEqual([
      { rxx: "R02", vigencia: "SUBSTITUIDA", wipMaisNovo: "R04", outros: [wip, compartilhada, arquivada] },
    ]);
    // Entre duas arquivadas, só a de maior RXX, e a outra não conta como outro estado.
    expect(await linhaEm(ana, "ARQUIVADO")).toEqual([
      { rxx: "R01", vigencia: "SUBSTITUIDA", wipMaisNovo: "R04", outros: [wip, compartilhada, publicada] },
    ]);
    expect(await linhaEm(ana, "WIP")).toEqual([
      { rxx: "R04", vigencia: null, wipMaisNovo: null, outros: [compartilhada, publicada, arquivada] },
    ]);
    expect(await linhaEm(edu, "PUBLICADO")).toEqual([
      { rxx: "R02", vigencia: "SUBSTITUIDA", wipMaisNovo: null, outros: [compartilhada] },
    ]);
    expect(await linhaEm(edu, "ARQUIVADO")).toEqual([]);
    expect(await linhaEm(obra, "PUBLICADO")).toEqual([{ rxx: "R02", vigencia: "VIGENTE", wipMaisNovo: null, outros: [] }]);
    expect(await linhaEm(edu, "WIP")).toEqual([]);
  });

  it("código e título de um WIP oculto não aparecem nem são encontrados; % e _ são texto (C47)", async () => {
    await gravar({
      chavePrancha: "F001",
      revisoes: [
        { estado: "COMPARTILHADO", codigo: "RIA-VELHO", titulo: "Escada 100% pronta" },
        { estado: "WIP", codigo: "RIA-NOVO", titulo: "Elevador" },
      ],
    });
    await gravar({ chavePrancha: "F002", revisoes: [{ estado: "COMPARTILHADO", codigo: "RIA_OUTRO", titulo: "Corte" }] });
    for (const q of ["elevador", "NOVO"]) {
      expect((await listar(edu, { q })).total).toBe(0);
      expect(await codigos(ana, { q, estado: "WIP" })).toEqual(["RIA-NOVO"]);
    }
    expect(await codigos(edu, { q: "100%" })).toEqual(["RIA-VELHO"]);
    expect(await codigos(edu, { q: "%" })).toEqual(["RIA-VELHO"]);
    expect(await codigos(edu, { q: "a_o" })).toEqual(["RIA_OUTRO"]);
    expect(await codigos(edu, { q: "ria" })).toEqual(["RIA-VELHO", "RIA_OUTRO"]);
    expect(JSON.stringify(await listar(edu))).not.toMatch(/NOVO|Elevador/);
  });
});

describe("lugares, filtros e páginas", () => {
  it("a fase lista os soltos e a subpasta o que está nela; a busca olha também dentro", async () => {
    const plantas = await criarPasta("Plantas");
    const terreo = await criarPasta("Térreo", plantas);
    const { ARQ } = ria.disciplinas;
    const revisoes = [{ estado: "COMPARTILHADO" as const, titulo: "Planta" }];
    await gravar({ chavePrancha: "SOLTO", revisoes });
    await gravar({ chavePrancha: "NAS-PLANTAS", pastaId: plantas.id, revisoes });
    await gravar({ chavePrancha: "NO-TERREO", pastaId: terreo.id, revisoes });
    await gravar({ chavePrancha: "ANTIGO", fase: "ANTEPROJETO", revisoes });

    const naFase = { disciplina: ARQ, fase: "EXECUTIVO" };
    expect(await codigos(edu, naFase)).toEqual(["SOLTO"]);
    expect(await codigos(edu, { ...naFase, q: "planta" })).toEqual(["NAS-PLANTAS", "NO-TERREO", "SOLTO"]);
    expect(await codigos(edu, { pasta: plantas.id })).toEqual(["NAS-PLANTAS"]);
    expect(await codigos(edu, { pasta: plantas.id, q: "planta" })).toEqual(["NAS-PLANTAS", "NO-TERREO"]);
    expect(await codigos(edu, { disciplina: ARQ })).toEqual(["ANTIGO", "NAS-PLANTAS", "NO-TERREO", "SOLTO"]);
    expect(await codigos(edu, { fase: "ANTEPROJETO" })).toEqual(["ANTIGO"]);

    // Só com a subpasta no endereço, o lugar volta completo, para a árvore abrir nele.
    const { lugar, arvore } = await listar(edu, { pasta: terreo.id, estado: "COMPARTILHADO" });
    expect(lugar).toEqual({ estado: "COMPARTILHADO", disciplinaId: ARQ, fase: "EXECUTIVO", pastaId: terreo.id });
    const [arquitetura] = arvore;
    const executivo = arquitetura.pastas.find(({ chave }) => chave === "EXECUTIVO")!;
    expect([arquitetura, executivo, executivo.pastas[0], executivo.pastas[0].pastas[0]]).toMatchObject([
      { codigo: "ARQ", contagem: { todos: 4 }, apareceVazia: false },
      { nome: "Executivo", contagem: { todos: 3, porEstado: { COMPARTILHADO: 3, WIP: 0 } } },
      { nome: "Plantas", contagem: { todos: 2 }, lugar: { pastaId: plantas.id } },
      { nome: "Térreo", contagem: { todos: 1 }, pastas: [] },
    ]);
  });

  it("com a fase no primeiro nível, a árvore se inverte e os lugares continuam certos", async () => {
    await unitOfWork.run(async ({ projetos }) =>
      projetos.salvarEstrutura({ ...(await projetos.estrutura(ria.id)), ordem: "FASE_DISCIPLINA" }),
    );
    await gravar({ chavePrancha: "F001", revisoes: [{ estado: "PUBLICADO" }] });
    const { ARQ } = ria.disciplinas;
    expect((await listar(obra)).arvore).toMatchObject([
      {
        chave: "EXECUTIVO",
        lugar: { fase: "EXECUTIVO" },
        contagem: { todos: 1 },
        pastas: [{ chave: ARQ, codigo: "ARQ", lugar: { disciplinaId: ARQ, fase: "EXECUTIVO" }, contagem: { todos: 1 } }],
      },
    ]);
  });

  it("lugar oculto, inexistente ou inválido responde exatamente o mesmo, sem derrubar a tela", async () => {
    const secreta = await criarPasta("Secreta");
    await gravar({ chavePrancha: "F001", pastaId: secreta.id, revisoes: [{ estado: "WIP" }] });
    await gravar({ chavePrancha: "F002", disciplinaId: ria.disciplinas.EST, revisoes: [{ estado: "PUBLICADO" }] });
    const { ARQ, EST } = ria.disciplinas;
    const inexistente = await listar(leitor, { pasta: randomUUID() });
    expect(inexistente).toMatchObject({ lugar: null, total: 0, linhas: [], contagem: { todos: 1 } });
    for (const parametros of [
      { pasta: secreta.id },
      { pasta: "x" },
      { pasta: "\u0000" },
      { disciplina: ARQ },
      { disciplina: "x" },
      { disciplina: ARQ, fase: "EXECUTIVO" },
      { disciplina: EST, fase: "LEGAL" },
      { disciplina: EST, pasta: secreta.id },
      { fase: "FASE" },
      { fase: "toString" },
      { estado: "WIP" },
      { estado: "wip" },
      { estado: "__proto__" },
      { estado: ["WIP", "PUBLICADO"] },
    ]) {
      expect(await listar(leitor, parametros), JSON.stringify(parametros)).toEqual(inexistente);
    }
    // Para quem organiza, o lugar vazio existe.
    expect(await listar(ana, { disciplina: ARQ, fase: "EXECUTIVO" })).toMatchObject({
      lugar: { disciplinaId: ARQ, fase: "EXECUTIVO" },
      total: 0,
    });
  });

  it("ordem, sentido, página e busca inválidos viram o padrão; em branco ou repetidos também não falham", async () => {
    await gravar({ chavePrancha: "F001", revisoes: [{ estado: "PUBLICADO", titulo: "B" }] });
    await gravar({ chavePrancha: "F002", revisoes: [{ estado: "PUBLICADO", titulo: "A" }] });
    const padrao = await listar(leitor);
    expect(padrao).toMatchObject({ ordem: "CODIGO", sentido: "CRESCENTE", pagina: 1, porPagina: 50, total: 2, busca: "" });
    for (const parametros of [
      { ordem: "NOME" },
      { ordem: "codigo; drop table" },
      { sentido: "x" },
      ...["0", "-1", "1.5", "abc", "1e9", "99999999999999999999", "NaN", " 1"].map((pagina) => ({ pagina })),
      { q: "   " },
      { estado: "", disciplina: "", fase: "", pasta: "", ordem: "", pagina: "", q: "" },
      { pagina: [], ordem: ["CODIGO", "TITULO"] },
      { desconhecido: "x" },
    ] as ParametrosDaLista[]) {
      expect(await listar(leitor, parametros), JSON.stringify(parametros)).toEqual(padrao);
    }
    for (const q of ["\u0000", "\ud800", "\\", "'", "a".repeat(50_000)]) {
      expect((await listar(leitor, { q })).linhas, q.slice(0, 5)).toEqual([]);
    }
    expect(await codigos(leitor, { ordem: "TITULO" })).toEqual(["F002", "F001"]);
    expect(await codigos(leitor, { ordem: "CODIGO", sentido: "DECRESCENTE" })).toEqual(["F002", "F001"]);
  });

  it("a página depois da última vem vazia, com o total certo", async () => {
    const total = DOCUMENTOS_POR_PAGINA + 1;
    for (let indice = 0; indice < total; indice += 1) {
      await gravar({ chavePrancha: `F${String(indice).padStart(3, "0")}`, revisoes: [{ estado: "PUBLICADO" }] });
    }
    const paginas = await Promise.all(["1", "2", "3", "999999"].map((pagina) => listar(leitor, { pagina })));
    expect(paginas.map(({ pagina, linhas }) => [pagina, linhas.length])).toEqual([
      [1, DOCUMENTOS_POR_PAGINA],
      [2, 1],
      [3, 0],
      [999999, 0],
    ]);
    expect(paginas.every((pagina) => pagina.total === total)).toBe(true);
  });
});

describe("o escopo é o do momento da consulta", () => {
  it("liberação vale até vencer ou ser encerrada, e muda o nome da pasta de WIP", async () => {
    await gravar({ chavePrancha: "F001", revisoes: [{ estado: "WIP" }] });
    expect(await listar(edu)).toMatchObject({ total: 0, wipSoDaPropriaEquipe: true });
    const id = randomUUID();
    await liberar({ id, validoAte: diasDepois(1) });
    expect(await listar(edu)).toMatchObject({ total: 1, wipSoDaPropriaEquipe: false });
    expect(await listar(edu, {}, diasDepois(1))).toMatchObject({ total: 0, wipSoDaPropriaEquipe: true });
    await liberar({ id, encerradaEm: AGORA });
    expect(await listar(edu)).toMatchObject({ total: 0, wipSoDaPropriaEquipe: true });
  });

  it("quem sai do projeto deixa de ver tudo na consulta seguinte", async () => {
    const { documento } = await gravar({ chavePrancha: "F001", revisoes: [{ estado: "PUBLICADO" }] });
    expect((await abrir(leitor, documento.id)).numeroExibido).toBe(0);
    await removerMembro(ria.coordenador.em(), { projetoId: ria.id, membroId: leitor.membroId });
    expect(await codigoDoErro(listar(leitor))).toBe("NAO_ENCONTRADO");
    expect(await codigoDoErro(abrir(leitor, documento.id))).toBe("NAO_ENCONTRADO");
  });
});

describe("a página do documento", () => {
  it("traz revisões, vigência, arquivos com os formatos herdados e a revisão que abre primeiro", async () => {
    const { documento, revisoes, arquivos } = await gravar({
      chavePrancha: "F001",
      revisoes: [
        { estado: "PUBLICADO", titulo: "Térreo" },
        { estado: "WIP", codigo: "RIA-NOVO", titulo: "Térreo novo", versoes: [["PDF", "DWG"], ["PDF"]] },
      ],
    });
    const aberto = await abrir(ana, documento.id);
    const mostrar = (indice: number) => {
      const { id, formato, tamanho, nomeOriginal, criadoEm } = arquivos[indice];
      return { id, formato, tamanho, nomeOriginal, criadoEm };
    };
    expect(aberto.numeroExibido).toBe(0);
    const soPedir = {
      retomar: NEGADAS,
      pedirAprovacao: { permitida: true, motivoDoBloqueio: null },
      cancelarPedido: NEGADAS,
      aprovar: NEGADAS,
      devolver: NEGADAS,
      publicar: NEGADAS,
    };
    const semTexto = { criadaEm: AGORA, oQueMudou: [] };
    expect(aberto.revisoes).toEqual([
      {
        id: revisoes[1].id,
        numero: 1,
        rxx: "R01",
        estado: "WIP",
        codigo: "RIA-NOVO",
        titulo: "Térreo novo",
        atualizadaEm: AGORA,
        vigencia: null,
        arquivos: [mostrar(3), mostrar(2)],
        versoesInternas: [
          { numero: 2, atual: true, ...semTexto, arquivos: [mostrar(3), mostrar(2)] },
          { numero: 1, atual: false, ...semTexto, arquivos: [mostrar(1), mostrar(2)] },
        ],
        soNaAnterior: [],
        ressalvas: null,
        textoDoPedido: null,
        situacaoDoPedido: "SEM_PEDIDO",
        pedidos: [],
        allowedActions: soPedir,
      },
      expect.objectContaining({ rxx: "R00", vigencia: "VIGENTE", versoesInternas: [expect.objectContaining({ numero: 1 })] }),
    ]);
    expect((await abrir(leitor, documento.id)).revisoes).toEqual([
      expect.objectContaining({ rxx: "R00", arquivos: [mostrar(0)], versoesInternas: null }),
    ]);
  });

  it("as cinco fases vêm em ordem, com o previsto, o que a obra recebe e só as revisões visíveis (C51)", async () => {
    const revisoes = [{ estado: "PUBLICADO" as const }, { estado: "WIP" as const }];
    const { documento } = await gravar({ chavePrancha: "ARQ-F001", revisoes });
    const anterior = await gravar({ chavePrancha: "ARQ-F001", fase: "PRE_EXECUTIVO", revisoes });
    await gravar({ chavePrancha: "ARQ-F001", fase: "ANTEPROJETO", revisoes: [{ estado: "WIP" }] });
    await gravar({ chavePrancha: "ARQ-F002", fase: "ESTUDO_PRELIMINAR", revisoes });
    const fasesDe = async (pessoa: Pessoa) =>
      (await abrir(pessoa, documento.id)).fases.map((fase) => [
        fase.fase.valor,
        fase.atual,
        fase.previstaNaDisciplina,
        fase.obraRecebe,
        fase.documento?.revisoes.map(({ rxx, estado }) => `${rxx} ${estado}`) ?? null,
      ]);
    expect(await fasesDe(leitor)).toEqual([
      ["ESTUDO_PRELIMINAR", false, true, false, null],
      ["ANTEPROJETO", false, true, false, null],
      ["LEGAL", false, false, false, null],
      ["PRE_EXECUTIVO", false, true, false, ["R00 PUBLICADO"]],
      ["EXECUTIVO", true, true, true, ["R00 PUBLICADO"]],
    ]);
    expect((await fasesDe(obra)).map(([, , , , visiveis]) => visiveis)).toEqual([null, null, null, null, ["R00 PUBLICADO"]]);
    expect((await fasesDe(ana)).map(([, , , , visiveis]) => visiveis)).toEqual([
      null,
      ["R00 WIP"],
      null,
      ["R01 WIP", "R00 PUBLICADO"],
      ["R01 WIP", "R00 PUBLICADO"],
    ]);
    expect((await abrir(leitor, documento.id)).fases[3].documento?.documentoId).toBe(anterior.documento.id);
  });

  it("só com arquivadas, o documento abre na mais nova delas, e só para a equipe e a coordenação (F02B, C06)", async () => {
    const { documento } = await gravar({ chavePrancha: "F001", revisoes: [{ estado: "ARQUIVADO" }, { estado: "ARQUIVADO" }] });
    for (const pessoa of [ana, ria.coordenador]) {
      expect(await abrir(pessoa, documento.id)).toMatchObject({ numeroExibido: 1, revisoes: [{ rxx: "R01" }, { rxx: "R00" }] });
    }
    await liberar({ estados: ["WIP", "COMPARTILHADO"] });
    for (const pessoa of [edu, obra, leitor]) expect(await codigoDoErro(abrir(pessoa, documento.id))).toBe("NAO_ENCONTRADO");
  });
});

describe("o histórico (C57)", () => {
  const NOME = "RIA-ARQ-EX-PL-F001-R00.pdf";

  it("depois de compartilhada, a revisão mostra só o envio atual; versões, só à equipe e à coordenação", async () => {
    const { documentoId } = await enviar(ana, { projetoId: ria.id, nome: NOME });
    await enviar(ana, { projetoId: ria.id, nome: NOME.replace(".pdf", ".dwg"), agora: diasDepois(1) });
    await enviar(ana, { projetoId: ria.id, nome: NOME, agora: diasDepois(2) });
    expect(await codigoDoErro(historico(edu, documentoId))).toBe("NAO_ENCONTRADO");
    await liberar({});

    const envio = (dia: number, formato: string, versaoInterna: number | null) => ({
      tipo: "ARQUIVO_ENVIADO",
      quem: "ana",
      quando: diasDepois(dia),
      rxx: "R00",
      formato,
      versaoInterna,
      oQueMudou: null,
    });
    const daEquipe = { eventos: [envio(2, "PDF", 2), envio(1, "DWG", 1), envio(0, "PDF", 1)], acessos: null };
    const deFora = { eventos: [envio(2, "PDF", null), envio(1, "DWG", null)], acessos: null };
    expect(await historico(ana, documentoId)).toEqual(daEquipe);
    expect(await historico(ria.coordenador, documentoId)).toEqual({ ...daEquipe, acessos: { total: 0, recentes: [] } });
    expect(await historico(edu, documentoId)).toEqual(deFora);

    await consultar("UPDATE cde.revisao SET estado = 'PUBLICADO', compartilhada_em = criada_em, publicada_em = criada_em");
    expect(await historico(edu, documentoId)).toEqual(deFora);
    expect(await historico(leitor, documentoId)).toEqual(deFora);
    await enviar(ana, { projetoId: ria.id, nome: NOME.replace("R00", "R01"), agora: diasDepois(3) });
    expect(await historico(leitor, documentoId)).toEqual(deFora);
  });

  it("mantém o nome de quem já saiu do projeto", async () => {
    const { documentoId } = await enviar(ana, { projetoId: ria.id, nome: NOME });
    await removerMembro(ria.coordenador.em(), { projetoId: ria.id, membroId: ana.membroId });
    expect((await historico(ria.coordenador, documentoId)).eventos).toMatchObject([{ quem: "ana" }]);
  });

  it("a movimentação só dá o nome das subpastas que a pessoa vê, pelo nome atual", async () => {
    const [origem, destino, excluida] = [await criarPasta("Origem"), await criarPasta("Destino"), await criarPasta("Velha")];
    const { documento } = await gravar({ chavePrancha: "F001", pastaId: destino.id, revisoes: [{ estado: "PUBLICADO" }] });
    const em = (pastaId: string | null) => ({ ...documento, pastaId });
    const por = { usuarioId: ana.usuario.id, agora: AGORA };
    await unitOfWork.run(async ({ eventos, documentos }) => {
      await eventos.registrar([
        documentoMovido(em(null), em(excluida.id), por),
        documentoMovido(em(excluida.id), em(origem.id), por),
        documentoMovido(em(origem.id), em(destino.id), por),
      ]);
      await documentos.salvarPasta(excluirPasta(excluida, { documentos: 0, subpastas: 0 }, AGORA));
      await documentos.salvarPasta(renomearPasta(destino, "Definitiva", [destino]));
    });
    const mudancas = async (pessoa: Pessoa) =>
      (await historico(pessoa, documento.id)).eventos.map((evento) =>
        evento.tipo === "DOCUMENTO_MOVIDO" ? [evento.de, evento.para] : evento,
      );
    expect(await mudancas(ana)).toEqual([["Origem", "Definitiva"], [null, "Origem"], [null, null]]);
    expect(await mudancas(leitor)).toEqual([[null, "Definitiva"], [null, null], [null, null]]);
    expect(JSON.stringify(await historico(leitor, documento.id))).not.toMatch(new RegExp(`Origem|Velha|${origem.id}|${destino.id}`));
  });

  it("uma mudança de lugar anterior à primeira revisão visível não aparece", async () => {
    const { documento } = await gravar({
      chavePrancha: "F001",
      revisoes: [{ estado: "ARQUIVADO" }, { estado: "PUBLICADO", criadaEm: diasDepois(5) }],
    });
    await unitOfWork.run(({ eventos }) =>
      eventos.registrar([3, 6].map((dia) => documentoMovido(documento, documento, { usuarioId: ana.usuario.id, agora: diasDepois(dia) }))),
    );
    const quando = async (pessoa: Pessoa) => (await historico(pessoa, documento.id)).eventos.map((evento) => evento.quando);
    for (const pessoa of [leitor, edu]) expect(await quando(pessoa)).toEqual([diasDepois(6)]);
    for (const pessoa of [ana, ria.coordenador]) expect(await quando(pessoa)).toEqual([diasDepois(6), diasDepois(3)]);
  });

  it("os acessos vêm limitados aos mais recentes, com o total, sem esconder os envios", async () => {
    const { documento, revisoes, arquivos } = await gravar({ chavePrancha: "F001", revisoes: [{ estado: "PUBLICADO" }] });
    const gravado = { documento, revisao: revisoes[0], arquivo: arquivos[0] };
    const total = ACESSOS_RECENTES + 5;
    await unitOfWork.run(({ eventos }) =>
      eventos.registrar([
        arquivoEnviado(gravado, { usuarioId: ana.usuario.id, agora: AGORA }),
        ...Array.from({ length: total }, (_, indice) =>
          arquivoBaixado(gravado, { usuarioId: obra.usuario.id, agora: new Date(AGORA.getTime() + indice * 1000) }),
        ),
      ]),
    );
    const { eventos, acessos } = await historico(ria.coordenador, documento.id);
    expect(eventos).toHaveLength(1);
    expect([acessos?.total, acessos?.recentes.length]).toEqual([total, ACESSOS_RECENTES]);
    expect(acessos?.recentes[0]).toEqual({
      tipo: "ARQUIVO_BAIXADO",
      quem: "obra",
      quando: new Date(AGORA.getTime() + (total - 1) * 1000),
      rxx: "R00",
      formato: "PDF",
      versaoInterna: 1,
    });
  });
});
