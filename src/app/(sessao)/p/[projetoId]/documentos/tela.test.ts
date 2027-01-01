import { describe, expect, it } from "vitest";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import { descreverFase } from "@/core/domain/fase";
import type { ApontamentoNoDocumento, DocumentoDaPessoa, RevisaoAberta } from "@/core/use-cases/abrir-documento";
import type { Contagem, DocumentosListados, LinhaDeDocumento, PastaDeDocumentos } from "@/core/use-cases/listar-documentos";
import { lugarDoAcesso, montarTela } from "./tela";

const CRIADA_EM = new Date("2026-03-10T15:00:00Z");
const NEGADA = { permitida: false, motivoDoBloqueio: null };
const PERMITIDA = { permitida: true, motivoDoBloqueio: null };
const EXECUTIVO = descreverFase("EXECUTIVO");
const ARQ = { id: "arq", codigo: "ARQ", nome: "Arquitetura" };

const contagem = (porEstado: Partial<Record<EstadoDaRevisao, number>>, todos?: number): Contagem => {
  const completa = { WIP: 0, COMPARTILHADO: 0, PUBLICADO: 0, ARQUIVADO: 0, ...porEstado };
  return { todos: todos ?? Object.values(completa).reduce((soma, numero) => soma + numero, 0), porEstado: completa };
};

const pasta = (dados: Pick<PastaDeDocumentos, "chave" | "nome" | "lugar" | "contagem"> & Partial<PastaDeDocumentos>) => ({
  apareceVazia: false,
  pastas: [],
  allowedActions: {},
  ...dados,
});

const naFase = { disciplinaId: "arq", fase: "EXECUTIVO" } as const;
const plantas = pasta({
  chave: "plantas",
  nome: "Plantas",
  lugar: { ...naFase, pastaId: "plantas" },
  contagem: contagem({ PUBLICADO: 2, WIP: 1 }, 2),
});
const estudos = pasta({
  chave: "estudos",
  nome: "Estudos",
  lugar: { ...naFase, pastaId: "estudos" },
  contagem: contagem({ WIP: 1 }),
});
const ARVORE = [
  pasta({
    chave: "arq",
    nome: "Arquitetura",
    lugar: { disciplinaId: "arq" },
    contagem: contagem({ PUBLICADO: 2, WIP: 2 }, 3),
    pastas: [
      pasta({
        chave: "EXECUTIVO",
        nome: "Executivo",
        lugar: naFase,
        contagem: contagem({ PUBLICADO: 2, WIP: 2 }, 3),
        pastas: [plantas, estudos],
      }),
    ],
  }),
];

const linha = (mudancas: Partial<LinhaDeDocumento> = {}): LinhaDeDocumento => ({
  documentoId: "d1",
  disciplina: ARQ,
  fase: EXECUTIVO,
  equipe: "Arquitetura",
  pastaId: null,
  codigo: "RIA-ARQ-EX-PL-F001",
  titulo: "Térreo",
  numero: 1,
  rxx: "R01",
  estado: "PUBLICADO",
  versaoInterna: 1,
  vigencia: "VIGENTE",
  formatos: ["PDF", "DWG"],
  atualizadaEm: CRIADA_EM,
  wipMaisNovo: null,
  outrosEstados: [],
  pedido: null,
  comRessalvas: false,
  allowedActions: { enviarRevisao: NEGADA, mover: NEGADA },
  ...mudancas,
});

const listados = (mudancas: Partial<DocumentosListados> = {}): DocumentosListados => ({
  estados: ["WIP", "COMPARTILHADO", "PUBLICADO", "ARQUIVADO"],
  wipSoDaPropriaEquipe: true,
  contagem: contagem({ PUBLICADO: 2, WIP: 2 }, 3),
  arvore: ARVORE,
  lugar: {},
  busca: "",
  filtraPorPedido: false,
  pedido: null,
  ordem: "CODIGO",
  sentido: "CRESCENTE",
  pagina: 1,
  porPagina: 50,
  total: 1,
  linhas: [linha()],
  allowedActions: { enviar: PERMITIDA },
  destinosDaAberta: [],
  ...mudancas,
});
const daObra: Partial<DocumentosListados> = {
  estados: ["PUBLICADO"],
  wipSoDaPropriaEquipe: false,
  allowedActions: { enviar: NEGADA },
};

