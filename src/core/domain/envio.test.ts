import { describe, expect, it } from "vitest";
import type { Disciplina } from "./disciplina";
import type { EstadoDaRevisao, PedidoDaRevisao } from "./documento";
import {
  chaveDefinitiva,
  chaveDoPendente,
  conferirEnvio,
  conferirEspaco,
  conferirLinha,
  conferirLote,
  LIMITE_DO_LOTE,
  nomeParaDownload,
  novoEnvio,
  pranchasDoLote,
  situacaoDoEnvio,
  usoDoEspaco,
  type ContextoDaConferencia,
  type Envio,
  type LinhaAEnviar,
  type LinhaConferida,
  type LinhaInformada,
  type RevisaoNaConferencia,
} from "./envio";
import type { Fase } from "./fase";
import { FORMATOS_INICIAIS, type Formato } from "./formato";
import {
  chaveDaPrancha,
  lerNomeDeArquivo,
  PADRAO_INICIAL,
  type CampoDoPadrao,
  type DefinicaoDoPadrao,
} from "./padrao-nomenclatura";
import type { Pasta } from "./pasta";

const disciplina = (codigo: string, nome: string, equipeId: string | null): Disciplina => ({
  id: `id-${codigo}`,
  projetoId: "p1",
  codigo,
  nome,
  equipeId,
});
const DISCIPLINAS = [
  disciplina("ARQ", "Arquitetura", "minha"),
  disciplina("EST", "Estrutura", "outra"),
  disciplina("HID", "Hidrossanitário", null),
];

const MB = 1024 * 1024;

const contexto = (mudancas: Partial<ContextoDaConferencia> = {}): ContextoDaConferencia => ({
  definicao: PADRAO_INICIAL,
  codigoDaObra: "RIA",
  disciplinas: DISCIPLINAS,
  fasesPorDisciplina: {
    "id-ARQ": ["ANTEPROJETO", "EXECUTIVO"],
    "id-EST": ["EXECUTIVO"],
    "id-HID": ["EXECUTIVO"],
  },
  disciplinasQueEnvia: new Set(["id-ARQ"]),
  formatosAceitos: FORMATOS_INICIAIS,
  tamanhoMaximo: 500 * MB,
  documentos: [],
  ...mudancas,
});

const linha = (nome: string, mudancas: Partial<LinhaInformada> = {}): LinhaInformada => ({
  nome,
  tamanho: 1000,
  ...mudancas,
});

/** O documento daquele nome, com as revisões indicadas. */
const existente = (
  nome: string,
  revisoes: [numero: number, estado: EstadoDaRevisao, descricao?: string][],
  definicao: DefinicaoDoPadrao = PADRAO_INICIAL,
) => {
  const { documento } = lerNomeDeArquivo(nome, { definicao, codigoDaObra: "RIA", disciplinas: DISCIPLINAS });
  return {
    fase: documento!.fase,
    chavePrancha: chaveDaPrancha(documento!),
    revisoes: revisoes.map(
      ([numero, estado, descricao = null]): RevisaoNaConferencia => ({
        numero,
        estado,
        descricao,
        versaoAtual: 1,
        arquivos: [],
        submissoes: [],
      }),
    ),
  };
};

/** Com a versão atual e os formatos enviados nela. */
const comVersao = (
  documento: ReturnType<typeof existente>,
  numero: number,
  versaoAtual: number,
  ...formatos: Formato[]
): ReturnType<typeof existente> => ({
  ...documento,
  revisoes: documento.revisoes.map((revisao) =>
    revisao.numero === numero
      ? { ...revisao, versaoAtual, arquivos: formatos.map((formato) => ({ formato, versaoInterna: versaoAtual })) }
      : revisao,
  ),
});

/** Com pedidos da versão atual daquela revisão. */
const comPedidos = (
  documento: ReturnType<typeof existente>,
  numero: number,
  ...situacoes: PedidoDaRevisao["situacao"][]
): ReturnType<typeof existente> => ({
  ...documento,
  revisoes: documento.revisoes.map((revisao) =>
    revisao.numero === numero
      ? { ...revisao, submissoes: situacoes.map((situacao) => ({ situacao, versao: revisao.versaoAtual })) }
      : revisao,
  ),
});

const problemas = ({ problemas: lista }: LinhaConferida) =>
  Object.fromEntries(lista.map(({ campo, mensagem }) => [campo, mensagem]));
const camposComProblema = (conferida: LinhaConferida) => conferida.problemas.map(({ campo }) => campo);

const DESCRICAO: CampoDoPadrao = { tipo: "DESCRICAO" };
const COM_DESCRICAO: DefinicaoDoPadrao = { ...PADRAO_INICIAL, campos: [...PADRAO_INICIAL.campos, DESCRICAO] };
const SEM_TIPO: DefinicaoDoPadrao = {
  ...PADRAO_INICIAL,
  campos: PADRAO_INICIAL.campos.filter(({ tipo }) => tipo !== "TIPO"),
};

const NOME = "RIA-ARQ-EX-PL-F001-R00.pdf";

describe("linha pronta", () => {
  it("traz os campos, o documento, o nome final, o título e o RXX esperado", () => {
    expect(conferirLinha(linha(" ria-arq-ex-pl-f001-r00.PDF"), contexto())).toEqual({
      campos: [
        { chave: "OBRA", nome: "Obra", valor: "RIA", significado: null },
        { chave: "DISCIPLINA", nome: "Disciplina", valor: "ARQ", significado: "Arquitetura" },
        { chave: "FASE", nome: "Fase", valor: "EX", significado: "Executivo" },
        { chave: "TIPO", nome: "Tipo", valor: "PL", significado: "Planta" },
        { chave: "FOLHA", nome: "Folha", valor: "F001", significado: null },
        { chave: "REVISAO", nome: "Revisão", valor: "R00", significado: null },
      ],
      documento: expect.objectContaining({ codigo: "RIA-ARQ-EX-PL-F001", revisao: "R00", fase: "EXECUTIVO" }),
      disciplinaId: "id-ARQ",
      formato: "PDF",
      nomeFinal: NOME,
      titulo: "Planta F001",
      revisaoEsperada: "R00",
      opcoesDeRevisao: [{ rxx: "R00", efeito: { tipo: "PRIMEIRO_ENVIO" } }],
      problemas: [],
      avisos: [],
    });
  });
});

