import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { ESTADOS, revisaoExibida, vigenciaDaRevisao, wipMaisNovo, type Documento } from "@/core/domain/documento";
import type { LiberacaoPasta } from "@/core/domain/liberacao-pasta";
import type { Submissao } from "@/core/domain/submissao";
import { excluirPasta, moverPasta, novaPasta, renomearPasta } from "@/core/domain/pasta";
import type { EscopoDeVisibilidade } from "@/core/domain/visibilidade";
import type { FiltrosDaLista, IDocumentoRepository, PaginaPedida } from "@/core/ports/documento-repository";
import type { Repositorios } from "@/core/ports/unit-of-work";
import { AGORA, codigoDoErro, diasDepois, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { gravarDocumento, lerEscopo, type DocumentoAGravar } from "./apoio/documentos";

const { consultar, unitOfWork, cenario } = usarBancoDeTeste();

const comDocumentos = <T>(fn: (documentos: IDocumentoRepository) => Promise<T>) =>
  unitOfWork.run(({ documentos }) => fn(documentos));

let ria: MontagemDeProjeto;
let arquiteto: Pessoa;
let engenheiro: Pessoa & { membroId: string };
let obra: Pessoa;
let leitor: Pessoa;

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  const arquitetura = await cenario.equipe(ria, "Arquitetura", ["ARQ"]);
  const estrutura = await cenario.equipe(ria, "Estrutura", ["EST"]);
  arquiteto = await cenario.membro(ria, "arquiteto", "PROJETISTA", arquitetura.id);
  engenheiro = await cenario.membro(ria, "engenheiro", "PROJETISTA", estrutura.id);
  obra = await cenario.membro(ria, "obra", "OBRA");
  leitor = await cenario.membro(ria, "leitor", "LEITOR");
});

/** De Arquitetura, solto no executivo. */
const gravar = (dados: Partial<DocumentoAGravar> & Pick<DocumentoAGravar, "chavePrancha" | "revisoes">) =>
  gravarDocumento(unitOfWork, {
    projetoId: ria.id,
    disciplinaId: ria.disciplinas.ARQ,
    autorId: arquiteto.usuario.id,
    ...dados,
  });

const escopoDe = (pessoa: Pessoa) => lerEscopo(unitOfWork, ria.id, pessoa);

const PRIMEIRA_PAGINA: PaginaPedida = { ordem: "CODIGO", sentido: "CRESCENTE", pagina: 1, porPagina: 50 };
const listar = async (pessoa: Pessoa, filtros: FiltrosDaLista = {}, pagina: Partial<PaginaPedida> = {}) => {
  const escopo = await escopoDe(pessoa);
  return comDocumentos((documentos) => documentos.listar(escopo, filtros, { ...PRIMEIRA_PAGINA, ...pagina }));
};
const codigos = async (pessoa: Pessoa, filtros: FiltrosDaLista = {}, pagina: Partial<PaginaPedida> = {}) =>
  (await listar(pessoa, filtros, pagina)).linhas.map(({ exibida }) => exibida.codigo);

const novaLiberacao = (mudanca: Partial<LiberacaoPasta> = {}): LiberacaoPasta => ({
  id: randomUUID(),
  projetoId: ria.id,
  disciplinaId: ria.disciplinas.ARQ,
  fase: null,
  pastaId: null,
  para: { tipo: "MEMBRO", id: engenheiro.membroId },
  estados: ["WIP"],
  validoAte: null,
  liberadaPor: ria.coordenador.usuario.id,
  criadaEm: AGORA,
  encerradaEm: null,
  ...mudanca,
});

describe("o escopo é obrigatório no tipo", () => {
  it("nenhuma leitura para exibição compila sem ele", () => {
    // Só conferido pelo `typecheck`: não é chamado.
    const semEscopo = (documentos: IDocumentoRepository) => [
      // @ts-expect-error falta o escopo
      documentos.listar({}, PRIMEIRA_PAGINA),
      // @ts-expect-error falta o escopo
      documentos.arvore([]),
      // @ts-expect-error falta o escopo
      documentos.abrir("id"),
      // @ts-expect-error falta o escopo
      documentos.fasesDaPrancha("chave"),
      // @ts-expect-error falta o escopo
      documentos.versoesInternas("id"),
      // @ts-expect-error falta o escopo
      documentos.arquivo("id"),
      // @ts-expect-error falta o escopo
      documentos.submissao("id"),
      // @ts-expect-error falta o escopo
      documentos.fila({ tipo: "PEDIDO", pagina: 1, porPagina: 50 }),
      // @ts-expect-error falta o escopo
      documentos.documentoDaRevisao("id"),
      // @ts-expect-error o `id` do projeto não faz as vezes do escopo
      documentos.listar(ria.id, {}, PRIMEIRA_PAGINA),
      // @ts-expect-error `undefined` também não
      documentos.abrir(undefined, "id"),
    ];
    expect(semEscopo).toBeTypeOf("function");
  });
});

