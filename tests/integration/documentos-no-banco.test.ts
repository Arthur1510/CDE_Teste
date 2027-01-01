import { randomUUID } from "node:crypto";
import { DrizzleQueryError } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { ESTADOS } from "@/core/domain/documento";
import type { EstruturaPastas } from "@/core/domain/estrutura-pastas";
import { acessoLiberado, pastaCriada } from "@/core/domain/eventos";
import { FORMATOS, FORMATOS_INICIAIS } from "@/core/domain/formato";
import { ESTADOS_LIBERAVEIS, type LiberacaoPasta } from "@/core/domain/liberacao-pasta";
import { formaComparavel } from "@/core/domain/nome";
import { novaPasta } from "@/core/domain/pasta";
import { alterarProjeto } from "@/core/use-cases/alterar-projeto";
import { consultarConfiguracoes } from "@/core/use-cases/consultar-configuracoes";
import { definirEstruturaPastas } from "@/core/use-cases/definir-estrutura-pastas";
import { alterarDisciplina, cadastrarDisciplinas, excluirDisciplina } from "@/core/use-cases/gerenciar-disciplinas";
import { lerErroDoBanco } from "@/infra/db/erro-do-banco";
import { AGORA, codigoDoErro, type MontagemDeProjeto } from "../apoio/cenario";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { consultar, fotografar, unitOfWork, cenario } = usarBancoDeTeste();

const INSTANTE = AGORA.toISOString();
const SHA256 = "a".repeat(64);
const MD5 = "b".repeat(32);

type Linha = Record<string, unknown>;

/** Grava a linha e devolve o seu `id`. */
async function inserir(tabela: string, linha: Linha): Promise<string> {
  const completa: Linha = { id: randomUUID(), ...linha };
  const colunas = Object.keys(completa);
  await consultar(
    `INSERT INTO cde.${tabela} (${colunas.join(", ")}) VALUES (${colunas.map((_, i) => `$${i + 1}`).join(", ")})`,
    Object.values(completa),
  );
  return String(completa.id);
}

/** O nome da regra violada, ou a mensagem: provar só que "deu erro" deixaria passar uma recusa por outro motivo. */
const violada = (acao: Promise<unknown>): Promise<string> =>
  acao.then(
    () => "nenhuma",
    (erro: { constraint?: string; message: string }) => erro.constraint ?? erro.message,
  );

const quantas = async (tabela: string) =>
  (await consultar<{ total: number }>(`SELECT count(*)::int AS total FROM cde.${tabela}`))[0].total;
const ids = async (tabela: string) => (await consultar(`SELECT id FROM cde.${tabela}`)).map(({ id }) => id).sort();

let ria: MontagemDeProjeto;
let ipe: MontagemDeProjeto;
let autor: string;

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  ipe = await cenario.projeto("IPE");
  autor = ria.coordenador.usuario.id;
});

/** Os valores padrão são os de Arquitetura, Executivo, no projeto RIA. */
const doPar = () => ({ projeto_id: ria.id, disciplina_id: ria.disciplinas.ARQ, fase: "EXECUTIVO" });

let folha = 0;
const novoDocumento = (linha: Linha = {}) =>
  inserir("documento", { ...doPar(), chave_prancha: `ARQ-PL-F${(folha += 1)}`, criado_em: INSTANTE, ...linha });

const novaSubpasta = (linha: Linha & { nome?: string } = {}) => {
  const nome = linha.nome ?? "Bloco A";
  return inserir("pasta", { ...doPar(), nome, nome_comparavel: formaComparavel(nome), criada_em: INSTANTE, ...linha });
};

const novaRevisao = (documento_id: string, linha: Linha = {}) =>
  inserir("revisao", {
    projeto_id: ria.id,
    documento_id,
    numero: 0,
    estado: "WIP",
    versao_atual: 1,
    versao_do_padrao: 1,
    codigo: "RIA-ARQ-EX-PL-F001-R00",
    titulo: "Planta F001",
    criada_em: INSTANTE,
    compartilhada_em: (linha.estado ?? "WIP") === "WIP" ? null : INSTANTE,
    publicada_em: linha.estado === "PUBLICADO" ? INSTANTE : null,
    ...linha,
  });

const novoArquivo = (revisao_id: string, linha: Linha = {}) =>
  inserir("arquivo", {
    projeto_id: ria.id,
    revisao_id,
    versao_interna: 1,
    formato: "PDF",
    tamanho: 1024,
    sha256: SHA256,
    nome_original: "RIA-ARQ-EX-PL-F001-R00.pdf",
    chave_storage: `projetos/${ria.id}/${randomUUID()}`,
    autor_id: autor,
    criado_em: INSTANTE,
    ...linha,
  });

const novoEnvio = (linha: Linha = {}) =>
  inserir("envio", {
    ...doPar(),
    autor_id: autor,
    chave_prancha: "ARQ-PL-F001",
    codigo: "RIA-ARQ-EX-PL-F001-R00",
    numero: 0,
    titulo: "Planta F001",
    versao_do_padrao: 1,
    formato: "PDF",
    tamanho: 1024,
    sha256: SHA256,
    md5: MD5,
    nome_original: "RIA-ARQ-EX-PL-F001-R00.pdf",
    situacao: "AGUARDANDO",
    valido_ate: INSTANTE,
    criado_em: INSTANTE,
    ...linha,
  });

const novaEquipe = (projeto_id = ria.id, nome = "Arquitetura") => inserir("equipe", { projeto_id, nome });

/** Para a disciplina inteira. */
const novaLiberacao = (linha: Linha) =>
  inserir("liberacao_pasta", {
    projeto_id: ria.id,
    disciplina_id: ria.disciplinas.ARQ,
    estados: ["WIP"],
    liberada_por: autor,
    criada_em: INSTANTE,
    ...linha,
  });

const apagarFase = (disciplinaId: string, fase: string) =>
  consultar("DELETE FROM cde.disciplina_fase WHERE disciplina_id = $1 AND fase = $2", [disciplinaId, fase]);
const apagarDisciplina = (id: string) => consultar("DELETE FROM cde.disciplina WHERE id = $1", [id]);