describe("nova versão ou nova revisão (F02B, C05)", () => {
  const emWip = existente(NOME, [[0, "PUBLICADO"], [1, "ARQUIVADO"], [2, "WIP"]]);
  const conferir = (revisao: string, documento: ReturnType<typeof existente>, extensao = "pdf") =>
    conferirLinha(linha(`RIA-ARQ-EX-PL-F001-${revisao}.${extensao}`), contexto({ documentos: [documento] }));

  it("com WIP, as duas opções passam, e cada uma diz o seu efeito", () => {
    const documento = comVersao(emWip, 2, 2, "PDF");
    const opcoes = [
      { rxx: "R02", efeito: { tipo: "NOVA_VERSAO", versao: 3 } },
      { rxx: "R03", efeito: { tipo: "NOVA_REVISAO", arquivada: "R02" } },
    ];
    for (const revisao of ["R02", "R03"]) {
      expect(conferir(revisao, documento)).toMatchObject({ opcoesDeRevisao: opcoes, problemas: [] });
    }
    // O DWG não foi enviado na v2: entra nela.
    expect(conferir("R02", documento, "dwg").opcoesDeRevisao).toEqual([
      { rxx: "R02", efeito: { tipo: "COMPLETA_VERSAO", versao: 2 } },
      opcoes[1],
    ]);
  });

  it("depois de uma retomada, a revisão nova usa o maior número, e quem sai é a WIP", () => {
    const { opcoesDeRevisao } = conferir("R01", existente(NOME, [[2, "ARQUIVADO"], [1, "WIP"], [0, "ARQUIVADO"]]));
    expect(opcoesDeRevisao).toEqual([
      { rxx: "R01", efeito: { tipo: "COMPLETA_VERSAO", versao: 1 } },
      { rxx: "R03", efeito: { tipo: "NOVA_REVISAO", arquivada: "R01" } },
    ]);
  });

  it("sem WIP, há uma só, que não arquiva nada", () => {
    expect(conferir("R01", existente(NOME, [[0, "COMPARTILHADO"]])).opcoesDeRevisao).toEqual([
      { rxx: "R01", efeito: { tipo: "NOVA_REVISAO", arquivada: null } },
    ]);
  });

  it("RXX fora delas é recusado dizendo quais usar", () => {
    for (const revisao of ["R00", "R01", "R04"]) {
      expect(problemas(conferir(revisao, emWip))).toEqual({
        REVISAO: `Revisão “${revisao}” fora da sequência. Use R02 ou R03.`,
      });
    }
  });

  it("as opções vêm mesmo com a revisão ilegível; sem saber qual é a prancha, não há opções", () => {
    expect(conferir("final", emWip).opcoesDeRevisao?.map(({ rxx }) => rxx)).toEqual(["R02", "R03"]);
    expect(conferirLinha(linha("planta.pdf"), contexto()).opcoesDeRevisao).toBeNull();
  });

  it("para disciplina de outra equipe, nem opções nem recusa do RXX", () => {
    const alheio = "RIA-EST-EX-PL-F001-R09.pdf";
    const documentos = [existente(alheio, [[0, "WIP"]])];
    const conferida = conferirLinha(linha(alheio), contexto({ documentos }));
    expect(conferida).toMatchObject({ opcoesDeRevisao: null, revisaoEsperada: null });
    expect(camposComProblema(conferida)).toEqual(["DISCIPLINA"]);
  });
});

describe("documento com pedido de aprovação (F03, C06 e C07)", () => {
  const emWip = comVersao(existente(NOME, [[0, "PUBLICADO"], [1, "WIP"]]), 1, 1, "PDF");
  const congelado = comPedidos(emWip, 1, "DEVOLVIDA", "PENDENTE");
  const MOTIVO = "A R01 espera a decisão da coordenação. Cancele o pedido para enviar outro arquivo.";
  const conferir = (final: string, documento: typeof emWip) =>
    conferirLinha(linha(`RIA-ARQ-EX-PL-F001-${final}`), contexto({ documentos: [documento] }));

  it.each(["R01.pdf", "R01.dwg", "R02.pdf", "R02.ifc", "R07.pdf"])("pendente, recusa o arquivo inteiro: %s", (final) => {
    const conferida = conferir(final, congelado);
    expect(problemas(conferida)).toEqual({ NOME: MOTIVO });
    expect(conferida).toMatchObject({ opcoesDeRevisao: [], revisaoEsperada: null });
  });

  it("o motivo aparece junto dos outros problemas da linha, e antes deles", () => {
    expect(camposComProblema(conferir("final.exe", congelado))).toEqual(["NOME", "REVISAO", "FORMATO"]);
  });

  it("aprovado, devolvido ou cancelado, não congela", () => {
    for (const situacao of ["APROVADA", "DEVOLVIDA", "CANCELADA"] as const) {
      expect(conferir("R01.pdf", comPedidos(emWip, 1, situacao)).problemas, situacao).toEqual([]);
      expect(conferir("R02.pdf", comPedidos(emWip, 1, situacao)).problemas, situacao).toEqual([]);
    }
  });

  it("outra prancha do mesmo lote segue sem problema", () => {
    const documentos = [congelado];
    const lote = conferirLote([linha("RIA-ARQ-EX-PL-F001-R01.pdf"), linha("RIA-ARQ-EX-PL-F002-R00.pdf")], contexto({ documentos }));
    expect(lote.map(camposComProblema)).toEqual([["NOME"], []]);
  });

  it("para disciplina de outra equipe ou sem equipe, a resposta é a mesma com e sem pedido", () => {
    for (const disciplinaAlheia of ["EST", "HID"]) {
      for (const revisao of ["R01.pdf", "R01.dwg", "R02.pdf"]) {
        const nome = `RIA-${disciplinaAlheia}-EX-PL-F001-${revisao}`;
        const alheio = existente(nome, [[0, "PUBLICADO"], [1, "WIP"]]);
        const responder = (documento: typeof alheio) => conferirLote([linha(nome)], contexto({ documentos: [documento] }));
        for (const situacao of ["PENDENTE", "DEVOLVIDA"] as const) {
          expect(responder(comPedidos(alheio, 1, situacao)), nome).toEqual(responder(alheio));
        }
        expect(camposComProblema(responder(comPedidos(alheio, 1, "PENDENTE"))[0])).toEqual(["DISCIPLINA"]);
      }
    }
  });

  it("devolvido, até um formato que não estava na versão abre outra; cancelado, ele a completa", () => {
    const efeito = (situacao: PedidoDaRevisao["situacao"]) =>
      conferir("R01.dwg", comPedidos(emWip, 1, situacao)).opcoesDeRevisao?.[0].efeito;
    expect(efeito("DEVOLVIDA")).toEqual({ tipo: "NOVA_VERSAO", versao: 2 });
    expect(efeito("CANCELADA")).toEqual({ tipo: "COMPLETA_VERSAO", versao: 1 });
  });
});