describe("lista", () => {
  it("uma linha por documento, com a revisão exibida; o WIP mais novo só para quem o vê (C45)", async () => {
    await gravar({
      chavePrancha: "F001",
      revisoes: [
        { estado: "ARQUIVADO", codigo: "A-R00" },
        { estado: "PUBLICADO", codigo: "A-R01", versoes: [["DWG", "PDF"]] },
        { estado: "WIP", codigo: "A-R02", versoes: [["PDF"], ["PDF", "IFC"]] },
      ],
    });
    await gravar({ chavePrancha: "F002", revisoes: [{ estado: "WIP", codigo: "B-R00" }] });

    const doArquiteto = await listar(arquiteto);
    expect(doArquiteto.total).toBe(2);
    const [publicada, soWip] = doArquiteto.linhas;
    expect(publicada).toMatchObject({ exibida: { numero: 1, estado: "PUBLICADO" }, formatos: ["PDF", "DWG"] });
    expect(wipMaisNovo(publicada.visiveis, publicada.exibida)).toEqual({ numero: 2, estado: "WIP" });
    expect(vigenciaDaRevisao(publicada.exibida, publicada.visiveis)).toBe("VIGENTE");
    expect(soWip).toMatchObject({ exibida: { numero: 0, estado: "WIP" }, visiveis: [{ numero: 0, estado: "WIP" }] });

    for (const [pessoa, visiveis] of [
      // A arquivada é só da equipe e da coordenação (F02B, C06).
      [engenheiro, [{ numero: 1, estado: "PUBLICADO" }]],
      [obra, [{ numero: 1, estado: "PUBLICADO" }]],
      [leitor, [{ numero: 1, estado: "PUBLICADO" }]],
    ] as const) {
      const { total, linhas } = await listar(pessoa);
      expect([total, linhas.length]).toEqual([1, 1]);
      expect(linhas[0].visiveis).toEqual(visiveis);
      expect(wipMaisNovo(linhas[0].visiveis, linhas[0].exibida)).toBeNull();
    }
  });

  it("a publicada e a compartilhada mais nova: cada um tem a sua vigente", async () => {
    await gravar({ chavePrancha: "F001", revisoes: [{ estado: "PUBLICADO" }, { estado: "COMPARTILHADO" }] });
    expect((await listar(engenheiro)).linhas[0].exibida.numero).toBe(1);
    expect((await listar(obra)).linhas[0].exibida.numero).toBe(0);
  });

  it("em uma pasta de estado, a revisão daquele estado e os outros estados visíveis (C46)", async () => {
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
    const numeros = { WIP: 4, COMPARTILHADO: 3, PUBLICADO: 2, ARQUIVADO: 1 };
    for (const estado of ESTADOS) {
      const [linha] = (await listar(arquiteto, { estado })).linhas;
      expect(linha.exibida).toMatchObject({ estado, numero: numeros[estado] });
      expect(revisaoExibida(linha.visiveis, estado)?.numero).toBe(numeros[estado]);
      expect(linha.visiveis.map(({ numero }) => numero)).toEqual([4, 3, 2, 1, 0]);
    }
    expect((await listar(engenheiro, { estado: "WIP" })).total).toBe(0);
    expect((await listar(engenheiro, { estado: "PUBLICADO" })).linhas[0].visiveis.map(({ numero }) => numero)).toEqual([3, 2]);
    expect((await listar(engenheiro, { estado: "ARQUIVADO" })).total).toBe(0);
    expect((await listar(leitor, { estado: "PUBLICADO" })).linhas[0].visiveis).toEqual([{ numero: 2, estado: "PUBLICADO" }]);
    expect((await listar(leitor, { estado: "ARQUIVADO" })).total).toBe(0);
  });

  it("código e título são os da revisão visível, e os de um WIP oculto não são achados (C47)", async () => {
    await gravar({
      chavePrancha: "F001",
      revisoes: [
        { estado: "PUBLICADO", codigo: "RIA-ARQ-F001", titulo: "Planta do térreo" },
        { estado: "WIP", codigo: "RIA_ARQ_F001", titulo: "Planta da garagem secreta" },
      ],
    });
    for (const pessoa of [engenheiro, obra, leitor]) {
      expect((await listar(pessoa)).linhas[0].exibida).toMatchObject({ codigo: "RIA-ARQ-F001", titulo: "Planta do térreo" });
      expect(JSON.stringify(await listar(pessoa))).not.toMatch(/secreta|RIA_ARQ/);
      expect(await listar(pessoa, { busca: "secreta" })).toEqual({ total: 0, linhas: [] });
      expect((await listar(pessoa, { busca: "RIA_ARQ" })).total).toBe(0);
      expect((await listar(pessoa, { busca: "TÉRREO" })).total).toBe(1);
    }
    // Quem vê o WIP também busca pela revisão exibida, e não por qualquer uma.
    expect((await listar(arquiteto, { busca: "secreta" })).total).toBe(0);
    expect((await listar(arquiteto, { busca: "secreta", estado: "WIP" })).total).toBe(1);
    expect((await listar(arquiteto, { busca: "térreo", estado: "WIP" })).total).toBe(0);
  });

  it("na busca, %, _ e \\ são texto (C47)", async () => {
    const titulos = { A: "Inclinação de 100%", B: "Bloco_A", C: "Corte \\ Vista", D: "Bloco-A", E: "100 metros" };
    for (const [codigo, titulo] of Object.entries(titulos)) {
      await gravar({ chavePrancha: codigo, revisoes: [{ estado: "PUBLICADO", codigo, titulo }] });
    }
    for (const [busca, esperados] of [
      ["%", ["A"]],
      ["100%", ["A"]],
      ["_", ["B"]],
      ["bloco_a", ["B"]],
      ["\\", ["C"]],
      ["\\ v", ["C"]],
      ["\\%", []],
      ["%%", []],
      ["100", ["A", "E"]],
      ["  bloco  ", ["B", "D"]],
      ["INCLINAÇÃO", ["A"]],
      ["Inclinac\u0327a\u0303o", ["A"]],
      ["' OR true --", []],
      ["a\u0000", []],
      ["", ["A", "B", "C", "D", "E"]],
      ["   ", ["A", "B", "C", "D", "E"]],
    ] as const) {
      expect(await codigos(leitor, { busca }), JSON.stringify(busca)).toEqual(esperados);
    }
  });

  it("ordena por qualquer coluna, nos dois sentidos, e o código desempata", async () => {
    for (const [codigo, titulo, dias, anteriores] of [
      ["B", "Área técnica", 2, 0],
      ["A", "Zeladoria", 1, 2],
      ["D", "área técnica", 3, 1],
      ["C", "Bicicletário", 1, 0],
    ] as const) {
      const arquivadas = Array.from({ length: anteriores }, () => ({ estado: "ARQUIVADO", codigo: "Z" }) as const);
      const publicada = { estado: "PUBLICADO", codigo, titulo, criadaEm: diasDepois(dias) } as const;
      await gravar({ chavePrancha: codigo, revisoes: [...arquivadas, publicada] });
    }
    const emOrdem = async (ordem: PaginaPedida["ordem"]) => [
      (await codigos(leitor, {}, { ordem })).join(""),
      (await codigos(leitor, {}, { ordem, sentido: "DECRESCENTE" })).join(""),
    ];
    expect(await emOrdem("CODIGO")).toEqual(["ABCD", "DCBA"]);
    expect(await emOrdem("TITULO")).toEqual(["DBCA", "ACBD"]);
    expect(await emOrdem("REVISAO")).toEqual(["BCDA", "ADBC"]);
    expect(await emOrdem("DATA")).toEqual(["ACBD", "DBAC"]);
  });

  it("filtro com `id` malformado não acha nada, em vez de falhar", async () => {
    await gravar({ chavePrancha: "F001", revisoes: [{ estado: "PUBLICADO" }] });
    expect((await listar(leitor)).total).toBe(1);
    expect((await listar(leitor, { disciplinaId: "x" })).total).toBe(0);
    expect((await listar(leitor, { pastas: ["x"] })).total).toBe(0);
  });
});