describe("arquivo imutável (C20)", () => {
  let antes: Linha[];
  beforeEach(async () => {
    const arquivoId = await novoArquivo(await novaRevisao(await novoDocumento()));
    await novoEnvio({ situacao: "CONFIRMADO", arquivo_id: arquivoId });
    antes = await consultar("SELECT * FROM cde.arquivo");
    expect(antes).toHaveLength(1);
  });

  it.each([
    ["UPDATE", "UPDATE cde.arquivo SET tamanho = 1"],
    ["UPDATE sem linhas", "UPDATE cde.arquivo SET tamanho = 1 WHERE false"],
    ["DELETE", "DELETE FROM cde.arquivo"],
    ["DELETE sem linhas", "DELETE FROM cde.arquivo WHERE false"],
    ["TRUNCATE em cascata", "TRUNCATE cde.arquivo CASCADE"],
    ["TRUNCATE junto com quem o referencia", "TRUNCATE cde.arquivo, cde.envio CASCADE"],
    ["TRUNCATE em cascata da revisão", "TRUNCATE cde.revisao CASCADE"],
    ["TRUNCATE em cascata do documento", "TRUNCATE cde.documento CASCADE"],
    ["TRUNCATE em cascata da subpasta", "TRUNCATE cde.pasta CASCADE"],
    ["TRUNCATE em cascata da fase", "TRUNCATE cde.disciplina_fase CASCADE"],
    ["UPSERT", "INSERT INTO cde.arquivo SELECT * FROM cde.arquivo ON CONFLICT (id) DO UPDATE SET tamanho = 1"],
  ])("recusa %s", async (_, comando) => {
    await expect(consultar(comando)).rejects.toThrow(/arquivos enviados são imutáveis|Os apontamentos ficam registrados/);
    expect(await consultar("SELECT * FROM cde.arquivo")).toEqual(antes);
  });

  it.each([
    ["TRUNCATE só dele", "TRUNCATE cde.arquivo", /cannot truncate a table referenced/],
    ["DELETE da revisão", "DELETE FROM cde.revisao", /arquivo_revisao_do_projeto/],
    ["DELETE do documento", "DELETE FROM cde.documento", /revisao_documento_do_projeto/],
    ["DELETE do projeto", "DELETE FROM cde.projeto", /violates foreign key/],
  ])("recusa %s", async (_, comando, motivo) => {
    await expect(consultar(comando)).rejects.toThrow(motivo);
    expect(await consultar("SELECT * FROM cde.arquivo")).toEqual(antes);
  });

  it.each([
    ["TRUNCATE", "TRUNCATE cde.padrao_nomenclatura", /cannot truncate a table referenced/],
    ["TRUNCATE em cascata", "TRUNCATE cde.padrao_nomenclatura CASCADE", /padrão de nomes são imutáveis/],
  ])("as versões do padrão, agora referenciadas, seguem recusando %s", async (_, comando, motivo) => {
    const versoes = await consultar("SELECT * FROM cde.padrao_nomenclatura ORDER BY projeto_id");
    await expect(consultar(comando)).rejects.toThrow(motivo);
    expect(await consultar("SELECT * FROM cde.padrao_nomenclatura ORDER BY projeto_id")).toEqual(versoes);
    expect(await consultar("SELECT * FROM cde.arquivo")).toEqual(antes);
  });

  it("aceita novos arquivos e mudanças nas outras tabelas", async () => {
    const [{ id }] = await consultar<{ id: string }>("SELECT id FROM cde.revisao");
    expect(await violada(novoArquivo(id, { formato: "DWG" }))).toBe("nenhuma");
    expect(await violada(consultar("UPDATE cde.revisao SET versao_atual = 2"))).toBe("nenhuma");
    expect(await violada(consultar("DELETE FROM cde.envio"))).toBe("nenhuma");
  });
});

describe("unicidade de documentos, revisões e arquivos (C21)", () => {
  it("uma prancha por fase: a mesma chave cabe em outra fase e em outro projeto", async () => {
    const chave_prancha = "ARQ-PL-F001";
    await novoDocumento({ chave_prancha });
    expect(await violada(novoDocumento({ chave_prancha }))).toBe("documento_prancha_unica");
    // Mesmo que venha com outra disciplina: a chave é que identifica.
    expect(await violada(novoDocumento({ chave_prancha, disciplina_id: ria.disciplinas.EST }))).toBe(
      "documento_prancha_unica",
    );

    expect(await violada(novoDocumento({ chave_prancha, fase: "ANTEPROJETO" }))).toBe("nenhuma");
    expect(await violada(novoDocumento({ chave_prancha: "ARQ-PL-F002" }))).toBe("nenhuma");
    const noIpe = { projeto_id: ipe.id, disciplina_id: ipe.disciplinas.ARQ };
    expect(await violada(novoDocumento({ chave_prancha, ...noIpe }))).toBe("nenhuma");
  });

  it.each(["WIP", "COMPARTILHADO", "PUBLICADO"])("uma só revisão em %s por documento", async (estado) => {
    const [um, outro] = [await novoDocumento(), await novoDocumento()];
    await novaRevisao(um, { numero: 0, estado });
    expect(await violada(novaRevisao(um, { numero: 1, estado }))).toBe("revisao_estado_unico");
    expect(await violada(novaRevisao(outro, { numero: 0, estado }))).toBe("nenhuma");

    const arquivada = await novaRevisao(um, { numero: 1, estado: "ARQUIVADO", publicada_em: INSTANTE });
    const devolver = consultar("UPDATE cde.revisao SET estado = $1 WHERE id = $2", [estado, arquivada]);
    expect(await violada(devolver)).toBe("revisao_estado_unico");
  });

  it("os três estados convivem com qualquer número de arquivadas", async () => {
    const documento = await novoDocumento();
    const estados = ["ARQUIVADO", "ARQUIVADO", "ARQUIVADO", "PUBLICADO", "COMPARTILHADO", "WIP"];
    for (const [numero, estado] of estados.entries()) {
      expect(await violada(novaRevisao(documento, { numero, estado })), estado).toBe("nenhuma");
    }
  });

  it("o RXX não se repete no documento, nem entre arquivadas", async () => {
    const [um, outro] = [await novoDocumento(), await novoDocumento()];
    await novaRevisao(um, { numero: 0, estado: "ARQUIVADO" });
    expect(await violada(novaRevisao(um, { numero: 0, estado: "ARQUIVADO" }))).toBe("revisao_numero_unico");
    expect(await violada(novaRevisao(um, { numero: 0 }))).toBe("revisao_numero_unico");
    expect(await violada(novaRevisao(um, { numero: 1 }))).toBe("nenhuma");
    expect(await violada(novaRevisao(outro, { numero: 0 }))).toBe("nenhuma");
  });

  it("um arquivo por formato em cada versão, e uma chave de armazenamento por arquivo", async () => {
    const documento = await novoDocumento();
    const [r00, r01] = [await novaRevisao(documento, { estado: "PUBLICADO" }), await novaRevisao(documento, { numero: 1 })];
    await novoArquivo(r00, { chave_storage: "projetos/x/1" });
    expect(await violada(novoArquivo(r00))).toBe("arquivo_formato_unico_na_versao");
    expect(await violada(novoArquivo(r00, { formato: "DWG" }))).toBe("nenhuma");
    expect(await violada(novoArquivo(r00, { versao_interna: 2 }))).toBe("nenhuma");
    expect(await violada(novoArquivo(r01, { chave_storage: "projetos/x/1" }))).toBe("arquivo_chave_unica");
    expect(await violada(novoArquivo(r01))).toBe("nenhuma");
  });
});