const SEM_ACOES: RevisaoAberta["allowedActions"] = {
  retomar: NEGADA,
  pedirAprovacao: NEGADA,
  cancelarPedido: NEGADA,
  aprovar: NEGADA,
  devolver: NEGADA,
  publicar: NEGADA,
};
const revisao = (numero: number, estado: EstadoDaRevisao, mudancas: Partial<RevisaoAberta> = {}): RevisaoAberta => ({
  id: `r${numero}`,
  numero,
  rxx: `R0${numero}`,
  estado,
  codigo: "RIA-ARQ-EX-PL-F001",
  titulo: `Térreo ${numero}`,
  atualizadaEm: CRIADA_EM,
  vigencia: "VIGENTE",
  arquivos: [{ id: `a${numero}`, formato: "PDF", tamanho: 2048, nomeOriginal: "planta.pdf", criadoEm: CRIADA_EM }],
  versoesInternas: null,
  soNaAnterior: [],
  ressalvas: null,
  textoDoPedido: null,
  situacaoDoPedido: null,
  pedidos: null,
  allowedActions: SEM_ACOES,
  ...mudancas,
});
const documento = (mudancas: Partial<DocumentoDaPessoa> = {}): DocumentoDaPessoa => ({
  documentoId: "d1",
  disciplina: ARQ,
  fase: EXECUTIVO,
  equipe: "Arquitetura",
  pastaId: "plantas",
  estados: ["WIP", "COMPARTILHADO", "PUBLICADO", "ARQUIVADO"],
  revisoes: [revisao(1, "COMPARTILHADO"), revisao(0, "PUBLICADO", { vigencia: "SUBSTITUIDA" })],
  numeroExibido: 1,
  fases: [],
  apontamentos: null,
  allowedActions: { enviarRevisao: NEGADA, mover: NEGADA },
  ...mudancas,
});

const montar = (mudancas?: Partial<DocumentosListados>, aberto?: DocumentoDaPessoa | null) =>
  montarTela({
    projetoId: "p",
    listados: listados(mudancas),
    pedido: aberto === undefined ? null : { documentoId: "d1", aberto },
  });

describe("as pastas", () => {
  it("uma por estado visível, com a contagem dele, e só as que têm algo ali", () => {
    const { pastas } = montar();
    expect(pastas.map(({ nome, icone, documentos }) => [nome, icone, documentos])).toEqual([
      ["Todos os documentos", "TODOS", 3],
      ["WIP da minha equipe", "WIP", 2],
      ["Compartilhado", "COMPARTILHADO", 0],
      ["Publicado", "PUBLICADO", 2],
      ["Arquivado", "ARQUIVADO", 0],
    ]);
    const executivo = pastas[3].pastas[0].pastas[0];
    expect(executivo.pastas.map(({ nome, icone, documentos }) => [nome, icone, documentos])).toEqual([["Plantas", "SUBPASTA", 2]]);
    expect(executivo.pastas[0].endereco).toBe("/p/p/documentos?estado=PUBLICADO&disciplina=arq&fase=EXECUTIVO&pasta=plantas");
    expect(pastas[2].pastas).toEqual([]);
    expect(montar({ wipSoDaPropriaEquipe: false }).pastas[1].nome).toBe("Em elaboração (WIP)");
  });

  it("com um só estado, não há esse nível, nem se o endereço o pedir (C68)", () => {
    const semEstado = montar(daObra);
    expect(semEstado.pastas.map(({ nome }) => nome)).toEqual(["Todos os documentos", "Arquitetura"]);
    expect(montar({ ...daObra, lugar: { estado: "PUBLICADO" } })).toEqual(semEstado);
  });

  it("marca a aberta e o caminho até ela, sem confundir estados", () => {
    const { pastas, caminho } = montar({ lugar: { estado: "WIP", ...naFase, pastaId: "plantas" } });
    const marcadas: string[] = [];
    const percorrer = (irmas: typeof pastas, prefixo: string) => {
      for (const { nome, atual, noCaminho, pastas: filhas } of irmas) {
        if (atual || noCaminho) marcadas.push(`${prefixo}${nome}${atual ? "*" : ""}`);
        percorrer(filhas, `${prefixo}${nome}/`);
      }
    };
    percorrer(pastas, "");
    expect(marcadas).toEqual([
      "WIP da minha equipe",
      "WIP da minha equipe/Arquitetura",
      "WIP da minha equipe/Arquitetura/Executivo",
      "WIP da minha equipe/Arquitetura/Executivo/Plantas*",
    ]);
    expect(caminho).toBe("WIP da minha equipe / Arquitetura / Executivo / Plantas");
  });

  it("a fase aberta mostra as subpastas; o que só tem documentos em outro estado não aparece", () => {
    expect(montar({ lugar: naFase }).subpastas).toMatchObject([
      { nome: "Plantas", documentos: 2, porEstado: [{ estado: "WIP", documentos: 1 }, { estado: "PUBLICADO", documentos: 2 }] },
      { nome: "Estudos", documentos: 1 },
    ]);
    expect(montar({ lugar: { estado: "PUBLICADO", ...naFase } }).subpastas.map(({ nome }) => nome)).toEqual(["Plantas"]);
    expect(montar({ lugar: naFase, busca: "térreo" }).subpastas).toEqual([]);
    expect(montar({ ...daObra, lugar: naFase }).subpastas.every((subpasta) => !("porEstado" in subpasta))).toBe(true);
  });
});