describe("o que mudou (F02B, C29)", () => {
  const conferir = (oQueMudou?: string) => problemas(conferirLinha(linha(NOME, { oQueMudou }), contexto()));

  it("é opcional, com até 200 caracteres depois de limpo, sem caracteres proibidos", () => {
    for (const texto of [undefined, "", "  ", "Cota da escada", `  ${"x".repeat(200)}  `]) expect(conferir(texto)).toEqual({});
    expect(conferir("x".repeat(201))).toEqual({ O_QUE_MUDOU: "Texto com 201 caracteres. Use até 200." });
    expect(Object.keys(conferir("a\u0000"))).toEqual(["O_QUE_MUDOU"]);
  });
});

describe("RXX esperado na conferência (C01)", () => {
  const esperado = (nome: string, ...documentos: ContextoDaConferencia["documentos"][number][]) =>
    conferirLinha(linha(nome), contexto({ documentos })).revisaoEsperada;

  it("R00 sem documento, o mesmo com WIP e o maior + 1 sem WIP", () => {
    expect(esperado(NOME)).toBe("R00");
    expect(esperado(NOME, existente(NOME, [[0, "PUBLICADO"], [1, "WIP"]]))).toBe("R01");
    expect(esperado(NOME, existente(NOME, [[0, "PUBLICADO"], [1, "COMPARTILHADO"]]))).toBe("R02");
  });

  it("mudar de fase recomeça em R00", () => {
    const executivo = existente(NOME, [[4, "PUBLICADO"]]);
    expect(esperado("RIA-ARQ-EX-PL-F001-R05.pdf", executivo)).toBe("R05");
    expect(esperado("RIA-ARQ-AP-PL-F001-R00.pdf", executivo)).toBe("R00");
  });

  it("RXX diferente é problema da revisão, com o esperado", () => {
    const documentos = [existente(NOME, [[0, "PUBLICADO"]])];
    for (const revisao of ["R00", "R02"]) {
      const conferida = conferirLinha(linha(`RIA-ARQ-EX-PL-F001-${revisao}.pdf`), contexto({ documentos }));
      expect(problemas(conferida)).toEqual({ REVISAO: `Revisão “${revisao}” fora da sequência. Use R01.` });
    }
    expect(conferirLinha(linha("RIA-ARQ-EX-PL-F001-R01.pdf"), contexto({ documentos })).problemas).toEqual([]);
  });
});

describe("documento reconhecido pela prancha, não pelo texto do código (C03)", () => {
  const EMPRESA: CampoDoPadrao = { tipo: "EMPRESA", codigo: "ABC" };
  const CENTRO: CampoDoPadrao = { tipo: "CENTRO_DE_CUSTO", codigo: "0102" };
  const documentos = [existente(NOME, [[0, "COMPARTILHADO"]])];

  it.each<[string, Partial<DefinicaoDoPadrao>, string]>([
    ["empresa e centro de custo", { campos: [EMPRESA, CENTRO, ...PADRAO_INICIAL.campos] }, "ABC-0102-RIA-ARQ-EX-PL-F001-R01.pdf"],
    ["descrição", { campos: COM_DESCRICAO.campos }, "RIA-ARQ-EX-PL-F001-R01-Planta-baixa.pdf"],
    ["ordem", { campos: PADRAO_INICIAL.campos.toReversed() }, "R01-F001-PL-EX-ARQ-RIA.pdf"],
    ["separador", { separador: "_" }, "RIA_ARQ_EX_PL_F001_R01.pdf"],
    ["código da fase", { fases: { ...PADRAO_INICIAL.fases, EXECUTIVO: "PEX" } }, "RIA-ARQ-PEX-PL-F001-R01.pdf"],
  ])("%s diferente continua o mesmo documento", (_, mudanca, nome) => {
    const conferida = conferirLinha(linha(nome), contexto({ definicao: { ...PADRAO_INICIAL, ...mudanca }, documentos }));
    expect(conferida).toMatchObject({ revisaoEsperada: "R01", problemas: [] });
  });

  it("outra folha, outro tipo ou outro campo extra é outro documento", () => {
    for (const nome of ["RIA-ARQ-EX-PL-F002-R00.pdf", "RIA-ARQ-EX-CT-F001-R00.pdf"]) {
      expect(conferirLinha(linha(nome), contexto({ documentos })).revisaoEsperada).toBe("R00");
    }
    const bloco: CampoDoPadrao = { tipo: "EXTRA", id: "bloco", nome: "Bloco", codigos: ["A", "B"] };
    const definicao = { ...PADRAO_INICIAL, campos: [...PADRAO_INICIAL.campos, bloco] };
    const doBlocoA = existente("RIA-ARQ-EX-PL-F001-R00-A.pdf", [[0, "PUBLICADO"]], definicao);
    const esperada = (nome: string) =>
      conferirLinha(linha(nome), contexto({ definicao, documentos: [doBlocoA] })).revisaoEsperada;
    expect(["A", "B"].map((codigo) => esperada(`RIA-ARQ-EX-PL-F001-R00-${codigo}.pdf`))).toEqual(["R01", "R00"]);
  });
});

