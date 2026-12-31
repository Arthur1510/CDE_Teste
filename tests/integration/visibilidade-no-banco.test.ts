import { randomUUID } from "node:crypto";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it } from "vitest";
import {
  ESTADOS,
  revisaoExibida,
  type Documento,
  type EstadoDaRevisao,
  type Revisao,
} from "@/core/domain/documento";
import { FASES, type Fase } from "@/core/domain/fase";
import type { LiberacaoPasta } from "@/core/domain/liberacao-pasta";
import { comDescendentes, novaPasta, type Pasta } from "@/core/domain/pasta";
import {
  podeVer,
  revisoesVisiveis,
  type EscopoDeVisibilidade,
  type RegraDeVisibilidade,
} from "@/core/domain/visibilidade";
import type { FiltrosDaLista, LinhaDaLista, OrdemDaLista, PaginaPedida } from "@/core/ports/documento-repository";
import { escopoEmSql } from "@/infra/db/escopo-em-sql";
import { AGORA, diasDepois, type MontagemDeProjeto } from "../apoio/cenario";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";
import { lerEscopo } from "./apoio/documentos";

const { consultar, unitOfWork, cenario } = usarBancoDeTeste();

type DocumentoDaMassa = Documento & { readonly revisoes: readonly Revisao[] };

/** Toda combinação de estados, com os RXX nas duas ordens, e uma com mais de uma arquivada. */
const COMBINACOES: readonly (readonly EstadoDaRevisao[])[] = [
  ...Array.from({ length: 2 ** ESTADOS.length - 1 }, (_, mascara) =>
    ESTADOS.filter((_estado, indice) => (mascara + 1) & (1 << indice)),
  ).flatMap((estados) => (estados.length === 1 ? [estados] : [estados, estados.toReversed()])),
  ["ARQUIVADO", "ARQUIVADO", "PUBLICADO", "WIP"],
];

let ria: MontagemDeProjeto;
let ipe: MontagemDeProjeto;
let pastas: Record<"plantas" | "terreo" | "sala" | "cortes" | "formas" | "doIpe", Pasta>;
let massa: DocumentoDaMassa[];
let escopos: Record<string, EscopoDeVisibilidade>;

const inserirTodas = (tabela: string, linhas: readonly object[]) =>
  consultar(`INSERT INTO cde.${tabela} SELECT * FROM jsonb_populate_recordset(null::cde.${tabela}, $1)`, [
    JSON.stringify(linhas),
  ]);

function documentosEm(
  { projetoId, disciplinaId, fase, pastaId }: Pick<Documento, "projetoId" | "disciplinaId" | "fase" | "pastaId">,
): DocumentoDaMassa[] {
  return COMBINACOES.map((estados, indice) => {
    const id = randomUUID();
    const codigo = `C${indice}`;
    return {
      id,
      projetoId,
      disciplinaId,
      fase,
      chavePrancha: id,
      pastaId,
      criadoEm: AGORA,
      revisoes: estados.map((estado, numero) => ({
        id: randomUUID(),
        documentoId: id,
        numero,
        estado,
        versaoAtual: 1,
        versaoDoPadrao: 1,
        codigo,
        descricao: null,
        // Poucos títulos, para que a ordem dependa do desempate.
        titulo: `Planta ${indice % 3} ${estado}`,
        criadaEm: AGORA,
        compartilhadaEm: estado === "WIP" ? null : AGORA,
        publicadaEm: estado === "PUBLICADO" ? AGORA : null,
        publicadaPor: null,
        ressalvas: null,
      })),
    };
  });
}

const gravarMassa = async (): Promise<void> => {
  await inserirTodas(
    "documento",
    massa.map((d) => ({
      id: d.id,
      projeto_id: d.projetoId,
      disciplina_id: d.disciplinaId,
      fase: d.fase,
      chave_prancha: d.chavePrancha,
      pasta_id: d.pastaId,
      criado_em: d.criadoEm,
    })),
  );
  await inserirTodas(
    "revisao",
    massa.flatMap((d) =>
      d.revisoes.map((r) => ({
        id: r.id,
        projeto_id: d.projetoId,
        documento_id: d.id,
        numero: r.numero,
        estado: r.estado,
        versao_atual: r.versaoAtual,
        versao_do_padrao: r.versaoDoPadrao,
        codigo: r.codigo,
        descricao: r.descricao,
        titulo: r.titulo,
        criada_em: r.criadaEm,
        compartilhada_em: r.compartilhadaEm,
        publicada_em: r.publicadaEm,
      })),
    ),
  );
};

