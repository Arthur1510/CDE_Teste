import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { LinhaInformada } from "@/core/domain/envio";
import { ErroDeDominio } from "@/core/domain/erros";
import { excluirPasta, novaPasta } from "@/core/domain/pasta";
import { PADRAO_INICIAL, type DefinicaoInformada } from "@/core/domain/padrao-nomenclatura";
import type { IStorageGateway } from "@/core/ports/storage-gateway";
import type { IUnitOfWork, Repositorios } from "@/core/ports/unit-of-work";
import { alterarMembro, removerMembro } from "@/core/use-cases/alterar-membro";
import { conferirLote } from "@/core/use-cases/conferir-lote";
import { confirmarEnvio } from "@/core/use-cases/confirmar-envio";
import { consultarConfiguracoes } from "@/core/use-cases/consultar-configuracoes";
import { definirEstruturaPastas } from "@/core/use-cases/definir-estrutura-pastas";
import { definirPadrao } from "@/core/use-cases/definir-padrao";
import { alterarDisciplina, excluirDisciplina } from "@/core/use-cases/gerenciar-disciplinas";
import { iniciarEnvio } from "@/core/use-cases/iniciar-envio";
import { AGORA, codigoDoErro, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { arquivoCom, LIMITES, transferir, usarArmazenamento } from "../apoio/envio";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { consultar, fotografar, unitOfWork, cenario } = usarBancoDeTeste();
const { aberto, contextoDe, transferido, confirmar, enviar } = usarArmazenamento();

const NOME = "RIA-ARQ-EX-PL-F001-R00.pdf";
const minutosDepois = (minutos: number) => new Date(AGORA.getTime() + minutos * 60_000);

let ria: MontagemDeProjeto;
let ana: Pessoa & { membroId: string };
let equipes: Record<"arquitetura" | "estrutura", string>;

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  equipes = {
    arquitetura: (await cenario.equipe(ria, "Arquitetura", ["ARQ", "PAI"])).id,
    estrutura: (await cenario.equipe(ria, "Estrutura", ["EST"])).id,
  };
  ana = await cenario.membro(ria, "ana", "PROJETISTA", equipes.arquitetura);
});

const recusa = async (acao: Promise<unknown>) => {
  const erro = await acao.then(
    () => null,
    (motivo: unknown) => motivo,
  );
  if (!(erro instanceof ErroDeDominio)) throw erro ?? new Error("A ação deveria ter sido recusada.");
  return erro.dados;
};
const conferir = (pessoa: Pessoa, arquivos: LinhaInformada[], projetoId = ria.id) =>
  conferirLote(contextoDe(pessoa), { projetoId, arquivos });
const iniciar = (pessoa: Pessoa, arquivo = arquivoCom(NOME), outros: { pastaId?: string; projetoId?: string } = {}) =>
  iniciarEnvio(contextoDe(pessoa), { projetoId: ria.id, arquivo, ...outros });

const envioGravado = async (envioId: string) =>
  (await consultar(`SELECT situacao, motivo_da_recusa AS motivo FROM cde.envio WHERE id = $1`, [envioId]))[0];
const arquivosGravados = () =>
  consultar(`
    SELECT r.numero, r.estado, r.versao_atual AS atual, a.versao_interna AS versao, a.formato, a.chave_storage AS chave
    FROM cde.arquivo a JOIN cde.revisao r ON r.id = a.revisao_id ORDER BY r.numero, a.versao_interna, a.formato`);
const eventosDeEnvio = () => consultar(`SELECT * FROM cde.evento WHERE tipo = 'ARQUIVO_ENVIADO'`);
const mudarEstado = (de: string, para: string) =>
  consultar(
    `UPDATE cde.revisao SET estado = $2, compartilhada_em = criada_em,
       publicada_em = CASE WHEN $2 = 'PUBLICADO' THEN criada_em END
     WHERE estado = $1`,
    [de, para],
  );

async function mudarPadrao(mudancas: Partial<DefinicaoInformada>) {
  const { padrao } = await consultarConfiguracoes(ria.coordenador.em(), ria.id);
  const definicao = { ...padrao.definicao, ...mudancas };
  return definirPadrao(ria.coordenador.em(), { projetoId: ria.id, versaoBase: padrao.versao, definicao });
}

async function criarSubpasta(disciplina = "ARQ", nome = "Bloco A") {
  const dados = { projetoId: ria.id, disciplinaId: ria.disciplinas[disciplina], fase: "EXECUTIVO", maeId: null, nome } as const;
  const pasta = novaPasta(dados, [], AGORA);
  await unitOfWork.run(({ documentos }) => documentos.salvarPasta(pasta));
  return pasta;
}

const cair = () => {
  throw new Error("caiu");
};

/** O evento é a última gravação da transação: falhar nele deixa todas as outras já feitas. */
const caindoNoEvento: IUnitOfWork = {
  run: (fn) =>
    unitOfWork.run((repositorios) =>
      fn({ ...repositorios, eventos: { ...repositorios.eventos, registrar: async () => cair() } } satisfies Repositorios),
    ),
};