describe("a pasta aberta, para quem a organiza ou libera (C71, C72)", () => {
  const BLOQUEADA = { permitida: true, motivoDoBloqueio: "Tire os documentos dela antes de excluir." };
  const organizada = { criarSubpasta: PERMITIDA, renomear: PERMITIDA, mover: PERMITIDA, excluir: BLOQUEADA, liberarAcesso: PERMITIDA };
  const vazia = pasta({
    chave: "vazia",
    nome: "Vazia",
    lugar: { ...naFase, pastaId: "vazia" },
    contagem: contagem({}),
    apareceVazia: true,
  });
  const executivo = { ...ARVORE[0].pastas[0], allowedActions: { criarSubpasta: PERMITIDA, liberarAcesso: PERMITIDA } };
  const arvore = [
    {
      ...ARVORE[0],
      allowedActions: { criarSubpasta: NEGADA, liberarAcesso: PERMITIDA },
      pastas: [{ ...executivo, pastas: [{ ...plantas, allowedActions: organizada, pastas: [vazia] }, estudos] }],
    },
  ];
  const nasPlantas = { arvore, lugar: { ...naFase, pastaId: "plantas" }, destinosDaAberta: [null, "estudos"] };
  const abrir = (mudancas: Partial<DocumentosListados>, painel?: string, aberto?: DocumentoDaPessoa) =>
    montarTela({
      projetoId: "p",
      listados: listados(mudancas),
      pedido: aberto ? { documentoId: "d1", aberto } : null,
      painel,
    });

  it("traz só o que a pessoa pode fazer, com o motivo do bloqueio, e nada quando não pode nada", () => {
    const { pastaAberta } = abrir(nasPlantas);
    expect(pastaAberta).toMatchObject({
      nome: "Plantas",
      caminho: "Arquitetura / Executivo / Plantas",
      lugar: { ...naFase, pastaId: "plantas" },
      enderecoDeFora: "/p/p/documentos?disciplina=arq&fase=EXECUTIVO",
    });
    expect(pastaAberta!.barra.map(({ rotulo }) => rotulo)).toEqual(["Acesso à pasta", "Nova subpasta", "Editar subpasta"]);
    expect(pastaAberta!.acoes.excluir).toEqual(BLOQUEADA);

    const naDisciplina = abrir({ arvore, lugar: { disciplinaId: "arq" } }).pastaAberta!;
    expect(naDisciplina.barra.map(({ rotulo }) => rotulo)).toEqual(["Acesso à pasta"]);
    expect(naDisciplina.lugar).toEqual({ disciplinaId: "arq", fase: null, pastaId: null });
    expect(naDisciplina.acoes).not.toHaveProperty("criarSubpasta");

    for (const lugar of [{}, naFase, { ...naFase, pastaId: "plantas" }, { estado: "WIP" }] as const) {
      expect(abrir({ lugar })).not.toHaveProperty("pastaAberta");
    }
    // Só a fase, com a disciplina em cima, reúne disciplinas: é um filtro, e não uma pasta.
    expect(abrir({ arvore, lugar: { fase: "EXECUTIVO" } })).not.toHaveProperty("pastaAberta");
  });

  it("os destinos são os que o servidor aceita, com o caminho; sem nenhum, Mover diz o motivo", () => {
    expect(abrir(nasPlantas).pastaAberta!.destinos).toEqual([
      { id: null, nome: "Executivo, fora das subpastas" },
      { id: "estudos", nome: "Estudos" },
    ]);
    const semDestino = abrir({ ...nasPlantas, destinosDaAberta: [] }).pastaAberta!;
    expect(semDestino.destinos).toEqual([]);
    expect(semDestino.acoes.mover).toEqual({ permitida: true, motivoDoBloqueio: expect.any(String) });
  });

  it("o painel da URL só abre para quem pode usá-lo, e o de um documento não abre na pasta (C65)", () => {
    expect(abrir(nasPlantas, "subpasta").painel).toBe("subpasta");
    expect(abrir(nasPlantas).pastaAberta!.barra[2].endereco).toBe(
      "/p/p/documentos?disciplina=arq&fase=EXECUTIVO&pasta=plantas&painel=subpasta",
    );
    expect(abrir({ lugar: nasPlantas.lugar }, "subpasta").painel).toBeNull();
    for (const outro of ["mover", "inventado", "constructor", ""]) expect(abrir(nasPlantas, outro).painel).toBeNull();
    // Sem os dados do acesso, que o servidor só consulta para quem pode vê-los.
    expect(abrir(nasPlantas, "acesso").painel).toBeNull();
    const cheia = { ...organizada, criarSubpasta: { permitida: true, motivoDoBloqueio: "Já são 5 níveis." } };
    const noLimite = [{ ...plantas, allowedActions: cheia }];
    expect(abrir({ ...nasPlantas, arvore: noLimite }, "nova-subpasta").painel).toBeNull();
  });

  it("só pede o acesso de um lugar que a pessoa pode liberar", () => {
    expect(lugarDoAcesso(listados(nasPlantas))).toEqual({ ...naFase, pastaId: "plantas" });
    expect(lugarDoAcesso(listados({ lugar: nasPlantas.lugar }))).toBeNull();
    expect(lugarDoAcesso(listados({ arvore, lugar: {} }))).toBeNull();
    expect(lugarDoAcesso(listados({ arvore, lugar: null }))).toBeNull();
  });

  it("Enviar leva a subpasta aberta, só para quem a organiza (C71)", () => {
    expect(abrir(nasPlantas).enderecoDeEnviar).toBe("/p/p/enviar?pasta=plantas");
    expect(abrir({ ...nasPlantas, lugar: naFase }).enderecoDeEnviar).toBe("/p/p/enviar");
    expect(abrir({ lugar: nasPlantas.lugar }).enderecoDeEnviar).toBe("/p/p/enviar");
  });

  it("o documento vai para qualquer lugar da mesma fase, menos o atual; quem não o move não recebe nada disso", () => {
    const movel = documento({ allowedActions: { enviarRevisao: NEGADA, mover: PERMITIDA } });
    const { inspetor, painel } = abrir({ arvore }, "mover", movel);
    expect(painel).toBe("mover");
    expect(inspetor!.mover).toEqual({
      estado: PERMITIDA,
      endereco: "/p/p/documentos?doc=d1&painel=mover",
      enderecoDeVolta: "/p/p/documentos?doc=d1",
      destinos: [
        { id: null, nome: "Executivo, fora das subpastas" },
        { id: "vazia", nome: "Plantas / Vazia" },
        { id: "estudos", nome: "Estudos" },
      ],
    });
    const semMover = abrir({ arvore }, "mover", documento());
    expect(semMover.painel).toBeNull();
    expect(semMover.inspetor).not.toHaveProperty("mover");

    const semSubpastas = [{ ...ARVORE[0], pastas: [{ ...ARVORE[0].pastas[0], pastas: [] }] }];
    const solto = documento({ pastaId: null, allowedActions: { enviarRevisao: NEGADA, mover: PERMITIDA } });
    const semDestino = abrir({ arvore: semSubpastas }, "mover", solto);
    expect(semDestino.inspetor!.mover).toMatchObject({ estado: { permitida: true, motivoDoBloqueio: expect.any(String) }, destinos: [] });
    expect(semDestino.painel).toBeNull();
  });

  it("nome de subpasta não inverte a direção em nenhum lugar (C70)", () => {
    const comNome = [{ ...arvore[0], pastas: [{ ...arvore[0].pastas[0], pastas: [{ ...plantas, nome: "a\u202Eb", allowedActions: organizada }, estudos] }] }];
    const movel = documento({ pastaId: null, allowedActions: { enviarRevisao: NEGADA, mover: PERMITIDA } });
    expect(JSON.stringify(abrir({ ...nasPlantas, arvore: comNome }, undefined, movel))).not.toContain("\u202E");
  });
});