/** EST é da equipe do projetista, ARQ é de outra e PAI não tem equipe. A obra recebe o pré-executivo e o executivo. */
const DISCIPLINAS = ["EST", "ARQ", "PAI"];

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  ipe = await cenario.projeto("IPE");
  await unitOfWork.run(async ({ projetos }) => {
    const estrutura = await projetos.estrutura(ria.id);
    const fasesPorDisciplina = Object.fromEntries(Object.values(ria.disciplinas).map((id) => [id, FASES]));
    await projetos.salvarEstrutura({ ...estrutura, fasesDaObra: ["PRE_EXECUTIVO", "EXECUTIVO"], fasesPorDisciplina });
  });
  const estrutura = await cenario.equipe(ria, "Estrutura", ["EST"]);
  const arquitetura = await cenario.equipe(ria, "Arquitetura", ["ARQ"]);
  const projetista = await cenario.membro(ria, "projetista", "PROJETISTA", estrutura.id);
  const arquiteto = await cenario.membro(ria, "arquiteto", "PROJETISTA", arquitetura.id);
  const obra = await cenario.membro(ria, "obra", "OBRA");
  const leitor = await cenario.membro(ria, "leitor", "LEITOR");

  const pasta = (nome: string, mae: Pasta | null, projeto = ria, disciplina = "ARQ") =>
    novaPasta(
      {
        projetoId: projeto.id,
        disciplinaId: projeto.disciplinas[disciplina],
        fase: "EXECUTIVO",
        maeId: mae?.id ?? null,
        nome,
      },
      mae ? [mae] : [],
      AGORA,
    );
  const plantas = pasta("Plantas", null);
  const terreo = pasta("Térreo", plantas);
  pastas = {
    plantas,
    terreo,
    sala: { ...pasta("Sala", null), maeId: terreo.id },
    cortes: pasta("Cortes", null),
    formas: pasta("Formas", null, ria, "EST"),
    doIpe: pasta("Plantas", null, ipe),
  };

  const liberacao = (mudanca: Partial<LiberacaoPasta> & Pick<LiberacaoPasta, "disciplinaId" | "para" | "estados">) => ({
    id: randomUUID(),
    projetoId: ria.id,
    fase: null,
    pastaId: null,
    validoAte: null,
    liberadaPor: ria.coordenador.usuario.id,
    criadaEm: AGORA,
    encerradaEm: null,
    ...mudanca,
  });
  const { ARQ, PAI } = ria.disciplinas;
  const aEquipe = { tipo: "EQUIPE", id: estrutura.id } as const;
  await unitOfWork.run(async ({ projetos, documentos }) => {
    for (const nova of Object.values(pastas)) await documentos.salvarPasta(nova);
    for (const nova of [
      liberacao({ disciplinaId: ARQ, fase: "EXECUTIVO", pastaId: plantas.id, para: aEquipe, estados: ["WIP"] }),
      liberacao({ disciplinaId: PAI, para: aEquipe, estados: ["WIP"], validoAte: AGORA }),
      liberacao({ disciplinaId: ARQ, fase: "LEGAL", para: aEquipe, estados: ["WIP"], encerradaEm: AGORA }),
      liberacao({ disciplinaId: ARQ, para: { tipo: "MEMBRO", id: leitor.membroId }, estados: ["COMPARTILHADO"] }),
      liberacao({
        disciplinaId: PAI,
        fase: "EXECUTIVO",
        para: { tipo: "MEMBRO", id: obra.membroId },
        estados: ["WIP", "COMPARTILHADO"],
        validoAte: diasDepois(1),
      }),
    ]) {
      await projetos.salvarLiberacao(nova);
    }
  });

  const lugares = [
    ...DISCIPLINAS.flatMap((codigo) =>
      FASES.map((fase) => ({ projetoId: ria.id, disciplinaId: ria.disciplinas[codigo], fase, pastaId: null })),
    ),
    { projetoId: ipe.id, disciplinaId: ipe.disciplinas.ARQ, fase: "EXECUTIVO" as const, pastaId: null },
    ...Object.values(pastas).map(({ id, projetoId, disciplinaId, fase }) => ({ projetoId, disciplinaId, fase, pastaId: id })),
  ];
  massa = lugares.flatMap(documentosEm);
  await gravarMassa();

  const pessoas = { coordenador: ria.coordenador, projetista, arquiteto, obra, leitor };
  escopos = {};
  for (const [nome, pessoa] of Object.entries(pessoas)) {
    escopos[nome] = await lerEscopo(unitOfWork, ria.id, pessoa);
    escopos[`${nome}, sem liberações`] = await lerEscopo(unitOfWork, ria.id, pessoa, { comLiberacoes: false });
  }
});