describe("conferir o lote (C28)", () => {
  it("lê os nomes, mostra os problemas e os RXX aceitos, e não grava nada", async () => {
    await enviar(ana, { projetoId: ria.id, nome: NOME });
    const antes = await fotografar();
    const linhas = await conferir(ana, [
      { nome: NOME, tamanho: 10 },
      { nome: "RIA-ARQ-EX-PL-F002-R01.dwg", tamanho: 10 },
      { nome: "RIA-EST-EX-PL-F001-R00.pdf", tamanho: 10 },
      { nome: "planta.exe", tamanho: 0 },
    ]);
    expect(linhas.map(({ problemas }) => problemas.map(({ campo }) => campo))).toEqual([
      [],
      ["REVISAO"],
      ["DISCIPLINA"],
      ["OBRA", "DISCIPLINA", "FASE", "TIPO", "FOLHA", "REVISAO", "FORMATO", "TAMANHO"],
    ]);
    expect(linhas.map(({ revisaoEsperada }) => revisaoEsperada)).toEqual(["R00", "R00", null, null]);
    expect(linhas.map(({ opcoesDeRevisao }) => opcoesDeRevisao)).toEqual([
      [
        { rxx: "R00", efeito: { tipo: "NOVA_VERSAO", versao: 2 } },
        { rxx: "R01", efeito: { tipo: "NOVA_REVISAO", arquivada: "R00" } },
      ],
      [{ rxx: "R00", efeito: { tipo: "PRIMEIRO_ENVIO" } }],
      null,
      null,
    ]);
    expect(await fotografar()).toEqual(antes);
  });

  it("aceita os campos corrigidos, conferidos de novo no servidor", async () => {
    const correcoes = { OBRA: "RIA", DISCIPLINA: "ARQ", FASE: "EX", TIPO: "PL", FOLHA: "F002", REVISAO: "R00" };
    const [certa, errada, comSeparador] = await conferir(ana, [
      { nome: "planta.pdf", tamanho: 10, correcoes },
      { nome: "planta.pdf", tamanho: 10, correcoes: { ...correcoes, DISCIPLINA: "EST" } },
      { nome: "planta.pdf", tamanho: 10, correcoes: { ...correcoes, TIPO: "PL-F002", FOLHA: "" } },
    ]);
    expect([certa.nomeFinal, certa.problemas]).toEqual(["RIA-ARQ-EX-PL-F002-R00.pdf", []]);
    expect(errada.problemas).toMatchObject([{ campo: "DISCIPLINA" }]);
    expect(comSeparador.problemas.map(({ campo }) => campo)).toEqual(["TIPO", "FOLHA"]);
  });

  it("disciplina inexistente: a mensagem lista só as que o seletor da tela oferece à pessoa", async () => {
    const linhas = await conferir(ana, [
      { nome: "RIA-ARQT-EX-PL-F001-R00.pdf", tamanho: 10 },
      { nome: "RIA-ARQT-XX-PL-F001-R00.pdf", tamanho: 0 },
      { nome: "RIA-EST-EX-PL-F001-R00.pdf", tamanho: 10 },
    ]);
    const mensagem = "Disciplina “ARQT” não existe neste projeto. Escolha um código da lista: ARQ ou PAI.";
    expect(linhas[0].problemas).toEqual([{ campo: "DISCIPLINA", mensagem }]);
    expect(linhas[1].problemas.map(({ campo }) => campo)).toEqual(["DISCIPLINA", "FASE", "TAMANHO"]);
    expect(linhas[1].problemas[0]).toEqual({ campo: "DISCIPLINA", mensagem });
    expect(linhas[2].problemas).toEqual([
      { campo: "DISCIPLINA", mensagem: "Estrutura é de outra equipe. Você só envia arquivos das disciplinas da sua." },
    ]);
    // Sem passar pela conferência da tela.
    expect(await recusa(iniciar(ana, arquivoCom("RIA-ARQT-EX-PL-F001-R00.pdf")))).toMatchObject({ mensagem });
  });

  it("lote vazio ou grande demais é INVALIDO", async () => {
    expect(await codigoDoErro(conferir(ana, []))).toBe("INVALIDO");
    expect(await codigoDoErro(conferir(ana, Array(201).fill({ nome: NOME, tamanho: 1 })))).toBe("INVALIDO");
  });
});