describe("título na conferência (C04)", () => {
  const titulo = (nome: string, digitado: string | undefined, definicao: DefinicaoDoPadrao) =>
    conferirLinha(linha(nome, { titulo: digitado }), contexto({ definicao })).titulo;

  it("descrição do nome, depois a digitada, depois tipo e folha, ou só a folha", () => {
    expect(titulo("RIA-ARQ-EX-PL-F001-R00-Térreo.pdf", "Outro", COM_DESCRICAO)).toBe("Térreo");
    expect(titulo("RIA-ARQ-EX-PL-F001-R00.pdf", "  Outro   título ", COM_DESCRICAO)).toBe("Outro título");
    expect(titulo("RIA-ARQ-EX-PL-F001-R00.pdf", "Outro", PADRAO_INICIAL)).toBe("Outro");
    for (const branco of [undefined, "", "  ", "\u200b"]) {
      expect(titulo("RIA-ARQ-EX-PL-F001-R00.pdf", branco, PADRAO_INICIAL)).toBe("Planta F001");
      expect(titulo("RIA-ARQ-EX-F001-R00.pdf", branco, SEM_TIPO)).toBe("F001");
    }
  });

  it("sem título, mantém o do documento; o da disciplina de outra equipe nunca aparece", () => {
    const documentos = [existente(NOME, [[0, "PUBLICADO", "Térreo"]])];
    const comTitulo = (digitado?: string) =>
      conferirLinha(linha("RIA-ARQ-EX-PL-F001-R01.pdf", { titulo: digitado }), contexto({ documentos })).titulo;
    expect(comTitulo()).toBe("Térreo");
    expect(comTitulo("Novo")).toBe("Novo");

    const alheio = "RIA-EST-EX-PL-F001-R00.pdf";
    const deOutra = contexto({ documentos: [existente(alheio, [[0, "WIP", "Segredo"]])] });
    expect(conferirLinha(linha(alheio), deOutra).titulo).toBe("Planta F001");
  });

  it("o digitado não entra no nome, e só é conferido quando vale", () => {
    const longo = "x".repeat(121);
    const conferida = conferirLinha(linha(NOME, { titulo: "Térreo" }), contexto());
    expect(conferida).toMatchObject({ nomeFinal: NOME, documento: { codigo: "RIA-ARQ-EX-PL-F001", descricao: null } });
    expect(problemas(conferirLinha(linha(NOME, { titulo: longo }), contexto()))).toEqual({
      TITULO: "Título com 121 caracteres. Use até 120.",
    });
    expect(camposComProblema(conferirLinha(linha(NOME, { titulo: "A\u0000" }), contexto()))).toEqual(["TITULO"]);
    const comDescricao = linha("RIA-ARQ-EX-PL-F001-R00-Térreo.pdf", { titulo: longo });
    expect(conferirLinha(comDescricao, contexto({ definicao: COM_DESCRICAO })).problemas).toEqual([]);
  });
});

describe("todos os problemas da linha, cada um no seu campo (C06)", () => {
  it("campos inválidos, formato e tamanho aparecem juntos", () => {
    const conferida = conferirLinha(linha("IPE-ARQT-XX-PZ-001-00.exe", { tamanho: 0 }), contexto());
    expect(problemas(conferida)).toEqual({
      OBRA: "Obra “IPE” não é a deste projeto. Use RIA.",
      DISCIPLINA: "Disciplina “ARQT” não existe neste projeto. Escolha um código da lista: ARQ.",
      FASE: "Fase “XX” não existe no padrão. Use EP, AP, LG, PE ou EX.",
      TIPO: "Tipo “PZ” não existe no padrão. Use PL, CT, FA, DT, MD, LM ou MO.",
      FOLHA: "Folha “001” está fora do formato. Use F e 3 dígitos, como F001.",
      REVISAO: "Revisão “00” está fora do formato. Use R e 2 dígitos, como R00.",
      FORMATO: "O projeto não aceita arquivos .exe. Use PDF, DWG, DXF, IFC, RVT, DOCX, XLSX, DOC ou XLS.",
      TAMANHO: "O arquivo está vazio.",
    });
    expect(conferida).toMatchObject({ documento: null, nomeFinal: null, titulo: null, revisaoEsperada: null });
  });

  it("fase não prevista e RXX inesperado não escondem um ao outro", () => {
    const conferida = conferirLinha(linha("RIA-ARQ-LG-PL-F001-R03.pdf", { tamanho: 501 * MB }), contexto());
    expect(problemas(conferida)).toEqual({
      FASE: "A fase Legal não está prevista para Arquitetura.",
      REVISAO: "Revisão “R03” fora da sequência. Use R00.",
      TAMANHO: "O arquivo passa do limite de 500 MB.",
    });
  });

  it("disciplina de outra equipe e fase não prevista aparecem juntas", () => {
    const conferida = conferirLinha(linha("RIA-EST-AP-PL-F001-R00.pdf"), contexto());
    expect(problemas(conferida)).toEqual({
      DISCIPLINA: "Estrutura é de outra equipe. Você só envia arquivos das disciplinas da sua.",
      FASE: "A fase Anteprojeto não está prevista para Estrutura.",
    });
  });

  it("disciplina sem equipe não recebe envio de ninguém", () => {
    expect(problemas(conferirLinha(linha("RIA-HID-EX-PL-F001-R00.pdf"), contexto()))).toEqual({
      DISCIPLINA: "Hidrossanitário está sem equipe: ninguém pode enviar.",
    });
  });

  it("um campo que não identifica a prancha não esconde o RXX inesperado", () => {
    expect(camposComProblema(conferirLinha(linha("IPE-ARQ-EX-PL-F001-R03.pdf"), contexto()))).toEqual(["OBRA", "REVISAO"]);
  });

  it("um campo que a identifica, se inválido, deixa o RXX esperado sem resposta", () => {
    const conferida = conferirLinha(linha("RIA-ARQ-EX-PL-X-R03.pdf"), contexto());
    expect(camposComProblema(conferida)).toEqual(["FOLHA"]);
    expect(conferida.revisaoEsperada).toBeNull();
  });

  it("o RXX esperado vem mesmo com a revisão ilegível, para a tela sugerir", () => {
    const conferida = conferirLinha(linha("RIA-ARQ-EX-PL-F001-final.pdf"), contexto());
    expect(camposComProblema(conferida)).toEqual(["REVISAO"]);
    expect(conferida.revisaoEsperada).toBe("R00");
  });

  it.each([
    [0, "O arquivo está vazio."],
    [-1, "O arquivo está vazio."],
    [Number.NaN, "O arquivo está vazio."],
    [1.5 * MB + 1, "O arquivo passa do limite de 1,5 MB."],
    [Number.POSITIVE_INFINITY, "O arquivo passa do limite de 1,5 MB."],
  ])("tamanho %d é recusado", (tamanho, mensagem) => {
    const conferida = conferirLinha(linha(NOME, { tamanho }), contexto({ tamanhoMaximo: 1.5 * MB }));
    expect(problemas(conferida)).toEqual({ TAMANHO: mensagem });
  });

  it("o tamanho igual ao limite é aceito", () => {
    expect(conferirLinha(linha(NOME, { tamanho: 500 * MB }), contexto()).problemas).toEqual([]);
  });

  it("nome com mais de 255 caracteres é recusado", () => {
    const comTamanho = (total: number) => {
      const sobra = total - NOME.length - 1;
      return NOME.replace(".pdf", `-${" ".repeat(sobra - 1)}A.pdf`);
    };
    const conferir = (total: number) => {
      expect(comTamanho(total)).toHaveLength(total);
      return conferirLinha(linha(comTamanho(total)), contexto({ definicao: COM_DESCRICAO }));
    };
    expect(conferir(255).problemas).toEqual([]);
    expect(problemas(conferir(256))).toEqual({ NOME: "O nome do arquivo tem 256 caracteres. Use até 255." });
  });
});