describe("documentos e subpastas só onde a fase está prevista (C22)", () => {
  it("recusa documento em fase não prevista, ou de disciplina de outro projeto", async () => {
    expect(await violada(novoDocumento({ fase: "LEGAL" }))).toBe("documento_fase_prevista");
    expect(await violada(novoDocumento({ fase: "OBRA" }))).toBe("documento_fase_prevista");
    expect(await violada(novoDocumento({ disciplina_id: ipe.disciplinas.ARQ }))).toBe("documento_fase_prevista");
    expect(await violada(novoDocumento({ projeto_id: ipe.id }))).toBe("documento_fase_prevista");

    await inserirFase(ria.id, ria.disciplinas.ARQ, "LEGAL");
    expect(await violada(novoDocumento({ fase: "LEGAL" }))).toBe("nenhuma");
  });

  const inserirFase = (projetoId: string, disciplinaId: string, fase: string) =>
    consultar("INSERT INTO cde.disciplina_fase VALUES ($1, $2, $3)", [projetoId, disciplinaId, fase]);

  const outrosPares = (): [string, Linha][] => [
    ["disciplina", { disciplina_id: ria.disciplinas.EST }],
    ["fase", { fase: "ANTEPROJETO" }],
    ["projeto", { projeto_id: ipe.id, disciplina_id: ipe.disciplinas.ARQ }],
  ];

  it("o documento só entra em subpasta da mesma disciplina, fase e projeto", async () => {
    const naMesma = await novaSubpasta();
    expect(await violada(novoDocumento({ pasta_id: naMesma }))).toBe("nenhuma");
    expect(await violada(novoDocumento({ pasta_id: randomUUID() }))).toBe("documento_pasta_do_par");
    const solto = await novoDocumento();
    const mover = (pastaId: string | null) =>
      violada(consultar("UPDATE cde.documento SET pasta_id = $1 WHERE id = $2", [pastaId, solto]));

    for (const [qual, par] of outrosPares()) {
      const alheia = await novaSubpasta(par);
      expect(await violada(novoDocumento({ pasta_id: alheia })), qual).toBe("documento_pasta_do_par");
      expect(await mover(alheia), qual).toBe("documento_pasta_do_par");
    }
    expect(await mover(naMesma)).toBe("nenhuma");
    expect(await mover(null)).toBe("nenhuma");
  });

  it("a subpasta exige fase prevista e mãe da mesma disciplina, fase e projeto", async () => {
    expect(await violada(novaSubpasta({ fase: "LEGAL" }))).toBe("pasta_fase_prevista");
    expect(await violada(novaSubpasta({ disciplina_id: ipe.disciplinas.ARQ }))).toBe("pasta_fase_prevista");

    for (const [qual, par] of outrosPares()) {
      const alheia = await novaSubpasta({ ...par, nome: "Alheia" });
      expect(await violada(novaSubpasta({ mae_id: alheia, nome: qual })), qual).toBe("pasta_mae_do_par");
    }
    const mae = await novaSubpasta();
    const filha = await novaSubpasta({ mae_id: mae });
    expect(await violada(consultar("UPDATE cde.pasta SET mae_id = id WHERE id = $1", [filha]))).toBe("pasta_fora_de_si");
    expect(await violada(consultar("UPDATE cde.pasta SET mae_id = NULL, nome_comparavel = 'x' WHERE id = $1", [filha]))).toBe(
      "nenhuma",
    );
  });

  it("subpasta com conteúdo não muda de disciplina nem de fase", async () => {
    const mudarFase = (id: string) =>
      violada(consultar("UPDATE cde.pasta SET fase = 'ANTEPROJETO' WHERE id = $1", [id]));
    const comDocumento = await novaSubpasta({ nome: "Com documento" });
    await novoDocumento({ pasta_id: comDocumento });
    const comFilha = await novaSubpasta({ nome: "Com filha" });
    await novaSubpasta({ mae_id: comFilha });

    expect(await mudarFase(comDocumento)).toBe("documento_pasta_do_par");
    expect(await mudarFase(comFilha)).toBe("pasta_mae_do_par");
    expect(await mudarFase(await novaSubpasta({ nome: "Vazia" }))).toBe("nenhuma");
  });

  it("não retira fase nem disciplina com documentos, soltos ou em subpasta, e nada se perde", async () => {
    const { ARQ, EST } = ria.disciplinas;
    await novoDocumento();
    const daEstrutura = { disciplina_id: EST };
    await novoDocumento({ ...daEstrutura, pasta_id: await novaSubpasta(daEstrutura) });
    await novaLiberacao({ ...daEstrutura, equipe_id: await novaEquipe() });
    const antes = await fotografar();

    for (const id of [ARQ, EST]) {
      for (const retirar of [() => apagarFase(id, "EXECUTIVO"), () => apagarDisciplina(id)]) {
        expect(await violada(retirar())).toMatch(/^documento_(fase_prevista|pasta_do_par)$/);
        expect(await fotografar()).toEqual(antes);
      }
    }
    expect(await violada(apagarFase(ARQ, "ANTEPROJETO"))).toBe("nenhuma");
    expect(await violada(apagarDisciplina(ria.disciplinas.HID))).toBe("nenhuma");
  });

  it("pelos casos de uso, a retirada é CONFLITO, e nada é gravado", async () => {
    const { ARQ, EST } = ria.disciplinas;
    await novoDocumento();
    await novoDocumento({ disciplina_id: EST, pasta_id: await novaSubpasta({ disciplina_id: EST }) });
    const { estrutura } = await consultarConfiguracoes(ria.coordenador.em(), ria.id);
    const antes = await fotografar();

    for (const id of [ARQ, EST]) {
      const desmarcar = salvarEstrutura(estrutura, { [id]: ["ANTEPROJETO"] });
      expect(await codigoDoErro(desmarcar)).toBe("CONFLITO");
      const excluir = excluirDisciplina(ria.coordenador.em(), { projetoId: ria.id, disciplinaId: id });
      expect(await codigoDoErro(excluir)).toBe("CONFLITO");
    }
    expect(await fotografar()).toEqual(antes);
  });
});

const salvarEstrutura = (
  atual: EstruturaPastas,
  fases: Record<string, string[]> = {},
  mudancas: Partial<Pick<EstruturaPastas, "ordem" | "fasesDaObra">> = {},
) =>
  definirEstruturaPastas(ria.coordenador.em(), {
    ...atual,
    ...mudancas,
    versaoBase: atual.versao,
    fasesPorDisciplina: Object.entries({ ...atual.fasesPorDisciplina, ...fases }).map(([disciplinaId, doPar]) => ({
      disciplinaId,
      fases: doPar,
    })),
  });