const TUDO: RegraDeVisibilidade = { estados: ESTADOS, disciplinas: "TODAS", fases: "TODAS", pastas: "TODAS" };

/** Cada recorte com todas, nenhuma, uma e algumas, em todas as combinações: mais do que `escopoDeVisibilidade` produz. */
function escoposMontadosAMao(): EscopoDeVisibilidade[] {
  const { EST, ARQ, PAI } = ria.disciplinas;
  const { plantas, terreo, sala, cortes, doIpe } = pastas;
  const estados = [ESTADOS, [], ["WIP"], ["PUBLICADO", "ARQUIVADO"]] as const;
  const disciplinas = ["TODAS", [], [EST], [ARQ, PAI], [ipe.disciplinas.ARQ]] as const;
  const fases = ["TODAS", [], ["EXECUTIVO"], ["LEGAL", "EXECUTIVO"]] as const;
  const dasPastas = ["TODAS", [], [plantas.id], [terreo.id, sala.id, cortes.id], [doIpe.id]] as const;
  const regras = estados.flatMap((e) =>
    disciplinas.flatMap((d) =>
      fases.flatMap((f) => dasPastas.map((p): RegraDeVisibilidade => ({ estados: e, disciplinas: d, fases: f, pastas: p }))),
    ),
  );
  const doRia = (...juntas: RegraDeVisibilidade[]) => ({ projetoId: ria.id, regras: juntas });
  return [
    doRia(),
    { projetoId: ipe.id, regras: [] },
    { projetoId: ipe.id, regras: [TUDO] },
    ...regras.map((regra) => doRia(regra)),
    // Somadas, cada uma mantém os próprios recortes: a disciplina de uma não vale com o estado da outra.
    ...regras.map((regra, indice) => doRia(regra, regras[(indice * 7 + 3) % regras.length])),
    doRia(
      { ...TUDO, estados: ["WIP"], disciplinas: [EST] },
      { ...TUDO, estados: ["PUBLICADO"], fases: ["LEGAL"] },
      { ...TUDO, disciplinas: [ARQ], fases: ["EXECUTIVO"], pastas: [cortes.id] },
    ),
  ];
}

const dialeto = new PgDialect();
async function revisoesNoSql(escopo: EscopoDeVisibilidade): Promise<string[]> {
  const { sql, params } = dialeto.sqlToQuery(escopoEmSql(escopo));
  const linhas = await consultar<{ id: string }>(
    `SELECT revisao.id FROM cde.documento JOIN cde.revisao ON revisao.documento_id = documento.id WHERE ${sql}`,
    params,
  );
  return linhas.map(({ id }) => id).sort();
}

const revisoesNoDominio = (escopo: EscopoDeVisibilidade): string[] =>
  massa
    .flatMap((documento) => documento.revisoes.filter((revisao) => podeVer(escopo, documento, revisao)))
    .map(({ id }) => id)
    .sort();