describe("o que está oculto (C68)", () => {
  it("lugar que a árvore não mostra dá a mesma tela de um que não existe", () => {
    const inexistente = montar({ lugar: null, total: 0, linhas: [] });
    expect(inexistente).toMatchObject({ caminho: "", vazio: { motivo: "NAO_ENCONTRADO" }, linhas: [] });
    expect(montar({ lugar: { estado: "PUBLICADO", ...naFase, pastaId: "estudos" }, total: 0, linhas: [] })).toEqual(inexistente);
    expect(montar({ lugar: { disciplinaId: "est" }, total: 0, linhas: [] })).toEqual(inexistente);
  });

  it("os dados enviados ao navegador não citam outros estados, ações negadas nem o que falta", () => {
    const enviado = JSON.stringify(montar(daObra, documento({ revisoes: [revisao(1, "PUBLICADO")] })));
    expect(enviado).not.toMatch(/WIP|COMPARTILHADO|ARQUIVADO|outras|porEstado|enderecoDeEnviar|allowedActions|versao|versoes|oQueMudou|soNaAnterior|retomar|pastaAberta|mover|destinos|acesso|pedido|Pedido|pedir|cancelar|enviar|essalvas/);
    expect(montar().enderecoDeEnviar).toBe("/p/p/enviar");
  });

  it("documento oculto ou inexistente deixa a lista como está, sem inspetor", () => {
    const { linhas, pastas, vazio } = montar();
    expect(montar({}, null)).toMatchObject({ linhas, pastas, vazio, documentoId: "d1", inspetor: null });
  });
});