describe("nome de subpasta único entre irmãs", () => {
  it("compara como o domínio, na fase e dentro de outra subpasta", async () => {
    const mae = await novaSubpasta({ nome: "Mãe" });
    for (const [mae_id, regra] of [
      [null, "pasta_nome_unico_na_fase"],
      [mae, "pasta_nome_unico_na_mae"],
    ]) {
      await novaSubpasta({ mae_id, nome: "Bloco Á" });
      for (const nome of ["Bloco Á", "BLOCO á", "Bloco A\u0301", "Bloco\u200b Á"]) {
        expect(await violada(novaSubpasta({ mae_id, nome })), nome).toBe(regra);
      }
      expect(await violada(novaSubpasta({ mae_id, nome: "Bloco A" }))).toBe("nenhuma");
    }
  });

  it("aceita o mesmo nome em outro lugar e depois de excluída, mas não a volta da excluída", async () => {
    const mae = await novaSubpasta({ nome: "Mãe" });
    const outraMae = await novaSubpasta({ nome: "Outra mãe" });
    const original = await novaSubpasta();
    for (const lugar of [
      { mae_id: mae },
      { mae_id: outraMae },
      { fase: "ANTEPROJETO" },
      { disciplina_id: ria.disciplinas.EST },
      { projeto_id: ipe.id, disciplina_id: ipe.disciplinas.ARQ },
    ]) {
      expect(await violada(novaSubpasta(lugar)), Object.keys(lugar).join()).toBe("nenhuma");
    }

    await consultar("UPDATE cde.pasta SET excluida_em = $1 WHERE id = $2", [INSTANTE, original]);
    expect(await violada(novaSubpasta())).toBe("nenhuma");
    expect(await violada(novaSubpasta({ excluida_em: INSTANTE }))).toBe("nenhuma");
    expect(await violada(consultar("UPDATE cde.pasta SET excluida_em = NULL WHERE id = $1", [original]))).toBe(
      "pasta_nome_unico_na_fase",
    );
  });
});

describe("liberação de pasta (C23)", () => {
  let equipeId: string;
  let membroId: string;
  beforeEach(async () => {
    equipeId = await novaEquipe();
    membroId = await cenario.membroId(ria, ria.coordenador);
  });

  it("é para uma equipe ou para um membro, nunca para os dois nem para nenhum", async () => {
    expect(await violada(novaLiberacao({ equipe_id: equipeId, membro_id: membroId }))).toBe("liberacao_equipe_ou_membro");
    expect(await violada(novaLiberacao({}))).toBe("liberacao_equipe_ou_membro");
    expect(await violada(novaLiberacao({ equipe_id: equipeId }))).toBe("nenhuma");
    expect(await violada(novaLiberacao({ membro_id: membroId }))).toBe("nenhuma");
  });

  it("libera ao menos um estado, só entre os liberáveis", async () => {
    const liberar = (estados: unknown) => violada(novaLiberacao({ equipe_id: equipeId, estados }));
    expect(await liberar([])).toBe("liberacao_estados_nao_vazios");
    expect(await liberar(null)).toMatch(/null value in column "estados"/);
    for (const estados of [["PUBLICADO"], ["WIP", "PUBLICADO"], ["ARQUIVADO"], [null], ["wip"]]) {
      expect(await liberar(estados), String(estados)).toBe("liberacao_estados_validos");
    }
    for (const estado of ESTADOS_LIBERAVEIS) expect(await liberar([estado])).toBe("nenhuma");
    expect(await liberar(ESTADOS_LIBERAVEIS)).toBe("nenhuma");
  });

  it("disciplina, fase, subpasta, equipe e membro são do mesmo projeto e par", async () => {
    const liberar = (linha: Linha) => violada(novaLiberacao({ equipe_id: equipeId, ...linha }));
    const fase = "EXECUTIVO";
    const naFase = await novaSubpasta();
    const deOutraFase = await novaSubpasta({ fase: "ANTEPROJETO" });

    expect(await liberar({ disciplina_id: ipe.disciplinas.ARQ })).toBe("liberacao_disciplina_do_projeto");
    expect(await liberar({ fase: "LEGAL" })).toBe("liberacao_fase_prevista");
    expect(await liberar({ fase, pasta_id: deOutraFase })).toBe("liberacao_pasta_do_par");
    expect(await liberar({ pasta_id: naFase })).toBe("liberacao_pasta_exige_fase");
    expect(await liberar({ equipe_id: await novaEquipe(ipe.id) })).toBe("liberacao_equipe_do_projeto");
    const doIpe = await cenario.membroId(ipe, ipe.coordenador);
    expect(await liberar({ equipe_id: null, membro_id: doIpe })).toBe("liberacao_membro_do_projeto");

    expect(await liberar({ fase })).toBe("nenhuma");
    expect(await liberar({ fase, pasta_id: naFase })).toBe("nenhuma");
  });

  it("pode ter prazo e ser encerrada, e uma nova igual é aceita", async () => {
    const id = await novaLiberacao({ equipe_id: equipeId, valido_ate: INSTANTE });
    expect(await violada(consultar("UPDATE cde.liberacao_pasta SET encerrada_em = $1 WHERE id = $2", [INSTANTE, id]))).toBe(
      "nenhuma",
    );
    expect(await violada(novaLiberacao({ equipe_id: equipeId }))).toBe("nenhuma");
  });
});

describe("tabelas novas fechadas à API de dados (C24)", () => {
  it("têm RLS ligada, sem políticas", async () => {
    const nomes = ["arquivo", "documento", "envio", "liberacao_pasta", "pasta", "revisao"];
    const tabelas = await consultar(
      `SELECT c.relname AS nome, c.relrowsecurity AS rls,
        (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS politicas
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'cde' AND c.relname = ANY($1) ORDER BY 1`,
      [nomes],
    );
    expect(tabelas).toEqual(nomes.map((nome) => ({ nome, rls: true, politicas: 0 })));
  });
});

