import { randomUUID } from "node:crypto";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it } from "vitest";
import {
  chaveDefinitivaDeImagem,
  chaveDoPendenteDeImagem,
  type ApontamentoDeProjeto,
  type ComentarioDeApontamento,
  type EnvioDeImagem,
  type ImagemDeApontamento,
} from "@/core/domain/apontamento";
import { idsParaAuditoria } from "@/core/domain/auditoria";
import type { Arquivo, Documento, Revisao } from "@/core/domain/documento";
import { apontamentoCriado } from "@/core/domain/eventos";
import { FASES, type Fase } from "@/core/domain/fase";
import type { DestinoDeApontamentoNoPedido } from "@/core/domain/submissao";
import {
  escopoDeApontamentos,
  podeVerApontamento,
  type EscopoDeApontamentos,
} from "@/core/domain/visibilidade";
import type { OrdemDeApontamentos } from "@/core/ports/apontamento-repository";
import { escopoDeApontamentosEmSql } from "@/infra/db/escopo-em-sql";
import { AGORA, diasDepois, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { abrirArmazenamentoLocal, resumo, transferir } from "../apoio/envio";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { consultar, unitOfWork, cenario } = usarBancoDeTeste();

const HASH = "a".repeat(64);
const MD5 = "b".repeat(32);
const HOJE = "2027-01-15";
const dialeto = new PgDialect();

let ria: MontagemDeProjeto;
let ipe: MontagemDeProjeto;
let equipeArq: string;
let equipeEst: string;
let equipeHid: string;
let equipeEle: string;
let equipeIpe: string;
let arqProj: Pessoa;
let estProj: Pessoa;
let hidProj: Pessoa;
let eleProj: Pessoa;
let obra: Pessoa & { readonly membroId: string };
let leitor: Pessoa & { readonly membroId: string };
let removido: Pessoa & { readonly membroId: string };

const gravarPrancha = async (
  projeto: MontagemDeProjeto,
  disciplinaCodigo: string,
  fase: Fase,
  chavePrancha: string,
  estado: Revisao["estado"] = "COMPARTILHADO",
): Promise<{ documento: Documento; revisao: Revisao; arquivo: Arquivo }> => {
  const documento: Documento = {
    id: randomUUID(),
    projetoId: projeto.id,
    disciplinaId: projeto.disciplinas[disciplinaCodigo],
    fase,
    chavePrancha,
    pastaId: null,
    criadoEm: AGORA,
  };
  const revisao: Revisao = {
    id: randomUUID(),
    documentoId: documento.id,
    numero: 0,
    estado,
    versaoAtual: 1,
    versaoDoPadrao: 1,
    codigo: `${disciplinaCodigo}-${chavePrancha}`,
    descricao: null,
    titulo: `Prancha ${chavePrancha}`,
    criadaEm: AGORA,
    compartilhadaEm: estado === "WIP" ? null : AGORA,
    publicadaEm: estado === "PUBLICADO" ? AGORA : null,
    publicadaPor: estado === "PUBLICADO" ? projeto.coordenador.usuario.id : null,
    ressalvas: null,
  };
  const arquivo: Arquivo = {
    id: randomUUID(),
    revisaoId: revisao.id,
    versaoInterna: 1,
    formato: "PDF",
    tamanho: 250,
    sha256: HASH,
    nomeOriginal: `${chavePrancha}.pdf`,
    chaveStorage: `projetos/${projeto.id}/${randomUUID()}`,
    autorId: projeto.coordenador.usuario.id,
    criadoEm: AGORA,
    oQueMudou: null,
  };
  await unitOfWork.run(async ({ documentos }) => {
    await documentos.criarOuBloquear(documento);
    await documentos.salvarRevisao(documento, revisao);
    await documentos.acrescentarArquivo(documento, arquivo);
  });
  return { documento, revisao, arquivo };
};

const criarAp = (parcial: Partial<ApontamentoDeProjeto> & Pick<ApontamentoDeProjeto, "disciplinaId">): ApontamentoDeProjeto => ({
  id: randomUUID(),
  projetoId: ria.id,
  tipo: "PROJETO",
  documentoId: null,
  revisaoId: null,
  visibilidade: "TODAS_EQUIPES",
  equipesVisiveisIds: [],
  titulo: `Apontamento ${randomUUID().slice(0, 8)}`,
  descricao: null,
  pavimento: "Térreo",
  local: null,
  prioridade: "MEDIA",
  status: "ABERTO",
  responsavelId: arqProj.usuario.id,
  prazo: "2027-01-20",
  posicao: null,
  documentoRelacionadoId: null,
  resolvidoNaRevisaoId: null,
  autorId: ria.coordenador.usuario.id,
  criadoEm: AGORA,
  atualizadoEm: AGORA,
  ...parcial,
});

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  ipe = await cenario.projeto("IPE");
  await unitOfWork.run(async ({ projetos }) => {
    for (const p of [ria, ipe]) {
      const estrutura = await projetos.estrutura(p.id);
      const fasesPorDisciplina = Object.fromEntries(Object.values(p.disciplinas).map((id) => [id, FASES]));
      await projetos.salvarEstrutura({ ...estrutura, fasesPorDisciplina });
    }
  });
  equipeArq = (await cenario.equipe(ria, "Arquitetura", ["ARQ"])).id;
  equipeEst = (await cenario.equipe(ria, "Estrutura", ["EST"])).id;
  equipeHid = (await cenario.equipe(ria, "Hidrossanitário", ["HID"])).id;
  equipeEle = (await cenario.equipe(ria, "Elétrica", ["ELE"])).id;
  await consultar("UPDATE cde.disciplina SET equipe_id = NULL WHERE id = $1", [ria.disciplinas.ELE]);
  equipeIpe = (await cenario.equipe(ipe, "Arquitetura IPE", ["ARQ"])).id;

  arqProj = await cenario.membro(ria, "arq", "PROJETISTA", equipeArq);
  estProj = await cenario.membro(ria, "est", "PROJETISTA", equipeEst);
  hidProj = await cenario.membro(ria, "hid", "PROJETISTA", equipeHid);
  eleProj = await cenario.membro(ria, "ele", "PROJETISTA", equipeEle);
  obra = await cenario.membro(ria, "obra", "OBRA");
  leitor = await cenario.membro(ria, "leitor", "LEITOR");
  removido = await cenario.membro(ria, "removido", "PROJETISTA", equipeArq);
  await consultar("UPDATE cde.membro SET encerrado_em = $1 WHERE id = $2", [AGORA.toISOString(), removido.membroId]);
});