describe("as linhas", () => {
  it("R02 em WIP fora das pastas de estado; dentro delas, todos os outros estados", () => {
    const outrosEstados = [
      { numero: 2, rxx: "R02", estado: "WIP" },
      { numero: 0, rxx: "R00", estado: "ARQUIVADO" },
    ] as const;
    const linhas = [linha({ wipMaisNovo: "R02", outrosEstados })];
    expect(montar({ linhas }).linhas[0].outras).toEqual([{ rxx: "R02", estado: "WIP" }]);
    expect(montar({ linhas, lugar: { estado: "PUBLICADO" } }).linhas[0].outras).toEqual([
      { rxx: "R02", estado: "WIP" },
      { rxx: "R00", estado: "ARQUIVADO" },
    ]);
  });

  it("a versão aparece a partir da v2, para quem pode saber dela (F02B)", () => {
    expect(montar({ linhas: [linha({ versaoInterna: 3 })] }).linhas[0].versao).toBe("v3");
    for (const versaoInterna of [1, null]) {
      expect(montar({ linhas: [linha({ versaoInterna })] }).linhas[0]).not.toHaveProperty("versao");
    }
  });

  it("a situação do pedido e as ressalvas só vão quando existem (F03)", () => {
    const mostrar = (mudancas: Partial<LinhaDeDocumento>) => montar({ linhas: [linha(mudancas)] }).linhas[0];
    expect(mostrar({ pedido: "PENDENTE" })).toMatchObject({ pedido: "PENDENTE" });
    expect(mostrar({ pedido: "DEVOLVIDO", comRessalvas: true })).toMatchObject({ pedido: "DEVOLVIDO", comRessalvas: true });
    for (const pedido of ["SEM_PEDIDO", null] as const) {
      for (const campo of ["pedido", "comRessalvas"]) expect(mostrar({ pedido })).not.toHaveProperty(campo);
    }
  });

  it("título, nome original e nome de pasta não invertem a direção do texto (C70)", () => {
    const invertido = "planta \u202Efdp.exe";
    const arvore = [pasta({ chave: "arq", nome: invertido, lugar: { disciplinaId: "arq" }, contagem: contagem({ PUBLICADO: 1 }) })];
    const arquivos = [{ ...revisao(0, "PUBLICADO").arquivos[0], nomeOriginal: invertido }];
    const tela = montar(
      { arvore, lugar: { disciplinaId: "arq" }, linhas: [linha({ titulo: invertido })], busca: invertido },
      documento({ numeroExibido: 0, revisoes: [revisao(0, "PUBLICADO", { titulo: invertido, arquivos })] }),
    );
    expect(tela.linhas[0].titulo).toBe("planta \uFFFDfdp.exe");
    expect(tela.inspetor).toMatchObject({ titulo: "planta \uFFFDfdp.exe", exibida: { arquivos: [{ nome: "planta \uFFFDfdp.exe" }] } });
    expect(JSON.stringify(tela)).not.toContain("\u202E");
  });
});