describe("salvar a estrutura não apaga o que está nas fases (C26)", () => {
  let mae: string;
  let filha: string;
  let equipeId: string;
  const liberacoes: Record<string, string> = {};

  beforeEach(async () => {
    mae = await novaSubpasta({ nome: "Mãe" });
    filha = await novaSubpasta({ mae_id: mae });
    await novaSubpasta({ nome: "Antiga", excluida_em: INSTANTE });
    equipeId = await novaEquipe();
    liberacoes.daDisciplina = await novaLiberacao({ equipe_id: equipeId });
    liberacoes.daFase = await novaLiberacao({ equipe_id: equipeId, fase: "EXECUTIVO" });
    liberacoes.daFilha = await novaLiberacao({ equipe_id: equipeId, fase: "EXECUTIVO", pasta_id: filha });
  });

  const atual = async () => (await consultarConfiguracoes(ria.coordenador.em(), ria.id)).estrutura;
  const conteudo = async () => {
    const foto = await fotografar();
    return [foto["cde.pasta"], foto["cde.liberacao_pasta"]];
  };

  it("mudar ordem, fases da obra, marcar outra fase e mexer em disciplinas mantém tudo", async () => {
    const antes = await conteudo();
    expect(antes.map((linhas) => linhas.length)).toEqual([3, 3]);
    const { ARQ } = ria.disciplinas;
    const contexto = ria.coordenador.em();

    await salvarEstrutura(await atual(), {}, { ordem: "FASE_DISCIPLINA" });
    await salvarEstrutura(await atual(), {}, { fasesDaObra: ["PRE_EXECUTIVO", "EXECUTIVO"] });
    await salvarEstrutura(await atual(), { [ARQ]: ["LEGAL", "EXECUTIVO"] });
    const [gas] = await cadastrarDisciplinas(contexto, {
      projetoId: ria.id,
      disciplinas: [{ codigo: "GAS", nome: "Gás", equipeId: null }],
    });
    await excluirDisciplina(contexto, { projetoId: ria.id, disciplinaId: gas.id });
    const origem = { codigo: "ARQ", nome: "Arquitetura", equipeId: null };
    await alterarDisciplina(contexto, { projetoId: ria.id, disciplinaId: ARQ, ...origem, codigo: "AQT", origem });

    expect(await conteudo()).toEqual(antes);
    expect((await atual()).versao).toBe(6);
  });

  it("com documentos, também salva", async () => {
    await novoDocumento({ pasta_id: filha });
    await salvarEstrutura(await atual(), { [ria.disciplinas.ARQ]: ["EXECUTIVO"] });
    expect((await atual()).fasesPorDisciplina[ria.disciplinas.ARQ]).toEqual(["EXECUTIVO"]);
    expect(await quantas("documento")).toBe(1);
  });

  it("desmarcar a fase sem documentos leva só as subpastas e as liberações dela; os eventos ficam", async () => {
    const emOutraFase = await novaSubpasta({ fase: "ANTEPROJETO" });
    await registrarCriacoes();
    const eventos = await quantas("evento");

    await salvarEstrutura(await atual(), { [ria.disciplinas.ARQ]: ["ANTEPROJETO"] });

    expect(await ids("pasta")).toEqual([emOutraFase]);
    expect(await ids("liberacao_pasta")).toEqual([liberacoes.daDisciplina]);
    expect(await quantas("evento")).toBe(eventos + 1);
  });

  it("excluir a disciplina sem documentos leva todas as dela; os eventos ficam", async () => {
    const daEstrutura = await novaSubpasta({ disciplina_id: ria.disciplinas.EST });
    await registrarCriacoes();
    const eventos = await quantas("evento");

    await excluirDisciplina(ria.coordenador.em(), { projetoId: ria.id, disciplinaId: ria.disciplinas.ARQ });

    expect(await ids("pasta")).toEqual([daEstrutura]);
    expect(await quantas("liberacao_pasta")).toBe(0);
    expect(await quantas("evento")).toBe(eventos + 1);
  });

  /** Pelo repositório: também prova que a auditoria aceita os alvos novos. */
  async function registrarCriacoes() {
    const par = { projetoId: ria.id, disciplinaId: ria.disciplinas.ARQ, fase: "EXECUTIVO" } as const;
    const pasta = novaPasta({ ...par, maeId: null, nome: "Registrada" }, [], AGORA);
    const liberacao: LiberacaoPasta = {
      ...par,
      id: liberacoes.daFase,
      pastaId: null,
      para: { tipo: "EQUIPE", id: equipeId },
      estados: ["WIP"],
      validoAte: null,
      liberadaPor: autor,
      criadaEm: AGORA,
      encerradaEm: null,
    };
    const por = { usuarioId: autor, agora: AGORA };
    await unitOfWork.run(({ eventos }) => eventos.registrar([pastaCriada(pasta, por), acessoLiberado(liberacao, por)]));
    const alvos = await consultar("SELECT alvo_tipo FROM cde.evento ORDER BY id DESC LIMIT 2");
    expect(alvos.map(({ alvo_tipo }) => alvo_tipo)).toEqual(["LIBERACAO_PASTA", "PASTA"]);
  }
});

describe("envio", () => {
  it("a situação combina com o arquivo e com o motivo da recusa", async () => {
    const arquivo_id = await novoArquivo(await novaRevisao(await novoDocumento()));
    const motivo_da_recusa = "A fase deixou de ser prevista.";

    expect(await violada(novoEnvio({ situacao: "EXPIRADO" }))).toBe("envio_situacao_valida");
    expect(await violada(novoEnvio({ situacao: "CONFIRMADO" }))).toBe("envio_arquivo_so_confirmado");
    expect(await violada(novoEnvio({ arquivo_id }))).toBe("envio_arquivo_so_confirmado");
    expect(await violada(novoEnvio({ situacao: "RECUSADO" }))).toBe("envio_motivo_so_recusado");
    expect(await violada(novoEnvio({ motivo_da_recusa }))).toBe("envio_motivo_so_recusado");

    expect(await violada(novoEnvio())).toBe("nenhuma");
    expect(await violada(novoEnvio({ situacao: "RECUSADO", motivo_da_recusa }))).toBe("nenhuma");
    expect(await violada(novoEnvio({ situacao: "CONFIRMADO", arquivo_id }))).toBe("nenhuma");
    expect(await violada(novoEnvio({ situacao: "CONFIRMADO", arquivo_id }))).toBe("envio_arquivo_unico");
  });

  it("não impede que a fase, a disciplina e a subpasta saiam, e continua gravado", async () => {
    const pasta_id = await novaSubpasta();
    const id = await novoEnvio({ pasta_id });
    expect(await violada(apagarFase(ria.disciplinas.ARQ, "EXECUTIVO"))).toBe("nenhuma");
    expect(await violada(apagarDisciplina(ria.disciplinas.ARQ))).toBe("nenhuma");
    expect(await consultar("SELECT id, pasta_id FROM cde.envio")).toEqual([{ id, pasta_id }]);
  });

  it("dois envios simultâneos da mesma prancha podem aguardar juntos", async () => {
    await novoEnvio();
    expect(await violada(novoEnvio())).toBe("nenhuma");
  });
});

const novaSubmissao = (revisao_id: string, linha: Linha = {}) =>
  inserir("submissao", {
    projeto_id: ria.id,
    revisao_id,
    versao: 1,
    situacao: "PENDENTE",
    pedida_por: autor,
    pedida_em: INSTANTE,
    ...linha,
  });