describe("formato na conferência (C09)", () => {
  it("só passam os aceitos pelo projeto, sem diferenciar maiúsculas", () => {
    const formatosAceitos = ["PDF", "IFC"] as const;
    const conferir = (extensao: string) =>
      problemas(conferirLinha(linha(`RIA-ARQ-EX-PL-F001-R00${extensao}`), contexto({ formatosAceitos })));
    expect(conferir(".Pdf")).toEqual({});
    expect(conferir(".IFC")).toEqual({});
    expect(conferir(".DWG")).toEqual({ FORMATO: "O projeto não aceita arquivos .dwg. Use PDF ou IFC." });
    expect(conferir(".zip")).toEqual({ FORMATO: "O projeto não aceita arquivos .zip. Use PDF ou IFC." });
    expect(conferir("")).toEqual({ FORMATO: "O arquivo está sem extensão. Use PDF ou IFC." });
  });
});

describe("correção na tela", () => {
  it("troca só o campo corrigido, e o nome final é montado com ele", () => {
    const correcoes = { DISCIPLINA: "arq ", REVISAO: "R00" };
    const conferida = conferirLinha(linha("ria-arqt-ex-pl-f001-r1.DWG", { correcoes }), contexto());
    expect(conferida).toMatchObject({ nomeFinal: "RIA-ARQ-EX-PL-F001-R00.dwg", problemas: [] });
  });

  it("um separador digitado não empurra o valor para outro campo", () => {
    const conferida = conferirLinha(
      linha("RIA-ARQ-EX-PL-F1-R00.pdf", { correcoes: { FOLHA: "F001-R00" } }),
      contexto({ definicao: COM_DESCRICAO }),
    );
    expect(camposComProblema(conferida)).toEqual(["FOLHA"]);
    expect(conferida.nomeFinal).toBeNull();
  });

  it("sem a quantidade certa de campos, todos ficam em branco para preencher, com o motivo", () => {
    const conferida = conferirLinha(linha("planta.pdf"), contexto());
    expect(conferida.campos.map(({ valor }) => valor)).toEqual(["", "", "", "", "", ""]);
    expect(camposComProblema(conferida)).toEqual(["OBRA", "DISCIPLINA", "FASE", "TIPO", "FOLHA", "REVISAO"]);
    expect(conferida.avisos).toEqual(["O nome tem 1 campo, e o padrão pede 6. Preencha os que estão em branco."]);
    const comMais = conferirLinha(linha("a-b.pdf"), contexto({ definicao: COM_DESCRICAO }));
    expect(comMais.avisos).toEqual(["O nome tem 2 campos, e o padrão pede ao menos 6. Preencha os que estão em branco."]);
  });

  it("preenchidos todos, a linha fica pronta", () => {
    const correcoes = { OBRA: "RIA", DISCIPLINA: "ARQ", FASE: "EX", TIPO: "PL", FOLHA: "F001", REVISAO: "R00" };
    expect(conferirLinha(linha("planta.pdf", { correcoes }), contexto())).toMatchObject({
      nomeFinal: NOME,
      problemas: [],
      avisos: [],
    });
  });
});