describe("o endereço (C65)", () => {
  const noMeio = { busca: "térreo", ordem: "DATA", sentido: "DECRESCENTE", pagina: 2, total: 120, lugar: naFase } as const;
  const NA_FASE = "/p/p/documentos?disciplina=arq&fase=EXECUTIVO";

  it("abrir uma pasta volta à página 1, mantém a ordem e larga a busca", () => {
    expect(montar(noMeio).pastas[0].endereco).toBe("/p/p/documentos?ordem=DATA&sentido=DECRESCENTE");
  });

  it("ordenar volta à página 1 e mantém a busca, a pasta e o inspetor; a mesma coluna inverte", () => {
    const { ordens } = montar(noMeio, documento());
    expect(ordens.DATA).toEqual({ direcao: "descending", endereco: `${NA_FASE}&q=t%C3%A9rreo&ordem=DATA&doc=d1` });
    expect(ordens.TITULO).toEqual({ direcao: null, endereco: `${NA_FASE}&q=t%C3%A9rreo&ordem=TITULO&doc=d1` });
    expect(montar({ ordem: "CODIGO" }).ordens.CODIGO.endereco).toBe("/p/p/documentos?sentido=DECRESCENTE");
  });

  it("as páginas mantêm o resto, e o resumo diz quais estão na tela", () => {
    const linhas = Array.from({ length: 50 }, (_, indice) => linha({ documentoId: `d${indice}` }));
    const comum = `${NA_FASE}&q=t%C3%A9rreo&ordem=DATA&sentido=DECRESCENTE`;
    expect(montar({ ...noMeio, linhas }).paginas).toEqual({
      resumo: "51 a 100 de 120 documentos",
      anterior: comum,
      proxima: `${comum}&pagina=3`,
    });
    expect(montar().paginas).toEqual({ resumo: "1 documento", anterior: null, proxima: null });
  });

  it("abrir e fechar o inspetor não muda o resto", () => {
    const { linhas, semInspetor } = montar(noMeio, documento());
    expect(linhas[0].endereco).toBe(`${semInspetor}&doc=d1`);
    expect(semInspetor).toContain("pagina=2");
  });
});