const decisao = (situacao: string): Linha => ({
  situacao,
  decidida_por: autor,
  decidida_em: INSTANTE,
  motivo: situacao === "DEVOLVIDA" ? "Falta a cota do eixo B" : null,
});

describe("pedidos de aprovação e publicação coerentes (F03, C13)", () => {
  it("um só pendente e um só aprovado por revisão, com qualquer número de devolvidos e cancelados", async () => {
    const documento = await novoDocumento();
    const [r00, r01] = [await novaRevisao(documento, { estado: "ARQUIVADO" }), await novaRevisao(documento, { numero: 1 })];
    for (const situacao of ["DEVOLVIDA", "DEVOLVIDA", "CANCELADA", "CANCELADA"]) {
      expect(await violada(novaSubmissao(r01, decisao(situacao))), situacao).toBe("nenhuma");
    }
    await novaSubmissao(r01);
    expect(await violada(novaSubmissao(r01, { versao: 2 }))).toBe("submissao_pendente_unica");
    expect(await violada(novaSubmissao(r00))).toBe("nenhuma");

    expect(await violada(novaSubmissao(r01, decisao("APROVADA")))).toBe("nenhuma");
    expect(await violada(novaSubmissao(r01, decisao("APROVADA")))).toBe("submissao_aprovada_unica");
    expect(await violada(novaSubmissao(r00, decisao("APROVADA")))).toBe("nenhuma");
  });

  it("só o pendente está sem autor e data da decisão", async () => {
    const revisao = await novaRevisao(await novoDocumento());
    const regra = "submissao_so_pendente_sem_decisao";
    for (const situacao of ["APROVADA", "DEVOLVIDA", "CANCELADA"]) {
      const decidida = decisao(situacao);
      for (const falta of [{ decidida_por: null }, { decidida_em: null }, { decidida_por: null, decidida_em: null }]) {
        expect(await violada(novaSubmissao(revisao, { ...decidida, ...falta })), situacao).toBe(regra);
      }
    }
    for (const sobra of [{ decidida_por: autor }, { decidida_em: INSTANTE }, { decidida_por: autor, decidida_em: INSTANTE }]) {
      expect(await violada(novaSubmissao(revisao, sobra))).toBe(regra);
    }
    const pendente = await novaSubmissao(revisao);
    const aprovar = consultar("UPDATE cde.submissao SET situacao = 'APROVADA' WHERE id = $1", [pendente]);
    expect(await violada(aprovar)).toBe(regra);
  });

  it("o motivo é obrigatório no devolvido e só existe nele; os textos não ficam vazios e têm até 1.000 caracteres", async () => {
    const revisao = await novaRevisao(await novoDocumento());
    const gravar = (linha: Linha) => violada(novaSubmissao(revisao, linha));
    expect(await gravar({ ...decisao("DEVOLVIDA"), motivo: null })).toBe("submissao_motivo_so_devolvida");
    expect(await gravar({ motivo: "x" })).toBe("submissao_motivo_so_devolvida");
    for (const situacao of ["APROVADA", "CANCELADA"]) {
      expect(await gravar({ ...decisao(situacao), motivo: "x" }), situacao).toBe("submissao_motivo_so_devolvida");
    }
    for (const texto of ["", "ç".repeat(1001)]) {
      expect(await gravar({ ...decisao("DEVOLVIDA"), motivo: texto })).toBe("submissao_motivo_valido");
      expect(await gravar({ o_que_mudou: texto })).toBe("submissao_o_que_mudou_valido");
    }
    const maior = "ç".repeat(1000);
    expect(await gravar({ ...decisao("DEVOLVIDA"), motivo: maior, o_que_mudou: maior })).toBe("nenhuma");
  });

  it("situação e versão são válidas, e o pedido é do projeto da revisão", async () => {
    const revisao = await novaRevisao(await novoDocumento());
    expect(await violada(novaSubmissao(revisao, decisao("RECUSADA")))).toBe("submissao_situacao_valida");
    expect(await violada(novaSubmissao(revisao, { versao: 0 }))).toBe("submissao_versao_positiva");
    expect(await violada(novaSubmissao(revisao, { projeto_id: ipe.id }))).toBe("submissao_revisao_do_projeto");
  });

  it("Publicado exige a data, e autor e ressalvas exigem a publicação", async () => {
    const documento = await novoDocumento();
    const gravar = (linha: Linha) => violada(novaRevisao(documento, linha));
    expect(await gravar({ estado: "PUBLICADO", publicada_em: null })).toBe("revisao_publicada_com_data");
    const compartilhada = await novaRevisao(documento, { numero: 1, estado: "COMPARTILHADO" });
    const publicar = consultar("UPDATE cde.revisao SET estado = 'PUBLICADO' WHERE id = $1", [compartilhada]);
    expect(await violada(publicar)).toBe("revisao_publicada_com_data");

    for (const estado of ["WIP", "ARQUIVADO"]) {
      expect(await gravar({ estado, ressalvas: "Conferir o shaft" }), estado).toBe("revisao_autor_e_ressalvas_so_publicada");
      expect(await gravar({ estado, publicada_por: autor }), estado).toBe("revisao_autor_e_ressalvas_so_publicada");
    }
    for (const ressalvas of ["", "ç".repeat(1001)]) {
      expect(await gravar({ estado: "PUBLICADO", ressalvas })).toBe("revisao_ressalvas_validas");
    }
    expect(await gravar({ estado: "PUBLICADO", publicada_por: autor, ressalvas: "ç".repeat(1000) })).toBe("nenhuma");
  });
});