describe("quem envia (C56)", () => {
  it("só o projetista da equipe da disciplina; os demais papéis recebem NEGADO, e quem é de fora, NAO_ENCONTRADO", async () => {
    const eva = await cenario.membro(ria, "eva", "PROJETISTA", equipes.estrutura);
    const negados = [
      ria.coordenador,
      await cenario.membro(ria, "obra", "OBRA"),
      await cenario.membro(ria, "leitor", "LEITOR"),
    ];
    const deFora = [await cenario.administrador(), await cenario.conta("estranho")];
    const antes = await fotografar();
    for (const pessoa of negados) {
      expect(await codigoDoErro(conferir(pessoa, [{ nome: NOME, tamanho: 1 }]))).toBe("NEGADO");
      expect(await codigoDoErro(iniciar(pessoa))).toBe("NEGADO");
    }
    expect(await codigoDoErro(iniciar(eva))).toBe("NEGADO");
    for (const pessoa of deFora) {
      expect(await codigoDoErro(conferir(pessoa, [{ nome: NOME, tamanho: 1 }]))).toBe("NAO_ENCONTRADO");
      expect(await codigoDoErro(iniciar(pessoa))).toBe("NAO_ENCONTRADO");
    }
    for (const projetoId of [randomUUID(), "projeto"]) {
      expect(await codigoDoErro(conferir(ana, [{ nome: NOME, tamanho: 1 }], projetoId))).toBe("NAO_ENCONTRADO");
      expect(await codigoDoErro(iniciar(ana, undefined, { projetoId }))).toBe("NAO_ENCONTRADO");
    }
    expect(await fotografar()).toEqual(antes);
  });

  it("confirmar o envio de outra pessoa é NAO_ENCONTRADO, igual a um que não existe", async () => {
    const bia = await cenario.membro(ria, "bia", "PROJETISTA", equipes.arquitetura);
    const iniciado = await transferido(ana, { projetoId: ria.id, nome: NOME });
    const recusas = [];
    for (const pessoa of [bia, ria.coordenador, await cenario.administrador()]) {
      recusas.push(await recusa(confirmar(pessoa, iniciado)));
    }
    for (const envioId of [randomUUID(), "envio", ""]) recusas.push(await recusa(confirmar(ana, { envioId })));
    expect(new Set(recusas.map((dados) => JSON.stringify(dados)))).toEqual(
      new Set([JSON.stringify({ codigo: "NAO_ENCONTRADO", mensagem: "Não encontrado." })]),
    );
    expect(await envioGravado(iniciado.envioId)).toEqual({ situacao: "AGUARDANDO", motivo: null });
    await expect(confirmar(ana, iniciado)).resolves.toMatchObject({ codigo: "RIA-ARQ-EX-PL-F001" });
  });
});

describe("iniciar o envio", () => {
  it("revalida tudo, sem confiar na conferência anterior (C30)", async () => {
    const [conferida] = await conferir(ana, [{ nome: NOME, tamanho: 10 }]);
    expect(conferida.problemas).toEqual([]);
    const casos: [ReturnType<typeof arquivoCom>, string | undefined][] = [
      [arquivoCom("RIA-ARQ-EX-PL-F001-R01.pdf"), "REVISAO"],
      [arquivoCom("RIA-ARQ-LG-PL-F001-R00.pdf"), "FASE"],
      [arquivoCom("RIA-ARQ-EX-XX-F001-R00.pdf"), "TIPO"],
      [arquivoCom("RIA-ARQ-EX-PL-F001-R00.exe"), "FORMATO"],
      [arquivoCom(NOME, ""), "TAMANHO"],
      [arquivoCom(NOME, "x", { tamanho: LIMITES.tamanhoMaximo + 1 }), "TAMANHO"],
      [arquivoCom(NOME, "x", { tamanho: 1.5 }), "TAMANHO"],
      [arquivoCom(NOME, "x", { tamanho: Number.NaN }), "TAMANHO"],
      [arquivoCom(`${"a".repeat(260)}.pdf`), "OBRA"],
      [arquivoCom(NOME, "x", { md5: "xyz" }), "NOME"],
      [arquivoCom(NOME, "x", { sha256: "'; DROP" }), "NOME"],
      [arquivoCom(NOME, "x", { titulo: "Térreo\u0000" }), "TITULO"],
      [arquivoCom(NOME, "x", { correcoes: { FOLHA: "F\u0000" } }), "FOLHA"],
    ];
    const antes = await fotografar();
    for (const [arquivo, campo] of casos) {
      expect(await recusa(iniciar(ana, arquivo)), arquivo.nome).toMatchObject({ codigo: "INVALIDO", campo });
    }
    expect(await fotografar()).toEqual(antes);
  });

  it("a mudança feita depois da conferência já vale", async () => {
    await conferir(ana, [{ nome: NOME, tamanho: 10 }]);
    await mudarPadrao({ separador: "_" });
    expect(await codigoDoErro(iniciar(ana))).toBe("INVALIDO");
  });

  it("autoriza só a chave do pendente, que não traz o nome, e vale por 15 minutos", async () => {
    const { envioId, url, cabecalhos } = await iniciar(ana);
    expect(new URL(url).pathname).toBe(`/pendentes/${envioId}`);
    expect(Object.keys(cabecalhos)).toEqual(["Content-Type", "Content-MD5"]);
    const [{ minutos }] = await consultar(
      "SELECT extract(epoch FROM valido_ate - criado_em)::int / 60 AS minutos FROM cde.envio",
    );
    expect(minutos).toBe(15);
  });

  it("guarda nome original com caracteres que o PostgreSQL recusa, e o envio chega ao fim", async () => {
    const correcoes = { OBRA: "RIA", DISCIPLINA: "ARQ", FASE: "EX", TIPO: "PL", FOLHA: "F001", REVISAO: "R00" };
    await enviar(ana, { projetoId: ria.id, nome: "plan\u0000ta \uD83D ção 😀.pdf", correcoes });
    const [{ nome_original, evento }] = await consultar(`
      SELECT a.nome_original, e.depois->>'nomeOriginal' AS evento FROM cde.arquivo a, cde.evento e
      WHERE e.tipo = 'ARQUIVO_ENVIADO'`);
    expect([nome_original, evento]).toEqual(Array(2).fill("plan\uFFFDta \uFFFD ção 😀.pdf"));
  });

  it("sem armazenamento, como na nuvem até o Estágio 6, falha com um erro claro e não reserva nada", async () => {
    const semArmazenamento = { ...contextoDe(ana), armazenamento: null };
    const antes = await fotografar();
    const dados = { projetoId: ria.id, arquivo: arquivoCom(NOME) };
    expect(await recusa(iniciarEnvio(semArmazenamento, dados))).toMatchObject({
      codigo: "CONFLITO",
      mensagem: expect.stringContaining("não está disponível"),
    });
    expect(await codigoDoErro(confirmarEnvio(semArmazenamento, { envioId: randomUUID() }))).toBe("CONFLITO");
    expect(await fotografar()).toEqual(antes);
  });
});