describe("lote (C07)", () => {
  const conferir = (linhas: LinhaInformada[], mudancas?: Partial<ContextoDaConferencia>) =>
    conferirLote(linhas, contexto(mudancas));

  it("vazio ou com mais de 200 arquivos é INVALIDO", () => {
    expect(LIMITE_DO_LOTE).toBe(200);
    const linhas = (quantidade: number) =>
      Array.from({ length: quantidade }, (_, indice) => linha(`RIA-ARQ-EX-PL-F${String(indice).padStart(3, "0")}-R00.pdf`));
    for (const quantidade of [0, 201]) {
      for (const funcao of [conferirLote, pranchasDoLote]) {
        expect(() => funcao(linhas(quantidade), contexto())).toThrow(
          expect.objectContaining({ codigo: "INVALIDO", campo: "arquivos" }),
        );
      }
    }
    const conferidas = conferir(linhas(200));
    expect(conferidas).toHaveLength(200);
    expect(conferidas.every(({ problemas: lista }) => lista.length === 0)).toBe(true);
  });

  it("mesmo código, RXX e formato marca todas as linhas, depois da correção e sem diferenciar maiúsculas", () => {
    const conferidas = conferir([
      linha(NOME),
      linha("RIA-ARQ-EX-PL-F002-R00.pdf"),
      linha("ria-arq-ex-pl-f001-r00.PDF"),
      linha("planta.pdf", {
        correcoes: { OBRA: "RIA", DISCIPLINA: "ARQ", FASE: "EX", TIPO: "PL", FOLHA: "F001", REVISAO: "R00" },
      }),
    ]);
    expect(conferidas.map(problemas)).toEqual([
      { NOME: "Mesmo código, revisão e formato das linhas 3 e 4. Envie só um deles." },
      {},
      { NOME: "Mesmo código, revisão e formato das linhas 1 e 4. Envie só um deles." },
      { NOME: "Mesmo código, revisão e formato das linhas 1 e 3. Envie só um deles." },
    ]);
  });

  it("descrição diferente não disfarça a repetição, e os outros problemas da linha continuam", () => {
    const conferidas = conferir(
      [linha("RIA-ARQ-EX-PL-F001-R00-Um.pdf"), linha("RIA-ARQ-EX-PL-F001-R00-Dois.pdf", { tamanho: 0 })],
      { definicao: COM_DESCRICAO },
    );
    expect(conferidas.map(camposComProblema)).toEqual([["NOME"], ["TAMANHO", "NOME"]]);
    expect(problemas(conferidas[0]).NOME).toBe("Mesmo código, revisão e formato da linha 2. Envie só um deles.");
  });

  it("PDF e DWG da mesma folha são válidos, e a mesma folha em outra fase também", () => {
    const conferidas = conferir([
      linha(NOME),
      linha("RIA-ARQ-EX-PL-F001-R00.dwg"),
      linha("RIA-ARQ-AP-PL-F001-R00.pdf"),
    ]);
    expect(conferidas.flatMap(({ problemas: lista, avisos }) => [...lista, ...avisos])).toEqual([]);
  });

  it("o mesmo documento em duas revisões marca todas as linhas dele, e só elas (F02B, C04)", () => {
    const conferidas = conferir(
      [
        linha(NOME),
        linha("RIA-ARQ-EX-PL-F002-R00.pdf"),
        linha("RIA-ARQ-EX-PL-F001-R01.dwg"),
        linha("RIA-ARQ-EX-PL-F001-R00.ifc"),
        // A mesma prancha em outra fase é outro documento.
        linha("RIA-ARQ-AP-PL-F001-R00.pdf"),
      ],
      { documentos: [existente(NOME, [[0, "WIP"]])] },
    );
    const mensagem = "As linhas 1, 3 e 4 são do mesmo documento, em revisões diferentes. Use a mesma em todas.";
    expect(conferidas.map(problemas)).toEqual([{ REVISAO: mensagem }, {}, { REVISAO: mensagem }, { REVISAO: mensagem }, {}]);
  });

  it("a linha cujo RXX já é recusado por outro motivo mantém o dela (F02B, C04)", () => {
    const conferidas = conferir([linha(NOME), linha("RIA-ARQ-EX-PL-F001-R05.dwg")]);
    expect(conferidas.map(problemas)).toEqual([
      { REVISAO: "As linhas 1 e 2 são do mesmo documento, em revisões diferentes. Use a mesma em todas." },
      { REVISAO: "Revisão “R05” fora da sequência. Use R00." },
    ]);
  });

  it("nomes que ninguém conseguiu ler não são repetidos entre si", () => {
    expect(conferir([linha("a.pdf"), linha("a.pdf")]).flatMap(camposComProblema)).not.toContain("NOME");
  });

  it("títulos diferentes no mesmo documento só avisam, em todas as linhas dele", () => {
    const conferidas = conferir(
      [
        linha(NOME, { titulo: "Térreo" }),
        linha("RIA-ARQ-EX-PL-F002-R00.pdf"),
        linha("RIA-ARQ-EX-PL-F001-R00.dwg", { titulo: "Pavimento térreo" }),
      ],
    );
    const aviso = "As linhas 1 e 3 são do mesmo documento, com títulos diferentes. Vale o do último arquivo enviado.";
    expect(conferidas.map(({ avisos }) => avisos)).toEqual([[aviso], [], [aviso]]);
    expect(conferidas.flatMap(({ problemas: lista }) => lista)).toEqual([]);
  });

  it("as linhas sem título ficam com o das outras do mesmo documento, sem aviso", () => {
    const conferidas = conferir([
      linha("RIA-ARQ-EX-PL-F001-R00.dwg"),
      linha("RIA-ARQ-EX-PL-F002-R00.pdf"),
      linha(NOME, { titulo: "Térreo" }),
    ]);
    expect(conferidas.map(({ titulo }) => titulo)).toEqual(["Térreo", "Planta F002", "Térreo"]);
    expect(conferidas.flatMap(({ avisos }) => avisos)).toEqual([]);
  });
});

describe("disciplina de outra equipe não revela nada (C08)", () => {
  const NOMES = ["RIA-EST-EX-PL-F001-R00.pdf", "RIA-EST-EX-PL-F001-R01.pdf", "RIA-EST-EX-PL-F001-R07.pdf", "RIA-EST-EX-PL-F001-X.pdf"];

  it("a resposta é a mesma com e sem o documento, qualquer que seja o RXX", () => {
    for (const nome of NOMES) {
      const semDocumento = conferirLote([linha(nome)], contexto());
      for (const estado of ["WIP", "COMPARTILHADO", "PUBLICADO"] as const) {
        const documentos = [existente(NOMES[0], [[0, "ARQUIVADO"], [1, estado]])];
        expect(conferirLote([linha(nome)], contexto({ documentos })), nome).toEqual(semDocumento);
      }
      expect(semDocumento[0].revisaoEsperada).toBeNull();
      expect(semDocumento[0].opcoesDeRevisao).toBeNull();
    }
    expect(NOMES.slice(0, 3).map((nome) => camposComProblema(conferirLinha(linha(nome), contexto())))).toEqual([
      ["DISCIPLINA"],
      ["DISCIPLINA"],
      ["DISCIPLINA"],
    ]);
  });

  it("vale também para disciplina sem equipe", () => {
    const nome = "RIA-HID-EX-PL-F001-R05.pdf";
    const documentos = [existente(nome, [[5, "WIP"]])];
    expect(conferirLinha(linha(nome), contexto({ documentos }))).toEqual(conferirLinha(linha(nome), contexto()));
  });

  it("o que é buscado no banco traz só as pranchas das disciplinas da pessoa, sem repetir", () => {
    const pranchas = pranchasDoLote(
      [
        linha(NOME),
        linha("RIA-ARQ-EX-PL-F001-R03.dwg"),
        linha("RIA-EST-EX-PL-F001-R00.pdf"),
        linha("planta.pdf"),
        linha("RIA-EST-AP-PL-F001-R00.pdf", { correcoes: { DISCIPLINA: "ARQ" } }),
      ],
      contexto(),
    );
    const { chavePrancha } = existente(NOME, []);
    expect(pranchas).toEqual([
      { fase: "EXECUTIVO" satisfies Fase, chavePrancha },
      { fase: "ANTEPROJETO" satisfies Fase, chavePrancha },
    ]);
  });
});