describe("o que foi pedido, decidido e publicado não muda (F03, C14)", () => {
  const OUTRO_INSTANTE = "2027-02-01T12:00:00.000Z";
  const submissoes = () => consultar("SELECT * FROM cde.submissao ORDER BY id");

  it.each(["APROVADA", "DEVOLVIDA", "CANCELADA"])("pedido em %s recusa qualquer alteração", async (situacao) => {
    const revisao = await novaRevisao(await novoDocumento());
    await novaSubmissao(revisao, decisao(situacao));
    const antes = await submissoes();
    for (const mudanca of [
      "situacao = 'PENDENTE', decidida_por = NULL, decidida_em = NULL, motivo = NULL",
      `situacao = '${situacao === "APROVADA" ? "CANCELADA" : "APROVADA"}', motivo = NULL`,
      `decidida_em = '${OUTRO_INSTANTE}'`,
      `decidida_por = '${ipe.coordenador.usuario.id}'`,
      "motivo = 'Outro motivo'",
      "o_que_mudou = 'Outro texto'",
      "versao = 2",
    ]) {
      expect(await violada(consultar(`UPDATE cde.submissao SET ${mudanca}`)), mudanca).toBe("Um pedido já decidido não muda.");
    }
    expect(await submissoes()).toEqual(antes);
  });

  it("no pendente, só a decisão muda, e nada mais junto com ela", async () => {
    const documento = await novoDocumento();
    const [r00, r01] = [await novaRevisao(documento, { estado: "ARQUIVADO" }), await novaRevisao(documento, { numero: 1 })];
    const id = await novaSubmissao(r01, { o_que_mudou: "Escada nova" });
    const antes = await submissoes();
    const decidir = `situacao = 'APROVADA', decidida_por = '${autor}', decidida_em = '${INSTANTE}'`;
    for (const mudanca of [
      `id = '${randomUUID()}'`,
      `projeto_id = '${ipe.id}'`,
      `revisao_id = '${r00}'`,
      "versao = 2",
      "o_que_mudou = 'Outro texto'",
      "o_que_mudou = NULL",
      `pedida_por = '${ipe.coordenador.usuario.id}'`,
      `pedida_em = '${OUTRO_INSTANTE}'`,
    ]) {
      for (const comando of [mudanca, `${decidir}, ${mudanca}`]) {
        expect(await violada(consultar(`UPDATE cde.submissao SET ${comando} WHERE id = $1`, [id])), comando).toBe(
          "Em um pedido pendente, só a decisão muda.",
        );
      }
    }
    expect(await submissoes()).toEqual(antes);
    expect(await violada(consultar(`UPDATE cde.submissao SET ${decidir}`))).toBe("nenhuma");
    expect(await submissoes()).toMatchObject([{ id, situacao: "APROVADA", o_que_mudou: "Escada nova" }]);
  });

  it.each([
    ["DELETE do pendente", "DELETE FROM cde.submissao WHERE situacao = 'PENDENTE'"],
    ["DELETE do decidido", "DELETE FROM cde.submissao WHERE situacao <> 'PENDENTE'"],
    ["DELETE sem linhas", "DELETE FROM cde.submissao WHERE false"],
    ["TRUNCATE", "TRUNCATE cde.submissao CASCADE"],
  ])("recusa %s", async (_, comando) => {
    const revisao = await novaRevisao(await novoDocumento());
    await novaSubmissao(revisao, decisao("DEVOLVIDA"));
    await novaSubmissao(revisao);
    const antes = await submissoes();
    await expect(consultar(comando)).rejects.toThrow(/pedidos de aprovação ficam registrados/);
    expect(await submissoes()).toEqual(antes);
    // Nem junto com a revisão: a chave estrangeira segura.
    await expect(consultar("DELETE FROM cde.revisao")).rejects.toThrow(/submissao_revisao_do_projeto/);
  });

  it.each([
    ["com ressalvas", { ressalvas: "Conferir o shaft" }],
    ["sem ressalvas", {}],
    // Como as que a migração datou.
    ["sem autor", { publicada_por: null }],
  ])("data, autor e ressalvas de uma publicação ficam, também depois de arquivada: %s", async (_, publicacao: Linha) => {
    const revisao = await novaRevisao(await novoDocumento(), { estado: "PUBLICADO", publicada_por: autor, ...publicacao });
    const ler = () => consultar("SELECT publicada_em, publicada_por, ressalvas FROM cde.revisao WHERE id = $1", [revisao]);
    const antes = await ler();
    const mudar = (sql: string) => violada(consultar(`UPDATE cde.revisao SET ${sql} WHERE id = $1`, [revisao]));
    for (const estado of ["PUBLICADO", "ARQUIVADO"]) {
      expect(await mudar(`estado = '${estado}'`), estado).toBe("nenhuma");
      for (const mudanca of [
        `publicada_em = '${OUTRO_INSTANTE}'`,
        `publicada_por = '${ipe.coordenador.usuario.id}'`,
        "ressalvas = 'Outras ressalvas'",
        "publicada_em = NULL, publicada_por = NULL, ressalvas = NULL",
        ...("ressalvas" in publicacao ? ["ressalvas = NULL"] : []),
        ...("publicada_por" in publicacao ? [] : ["publicada_por = NULL"]),
      ]) {
        expect(await mudar(mudanca), `${estado}: ${mudanca}`).toBe(
          "A data, o autor e as ressalvas de uma publicação não mudam.",
        );
      }
    }
    expect(await ler()).toEqual(antes);
  });
});