describe("espaço total (C36)", () => {
  const comEspaco = (espacoTotal: number, agora?: Date) =>
    contextoDe(ana, { agora, limites: { ...LIMITES, espacoTotal } });
  const tentar = (folha: string, tamanho: number, espacoTotal: number, agora?: Date) =>
    iniciarEnvio(comEspaco(espacoTotal, agora), {
      projetoId: ria.id,
      arquivo: arquivoCom(`RIA-ARQ-EX-PL-${folha}-R00.pdf`, "x".repeat(tamanho)),
    });

  it("soma arquivos e reservas válidas de todos os projetos, e recusa o que passar, sem gerar URL", async () => {
    const ipe = await cenario.projeto("IPE");
    const equipe = await cenario.equipe(ipe, "Arquitetura", ["ARQ"]);
    const bia = await cenario.membro(ipe, "bia", "PROJETISTA", equipe.id);
    await enviar(bia, { projetoId: ipe.id, nome: "IPE-ARQ-EX-PL-F001-R00.pdf", conteudo: "x".repeat(40) });
    await tentar("F001", 30, 100);

    const antes = await fotografar();
    const semUrl = { ...aberto().storage, createUploadTicket: () => cair() } as IStorageGateway;
    const cheio = { ...comEspaco(100), armazenamento: semUrl };
    const arquivo = arquivoCom("RIA-ARQ-EX-PL-F002-R00.pdf", "x".repeat(31));
    expect(await recusa(iniciarEnvio(cheio, { projetoId: ria.id, arquivo }))).toMatchObject({
      codigo: "CONFLITO",
      mensagem: expect.stringContaining("espaço"),
    });
    expect(await fotografar()).toEqual(antes);
    await expect(tentar("F002", 30, 100)).resolves.toBeDefined();
  });

  it("reserva vencida ou recusada deixa de contar; a confirmada conta uma vez só", async () => {
    await tentar("F001", 60, 100);
    expect(await codigoDoErro(tentar("F002", 60, 100, minutosDepois(14)))).toBe("CONFLITO");
    await expect(tentar("F002", 60, 100, minutosDepois(15))).resolves.toBeDefined();

    const depois = minutosDepois(60);
    await enviar(ana, { projetoId: ria.id, nome: NOME, conteudo: "x".repeat(50), agora: depois });
    expect(await unitOfWork.run(({ documentos }) => documentos.semEscopo.espacoEmUso(depois))).toBe(50);
    const repetido = await transferido(ana, {
      projetoId: ria.id,
      nome: NOME,
      conteudo: "x".repeat(50),
      agora: depois,
    });
    expect(await unitOfWork.run(({ documentos }) => documentos.semEscopo.espacoEmUso(depois))).toBe(100);
    expect(await codigoDoErro(confirmar(ana, repetido, depois))).toBe("CONFLITO");
    expect(await unitOfWork.run(({ documentos }) => documentos.semEscopo.espacoEmUso(depois))).toBe(50);
  });

  it("um envio demorado ainda é confirmado depois de vencer, se o espaço continua livre", async () => {
    const lento = await transferido(ana, { projetoId: ria.id, nome: NOME, conteudo: "x".repeat(60) });
    const depois = minutosDepois(40);
    await tentar("F002", 60, 100, depois);

    const confirmarCom = (espacoTotal: number) =>
      confirmarEnvio(comEspaco(espacoTotal, depois), { envioId: lento.envioId });
    expect(await recusa(confirmarCom(100))).toMatchObject({ mensagem: expect.stringContaining("espaço") });
    expect(await arquivosGravados()).toEqual([]);
    await expect(confirmarCom(120)).resolves.toMatchObject({ versaoInterna: 1 });
  });

  it("confirmar sem ter enviado o arquivo não renova a reserva, nem perto do fim nem depois", async () => {
    const conteudo = "x".repeat(60);
    const parado = await iniciar(ana, arquivoCom(NOME, conteudo));
    const antes = await fotografar();
    for (const minutos of [11, 14, 16]) {
      const erro = await recusa(confirmar(ana, parado, minutosDepois(minutos)));
      expect(erro.mensagem, `${minutos} min`).toContain("não chegou");
    }
    expect(await fotografar()).toEqual(antes);
    expect(await unitOfWork.run(({ documentos }) => documentos.semEscopo.espacoEmUso(minutosDepois(16)))).toBe(0);

    expect((await transferir(parado, conteudo)).ok).toBe(true);
    await expect(confirmar(ana, parado, minutosDepois(16))).resolves.toMatchObject({ versaoInterna: 1 });
  });
});