describe("o filtro de pedidos (F03)", () => {
  const comFiltro = { filtraPorPedido: true, pedido: "DEVOLVIDO", busca: "térreo", lugar: naFase, pagina: 2 } as const;
  const NA_FASE = "/p/p/documentos?disciplina=arq&fase=EXECUTIVO&q=t%C3%A9rreo";

  it("só existe para quem vê pedidos", () => {
    expect(montar()).not.toHaveProperty("filtroDePedido");
    expect(montar({ filtraPorPedido: true }).filtroDePedido).toEqual({
      opcoes: [
        { nome: "Todos", endereco: "/p/p/documentos", atual: true },
        { nome: "Esperando decisão", endereco: "/p/p/documentos?pedido=pendente", atual: false },
        { nome: "Devolvidos", endereco: "/p/p/documentos?pedido=devolvido", atual: false },
        { nome: "Sem pedido", endereco: "/p/p/documentos?pedido=sem", atual: false },
      ],
    });
  });

  it("mantém a pasta e a busca, volta à página 1, e fica no endereço de tudo o que não é uma pasta", () => {
    const tela = montar({ ...comFiltro, total: 120 });
    expect(tela.filtroDePedido).toMatchObject({ emVigor: { nome: "Devolvidos", limpar: NA_FASE } });
    expect(tela.filtroDePedido!.opcoes[1].endereco).toBe(`${NA_FASE}&pedido=pendente`);
    expect(tela.linhas[0].endereco).toBe(`${NA_FASE}&pedido=devolvido&pagina=2&doc=d1`);
    expect(tela.ordens.DATA.endereco).toContain("pedido=devolvido");
    expect(tela.paginas.proxima).toContain("pedido=devolvido");
    expect(tela.pastas[0].endereco).toBe("/p/p/documentos");
    // A lista já entra nas subpastas.
    expect(montar({ ...comFiltro, busca: "" }).subpastas).toEqual([]);
  });

  it("sem resultado, limpa também a busca", () => {
    expect(montar({ ...comFiltro, pagina: 1, total: 0, linhas: [] }).vazio).toEqual({
      motivo: "FILTRO",
      filtro: "Devolvidos",
      limpar: "/p/p/documentos?disciplina=arq&fase=EXECUTIVO",
    });
  });

  it("com ele, o inspetor abre na revisão em WIP, que é a da linha", () => {
    const emWip = documento({ revisoes: [revisao(2, "WIP"), ...documento().revisoes] });
    expect(montar({}, emWip).inspetor!.exibida.rxx).toBe("R01");
    expect(montar({ filtraPorPedido: true, pedido: "PENDENTE" }, emWip).inspetor!.exibida.rxx).toBe("R02");
  });
});

describe("a tela sem linhas", () => {
  const vazio = { total: 0, linhas: [] };

  it("distingue projeto, pasta, subpastas, busca e página depois da última", () => {
    expect(montar(vazio).vazio).toEqual({ motivo: "PROJETO" });
    expect(montar({ ...vazio, lugar: { estado: "ARQUIVADO" } }).vazio).toEqual({
      motivo: "PASTA",
      enderecoDeTudo: "/p/p/documentos",
    });
    expect(montar({ ...vazio, lugar: naFase }).vazio).toEqual({ motivo: "SO_SUBPASTAS" });
    expect(montar({ ...vazio, busca: "x", lugar: naFase }).vazio).toEqual({
      motivo: "BUSCA",
      busca: "x",
      limpar: "/p/p/documentos?disciplina=arq&fase=EXECUTIVO",
      emTudo: "/p/p/documentos?q=x",
    });
    expect(montar({ ...vazio, busca: "x" }).vazio).toMatchObject({ emTudo: null });
    expect(montar({ total: 60, linhas: [], pagina: 9 }).vazio).toEqual({ motivo: "PAGINA", primeira: "/p/p/documentos" });
  });
});