describe("equivalência entre podeVerApontamento e escopoDeApontamentosEmSql (C17)", () => {
  async function idsNoSql(escopo: EscopoDeApontamentos): Promise<string[]> {
    const { sql, params } = dialeto.sqlToQuery(escopoDeApontamentosEmSql(escopo));
    const linhas = await consultar<{ id: string }>(`SELECT id FROM cde.apontamento WHERE ${sql}`, params);
    return linhas.map(({ id }) => id).sort();
  }

  const idsNoDominio = (
    escopo: EscopoDeApontamentos,
    lista: readonly (ApontamentoDeProjeto | { readonly id: string; readonly projetoId: string; readonly tipo: "RFI" })[],
  ): string[] =>
    lista
      .filter((item) => podeVerApontamento(escopo, item))
      .map(({ id }) => id)
      .sort();

  const lerEscopoAtual = async (projetoId: string, pessoa: Pessoa): Promise<EscopoDeApontamentos> => {
    const [linha] = await consultar<{
      id: string;
      projeto_id: string;
      usuario_id: string;
      papel: "COORDENADOR" | "PROJETISTA" | "OBRA" | "LEITOR";
      equipe_id: string | null;
      desde: Date;
      encerrado_em: Date | null;
    }>("SELECT * FROM cde.membro WHERE projeto_id = $1 AND usuario_id = $2 ORDER BY desde DESC LIMIT 1", [
      projetoId,
      pessoa.usuario.id,
    ]);
    const membro =
      linha.papel === "PROJETISTA"
        ? {
            id: linha.id,
            projetoId: linha.projeto_id,
            usuarioId: linha.usuario_id,
            papel: "PROJETISTA" as const,
            equipeId: linha.equipe_id!,
            desde: linha.desde,
            encerradoEm: linha.encerrado_em,
          }
        : {
            id: linha.id,
            projetoId: linha.projeto_id,
            usuarioId: linha.usuario_id,
            papel: linha.papel,
            equipeId: null,
            desde: linha.desde,
            encerradoEm: linha.encerrado_em,
          };
    const disciplinas = await unitOfWork.run(({ projetos }) => projetos.disciplinas(projetoId));
    return escopoDeApontamentos(membro, disciplinas);
  };

  it("bate 100% para todos os papéis, equipes, os 3 modos de visibilidade, liberações WIP e troca de equipe da disciplina", async () => {
    // Liberações de pasta WIP vigentes: não podem ampliar escopo de apontamentos
    await unitOfWork.run(async ({ projetos }) => {
      for (const para of [
        { tipo: "EQUIPE" as const, id: equipeEst },
        { tipo: "EQUIPE" as const, id: equipeHid },
        { tipo: "MEMBRO" as const, id: obra.membroId },
        { tipo: "MEMBRO" as const, id: leitor.membroId },
      ]) {
        await projetos.salvarLiberacao({
          id: randomUUID(),
          projetoId: ria.id,
          disciplinaId: ria.disciplinas.ARQ,
          fase: null,
          pastaId: null,
          para,
          estados: ["WIP", "COMPARTILHADO"],
          validoAte: diasDepois(10),
          liberadaPor: ria.coordenador.usuario.id,
          criadaEm: AGORA,
          encerradaEm: null,
        });
      }
    });

    const pranchaArq = await gravarPrancha(ria, "ARQ", "EXECUTIVO", "ARQ-PL-F001");
    const pranchaIpe = await gravarPrancha(ipe, "ARQ", "EXECUTIVO", "ARQ-PL-F001");

    const massa: ApontamentoDeProjeto[] = [
      // ARQ (equipeArq)
      criarAp({ disciplinaId: ria.disciplinas.ARQ, visibilidade: "INTERNO" }),
      criarAp({
        disciplinaId: ria.disciplinas.ARQ,
        documentoId: pranchaArq.documento.id,
        revisaoId: pranchaArq.revisao.id,
        visibilidade: "INTERNO",
      }),
      criarAp({
        disciplinaId: ria.disciplinas.ARQ,
        visibilidade: "EQUIPES_SELECIONADAS",
        equipesVisiveisIds: [equipeEst],
      }),
      criarAp({
        disciplinaId: ria.disciplinas.ARQ,
        visibilidade: "EQUIPES_SELECIONADAS",
        equipesVisiveisIds: [equipeEst, equipeHid],
      }),
      criarAp({ disciplinaId: ria.disciplinas.ARQ, visibilidade: "TODAS_EQUIPES" }),
      // EST (equipeEst)
      criarAp({ disciplinaId: ria.disciplinas.EST, visibilidade: "INTERNO", responsavelId: estProj.usuario.id }),
      criarAp({
        disciplinaId: ria.disciplinas.EST,
        visibilidade: "EQUIPES_SELECIONADAS",
        equipesVisiveisIds: [equipeHid],
        responsavelId: hidProj.usuario.id,
      }),
      criarAp({ disciplinaId: ria.disciplinas.EST, visibilidade: "TODAS_EQUIPES", responsavelId: estProj.usuario.id }),
      // PAI (sem equipe!)
      criarAp({ disciplinaId: ria.disciplinas.PAI, visibilidade: "INTERNO", responsavelId: ria.coordenador.usuario.id }),
      criarAp({
        disciplinaId: ria.disciplinas.PAI,
        visibilidade: "EQUIPES_SELECIONADAS",
        equipesVisiveisIds: [equipeEle],
        responsavelId: eleProj.usuario.id,
      }),
      criarAp({ disciplinaId: ria.disciplinas.PAI, visibilidade: "TODAS_EQUIPES", responsavelId: eleProj.usuario.id }),
      // Outro projeto (IPE)
      criarAp({
        projetoId: ipe.id,
        disciplinaId: ipe.disciplinas.ARQ,
        documentoId: pranchaIpe.documento.id,
        revisaoId: pranchaIpe.revisao.id,
        visibilidade: "TODAS_EQUIPES",
        autorId: ipe.coordenador.usuario.id,
        responsavelId: ipe.coordenador.usuario.id,
      }),
    ];

    await unitOfWork.run(async ({ apontamentos }) => {
      for (const item of massa) await apontamentos.salvar(item);
    });

    // Também insere um RFI no RIA: não pode aparecer em escopoDeApontamentosEmSql nem podeVerApontamento
    const rfiId = randomUUID();
    await consultar(
      `INSERT INTO cde.apontamento (id, projeto_id, tipo, disciplina_id, documento_id, revisao_id, visibilidade, numero, servico_parado,
         titulo, pavimento, prioridade, status, responsavel_id, prazo, autor_id, criado_em, atualizado_em)
       VALUES ($1, $2, 'RFI', $3, $4, $5, NULL, 1, false, 'RFI 1', 'Térreo', 'ALTA', 'ABERTO', $6, '2027-02-01', $6, $7, $7)`,
      [
        rfiId,
        ria.id,
        ria.disciplinas.ARQ,
        pranchaArq.documento.id,
        pranchaArq.revisao.id,
        ria.coordenador.usuario.id,
        AGORA.toISOString(),
      ],
    );
    const todos = [...massa, { id: rfiId, projetoId: ria.id, tipo: "RFI" as const }];

    const pessoas: readonly [string, Pessoa][] = [
      ["coordenador", ria.coordenador],
      ["arqProj", arqProj],
      ["estProj", estProj],
      ["hidProj", hidProj],
      ["eleProj (sem disciplina)", eleProj],
      ["obra", obra],
      ["leitor", leitor],
      ["removido", removido],
    ];

    const contagens: Record<string, number> = {};
    for (const [nome, pessoa] of pessoas) {
      const escopo = await lerEscopoAtual(ria.id, pessoa);
      const esperados = idsNoDominio(escopo, todos);
      expect(await idsNoSql(escopo), nome).toEqual(esperados);
      contagens[nome] = esperados.length;
    }

    // Garante que a massa distingue de fato cada papel/equipe
    const doRiaProjeto = massa.filter(({ projetoId }) => projetoId === ria.id).length;
    expect(contagens.coordenador).toBe(doRiaProjeto);
    expect(contagens.obra).toBe(0);
    expect(contagens.leitor).toBe(0);
    expect(contagens.removido).toBe(0);
    expect(contagens.arqProj).toBeGreaterThan(0);
    expect(contagens.arqProj).toBeLessThan(doRiaProjeto);
    expect(contagens.estProj).toBeGreaterThan(0);
    expect(contagens.estProj).toBeLessThan(doRiaProjeto);
    expect(contagens.hidProj).toBeGreaterThan(0);
    expect(contagens["eleProj (sem disciplina)"]).toBe(4); // 3 TODAS_EQUIPES + 1 EQUIPES_SELECIONADAS com equipeEle

    // Escopos montados à mão (incluindo outro projeto e combinações variadas)
    const escoposExtras: EscopoDeApontamentos[] = [
      { projetoId: ria.id, acesso: "NENHUM" },
      { projetoId: ipe.id, acesso: "TODOS_PROJETO" },
      { projetoId: ipe.id, acesso: "PROJETISTA", equipeId: equipeIpe, disciplinasDaEquipe: [ipe.disciplinas.ARQ] },
      { projetoId: ria.id, acesso: "PROJETISTA", equipeId: equipeEle, disciplinasDaEquipe: [] },
      {
        projetoId: ria.id,
        acesso: "PROJETISTA",
        equipeId: equipeArq,
        disciplinasDaEquipe: [ria.disciplinas.ARQ, ria.disciplinas.PAI],
      },
    ];
    for (const escopo of escoposExtras) {
      expect(await idsNoSql(escopo), JSON.stringify(escopo)).toEqual(idsNoDominio(escopo, todos));
    }

    // Troca de equipe da disciplina ARQ: passa de equipeArq para equipeEst
    await consultar("UPDATE cde.disciplina SET equipe_id = $1 WHERE id = $2", [equipeEst, ria.disciplinas.ARQ]);
    const escopoArqDepois = await lerEscopoAtual(ria.id, arqProj);
    const escopoEstDepois = await lerEscopoAtual(ria.id, estProj);
    expect(await idsNoSql(escopoArqDepois)).toEqual(idsNoDominio(escopoArqDepois, todos));
    expect(await idsNoSql(escopoEstDepois)).toEqual(idsNoDominio(escopoEstDepois, todos));
    // Arquitetura perde acesso aos INTERNO de ARQ; Estrutura ganha acesso imediato!
    expect((await idsNoSql(escopoArqDepois)).length).toBeLessThan(contagens.arqProj);
    expect((await idsNoSql(escopoEstDepois)).length).toBeGreaterThan(contagens.estProj);
  });
});