describe("podeVer e o SQL são equivalentes (C13)", () => {
  it("para cada papel, com e sem liberações", async () => {
    const vistas: Record<string, number> = {};
    for (const [quem, escopo] of Object.entries(escopos)) {
      const esperadas = revisoesNoDominio(escopo);
      expect(await revisoesNoSql(escopo), quem).toEqual(esperadas);
      vistas[quem] = esperadas.length;
    }
    // A massa distingue os papéis e o que cada liberação acrescenta; senão, a comparação não provaria nada.
    const doRia = massa.filter(({ projetoId }) => projetoId === ria.id).flatMap(({ revisoes }) => revisoes).length;
    expect(vistas.coordenador).toBe(doRia);
    expect(vistas["coordenador, sem liberações"]).toBe(doRia);
    expect(vistas.arquiteto).toBe(vistas["arquiteto, sem liberações"]);
    for (const quem of ["projetista", "obra", "leitor"]) {
      expect(vistas[quem], quem).toBeGreaterThan(vistas[`${quem}, sem liberações`]);
      expect(vistas[quem], quem).toBeLessThan(doRia);
      expect(vistas[`${quem}, sem liberações`], quem).toBeGreaterThan(0);
    }
  });

  it("para escopos montados à mão, com listas vazias e regras somadas", async () => {
    const montados = escoposMontadosAMao();
    const quantas: number[] = [];
    for (const escopo of montados) {
      const esperadas = revisoesNoDominio(escopo);
      expect(await revisoesNoSql(escopo), JSON.stringify(escopo)).toEqual(esperadas);
      quantas.push(esperadas.length);
    }
    expect(quantas.filter((quantidade) => quantidade > 0).length).toBeGreaterThan(100);
  });

  it("cada recorte e o projeto mudam o resultado sozinhos", async () => {
    const com = (mudanca: Partial<RegraDeVisibilidade>, projetoId = ria.id) =>
      revisoesNoSql({ projetoId, regras: [{ ...TUDO, ...mudanca }] });
    const todas = (await com({})).length;
    const doIpe = await com({}, ipe.id);
    expect(doIpe.length).toBeGreaterThan(0);
    expect(await com({})).not.toEqual(expect.arrayContaining([doIpe[0]]));
    for (const mudanca of [
      { estados: ["WIP"] },
      { disciplinas: [ria.disciplinas.EST] },
      { fases: ["EXECUTIVO"] },
      { pastas: [pastas.plantas.id] },
    ] as const) {
      const alcancadas = (await com(mudanca)).length;
      expect(alcancadas, JSON.stringify(mudanca)).toBeGreaterThan(0);
      expect(alcancadas, JSON.stringify(mudanca)).toBeLessThan(todas);
    }
    for (const vazia of [{ estados: [] }, { disciplinas: [] }, { fases: [] }, { pastas: [] }]) {
      expect(await com(vazia), JSON.stringify(vazia)).toEqual([]);
    }
    expect(await revisoesNoSql({ projetoId: ria.id, regras: [] })).toEqual([]);
  });
});

const PASTAS_DE_ESTADO = [undefined, ...ESTADOS];

/** O que a lista deve trazer, só com as funções do domínio. */
const exibidasNoDominio = (escopo: EscopoDeVisibilidade, estado?: EstadoDaRevisao) =>
  massa.flatMap((documento) => {
    const visiveis = revisoesVisiveis(escopo, documento, documento.revisoes);
    const exibida = revisaoExibida(visiveis, estado);
    return exibida ? [{ documento, exibida, visiveis }] : [];
  });

const EM_ORDEM_DE_CODIGO = { ordem: "CODIGO", sentido: "CRESCENTE", pagina: 1, porPagina: 1000 } as const;
const listar = (escopo: EscopoDeVisibilidade, filtros: FiltrosDaLista = {}, pagina: Partial<PaginaPedida> = {}) =>
  unitOfWork.run(({ documentos }) => documentos.listar(escopo, filtros, { ...EM_ORDEM_DE_CODIGO, ...pagina }));
const arvore = (escopo: EscopoDeVisibilidade, vaziasDe: readonly string[] = []) =>
  unitOfWork.run(({ documentos }) => documentos.arvore(escopo, vaziasDe));