describe("confirmar o envio", () => {
  it("cria documento, R00 em WIP, versão 1 e arquivo, com um evento (C29)", async () => {
    const conteudo = "prancha do térreo";
    const iniciado = await transferido(ana, { projetoId: ria.id, nome: "ria-arq-ex-pl-f001-r00.PDF", conteudo });
    const confirmado = await confirmar(ana, iniciado, minutosDepois(2));
    expect(confirmado).toEqual({
      documentoId: expect.any(String),
      arquivoId: expect.any(String),
      codigo: "RIA-ARQ-EX-PL-F001",
      numero: 0,
      versaoInterna: 1,
      formato: "PDF",
    });

    const chave = `projetos/${ria.id}/${iniciado.envioId}`;
    expect(await consultar("SELECT * FROM cde.documento")).toMatchObject([
      { id: confirmado.documentoId, disciplina_id: ria.disciplinas.ARQ, fase: "EXECUTIVO", pasta_id: null },
    ]);
    expect(await consultar("SELECT * FROM cde.revisao")).toMatchObject([
      { numero: 0, estado: "WIP", versao_atual: 1, versao_do_padrao: 1, titulo: "Planta F001", descricao: null },
    ]);
    const { tamanho, sha256 } = arquivoCom(NOME, conteudo);
    expect(await consultar("SELECT * FROM cde.arquivo")).toMatchObject([
      {
        id: confirmado.arquivoId,
        versao_interna: 1,
        formato: "PDF",
        sha256,
        nome_original: "ria-arq-ex-pl-f001-r00.PDF",
        chave_storage: chave,
        autor_id: ana.usuario.id,
      },
    ]);
    expect(await eventosDeEnvio()).toMatchObject([
      {
        projeto_id: ria.id,
        ator_usuario_id: ana.usuario.id,
        alvo_tipo: "DOCUMENTO",
        alvo_id: confirmado.documentoId,
        ocorrido_em: minutosDepois(2),
        depois: { arquivoId: confirmado.arquivoId, numero: 0, versaoInterna: 1, sha256, tamanho },
      },
    ]);
    expect(await envioGravado(iniciado.envioId)).toEqual({ situacao: "CONFIRMADO", motivo: null });

    const { emDisco } = aberto();
    expect(await emDisco.ler(`pendentes/${iniciado.envioId}`)).toBeNull();
    expect(await emDisco.ler(chave)).toMatchObject({ tamanho, nomeParaDownload: NOME, tipoDeConteudo: "application/pdf" });
  });

  it("se a gravação falha, nada fica no banco, nem o evento, e repetir conclui (C29, C32)", async () => {
    const iniciado = await transferido(ana, { projetoId: ria.id, nome: NOME });
    const antes = await fotografar();
    const contexto = { ...contextoDe(ana), unitOfWork: caindoNoEvento };
    await expect(confirmarEnvio(contexto, iniciado)).rejects.toThrow("caiu");
    expect(await fotografar()).toEqual(antes);

    // A cópia já foi feita, e o pendente pode ter saído pela regra que limpa o bucket.
    const { emDisco } = aberto();
    const chave = `projetos/${ria.id}/${iniciado.envioId}`;
    expect(await emDisco.ler(chave)).not.toBeNull();
    await emDisco.apagar(`pendentes/${iniciado.envioId}`);
    await confirmar(ana, iniciado);
    expect(await arquivosGravados()).toMatchObject([{ numero: 0, versao: 1, chave }]);
    expect(await eventosDeEnvio()).toHaveLength(1);
  });

  it("repetir devolve o mesmo resultado, sem outro arquivo nem evento (C32)", async () => {
    const iniciado = await transferido(ana, { projetoId: ria.id, nome: NOME });
    const primeiro = await confirmar(ana, iniciado);
    await enviar(ana, { projetoId: ria.id, nome: NOME });
    const antes = await fotografar();

    expect(await confirmar(ana, iniciado)).toEqual(primeiro);
    expect(await confirmar(ana, iniciado, minutosDepois(60 * 24))).toEqual(primeiro);
    expect(await Promise.all([confirmar(ana, iniciado), confirmar(ana, iniciado)])).toEqual([primeiro, primeiro]);
    expect(await fotografar()).toEqual(antes);
  });

  it("repetir uma recusa devolve a mesma recusa, também se a situação que a causou acabou (C32)", async () => {
    const conteudo = "igual";
    await enviar(ana, { projetoId: ria.id, nome: NOME, conteudo });
    const repetido = await transferido(ana, { projetoId: ria.id, nome: NOME, conteudo });
    const primeira = await recusa(confirmar(ana, repetido));
    await enviar(ana, { projetoId: ria.id, nome: NOME, conteudo: "outro" });
    const antes = await fotografar();
    expect(await recusa(confirmar(ana, repetido))).toEqual(primeira);
    expect(await fotografar()).toEqual(antes);
  });

  it("falha ao limpar os pendentes não esconde o resultado", async () => {
    const iniciado = await transferido(ana, { projetoId: ria.id, nome: NOME });
    const { storage } = aberto();
    const armazenamento: IStorageGateway = {
      createUploadTicket: (pedido) => storage.createUploadTicket(pedido),
      getObjectMetadata: (chave) => storage.getObjectMetadata(chave),
      promoteObject: (pedido) => storage.promoteObject(pedido),
      createDownloadUrl: (chave, validade) => storage.createDownloadUrl(chave, validade),
      discardObject: async () => cair(),
    };
    await expect(confirmarEnvio(contextoDe(ana, { armazenamento }), iniciado)).resolves.toMatchObject({ numero: 0 });
  });

  it("recusa objeto ausente, sem criar revisão; se ele chegar depois, confirma (C31)", async () => {
    const conteudo = "prancha";
    const iniciado = await iniciar(ana, arquivoCom(NOME, conteudo));
    const antes = await fotografar();
    expect(await recusa(confirmar(ana, iniciado))).toMatchObject({
      codigo: "CONFLITO",
      mensagem: expect.stringContaining("não chegou"),
    });
    expect(await fotografar()).toEqual(antes);
    expect((await transferir(iniciado, conteudo)).ok).toBe(true);
    await expect(confirmar(ana, iniciado)).resolves.toBeDefined();
  });

  it.each([
    ["tamanho", { tamanho: 8, etag: arquivoCom(NOME, "prancha").md5 }],
    ["hash", { tamanho: 7, etag: arquivoCom(NOME, "outra").md5 }],
  ])("recusa objeto com %s diferente do declarado, sem criar revisão (C31)", async (_, recebido) => {
    const iniciado = await transferido(ana, { projetoId: ria.id, nome: NOME, conteudo: "prancha" });
    const { storage } = aberto();
    const descartados: string[] = [];
    const armazenamento: IStorageGateway = {
      createUploadTicket: () => cair() as never,
      createDownloadUrl: () => cair() as never,
      promoteObject: () => cair() as never,
      getObjectMetadata: async () => recebido,
      discardObject: async (chave) => void descartados.push(chave),
    };
    const primeira = await recusa(confirmarEnvio(contextoDe(ana, { armazenamento }), iniciado));
    expect(primeira).toMatchObject({ codigo: "CONFLITO", mensagem: expect.stringContaining("diferente") });
    expect(await arquivosGravados()).toEqual([]);
    expect(await consultar("SELECT id FROM cde.documento")).toEqual([]);
    expect(await envioGravado(iniciado.envioId)).toEqual({ situacao: "RECUSADO", motivo: primeira.mensagem });
    expect(descartados).toContain(`pendentes/${iniciado.envioId}`);
    expect(await storage.getObjectMetadata(`pendentes/${iniciado.envioId}`)).not.toBeNull();
  });

  it("depois de confirmado, regravar pela URL de envio não altera o arquivo definitivo (C35)", async () => {
    const conteudo = "confirmado";
    const iniciado = await transferido(ana, { projetoId: ria.id, nome: NOME, conteudo });
    await confirmar(ana, iniciado);
    const chave = `projetos/${ria.id}/${iniciado.envioId}`;
    const { storage } = aberto();
    const baixar = async () => (await fetch(await storage.createDownloadUrl(chave, 60))).text();

    await transferir(iniciado, "trocado!!!");
    await transferir({ ...iniciado, url: iniciado.url.replace(`pendentes/${iniciado.envioId}`, chave) }, conteudo);
    expect((await transferir(iniciado, conteudo)).ok).toBe(true);
    expect(await baixar()).toBe(conteudo);
    await confirmar(ana, iniciado);
    expect(await baixar()).toBe(conteudo);
  });
});