describe("o inspetor", () => {
  it("abre na revisão exibida e, em uma pasta de estado, na daquele estado", () => {
    expect(montar({}, documento()).inspetor).toMatchObject({
      titulo: "Térreo 1",
      exibida: { rxx: "R01", estado: "COMPARTILHADO", arquivos: [{ id: "a1", nome: "planta.pdf", tamanho: "2 KB" }] },
      atual: null,
      disciplina: "Arquitetura",
      fase: "Executivo",
      subpasta: "Plantas",
      revisoes: [{ rxx: "R01" }, { rxx: "R00" }],
    });
    expect(montar({ lugar: { estado: "PUBLICADO" } }, documento()).inspetor).toMatchObject({
      titulo: "Térreo 0",
      exibida: { rxx: "R00", vigencia: "SUBSTITUIDA" },
      atual: { rxx: "R01", endereco: "/p/p/documentos?doc=d1" },
    });
  });

  it("nas revisões, marca a que ele mostra, e cada número leva à página (F02B)", () => {
    const abertas = (mudancas?: Partial<DocumentosListados>) =>
      montar(mudancas, documento()).inspetor!.revisoes.map(({ rxx, aberta }) => [rxx, aberta]);
    expect(abertas()).toEqual([["R01", true], ["R00", false]]);
    expect(abertas({ lugar: { estado: "PUBLICADO" } })).toEqual([["R01", false], ["R00", true]]);
    expect(montar({}, documento()).inspetor!.revisoes[1].endereco).toBe("/p/p/documentos/d1?rev=R00");
  });

  it("Abrir leva à revisão que ele mostra, e o endereço só a cita quando não é a que a página abriria", () => {
    expect(montar({}, documento()).inspetor!.endereco).toBe("/p/p/documentos/d1");
    expect(montar({ lugar: { estado: "PUBLICADO" } }, documento()).inspetor!.endereco).toBe("/p/p/documentos/d1?rev=R00");
  });

  it("omite apontamentos no inspetor quando o servidor devolve nulo (OBRA/LEITOR) e lista com atalho quando permitido (F04)", () => {
    const semAcesso = montar({}, documento({ apontamentos: null })).inspetor!;
    expect(semAcesso).not.toHaveProperty("apontamentos");
    expect(semAcesso).not.toHaveProperty("enderecoDosApontamentos");

    const semAcoes = Object.fromEntries(
      [
        "editar",
        "vincularPrancha",
        "editarPosicao",
        "anexarImagem",
        "removerImagem",
        "gerirVisibilidade",
        "iniciar",
        "resolver",
        "encerrar",
        "reabrir",
        "comentar",
      ].map((k) => [k, NEGADA]),
    ) as ApontamentoNoDocumento["allowedActions"];

    const comAcesso = montar(
      {},
      documento({
        apontamentos: [
          {
            id: "ap1",
            disciplinaId: "arq",
            documentoId: "d1",
            revisaoId: "r1",
            revisaoOrigemRxx: "R01",
            documentoOrigemCodigo: "RIA-ARQ-EX-PL-F001",
            relacao: "ORIGEM",
            visibilidade: "EQUIPES_SELECIONADAS",
            equipesVisiveis: [{ id: "eq-est", nome: "Estrutura" }],
            titulo: "Revisar cota da escada",
            pavimento: "Térreo",
            local: null,
            prioridade: "MEDIA",
            status: "ABERTO",
            prazo: "2027-02-20",
            estaEmAberto: true,
            estaVencido: false,
            responsavel: { id: "u1", nome: "Ana" },
            autor: { id: "u1", nome: "Ana" },
            posicao: null,
            totalComentarios: 0,
            totalImagens: 0,
            allowedActions: semAcoes,
          },
        ],
      }),
    ).inspetor!;

    expect(comAcesso.enderecoDosApontamentos).toBe("/p/p/documentos/d1?aba=apontamentos");
    expect(comAcesso.apontamentos).toEqual([
      {
        id: "ap1",
        titulo: "Revisar cota da escada",
        status: "ABERTO",
        visibilidade: "EQUIPES_SELECIONADAS",
        quantidadeDeEquipes: 1,
        pavimento: "Térreo",
        prazoFormatado: "20/02/2027",
        estaVencido: false,
        estaEmAberto: true,
        responsavelNome: "Ana",
        relacao: "ORIGEM",
        revisaoOrigemRxx: "R01",
        endereco: "/p/p/documentos/d1?rev=R01&aba=apontamentos&apontamento=ap1",
      },
    ]);
  });
});