describe("abrir um documento", () => {
  it("traz só as revisões visíveis, com os arquivos da versão atual e sem a versão interna", async () => {
    const { documento, revisoes, arquivos } = await gravar({
      chavePrancha: "F001",
      revisoes: [{ estado: "PUBLICADO" }, { estado: "WIP", versoes: [["PDF", "DWG"], ["PDF"]] }],
    });
    const abrir = async (pessoa: Pessoa, id = documento.id) => {
      const escopo = await escopoDe(pessoa);
      return comDocumentos((documentos) => documentos.abrir(escopo, id));
    };

    const aberto = (await abrir(arquiteto))!;
    expect(aberto.documento).toEqual(documento);
    expect(aberto.revisoes.map(({ id }) => id)).toEqual([revisoes[1].id, revisoes[0].id]);
    const doWip = arquivos.filter(({ revisaoId }) => revisaoId === revisoes[1].id);
    const pdfAtual = doWip.find(({ formato, versaoInterna }) => formato === "PDF" && versaoInterna === 2)!;
    const dwgHerdado = doWip.find(({ formato }) => formato === "DWG")!;
    expect(aberto.revisoes[0].arquivos.map(({ id }) => id)).toEqual([pdfAtual.id, dwgHerdado.id]);
    expect(JSON.stringify(aberto)).not.toMatch(/versaoAtual|versaoInterna|chaveStorage|projetos\//);

    expect((await abrir(engenheiro))!.revisoes.map(({ numero }) => numero)).toEqual([0]);
    const soWip = await gravar({ chavePrancha: "F002", revisoes: [{ estado: "WIP" }] });
    expect(await abrir(arquiteto, soWip.documento.id)).not.toBeNull();
    for (const pessoa of [engenheiro, obra, leitor]) expect(await abrir(pessoa, soWip.documento.id)).toBeNull();
    for (const id of [randomUUID(), "x"]) expect(await abrir(arquiteto, id)).toBeNull();
  });

  it("não atravessa para outro projeto, nem para quem coordena os dois", async () => {
    const { documento, arquivos } = await gravar({ chavePrancha: "F001", revisoes: [{ estado: "PUBLICADO" }] });
    const ipe = await cenario.projeto("IPE");
    const escopo = await lerEscopo(unitOfWork, ipe.id, ipe.coordenador);
    await comDocumentos(async (documentos) => {
      expect(await documentos.abrir(escopo, documento.id)).toBeNull();
      expect(await documentos.versoesInternas(escopo, documento.id)).toEqual([]);
      expect(await documentos.arquivo(escopo, arquivos[0].id)).toBeNull();
      expect(await documentos.fasesDaPrancha(escopo, "F001")).toEqual([]);
      expect(await documentos.listar(escopo, {}, PRIMEIRA_PAGINA)).toEqual({ total: 0, linhas: [] });
      expect(await documentos.arvore(escopo, [])).toEqual({ contagens: [], pastas: [] });
    });
  });

  it("versões internas e arquivos também passam pelo escopo", async () => {
    const { documento, revisoes, arquivos } = await gravar({
      chavePrancha: "F001",
      revisoes: [{ estado: "PUBLICADO" }, { estado: "WIP", versoes: [["PDF"], ["PDF", "DWG"]] }],
    });
    const [publicado, antigo, ...atuais] = arquivos;
    const [doArquiteto, doEngenheiro] = [await escopoDe(arquiteto), await escopoDe(engenheiro)];
    await comDocumentos(async (documentos) => {
      const versoes = await documentos.versoesInternas(doArquiteto, documento.id);
      expect(versoes.map(({ revisao }) => revisao)).toEqual([revisoes[1], revisoes[0]]);
      expect(versoes[0].arquivos.map(({ id }) => id).sort()).toEqual([antigo, ...atuais].map(({ id }) => id).sort());
      expect((await documentos.versoesInternas(doEngenheiro, documento.id)).map(({ revisao }) => revisao)).toEqual([revisoes[0]]);
      expect(await documentos.versoesInternas(doArquiteto, "x")).toEqual([]);

      expect(await documentos.arquivo(doArquiteto, antigo.id)).toEqual({
        documento,
        revisao: revisoes[1],
        arquivo: antigo,
        daVersaoAtual: false,
      });
      for (const atual of [publicado, ...atuais]) {
        expect(await documentos.arquivo(doArquiteto, atual.id)).toMatchObject({ arquivo: atual, daVersaoAtual: true });
      }
      expect(await documentos.arquivo(doEngenheiro, publicado.id)).toMatchObject({ arquivo: publicado });
      for (const oculto of [antigo, ...atuais]) expect(await documentos.arquivo(doEngenheiro, oculto.id)).toBeNull();
      for (const id of [randomUUID(), "x"]) expect(await documentos.arquivo(doArquiteto, id)).toBeNull();
    });
  });

  it("a mesma prancha nas outras fases, só com o visível; fase oculta é igual a fase sem documento (C51)", async () => {
    const naFase = (fase: Documento["fase"], revisoes: DocumentoAGravar["revisoes"]) =>
      gravar({ chavePrancha: "F001", fase, revisoes });
    await naFase("EXECUTIVO", [{ estado: "WIP" }]);
    await naFase("ANTEPROJETO", [{ estado: "ARQUIVADO" }, { estado: "PUBLICADO" }, { estado: "WIP" }]);
    await naFase("PRE_EXECUTIVO", [{ estado: "COMPARTILHADO" }]);
    await gravar({ chavePrancha: "F002", fase: "ANTEPROJETO", revisoes: [{ estado: "PUBLICADO" }] });

    const fases = async (pessoa: Pessoa) => {
      const escopo = await escopoDe(pessoa);
      const encontradas = await comDocumentos((documentos) => documentos.fasesDaPrancha(escopo, "F001"));
      return encontradas.map(({ documento, revisoes }) => [
        documento.fase,
        revisoes.map(({ numero, estado }) => `R0${numero} ${estado}`),
      ]);
    };
    expect(await fases(arquiteto)).toEqual([
      ["ANTEPROJETO", ["R02 WIP", "R01 PUBLICADO", "R00 ARQUIVADO"]],
      ["PRE_EXECUTIVO", ["R00 COMPARTILHADO"]],
      ["EXECUTIVO", ["R00 WIP"]],
    ]);
    expect(await fases(engenheiro)).toEqual([
      ["ANTEPROJETO", ["R01 PUBLICADO"]],
      ["PRE_EXECUTIVO", ["R00 COMPARTILHADO"]],
    ]);
    expect(await fases(leitor)).toEqual([["ANTEPROJETO", ["R01 PUBLICADO"]]]);
    // A obra só recebe o executivo.
    expect(await fases(obra)).toEqual([]);
  });
});

const pendente = (revisaoId: string, mudanca: Partial<Submissao> = {}): Submissao => ({
  id: randomUUID(),
  projetoId: ria.id,
  revisaoId,
  versao: 1,
  situacao: "PENDENTE",
  oQueMudou: "Escada nova",
  pedidaPor: arquiteto.usuario.id,
  pedidaEm: AGORA,
  decididaPor: null,
  decididaEm: null,
  motivo: null,
  ...mudanca,
});

describe("pedidos e publicação (F03)", () => {
  it("grava o pedido e a decisão, e lê os de cada revisão, do mais novo ao mais antigo", async () => {
    const { documento, revisoes } = await gravar({ chavePrancha: "F001", revisoes: [{ estado: "ARQUIVADO" }, { estado: "WIP" }] });
    const devolvida: Submissao = {
      ...pendente(revisoes[1].id),
      situacao: "DEVOLVIDA",
      decididaPor: ria.coordenador.usuario.id,
      decididaEm: diasDepois(1),
      motivo: "Falta a cota",
    };
    const novo = pendente(revisoes[1].id, { pedidaEm: diasDepois(2), versao: 2, oQueMudou: null });
    const daArquivada = pendente(revisoes[0].id);
    await comDocumentos(async (documentos) => {
      await documentos.salvarSubmissao({ ...devolvida, situacao: "PENDENTE", decididaPor: null, decididaEm: null, motivo: null });
      await documentos.salvarSubmissao(devolvida);
      for (const cada of [novo, daArquivada]) await documentos.salvarSubmissao(cada);
    });
    await comDocumentos(async ({ semEscopo }) => {
      const lidas = await semEscopo.revisoes(documento.id);
      expect(lidas.map(({ submissoes }) => submissoes)).toEqual([[novo, devolvida], [daArquivada]]);
      const [{ revisoes: naConferencia }] = await semEscopo.pranchas(ria.id, [documento]);
      expect(naConferencia.map(({ submissoes }) => submissoes)).toEqual([
        [
          { situacao: "PENDENTE", versao: 2 },
          { situacao: "DEVOLVIDA", versao: 1 },
        ],
        [{ situacao: "PENDENTE", versao: 1 }],
      ]);
    });
  });

  it("o pedido só é alcançado por quem vê a revisão dele", async () => {
    const { documento, revisoes } = await gravar({ chavePrancha: "F001", revisoes: [{ estado: "COMPARTILHADO" }, { estado: "WIP" }] });
    const [daCompartilhada, doWip] = [pendente(revisoes[0].id), pendente(revisoes[1].id)];
    await comDocumentos(async (documentos) => {
      for (const cada of [daCompartilhada, doWip]) await documentos.salvarSubmissao(cada);
    });
    const alcancar = async (pessoa: Pessoa, { id }: Pick<Submissao, "id">) => {
      const escopo = await escopoDe(pessoa);
      return comDocumentos((documentos) => documentos.submissao(escopo, id));
    };
    for (const pessoa of [arquiteto, ria.coordenador]) {
      expect(await alcancar(pessoa, doWip)).toEqual({ documento, submissao: doWip });
    }
    expect(await alcancar(engenheiro, daCompartilhada)).toEqual({ documento, submissao: daCompartilhada });
    expect(await alcancar(engenheiro, doWip)).toBeNull();
    for (const pessoa of [obra, leitor]) {
      for (const cada of [daCompartilhada, doWip]) expect(await alcancar(pessoa, cada)).toBeNull();
    }
    for (const id of [randomUUID(), "x"]) expect(await alcancar(arquiteto, { id })).toBeNull();
    const ipe = await cenario.projeto("IPE");
    const doOutro = await lerEscopo(unitOfWork, ipe.id, ipe.coordenador);
    expect(await comDocumentos((documentos) => documentos.submissao(doOutro, doWip.id))).toBeNull();
  });

  it("os dados da publicação são gravados, lidos e mantidos quando ela dá lugar a outra (C15)", async () => {
    const { documento, revisoes } = await gravar({ chavePrancha: "F001", revisoes: [{ estado: "COMPARTILHADO" }] });
    const publicacao = { publicadaEm: diasDepois(3), publicadaPor: ria.coordenador.usuario.id, ressalvas: "Conferir\no shaft" };
    const publicada = { ...revisoes[0], estado: "PUBLICADO" as const, ...publicacao };
    const ler = async () =>
      (await comDocumentos((documentos) => documentos.semEscopo.revisoes(documento.id))).map(({ revisao }) => revisao);
    await comDocumentos((documentos) => documentos.salvarRevisao(documento, publicada));
    expect(await ler()).toEqual([publicada]);

    const [lida] = await ler();
    await comDocumentos((documentos) => documentos.salvarRevisao(documento, { ...lida, estado: "ARQUIVADO" }));
    expect(await ler()).toEqual([{ ...publicada, estado: "ARQUIVADO" }]);
  });
});

describe("gravação e leituras para decidir", () => {
  it("criar a mesma prancha de novo devolve a que já existe", async () => {
    const { documento } = await gravar({ chavePrancha: "F001", revisoes: [] });
    await comDocumentos(async (documentos) => {
      const outra = { ...documento, id: randomUUID(), criadoEm: diasDepois(1) };
      expect(await documentos.criarOuBloquear(outra)).toEqual(documento);
      const naOutraFase = { ...outra, fase: "ANTEPROJETO" } as const;
      expect(await documentos.criarOuBloquear(naOutraFase)).toEqual(naOutraFase);
    });
    const foraDaFase = { ...documento, id: randomUUID(), chavePrancha: "F009", fase: "LEGAL" } as const;
    expect(await codigoDoErro(comDocumentos((documentos) => documentos.criarOuBloquear(foraDaFase)))).toBe("CONFLITO");
  });

  it("salvar uma revisão de novo a atualiza, sem mexer nas outras", async () => {
    const { documento, revisoes } = await gravar({
      chavePrancha: "F001",
      revisoes: [{ estado: "PUBLICADO" }, { estado: "WIP" }],
    });
    const mudada = { ...revisoes[1], versaoAtual: 2, codigo: "NOVO", descricao: "Térreo", titulo: "Térreo" };
    await comDocumentos((documentos) => documentos.salvarRevisao(documento, mudada));
    const gravadas = await comDocumentos((documentos) => documentos.semEscopo.revisoes(documento.id));
    expect(gravadas.map(({ revisao }) => revisao)).toEqual([mudada, revisoes[0]]);
    expect(gravadas.map(({ arquivos }) => arquivos.length)).toEqual([1, 1]);

    const segundaEmWip = { ...mudada, id: randomUUID(), numero: 2 };
    expect(await codigoDoErro(comDocumentos((documentos) => documentos.salvarRevisao(documento, segundaEmWip)))).toBe("CONFLITO");
  });

  it("`semEscopo` enxerga tudo do projeto, e só dele", async () => {
    const { ARQ, EST } = ria.disciplinas;
    await gravar({
      chavePrancha: "F001",
      revisoes: [{ estado: "PUBLICADO" }, { estado: "WIP", versoes: [["PDF", "IFC"], ["DWG"]] }],
    });
    await gravar({ chavePrancha: "F001", fase: "ANTEPROJETO", revisoes: [{ estado: "WIP" }] });
    await gravar({ chavePrancha: "F002", disciplinaId: EST, revisoes: [{ estado: "WIP" }] });
    const ipe = await cenario.projeto("IPE");
    await gravar({ projetoId: ipe.id, disciplinaId: ipe.disciplinas.PAI, chavePrancha: "F001", revisoes: [{ estado: "PUBLICADO" }] });

    await comDocumentos(async ({ semEscopo }) => {
      const pares = await semEscopo.fasesComDocumentos(ria.id);
      expect(pares).toHaveLength(3);
      expect(pares).toEqual(
        expect.arrayContaining([
          { disciplinaId: ARQ, fase: "EXECUTIVO" },
          { disciplinaId: ARQ, fase: "ANTEPROJETO" },
          { disciplinaId: EST, fase: "EXECUTIVO" },
        ]),
      );
      expect((await semEscopo.chavesEmUso(ria.id)).sort()).toEqual(["F001", "F002"]);
      expect(await semEscopo.chavesEmUso(ipe.id)).toEqual(["F001"]);

      const pedidas = [
        { fase: "EXECUTIVO", chavePrancha: "F001" },
        { fase: "ANTEPROJETO", chavePrancha: "F002" },
        { fase: "PRE_EXECUTIVO", chavePrancha: "F001" },
      ] as const;
      expect(await semEscopo.pranchas(ria.id, pedidas)).toEqual([
        {
          fase: "EXECUTIVO",
          chavePrancha: "F001",
          // Só os arquivos da versão atual: são os que dizem se o próximo abre outra (F02B, C02).
          revisoes: [
            {
              numero: 1,
              estado: "WIP",
              descricao: null,
              versaoAtual: 2,
              arquivos: [{ formato: "DWG", versaoInterna: 2 }],
              submissoes: [],
            },
            {
              numero: 0,
              estado: "PUBLICADO",
              descricao: null,
              versaoAtual: 1,
              arquivos: [{ formato: "PDF", versaoInterna: 1 }],
              submissoes: [],
            },
          ],
        },
      ]);
      expect(await semEscopo.pranchas(ria.id, [])).toEqual([]);
    });
  });

  it("subpastas: grava, renomeia, move e deixa de devolver a excluída", async () => {
    const dados = { projetoId: ria.id, disciplinaId: ria.disciplinas.ARQ, fase: "EXECUTIVO", maeId: null } as const;
    const plantas = novaPasta({ ...dados, nome: "Plantas" }, [], AGORA);
    const cortes = novaPasta({ ...dados, nome: "Cortes" }, [plantas], AGORA);
    const salvar = (pasta: typeof plantas) => comDocumentos((documentos) => documentos.salvarPasta(pasta));
    const ler = () => comDocumentos((documentos) => documentos.semEscopo.pastas(ria.id));
    await salvar(plantas);
    await salvar(cortes);
    expect(await ler()).toEqual([cortes, plantas]);

    const movida = moverPasta(renomearPasta(cortes, "Vistas", [plantas, cortes]), plantas.id, [plantas, cortes]);
    await salvar(movida);
    expect(await ler()).toEqual([plantas, movida]);
    expect(await consultar("SELECT nome_comparavel FROM cde.pasta WHERE id = $1", [movida.id])).toEqual([
      { nome_comparavel: "vistas" },
    ]);
    // Sem a conferência do domínio, o banco compara pela mesma forma.
    const repetida = { ...plantas, id: randomUUID(), nome: "  PLANTAS " };
    expect(await codigoDoErro(salvar(repetida))).toBe("CONFLITO");

    await salvar(excluirPasta(movida, { documentos: 0, subpastas: 0 }, AGORA));
    expect(await ler()).toEqual([plantas]);
  });

  it("liberações: por equipe e por membro, vencidas inclusive, sem as encerradas", async () => {
    const [equipe] = await consultar<{ id: string }>("SELECT id FROM cde.equipe WHERE nome = 'Estrutura'");
    const doMembro = novaLiberacao({ validoAte: diasDepois(-1), estados: ["WIP", "COMPARTILHADO"] });
    const daEquipe = novaLiberacao({
      para: { tipo: "EQUIPE", id: equipe.id },
      fase: "EXECUTIVO",
      criadaEm: diasDepois(1),
    });
    const salvar = (liberacao: LiberacaoPasta) => unitOfWork.run(({ projetos }) => projetos.salvarLiberacao(liberacao));
    const ler = (projetoId = ria.id) => unitOfWork.run(({ projetos }: Repositorios) => projetos.liberacoes(projetoId));
    await salvar(doMembro);
    await salvar(daEquipe);
    expect(await ler()).toEqual([doMembro, daEquipe]);
    expect(await ler((await cenario.projeto("IPE")).id)).toEqual([]);

    await salvar({ ...doMembro, estados: ["WIP"], encerradaEm: AGORA });
    expect(await ler()).toEqual([daEquipe]);
    expect(await consultar("SELECT estados, encerrada_em IS NOT NULL AS encerrada FROM cde.liberacao_pasta WHERE id = $1", [doMembro.id])).toEqual([
      { estados: ["WIP", "COMPARTILHADO"], encerrada: true },
    ]);
  });

  it("liberar e encerrar o acesso valem na leitura seguinte", async () => {
    await gravar({ chavePrancha: "F001", revisoes: [{ estado: "WIP" }] });
    const total = async () => (await listar(engenheiro)).total;
    const liberacao = novaLiberacao();
    expect(await total()).toBe(0);
    await unitOfWork.run(({ projetos }) => projetos.salvarLiberacao(liberacao));
    expect(await total()).toBe(1);
    await unitOfWork.run(({ projetos }) => projetos.salvarLiberacao({ ...liberacao, encerradaEm: AGORA }));
    expect(await total()).toBe(0);
  });

  it("um escopo sem regras não mostra nada em nenhuma leitura", async () => {
    const { documento, revisoes, arquivos } = await gravar({ chavePrancha: "F001", revisoes: [{ estado: "PUBLICADO" }] });
    const pedido = pendente(revisoes[0].id);
    await comDocumentos((documentos) => documentos.salvarSubmissao(pedido));
    const nenhum: EscopoDeVisibilidade = { projetoId: ria.id, regras: [] };
    await comDocumentos(async (documentos) => {
      expect(await documentos.listar(nenhum, {}, PRIMEIRA_PAGINA)).toEqual({ total: 0, linhas: [] });
      expect(await documentos.arvore(nenhum, [])).toEqual({ contagens: [], pastas: [] });
      expect(await documentos.abrir(nenhum, documento.id)).toBeNull();
      expect(await documentos.versoesInternas(nenhum, documento.id)).toEqual([]);
      expect(await documentos.fasesDaPrancha(nenhum, "F001")).toEqual([]);
      expect(await documentos.arquivo(nenhum, arquivos[0].id)).toBeNull();
      expect(await documentos.submissao(nenhum, pedido.id)).toBeNull();
      expect(await documentos.documentoDaRevisao(nenhum, revisoes[0].id)).toBeNull();
      for (const tipo of ["PEDIDO", "PUBLICACAO"] as const) {
        const vazia = { totais: { PEDIDO: 0, PUBLICACAO: 0 }, linhas: [] };
        expect(await documentos.fila(nenhum, { tipo, pagina: 1, porPagina: 50 })).toEqual(vazia);
      }
    });
  });
});