describe("o que muda entre iniciar e confirmar (C33)", () => {
  const gerir = () => ({ projetoId: ria.id });
  const casos: [string, () => Promise<unknown>, RegExp][] = [
    [
      "a equipe da disciplina",
      () => {
        const origem = { codigo: "ARQ", nome: "Arquitetura", equipeId: equipes.arquitetura };
        const dados = { ...gerir(), disciplinaId: ria.disciplinas.ARQ, ...origem, equipeId: equipes.estrutura, origem };
        return alterarDisciplina(ria.coordenador.em(), dados);
      },
      /Só os projetistas da equipe da disciplina/,
    ],
    [
      "a equipe da pessoa",
      () =>
        alterarMembro(ria.coordenador.em(), {
          ...gerir(),
          membroId: ana.membroId,
          papel: "PROJETISTA",
          equipeId: equipes.estrutura,
        }),
      /Só os projetistas da equipe da disciplina/,
    ],
    [
      "o papel da pessoa",
      () => alterarMembro(ria.coordenador.em(), { ...gerir(), membroId: ana.membroId, papel: "LEITOR" }),
      /Só os projetistas da equipe da disciplina/,
    ],
    [
      "o vínculo da pessoa, que foi removida",
      () => removerMembro(ria.coordenador.em(), { ...gerir(), membroId: ana.membroId }),
      /não faz mais parte deste projeto/,
    ],
    [
      "a fase, que foi desmarcada",
      async () => {
        const { estrutura } = await consultarConfiguracoes(ria.coordenador.em(), ria.id);
        return definirEstruturaPastas(ria.coordenador.em(), {
          ...gerir(),
          versaoBase: estrutura.versao,
          ordem: estrutura.ordem,
          fasesDaObra: estrutura.fasesDaObra,
          fasesPorDisciplina: Object.keys(estrutura.fasesPorDisciplina).map((disciplinaId) => ({
            disciplinaId,
            fases: ["ANTEPROJETO"],
          })),
        });
      },
      /fase Executivo não está prevista para Arquitetura/,
    ],
    [
      "a disciplina, que foi excluída",
      () => excluirDisciplina(ria.coordenador.em(), { ...gerir(), disciplinaId: ria.disciplinas.ARQ }),
      /disciplina deste arquivo foi excluída/,
    ],
    ["o separador do padrão", () => mudarPadrao({ separador: "_" }), /padrão de nomes do projeto mudou/],
    ["a folha do padrão", () => mudarPadrao({ folha: { prefixo: "F", digitos: 4 } }), /Folha “F001” está fora do formato/],
    [
      "os formatos aceitos",
      () => consultar("UPDATE cde.projeto SET formatos_aceitos = ARRAY['DWG'] WHERE id = $1", [ria.id]),
      /não aceita arquivos \.pdf/,
    ],
  ];

  it.each(casos)("%s: recusa com o motivo, e a cópia é descartada", async (_, mudar, motivo) => {
    const iniciado = await transferido(ana, { projetoId: ria.id, nome: NOME });
    await mudar();
    const dados = await recusa(confirmar(ana, iniciado));
    expect(dados).toEqual({ codigo: "CONFLITO", mensagem: expect.stringMatching(motivo) });

    expect(await envioGravado(iniciado.envioId)).toEqual({ situacao: "RECUSADO", motivo: dados.mensagem });
    for (const tabela of ["documento", "revisao", "arquivo"]) {
      expect(await consultar(`SELECT id FROM cde.${tabela}`), tabela).toEqual([]);
    }
    expect(await eventosDeEnvio()).toEqual([]);
    const { emDisco } = aberto();
    for (const chave of [`pendentes/${iniciado.envioId}`, `projetos/${ria.id}/${iniciado.envioId}`]) {
      expect(await emDisco.ler(chave), chave).toBeNull();
    }
  });

  it("a sequência: a R00 compartilhada no meio do caminho pede a R01", async () => {
    await enviar(ana, { projetoId: ria.id, nome: NOME });
    const iniciado = await transferido(ana, { projetoId: ria.id, nome: NOME });
    await mudarEstado("WIP", "COMPARTILHADO");
    expect(await recusa(confirmar(ana, iniciado))).toMatchObject({ mensagem: expect.stringContaining("Use R01") });
    expect(await arquivosGravados()).toHaveLength(1);
  });

  it("uma mudança do padrão que não altera o nome é aceita, e a revisão guarda a versão atual", async () => {
    const iniciado = await transferido(ana, { projetoId: ria.id, nome: NOME });
    await mudarPadrao({ tipos: [...PADRAO_INICIAL.tipos, { codigo: "QD", nome: "Quadro" }] });
    await confirmar(ana, iniciado);
    expect(await consultar("SELECT versao_do_padrao AS versao FROM cde.revisao")).toEqual([{ versao: 2 }]);
  });
});