describe("situação do envio", () => {
  const validoAte = new Date("2027-01-10T12:00:00Z");
  const antes = new Date(validoAte.getTime() - 1);

  it("vence sozinho, e só enquanto aguarda", () => {
    expect(situacaoDoEnvio({ situacao: "AGUARDANDO", validoAte }, antes)).toBe("AGUARDANDO");
    expect(situacaoDoEnvio({ situacao: "AGUARDANDO", validoAte }, validoAte)).toBe("EXPIRADO");
    expect(situacaoDoEnvio({ situacao: "AGUARDANDO", validoAte: new Date(Number.NaN) }, antes)).toBe("EXPIRADO");
    for (const situacao of ["CONFIRMADO", "RECUSADO"] as const) {
      expect(situacaoDoEnvio({ situacao, validoAte }, validoAte)).toBe(situacao);
    }
  });
});

const AGORA = new Date("2027-01-10T12:00:00Z");
const subpasta = (id: string, mudancas: Partial<Pasta> = {}): Pasta => ({
  id,
  projetoId: "p1",
  disciplinaId: "id-ARQ",
  fase: "EXECUTIVO",
  maeId: null,
  nome: id,
  criadaEm: AGORA,
  excluidaEm: null,
  ...mudancas,
});

function criar(
  mudancas: Partial<LinhaAEnviar> = {},
  { definicao = PADRAO_INICIAL, pastaId = null as string | null, pastas = [] as Pasta[] } = {},
): Envio {
  const arquivo = { ...linha(NOME), sha256: "a".repeat(64), md5: "b".repeat(32), ...mudancas };
  const dados = { projetoId: "p1", autorId: "ana", versaoDoPadrao: 3, pastaId, pastas };
  return novoEnvio(arquivo, conferirLinha(arquivo, contexto({ definicao })), dados, AGORA);
}

describe("novo envio", () => {
  it("guarda o que foi conferido e vale por 15 minutos", () => {
    expect(criar()).toEqual({
      id: expect.any(String),
      projetoId: "p1",
      autorId: "ana",
      disciplinaId: "id-ARQ",
      fase: "EXECUTIVO",
      chavePrancha: existente(NOME, []).chavePrancha,
      codigo: "RIA-ARQ-EX-PL-F001",
      numero: 0,
      descricao: null,
      titulo: "Planta F001",
      versaoDoPadrao: 3,
      formato: "PDF",
      tamanho: 1000,
      sha256: "a".repeat(64),
      md5: "b".repeat(32),
      nomeOriginal: NOME,
      oQueMudou: null,
      pastaId: null,
      situacao: "AGUARDANDO",
      motivoDaRecusa: null,
      arquivoId: null,
      validoAte: new Date("2027-01-10T12:15:00Z"),
      criadoEm: AGORA,
    });
  });

  it("a descrição é a do nome; sem ela, a digitada", () => {
    expect(criar({ titulo: "  Planta do   térreo " })).toMatchObject({
      descricao: "Planta do térreo",
      titulo: "Planta do térreo",
    });
    const nome = "RIA-ARQ-EX-PL-F001-R00-Do nome.pdf";
    expect(criar({ nome, titulo: "Digitada" }, { definicao: COM_DESCRICAO })).toMatchObject({ descricao: "Do nome" });
  });

  it("o que mudou é guardado limpo como o título; em branco, nulo (F02B, C29)", () => {
    const guardado = (oQueMudou?: string) => criar({ oQueMudou }).oQueMudou;
    // O acento decomposto, como o macOS o envia.
    expect(guardado("  Cota da   esca\u0301da ")).toBe("Cota da escáda");
    for (const branco of [undefined, "", "  ", "\u200b"]) expect(guardado(branco)).toBeNull();
  });

  it.each([
    [{ nome: "RIA-ARQ-LG-PL-F001-R00.pdf" }, "FASE"],
    [{ nome: "RIA-ARQ-EX-PL-F001-R01.pdf" }, "REVISAO"],
    [{ tamanho: 0 }, "TAMANHO"],
    [{ tamanho: 10.5 }, "TAMANHO"],
    [{ titulo: "Planta\u0000" }, "TITULO"],
    [{ oQueMudou: "x".repeat(201) }, "O_QUE_MUDOU"],
    [{ sha256: "a" }, "NOME"],
    [{ sha256: "A".repeat(64) }, "NOME"],
    [{ md5: `${"b".repeat(32)}\n` }, "NOME"],
  ])("é recusado com problema: %j", (mudancas, campo) => {
    expect(() => criar(mudancas)).toThrow(expect.objectContaining({ dados: expect.objectContaining({ codigo: "INVALIDO", campo }) }));
  });

  it("troca no nome original o que o PostgreSQL recusa, e preserva o resto", () => {
    const correcoes = { OBRA: "RIA", DISCIPLINA: "ARQ", FASE: "EX", TIPO: "PL", FOLHA: "F001", REVISAO: "R00" };
    const { nomeOriginal } = criar({ nome: "a\u0000b\uD83D😀 \u202Eção\uDE00.pdf", correcoes });
    expect(nomeOriginal).toBe("a\uFFFDb\uFFFD😀 \u202Eção\uFFFD.pdf");
  });

  it("só guarda a subpasta do mesmo par que ainda existe", () => {
    const pastas = [
      subpasta("certa"),
      subpasta("de-est", { disciplinaId: "id-EST" }),
      subpasta("de-ap", { fase: "ANTEPROJETO" }),
      subpasta("excluida", { excluidaEm: AGORA }),
    ];
    const guardada = (pastaId: string) => criar({}, { pastaId, pastas }).pastaId;
    expect(["certa", "de-est", "de-ap", "excluida", "inexistente"].map(guardada)).toEqual(["certa", null, null, null, null]);
  });

  it("as chaves não trazem o nome, e o de download é o código com o RXX", () => {
    const envio = { ...criar({ nome: "RIA-ARQ-EX-PL-F001-R00.DWG" }), id: "e1" };
    expect([chaveDoPendente(envio), chaveDefinitiva(envio)]).toEqual(["pendentes/e1", "projetos/p1/e1"]);
    expect(nomeParaDownload(envio)).toBe("RIA-ARQ-EX-PL-F001-R00.dwg");
  });
});