describe("nada liga projetos diferentes, e os valores são válidos", () => {
  it("revisão, arquivo e envio são do projeto do que referenciam", async () => {
    const documento = await novoDocumento();
    const revisao = await novaRevisao(documento);
    const arquivo_id = await novoArquivo(revisao);
    const situacao = "CONFIRMADO";

    expect(await violada(novaRevisao(documento, { projeto_id: ipe.id, numero: 1, estado: "ARQUIVADO" }))).toBe(
      "revisao_documento_do_projeto",
    );
    expect(await violada(novoArquivo(revisao, { projeto_id: ipe.id, versao_interna: 2 }))).toBe("arquivo_revisao_do_projeto");
    expect(await violada(novoEnvio({ projeto_id: ipe.id, situacao, arquivo_id }))).toBe("envio_arquivo_do_projeto");
  });

  it("a versão do padrão existe no próprio projeto", async () => {
    await consultar("INSERT INTO cde.padrao_nomenclatura VALUES ($1, 2, '{}')", [ipe.id]);
    const documento = await novoDocumento();
    expect(await violada(novaRevisao(documento, { versao_do_padrao: 2 }))).toBe("revisao_padrao_do_projeto");
    expect(await violada(novoEnvio({ versao_do_padrao: 2 }))).toBe("envio_padrao_do_projeto");

    await consultar("INSERT INTO cde.padrao_nomenclatura VALUES ($1, 2, '{}')", [ria.id]);
    expect(await violada(novaRevisao(documento, { versao_do_padrao: 2 }))).toBe("nenhuma");
    expect(await violada(novoEnvio({ versao_do_padrao: 2 }))).toBe("nenhuma");
  });

  it("estado, números, tamanho e hashes fora do domínio são recusados", async () => {
    const documento = await novoDocumento();
    const r00 = await novaRevisao(documento, { estado: "ARQUIVADO" });
    const revisar = (linha: Linha) => violada(novaRevisao(documento, { numero: 1, ...linha }));
    const arquivar = (linha: Linha) => violada(novoArquivo(r00, linha));
    const enviar = (linha: Linha) => violada(novoEnvio(linha));

    expect(await revisar({ estado: "SUBMETIDO" })).toBe("revisao_estado_valido");
    expect(await revisar({ numero: -1 })).toBe("revisao_numero_valido");
    expect(await revisar({ versao_atual: 0 })).toBe("revisao_versao_positiva");
    expect(await arquivar({ versao_interna: 0 })).toBe("arquivo_versao_positiva");
    expect(await enviar({ numero: -1 })).toBe("envio_numero_valido");
    expect(await enviar({ md5: SHA256 })).toBe("envio_md5_valido");
    for (const [tabela, gravar] of [["arquivo", arquivar], ["envio", enviar]] as const) {
      expect(await gravar({ tamanho: 0 })).toBe(`${tabela}_tamanho_positivo`);
      expect(await gravar({ sha256: MD5 })).toBe(`${tabela}_sha256_valido`);
      expect(await gravar({ sha256: SHA256.toUpperCase() })).toBe(`${tabela}_sha256_valido`);
      expect(await gravar({ formato: "EXE" })).toBe(`${tabela}_formato_valido`);
    }
    // Acima de 2^31: um arquivo de 3 GB não caberia em `integer`.
    expect(await arquivar({ tamanho: 3 * 1024 ** 3 })).toBe("nenhuma");
  });

  it("em Compartilhado e Publicado, a data em que a revisão saiu do WIP é obrigatória (F02B, C10)", async () => {
    for (const estado of ESTADOS) {
      const circula = estado === "COMPARTILHADO" || estado === "PUBLICADO";
      const recusa = circula ? "revisao_compartilhada_com_data" : "nenhuma";
      expect(await violada(novaRevisao(await novoDocumento(), { estado, compartilhada_em: null })), estado).toBe(recusa);

      const emWip = await novaRevisao(await novoDocumento(), { publicada_em: INSTANTE });
      const mudar = (sql: string) => violada(consultar(`UPDATE cde.revisao SET ${sql} WHERE id = $1`, [emWip]));
      expect(await mudar(`estado = '${estado}'`), estado).toBe(recusa);
      expect(await mudar(`estado = '${estado}', compartilhada_em = criada_em`), estado).toBe("nenhuma");
      if (circula) expect(await mudar("compartilhada_em = NULL"), estado).toBe(recusa);
    }
  });

  it("“O que mudou” é opcional, não fica vazio e tem até 200 caracteres (F02B, C29)", async () => {
    const revisao = await novaRevisao(await novoDocumento());
    let versao_interna = 0;
    const gravar = {
      arquivo: (o_que_mudou: string | null) => novoArquivo(revisao, { versao_interna: (versao_interna += 1), o_que_mudou }),
      envio: (o_que_mudou: string | null) => novoEnvio({ o_que_mudou }),
    };
    for (const [tabela, inserirNela] of Object.entries(gravar)) {
      for (const texto of [null, "a", "ç".repeat(200)]) expect(await violada(inserirNela(texto)), tabela).toBe("nenhuma");
      for (const texto of ["", "ç".repeat(201)]) {
        expect(await violada(inserirNela(texto)), tabela).toBe(`${tabela}_o_que_mudou_valido`);
      }
    }
  });

  it("o banco conhece todos os estados e formatos do domínio", async () => {
    for (const estado of ESTADOS) {
      expect(await violada(novaRevisao(await novoDocumento(), { estado })), estado).toBe("nenhuma");
    }
    const revisao = await novaRevisao(await novoDocumento());
    for (const formato of FORMATOS) {
      expect(await violada(novoArquivo(revisao, { formato })), formato).toBe("nenhuma");
      expect(await violada(novoEnvio({ formato })), formato).toBe("nenhuma");
    }
  });
});

describe("formatos aceitos pelo projeto", () => {
  const definir = (formatos: unknown) =>
    violada(consultar("UPDATE cde.projeto SET formatos_aceitos = $1 WHERE id = $2", [formatos, ria.id]));

  it("não é vazia e só aceita o catálogo", async () => {
    expect(await definir([])).toBe("projeto_formatos_nao_vazios");
    expect(await definir(null)).toMatch(/null value in column "formatos_aceitos"/);
    for (const formatos of [["PDF", "EXE"], ["pdf"], [null], ["PDF", null]]) {
      expect(await definir(formatos), String(formatos)).toBe("projeto_formatos_validos");
    }
    expect(await definir(["IFC"])).toBe("nenhuma");
    expect(await definir(FORMATOS)).toBe("nenhuma");
  });

  it("projeto novo nasce com os iniciais, e o repositório grava e lê os que mudam", async () => {
    const ler = () => unitOfWork.run(({ projetos }) => projetos.porId(ria.id));
    const projeto = (await ler())!;
    expect(projeto.formatosAceitos).toEqual(FORMATOS_INICIAIS);

    await unitOfWork.run(({ projetos }) => projetos.salvar({ ...projeto, formatosAceitos: ["PDF", "SKP"] }));
    expect(await ler()).toEqual({ ...projeto, formatosAceitos: ["PDF", "SKP"] });

    await alterarProjeto(ria.coordenador.em(), { projetoId: ria.id, nome: "Outro nome" });
    expect(await ler()).toEqual({ ...projeto, nome: "Outro nome", formatosAceitos: ["PDF", "SKP"] });
  });

  it("gravar um projeto sem os formatos falha, em vez de assumir algum", async () => {
    const semFormatos = inserir("projeto", { codigo: "SOL", nome: "Sol", criado_em: INSTANTE });
    expect(await violada(semFormatos)).toMatch(/null value in column "formatos_aceitos"/);
  });
});

describe("o que duas pessoas podem provocar ao mesmo tempo vira CONFLITO", () => {
  const idDaMae = async () => (await consultar("SELECT id FROM cde.pasta WHERE mae_id IS NULL"))[0].id;

  it.each<[string, () => Promise<unknown>]>([
    ["a mesma prancha nova", () => novoDocumento({ chave_prancha: "ARQ-PL-F001" })],
    ["a mesma subpasta na fase", () => novaSubpasta()],
    ["a mesma subpasta em outra", async () => novaSubpasta({ mae_id: await idDaMae(), nome: "Filha" })],
    ["o mesmo RXX", async () => novaRevisao(String((await ids("documento"))[0]), { estado: "ARQUIVADO" })],
    ["o mesmo estado", async () => novaRevisao(String((await ids("documento"))[0]), { numero: 1 })],
    ["o mesmo formato", async () => novoArquivo(String((await ids("revisao"))[0]))],
  ])("%s", async (_, repetir) => {
    await novoArquivo(await novaRevisao(await novoDocumento({ chave_prancha: "ARQ-PL-F001" })));
    const mae = await novaSubpasta();
    await novaSubpasta({ mae_id: mae, nome: "Filha" });

    const causa = await repetir().catch((erro: Error) => erro);
    const traduzido = lerErroDoBanco(new DrizzleQueryError("", [], causa as Error));
    expect(traduzido).toMatchObject({ codigo: "CONFLITO" });
  });
});