describe("versões e revisões", () => {
  it("arquivo idêntico ao do mesmo formato na versão atual é CONFLITO, também se herdado (C34)", async () => {
    const conteudo = "prancha";
    await enviar(ana, { projetoId: ria.id, nome: NOME, conteudo });
    const repetir = async (nome = NOME) => recusa(enviar(ana, { projetoId: ria.id, nome, conteudo }));
    expect(await repetir()).toEqual({ codigo: "CONFLITO", mensagem: "Este arquivo é igual ao que já está na R00 v1." });

    const dwg = "RIA-ARQ-EX-PL-F001-R00.dwg";
    await enviar(ana, { projetoId: ria.id, nome: dwg });
    await enviar(ana, { projetoId: ria.id, nome: dwg });
    expect(await repetir()).toMatchObject({ mensagem: expect.stringContaining("R00 v2") });
    expect((await arquivosGravados()).map(({ versao, formato }) => [versao, formato])).toEqual([
      [1, "DWG"],
      [1, "PDF"],
      [2, "DWG"],
    ]);
  });

  it("o mesmo conteúdo em outro formato, em outra revisão ou de volta a uma versão antiga é aceito", async () => {
    await enviar(ana, { projetoId: ria.id, nome: NOME, conteudo: "a" });
    await enviar(ana, { projetoId: ria.id, nome: "RIA-ARQ-EX-PL-F001-R00.dwg", conteudo: "a" });
    await enviar(ana, { projetoId: ria.id, nome: NOME, conteudo: "b" });
    await enviar(ana, { projetoId: ria.id, nome: NOME, conteudo: "a" });
    await mudarEstado("WIP", "COMPARTILHADO");
    await enviar(ana, { projetoId: ria.id, nome: "RIA-ARQ-EX-PL-F001-R01.pdf", conteudo: "a" });
    expect((await arquivosGravados()).map(({ numero, versao, formato }) => [numero, versao, formato])).toEqual([
      [0, 1, "DWG"],
      [0, 1, "PDF"],
      [0, 2, "PDF"],
      [0, 3, "PDF"],
      [1, 1, "PDF"],
    ]);
  });

  it("o título digitado é gravado, e vale o do último arquivo confirmado", async () => {
    const lerTitulo = async () => (await consultar("SELECT titulo, descricao FROM cde.revisao"))[0];
    await enviar(ana, { projetoId: ria.id, nome: NOME, titulo: "Térreo" });
    expect(await lerTitulo()).toEqual({ titulo: "Térreo", descricao: "Térreo" });
    await enviar(ana, { projetoId: ria.id, nome: "RIA-ARQ-EX-PL-F001-R00.dwg", titulo: "Pavimento térreo" });
    expect(await lerTitulo()).toEqual({ titulo: "Pavimento térreo", descricao: "Pavimento térreo" });
  });

  it("um envio sem título mantém o do documento, na mesma revisão e na seguinte", async () => {
    const lerTitulos = () => consultar("SELECT numero, titulo, descricao FROM cde.revisao ORDER BY numero");
    const mantido = { titulo: "Térreo", descricao: "Térreo" };
    await enviar(ana, { projetoId: ria.id, nome: NOME, titulo: "Térreo" });
    await enviar(ana, { projetoId: ria.id, nome: "RIA-ARQ-EX-PL-F001-R00.dwg" });
    expect(await lerTitulos()).toEqual([{ numero: 0, ...mantido }]);
    await mudarEstado("WIP", "PUBLICADO");
    await enviar(ana, { projetoId: ria.id, nome: "RIA-ARQ-EX-PL-F001-R01.pdf" });
    expect(await lerTitulos()).toEqual([{ numero: 0, ...mantido }, { numero: 1, ...mantido }]);
  });

  it("vale o título gravado ao confirmar, e não o que havia ao iniciar", async () => {
    await enviar(ana, { projetoId: ria.id, nome: NOME, titulo: "Antigo" });
    const dwg = await transferido(ana, { projetoId: ria.id, nome: "RIA-ARQ-EX-PL-F001-R00.dwg" });
    await enviar(ana, { projetoId: ria.id, nome: NOME, titulo: "Novo" });
    await confirmar(ana, dwg);
    expect(await consultar("SELECT titulo, descricao FROM cde.revisao")).toEqual([{ titulo: "Novo", descricao: "Novo" }]);
  });

  it("a nova revisão segue o padrão atual, e a anterior fica como foi enviada (C44)", async () => {
    await enviar(ana, { projetoId: ria.id, nome: NOME, titulo: "Título antigo" });
    await mudarEstado("WIP", "PUBLICADO");
    const [antiga] = await consultar("SELECT * FROM cde.revisao");
    await mudarPadrao({
      separador: "_",
      campos: [{ tipo: "EMPRESA", codigo: "ACME" }, ...PADRAO_INICIAL.campos, { tipo: "DESCRICAO" }],
    });

    expect(await codigoDoErro(iniciar(ana, arquivoCom("RIA-ARQ-EX-PL-F001-R01.pdf")))).toBe("INVALIDO");
    await enviar(ana, { projetoId: ria.id, nome: "ACME_RIA_ARQ_EX_PL_F001_R01_Título novo.pdf" });
    expect(await consultar("SELECT id FROM cde.documento")).toHaveLength(1);
    expect(await consultar("SELECT * FROM cde.revisao ORDER BY numero")).toEqual([
      antiga,
      expect.objectContaining({
        numero: 1,
        codigo: "ACME_RIA_ARQ_EX_PL_F001",
        descricao: "Título novo",
        titulo: "Título novo",
        versao_do_padrao: 2,
      }),
    ]);
    expect(antiga).toMatchObject({ codigo: "RIA-ARQ-EX-PL-F001", descricao: "Título antigo", versao_do_padrao: 1 });
  });
});