describe("ApontamentoRepository, DocumentoRepository e Auditoria", () => {
  it("persiste, atualiza equipes visíveis, comenta, filtra, pagina e calcula pavimentos/contadores", async () => {
    const docArqEx = await gravarPrancha(ria, "ARQ", "EXECUTIVO", "ARQ-PL-F001");
    const docEstEx = await gravarPrancha(ria, "EST", "EXECUTIVO", "EST-PL-F001");

    const escopoCoord: EscopoDeApontamentos = { projetoId: ria.id, acesso: "TODOS_PROJETO" };
    const escopoEst: EscopoDeApontamentos = {
      projetoId: ria.id,
      acesso: "PROJETISTA",
      equipeId: equipeEst,
      disciplinasDaEquipe: [ria.disciplinas.EST],
    };
    const escopoHid: EscopoDeApontamentos = {
      projetoId: ria.id,
      acesso: "PROJETISTA",
      equipeId: equipeHid,
      disciplinasDaEquipe: [ria.disciplinas.HID],
    };

    const ap1 = criarAp({
      disciplinaId: ria.disciplinas.ARQ,
      documentoId: docArqEx.documento.id,
      revisaoId: docArqEx.revisao.id,
      visibilidade: "EQUIPES_SELECIONADAS",
      equipesVisiveisIds: [equipeEst],
      titulo: "Porta do hall",
      descricao: "Conferir largura",
      pavimento: "Térreo",
      local: "Hall",
      prioridade: "ALTA",
      status: "ABERTO",
      responsavelId: estProj.usuario.id,
      prazo: "2027-01-10", // vencido em HOJE = 2027-01-15
      posicao: { tipo: "PRANCHA", arquivoId: docArqEx.arquivo.id, pagina: 1, x: 0.4, y: 0.6 },
      documentoRelacionadoId: docEstEx.documento.id,
      autorId: arqProj.usuario.id,
    });
    const ap2 = criarAp({
      disciplinaId: ria.disciplinas.ARQ,
      visibilidade: "INTERNO",
      titulo: "Detalhe interno secreto",
      pavimento: "Cobertura Secreta",
      prioridade: "MEDIA",
      status: "RESOLVIDO",
      responsavelId: arqProj.usuario.id,
      autorId: ria.coordenador.usuario.id,
      prazo: "2027-01-12",
    });
    const ap3 = criarAp({
      disciplinaId: ria.disciplinas.EST,
      visibilidade: "TODAS_EQUIPES",
      titulo: "Viga V12",
      pavimento: "Subsolo",
      prioridade: "BAIXA",
      status: "ENCERRADO",
      responsavelId: estProj.usuario.id,
      autorId: ria.coordenador.usuario.id,
      prazo: "2027-01-05",
    });
    const ap4 = criarAp({
      disciplinaId: ria.disciplinas.HID,
      visibilidade: "TODAS_EQUIPES",
      titulo: "Prumada AF-01",
      pavimento: "1º Pavimento",
      prioridade: "ALTA",
      status: "EM_ANDAMENTO",
      responsavelId: hidProj.usuario.id,
      autorId: estProj.usuario.id,
      prazo: "2027-01-25",
    });

    await unitOfWork.run(async ({ apontamentos, eventos }) => {
      for (const ap of [ap1, ap2, ap3, ap4]) await apontamentos.salvar(ap);
      const comentario: ComentarioDeApontamento = {
        id: randomUUID(),
        projetoId: ria.id,
        apontamentoId: ap1.id,
        autorId: estProj.usuario.id,
        texto: "Ajustando hoje",
        criadoEm: AGORA,
      };
      await apontamentos.acrescentarComentario(comentario);
      await eventos.registrar([apontamentoCriado(ap1, { usuarioId: arqProj.usuario.id, agora: AGORA })]);
    });

    // Abrir e sincronizar equipes visíveis (adiciona HID, remove EST)
    await unitOfWork.run(async ({ apontamentos }) => {
      expect((await apontamentos.abrir(escopoEst, ap1.id))?.apontamento.equipesVisiveisIds).toEqual([equipeEst]);
      expect(await apontamentos.abrir(escopoHid, ap1.id)).toBeNull();

      await apontamentos.salvar({ ...ap1, equipesVisiveisIds: [equipeHid] });
      expect(await apontamentos.abrir(escopoEst, ap1.id)).toBeNull();
      const abertoHid = await apontamentos.abrir(escopoHid, ap1.id);
      expect(abertoHid?.apontamento.equipesVisiveisIds).toEqual([equipeHid]);
      expect(abertoHid?.comentarios).toHaveLength(1);
      // Volta para EST para seguir os testes abaixo
      await apontamentos.salvar(ap1);
    });

    // Filtros combinados e paginação em todas as ordens
    await unitOfWork.run(async ({ apontamentos }) => {
      const vencidos = await apontamentos.listar(
        escopoCoord,
        { status: "VENCIDOS", hoje: HOJE },
        { ordem: "PRAZO", sentido: "CRESCENTE", pagina: 1, porPagina: 10 },
      );
      expect(vencidos.itens.map(({ apontamento }) => apontamento.id)).toEqual([ap1.id]);

      const emAberto = await apontamentos.listar(
        escopoCoord,
        { status: "EM_ABERTO" },
        { ordem: "PRAZO", sentido: "CRESCENTE", pagina: 1, porPagina: 10 },
      );
      expect(emAberto.total).toBe(3);

      const comPrancha = await apontamentos.listar(
        escopoCoord,
        { vinculo: "COM_PRANCHA" },
        { ordem: "PRAZO", sentido: "CRESCENTE", pagina: 1, porPagina: 10 },
      );
      expect(comPrancha.itens.map(({ apontamento }) => apontamento.id)).toEqual([ap1.id]);

      const avulsos = await apontamentos.listar(
        escopoCoord,
        { vinculo: "AVULSO" },
        { ordem: "PRAZO", sentido: "CRESCENTE", pagina: 1, porPagina: 10 },
      );
      expect(avulsos.total).toBe(3);

      const porDocRelacionado = await apontamentos.listar(
        escopoCoord,
        { documentoId: docEstEx.documento.id },
        { ordem: "PRAZO", sentido: "CRESCENTE", pagina: 1, porPagina: 10 },
      );
      expect(porDocRelacionado.itens.map(({ apontamento }) => apontamento.id)).toEqual([ap1.id]);

      const porBusca = await apontamentos.listar(
        escopoCoord,
        { busca: "prumada" },
        { ordem: "PRAZO", sentido: "CRESCENTE", pagina: 1, porPagina: 10 },
      );
      expect(porBusca.itens.map(({ apontamento }) => apontamento.id)).toEqual([ap4.id]);

      // Paginação determinística sem repetir nem pular itens
      for (const ordem of ["PRAZO", "PRIORIDADE", "CRIADO_EM", "STATUS", "TITULO"] satisfies OrdemDeApontamentos[]) {
        for (const sentido of ["CRESCENTE", "DECRESCENTE"] as const) {
          const inteira = await apontamentos.listar(escopoCoord, { status: "TODOS" }, { ordem, sentido, pagina: 1, porPagina: 10 });
          const p1 = await apontamentos.listar(escopoCoord, { status: "TODOS" }, { ordem, sentido, pagina: 1, porPagina: 2 });
          const p2 = await apontamentos.listar(escopoCoord, { status: "TODOS" }, { ordem, sentido, pagina: 2, porPagina: 2 });
          expect([...p1.itens, ...p2.itens].map(({ apontamento }) => apontamento.id)).toEqual(
            inteira.itens.map(({ apontamento }) => apontamento.id),
          );
        }
      }

      // doDocumento distingue ORIGEM e RELACIONADO
      expect((await apontamentos.doDocumento(escopoCoord, docArqEx.documento.id)).map((x) => [x.apontamento.id, x.relacao])).toEqual([
        [ap1.id, "ORIGEM"],
      ]);
      expect((await apontamentos.doDocumento(escopoCoord, docEstEx.documento.id)).map((x) => [x.apontamento.id, x.relacao])).toEqual([
        [ap1.id, "RELACIONADO"],
      ]);

      // pavimentosUsados não vaza "Cobertura Secreta" (INTERNO de ARQ) para EST
      expect(await apontamentos.pavimentosUsados(escopoCoord)).toContain("Cobertura Secreta");
      expect(await apontamentos.pavimentosUsados(escopoEst)).not.toContain("Cobertura Secreta");

      // Contadores: coord criou ap2 (RESOLVIDO) => 1 pendente; est é resp de ap1 (ABERTO) => 1 pendente
      expect(await apontamentos.contarPendentes(escopoCoord, ria.coordenador.usuario.id)).toBe(1);
      expect(await apontamentos.contarPendentes(escopoEst, estProj.usuario.id)).toBe(1);
      const porProjeto = await apontamentos.contarPendentesPorProjeto([escopoCoord], ria.coordenador.usuario.id);
      expect(porProjeto.get(ria.id)).toBe(1);
    });

    // nomesDaAuditoria resolve título do apontamento
    await unitOfWork.run(async ({ eventos }) => {
      const pagina = await eventos.consultarAuditoria({ projetoId: ria.id, tipos: ["APONTAMENTO_CRIADO"], pagina: 1, porPagina: 10 });
      const nomes = await eventos.nomesDaAuditoria(ria.id, idsParaAuditoria(pagina.eventos));
      expect(nomes.apontamentos?.get(ap1.id)).toBe("Porta do hall");
    });
  });

  it("busca fase anterior mais próxima, propaga apontamento e soma imagens/reservas em espacoEmUso", async () => {
    const ante = await gravarPrancha(ria, "ARQ", "ANTEPROJETO", "ARQ-PL-F001");
    const pre = await gravarPrancha(ria, "ARQ", "PRE_EXECUTIVO", "ARQ-PL-F001");
    const exec = await gravarPrancha(ria, "ARQ", "EXECUTIVO", "ARQ-PL-F001");
    const escopoCoord: EscopoDeApontamentos = { projetoId: ria.id, acesso: "TODOS_PROJETO" };

    await unitOfWork.run(async ({ documentos, apontamentos }) => {
      expect((await documentos.semEscopo.documentoNaFaseAnterior(ria.id, "ARQ-PL-F001", "EXECUTIVO"))?.id).toBe(pre.documento.id);
      expect((await documentos.semEscopo.documentoNaFaseAnterior(ria.id, "ARQ-PL-F001", "PRE_EXECUTIVO"))?.id).toBe(ante.documento.id);
      expect(await documentos.semEscopo.documentoNaFaseAnterior(ria.id, "ARQ-PL-F001", "ANTEPROJETO")).toBeNull();

      const ap = criarAp({
        disciplinaId: ria.disciplinas.ARQ,
        documentoId: ante.documento.id,
        revisaoId: ante.revisao.id,
        visibilidade: "TODAS_EQUIPES",
      });
      await apontamentos.salvar(ap);
      await apontamentos.seguirParaFase(ria.id, [ap.id], pre.documento.id, AGORA);
      // Idempotente
      await apontamentos.seguirParaFase(ria.id, [ap.id], pre.documento.id, AGORA);
      await apontamentos.seguirParaFase(ria.id, [ap.id], exec.documento.id, AGORA);

      const noExec = await apontamentos.doDocumento(escopoCoord, exec.documento.id);
      expect(noExec.map(({ apontamento, relacao }) => [apontamento.id, relacao])).toEqual([[ap.id, "FASE_SEGUINTE"]]);
      const emAbertoPre = await apontamentos.semEscopo.emAbertoDoDocumento(pre.documento.id);
      expect(emAbertoPre.map(({ id }) => id)).toEqual([ap.id]);

      // Espaço em uso: 3 arquivos de 250 bytes = 750 bytes iniciais
      const espacoInicial = await documentos.semEscopo.espacoEmUso(AGORA);
      expect(espacoInicial).toBe(750);

      // Reserva válida de imagem (+400) + reserva vencida (+999, ignorada) + imagem confirmada (+600)
      const envioValido: EnvioDeImagem = {
        id: randomUUID(),
        projetoId: ria.id,
        apontamentoId: ap.id,
        autorId: arqProj.usuario.id,
        formato: "PNG",
        tamanho: 400,
        sha256: HASH,
        md5: MD5,
        nomeOriginal: "p1.png",
        situacao: "AGUARDANDO",
        motivoDaRecusa: null,
        imagemId: null,
        validoAte: diasDepois(1),
        criadoEm: AGORA,
      };
      const envioExpirado: EnvioDeImagem = {
        ...envioValido,
        id: randomUUID(),
        tamanho: 999,
        validoAte: new Date(AGORA.getTime() - 1000),
      };
      const imagem: ImagemDeApontamento = {
        id: randomUUID(),
        projetoId: ria.id,
        apontamentoId: ap.id,
        formato: "PNG",
        tamanho: 600,
        sha256: HASH,
        nomeOriginal: "img.png",
        chaveStorage: chaveDefinitivaDeImagem({ id: randomUUID(), projetoId: ria.id }),
        autorId: arqProj.usuario.id,
        criadoEm: AGORA,
      };
      await apontamentos.salvarEnvioImagem(envioValido);
      await apontamentos.salvarEnvioImagem(envioExpirado);
      await apontamentos.acrescentarImagem(imagem);

      expect(await apontamentos.espacoDeImagensEmUso(AGORA)).toBe(1000);
      expect(await documentos.semEscopo.espacoEmUso(AGORA)).toBe(1750);

      // Remover imagem libera o espaço
      const removida = await apontamentos.removerImagem(ria.id, ap.id, imagem.id);
      expect(removida?.id).toBe(imagem.id);
      expect(await apontamentos.espacoDeImagensEmUso(AGORA)).toBe(400);
      expect(await documentos.semEscopo.espacoEmUso(AGORA)).toBe(1150);
    });
  });

  it("salva e lê destinos do pedido em lote", async () => {
    const doc = await gravarPrancha(ria, "ARQ", "EXECUTIVO", "ARQ-PL-F001", "WIP");
    const submissaoId = randomUUID();
    const ap1 = criarAp({ disciplinaId: ria.disciplinas.ARQ, documentoId: doc.documento.id, revisaoId: doc.revisao.id, visibilidade: "INTERNO" });
    const ap2 = criarAp({ disciplinaId: ria.disciplinas.ARQ, documentoId: doc.documento.id, revisaoId: doc.revisao.id, visibilidade: "INTERNO" });

    const destinos: DestinoDeApontamentoNoPedido[] = [
      { apontamentoId: ap1.id, destino: "RESOLVER" },
      {
        apontamentoId: ap2.id,
        destino: "LIBERAR_VISIBILIDADE",
        novaVisibilidade: "EQUIPES_SELECIONADAS",
        novasEquipesIds: [equipeEst, equipeHid],
        novoResponsavelId: estProj.usuario.id,
      },
    ];

    await unitOfWork.run(async ({ documentos, apontamentos }) => {
      await documentos.salvarSubmissao({
        id: submissaoId,
        projetoId: ria.id,
        revisaoId: doc.revisao.id,
        versao: 1,
        situacao: "PENDENTE",
        oQueMudou: null,
        pedidaPor: arqProj.usuario.id,
        pedidaEm: AGORA,
        decididaPor: null,
        decididaEm: null,
        motivo: null,
      });
      await apontamentos.salvar(ap1);
      await apontamentos.salvar(ap2);
      await apontamentos.salvarDestinosDoPedido(ria.id, submissaoId, destinos);

      const lidos = await apontamentos.destinosDoPedido(submissaoId);
      expect(lidos).toHaveLength(2);
      expect(lidos).toEqual(expect.arrayContaining(destinos));

      const emLote = await apontamentos.destinosDosPedidos([submissaoId]);
      expect(emLote.get(submissaoId)).toEqual(lidos);
    });
  });

  it("storage local aceita chaves de imagem (pendentes/imagens/{id} -> projetos/{projetoId}/imagens/{id})", async () => {
    const aberto = await abrirArmazenamentoLocal();
    try {
      const envioId = randomUUID();
      const origem = chaveDoPendenteDeImagem({ id: envioId });
      const destino = chaveDefinitivaDeImagem({ id: envioId, projetoId: ria.id });
      const conteudo = "conteudo-png-simulado";
      const md5 = resumo("md5", conteudo);

      const ticket = await aberto.storage.createUploadTicket({
        chave: origem,
        tipoDeConteudo: "image/png",
        tamanho: Buffer.byteLength(conteudo),
        md5,
        validadeEmSegundos: 60,
      });
      expect((await transferir(ticket, conteudo)).status).toBe(200);
      expect(await aberto.storage.getObjectMetadata(origem)).toEqual({
        tamanho: Buffer.byteLength(conteudo),
        etag: md5,
      });

      expect(
        await aberto.storage.promoteObject({
          origem,
          destino,
          etag: md5,
          nomeParaDownload: "detalhe.png",
          tipoDeConteudo: "image/png",
        }),
      ).toBe(true);
      await aberto.storage.discardObject(origem);

      const urlLeitura = await aberto.storage.createDownloadUrl(destino, 60);
      const resposta = await fetch(urlLeitura);
      expect(resposta.status).toBe(200);
      expect(resposta.headers.get("content-type")).toBe("image/png");
      expect(await resposta.text()).toBe(conteudo);

      await aberto.storage.discardObject(destino);
      expect(await aberto.storage.getObjectMetadata(destino)).toBeNull();
    } finally {
      await aberto.encerrar();
    }
  });
});