describe("espaço", () => {
  const limites = { tamanhoMaximo: 100, espacoTotal: 100 };
  it("aceita até encher, e recusa o que passar", () => {
    expect(() => conferirEspaco(60, 40, limites)).not.toThrow();
    expect(() => conferirEspaco(60, 41, limites)).toThrow(/espaço/);
  });
});

describe("conferência ao confirmar", () => {
  const recusa = (envio: Envio, mudancas: Partial<ContextoDaConferencia> = {}): string | null => {
    try {
      conferirEnvio(envio, contexto(mudancas));
      return null;
    } catch (erro) {
      return (erro as Error).message;
    }
  };
  const EXTRA: CampoDoPadrao = { tipo: "EXTRA", id: "bloco", nome: "Bloco", codigos: ["A", "B"] };
  const com = (mudancas: Partial<DefinicaoDoPadrao>) => ({ definicao: { ...PADRAO_INICIAL, ...mudancas } });

  it("nada mudou: aceita, com ou sem descrição", () => {
    expect(recusa(criar())).toBeNull();
    expect(recusa(criar({ titulo: "Térreo" }))).toBeNull();
    const nome = "RIA-ARQ-EX-PL-F001-R00-Do nome - v2.pdf";
    expect(recusa(criar({ nome }, { definicao: COM_DESCRICAO }), { definicao: COM_DESCRICAO })).toBeNull();
  });

  it("uma mudança do padrão que não altera o código deste arquivo é aceita", () => {
    const { campos, tipos, fases } = PADRAO_INICIAL;
    expect(recusa(criar(), com({ campos: [...campos, DESCRICAO] }))).toBeNull();
    expect(recusa(criar(), com({ tipos: [...tipos, { codigo: "XX", nome: "Novo" }] }))).toBeNull();
    expect(recusa(criar(), com({ fases: { ...fases, LEGAL: "LE" } }))).toBeNull();
    const renomeado = { ...EXTRA, nome: "Torre", codigos: ["A"] };
    const nome = "RIA-ARQ-EX-PL-F001-R00-A.pdf";
    const envio = criar({ nome }, { definicao: com({ campos: [...campos, EXTRA] }).definicao });
    expect(recusa(envio, com({ campos: [...campos, renomeado] }))).toBeNull();
  });

  it.each([
    ["o separador", { separador: "_" }],
    ["a ordem", { campos: PADRAO_INICIAL.campos.toReversed() }],
    ["o código da fase", { fases: { ...PADRAO_INICIAL.fases, EXECUTIVO: "XE" } }],
    ["um campo de código único", { campos: [{ tipo: "EMPRESA", codigo: "ACME" }, ...PADRAO_INICIAL.campos] }],
    ["o Tipo, que saiu", { campos: SEM_TIPO.campos }],
  ] satisfies [string, Partial<DefinicaoDoPadrao>][])("recusa se mudou %s", (_, mudancas) => {
    expect(recusa(criar(), com(mudancas))).toContain("padrão de nomes do projeto mudou");
  });

  it("recusa com o problema do campo, quando há um", () => {
    expect(recusa(criar(), com({ folha: { prefixo: "F", digitos: 4 } }))).toContain("Folha “F001” está fora do formato");
    expect(recusa(criar(), com({ tipos: [{ codigo: "CT", nome: "Corte" }] }))).toContain("Tipo “PL” não existe");
    expect(recusa(criar(), com({ campos: [...PADRAO_INICIAL.campos, EXTRA] }))).toContain("Bloco em branco");
    expect(recusa(criar(), { disciplinasQueEnvia: new Set() })).toContain("outra equipe");
    expect(recusa(criar(), { fasesPorDisciplina: { "id-ARQ": ["LEGAL"] } })).toContain("não está prevista");
    expect(recusa(criar(), { formatosAceitos: ["DWG"] })).toContain("não aceita arquivos .pdf");
    const documentos = [existente(NOME, [[0, "PUBLICADO"]])];
    expect(recusa(criar(), { documentos })).toContain("fora da sequência. Use R01");
  });

  it("vale o RXX escolhido, conferido de novo com as revisões de agora (F02B)", () => {
    const depois = (...revisoes: Parameters<typeof existente>[1]) => recusa(criar(), { documentos: [existente(NOME, revisoes)] });
    expect(depois([0, "WIP"])).toBeNull();
    expect(depois([0, "ARQUIVADO"], [1, "WIP"])).toContain("fora da sequência. Use R01 ou R02");
  });

  it("recusa se a aprovação foi pedida durante o envio (F03, C06)", () => {
    const emWip = existente(NOME, [[0, "WIP"]]);
    expect(recusa(criar(), { documentos: [emWip] })).toBeNull();
    expect(recusa(criar(), { documentos: [comPedidos(emWip, 0, "PENDENTE")] })).toBe(
      "A R00 espera a decisão da coordenação. Cancele o pedido para enviar outro arquivo.",
    );
  });

  it("recusa se o código da disciplina passou a ser de outra", () => {
    const arq = disciplina("ARQ", "Outra", "minha");
    const outra = { ...arq, id: "id-nova" };
    const mudancas = {
      disciplinas: [{ ...arq, codigo: "ARX" }, outra],
      disciplinasQueEnvia: new Set(["id-ARQ", "id-nova"]),
      fasesPorDisciplina: { "id-nova": ["EXECUTIVO"] as Fase[] },
    };
    expect(recusa(criar(), mudancas)).not.toBeNull();
  });
});

describe("uso do espaço (C43)", () => {
  it.each([
    [0, 0, false],
    [799, 79, false],
    [800, 80, true],
    [1000, 100, true],
    [1200, 120, true],
  ])("%d de 1000: %d%, com aviso: %s", (emUso, percentual, emAlerta) => {
    expect(usoDoEspaco(emUso, { espacoTotal: 1000 })).toEqual({
      emUso,
      total: 1000,
      livre: Math.max(0, 1000 - emUso),
      percentual,
      emAlerta,
    });
  });

  it("o percentual não é arredondado para cima: 79,9% ainda não avisa", () => {
    expect(usoDoEspaco(7999, { espacoTotal: 10_000 })).toMatchObject({ percentual: 79, emAlerta: false });
  });
});