describe("subpasta aberta ao enviar (C37)", () => {
  const lugar = async () => (await consultar("SELECT pasta_id FROM cde.documento"))[0].pasta_id;

  it("documento novo entra nela, e uma revisão nova não o tira de onde está", async () => {
    const [aberta, outra] = [await criarSubpasta(), await criarSubpasta("ARQ", "Bloco B")];
    await enviar(ana, { projetoId: ria.id, nome: NOME, pastaId: aberta.id });
    expect(await lugar()).toBe(aberta.id);
    await enviar(ana, { projetoId: ria.id, nome: NOME, pastaId: outra.id });
    await mudarEstado("WIP", "COMPARTILHADO");
    await enviar(ana, { projetoId: ria.id, nome: "RIA-ARQ-EX-PL-F001-R01.pdf" });
    expect(await lugar()).toBe(aberta.id);
  });

  it("de outra disciplina, de outra fase ou inexistente: o documento fica solto", async () => {
    const deEst = await criarSubpasta("PAI");
    const aberta = await criarSubpasta();
    for (const [folha, dados] of [
      ["F001", { nome: NOME, pastaId: deEst.id }],
      ["F002", { nome: "RIA-ARQ-AP-PL-F002-R00.pdf", pastaId: aberta.id }],
      ["F003", { nome: "RIA-ARQ-EX-PL-F003-R00.pdf", pastaId: randomUUID() }],
      ["F004", { nome: "RIA-ARQ-EX-PL-F004-R00.pdf", pastaId: "../pasta\u0000" }],
    ] as const) {
      const { documentoId } = await enviar(ana, { projetoId: ria.id, ...dados });
      const [{ pasta_id }] = await consultar("SELECT pasta_id FROM cde.documento WHERE id = $1", [documentoId]);
      expect(pasta_id, folha).toBeNull();
    }
  });

  it("excluída durante o envio, não o recusa: o documento fica solto", async () => {
    const aberta = await criarSubpasta();
    const iniciado = await transferido(ana, { projetoId: ria.id, nome: NOME, pastaId: aberta.id });
    const vazia = { documentos: 0, subpastas: 0 };
    await unitOfWork.run(({ documentos }) => documentos.salvarPasta(excluirPasta(aberta, vazia, AGORA)));
    await confirmar(ana, iniciado);
    expect(await lugar()).toBeNull();
  });
});