const resumir = ({ documento, exibida, visiveis }: Pick<LinhaDaLista, "documento" | "visiveis"> & { exibida: { id: string } }) =>
  JSON.stringify([documento.id, exibida.id, visiveis.map(({ numero, estado }) => [numero, estado]).sort()]);

/** Os reais e alguns que só um erro montaria. */
const escoposDaLista = (): [string, EscopoDeVisibilidade][] => [
  ...Object.entries(escopos),
  ["sem regras", { projetoId: ria.id, regras: [] }],
  ["lista vazia", { projetoId: ria.id, regras: [{ ...TUDO, pastas: [] }] }],
  ["só arquivadas", { projetoId: ria.id, regras: [{ ...TUDO, estados: ["ARQUIVADO"] }] }],
  ["outro projeto", { projetoId: ipe.id, regras: [TUDO] }],
];

describe("a revisão exibida e as contagens só consideram o que a pessoa vê (C27)", () => {
  it("a revisão que o SQL escolhe é a de `revisaoExibida`, em cada pasta de estado", async () => {
    for (const [quem, escopo] of escoposDaLista()) {
      for (const estado of PASTAS_DE_ESTADO) {
        const esperadas = exibidasNoDominio(escopo, estado);
        const { total, linhas } = await listar(escopo, { estado });
        const onde = `${quem}, ${estado ?? "Todos"}`;
        expect(linhas.map(resumir).sort(), onde).toEqual(esperadas.map(resumir).sort());
        expect(total, onde).toBe(esperadas.length);
      }
    }
  });

  it("a soma das contagens da árvore confere com a lista, também lugar por lugar", async () => {
    for (const [quem, escopo] of escoposDaLista()) {
      const { contagens } = await arvore(escopo);
      for (const estado of PASTAS_DE_ESTADO) {
        const esperadas = exibidasNoDominio(escopo, estado);
        const contar = (contagem: (typeof contagens)[number]) => (estado ? contagem.porEstado[estado] : contagem.todos);
        const onde = `${quem}, ${estado ?? "Todos"}`;
        expect(contagens.reduce((soma, contagem) => soma + contar(contagem), 0), onde).toBe(esperadas.length);
        for (const contagem of contagens) {
          const { disciplinaId, fase, pastaId } = contagem;
          const noLugar = esperadas.filter(
            ({ documento }) =>
              documento.disciplinaId === disciplinaId && documento.fase === fase && documento.pastaId === pastaId,
          );
          expect(contar(contagem), onde).toBe(noLugar.length);
        }
      }
      expect(contagens.every(({ porEstado }) => Object.values(porEstado).some((total) => total > 0))).toBe(true);
    }

    const { contagens } = await arvore(escopos.projetista);
    for (const { disciplinaId, fase, pastaId, todos, porEstado } of contagens) {
      const lugar = { disciplinaId, fase, pastas: [pastaId] };
      expect((await listar(escopos.projetista, lugar)).total).toBe(todos);
      expect((await listar(escopos.projetista, { ...lugar, estado: "WIP" })).total).toBe(porEstado.WIP);
    }
  });

  it("a árvore só traz subpastas com algo visível dentro, e as vazias só de quem organiza", async () => {
    const nomes = async (escopo: EscopoDeVisibilidade, vaziasDe?: readonly string[]) =>
      (await arvore(escopo, vaziasDe)).pastas.map(({ nome }) => nome);
    const emOrdem = ["Cortes", "Formas", "Plantas", "Sala", "Térreo"];
    expect(await nomes(escopos.coordenador)).toEqual(emOrdem);
    expect(await nomes({ projetoId: ria.id, regras: [] })).toEqual([]);
    expect(await nomes({ projetoId: ria.id, regras: [] }, [ria.disciplinas.EST])).toEqual(["Formas"]);
    expect(await nomes({ projetoId: ria.id, regras: [] }, [ipe.disciplinas.ARQ])).toEqual([]);

    // Só a mais funda tem algo visível: as que a contêm vêm junto, para que se chegue a ela.
    const soNaSala = { projetoId: ria.id, regras: [{ ...TUDO, pastas: [pastas.sala.id] }] };
    expect(await nomes(soNaSala)).toEqual(["Plantas", "Sala", "Térreo"]);
    const { contagens } = await arvore(soNaSala);
    expect(contagens.map(({ pastaId }) => pastaId)).toEqual([pastas.sala.id]);
  });

  it("as páginas juntas são a lista inteira, sem repetir nem pular, em qualquer ordem", async () => {
    const escopo = escopos.projetista;
    const porPagina = 97;
    for (const ordem of ["CODIGO", "TITULO", "REVISAO", "DATA"] satisfies OrdemDaLista[]) {
      for (const sentido of ["CRESCENTE", "DECRESCENTE"] as const) {
        const inteira = await listar(escopo, {}, { ordem, sentido });
        const juntas: LinhaDaLista[] = [];
        for (let pagina = 1; juntas.length < inteira.total; pagina += 1) {
          const { total, linhas } = await listar(escopo, {}, { ordem, sentido, pagina, porPagina });
          expect(total).toBe(inteira.total);
          expect(linhas).toHaveLength(Math.min(porPagina, inteira.total - juntas.length));
          juntas.push(...linhas);
        }
        expect(juntas).toEqual(inteira.linhas);
        expect(new Set(juntas.map(({ documento }) => documento.id)).size).toBe(inteira.total);
        const depois = Math.ceil(inteira.total / porPagina) + 1;
        expect(await listar(escopo, {}, { ordem, sentido, pagina: depois, porPagina })).toEqual({
          total: inteira.total,
          linhas: [],
        });
      }
    }
  });

  it("a busca conta e pagina só o que a pessoa vê, pela revisão exibida", async () => {
    for (const [quem, escopo] of escoposDaLista()) {
      for (const estado of PASTAS_DE_ESTADO) {
        for (const busca of ["planta 1", "wip", "arquivado", "c1"]) {
          const esperadas = exibidasNoDominio(escopo, estado).filter(({ exibida: { codigo, titulo } }) =>
            [codigo, titulo].some((texto) => texto.toLowerCase().includes(busca)),
          );
          const { total, linhas } = await listar(escopo, { estado, busca });
          const onde = `${quem}, ${estado ?? "Todos"}, ${busca}`;
          expect(linhas.map(resumir).sort(), onde).toEqual(esperadas.map(resumir).sort());
          expect(total, onde).toBe(esperadas.length);
        }
      }
    }
  });

  it("os filtros de lugar se somam ao escopo e não o ampliam", async () => {
    const { ARQ } = ria.disciplinas;
    const filtros: FiltrosDaLista[] = [
      { disciplinaId: ARQ },
      { fase: "LEGAL" satisfies Fase },
      { disciplinaId: ARQ, fase: "EXECUTIVO", pastas: [null] },
      { disciplinaId: ARQ, fase: "EXECUTIVO", pastas: [pastas.plantas.id] },
      { pastas: comDescendentes(pastas.plantas.id, Object.values(pastas)) },
      { pastas: [null, pastas.cortes.id] },
      { pastas: [] },
      { disciplinaId: ipe.disciplinas.ARQ },
      { pastas: [pastas.doIpe.id] },
    ];
    for (const [quem, escopo] of Object.entries(escopos)) {
      for (const filtro of filtros) {
        const esperadas = exibidasNoDominio(escopo).filter(
          ({ documento }) =>
            (filtro.disciplinaId === undefined || documento.disciplinaId === filtro.disciplinaId) &&
            (filtro.fase === undefined || documento.fase === filtro.fase) &&
            (filtro.pastas === undefined || filtro.pastas.includes(documento.pastaId)),
        );
        const { total, linhas } = await listar(escopo, filtro);
        const onde = `${quem}, ${JSON.stringify(filtro)}`;
        expect(linhas.map(resumir).sort(), onde).toEqual(esperadas.map(resumir).sort());
        expect(total, onde).toBe(esperadas.length);
      }
    }
  });
});
