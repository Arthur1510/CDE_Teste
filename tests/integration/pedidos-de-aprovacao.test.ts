import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { EstadoDaRevisao } from "@/core/domain/documento";
import { ErroDeDominio, naoEncontrado } from "@/core/domain/erros";
import type { IUnitOfWork, Repositorios } from "@/core/ports/unit-of-work";
import { alterarMembro, removerMembro } from "@/core/use-cases/alterar-membro";
import { conferirLote } from "@/core/use-cases/conferir-lote";
import { confirmarEnvio } from "@/core/use-cases/confirmar-envio";
import type { Contexto } from "@/core/use-cases/contexto";
import { aprovarPedido, devolverPedido } from "@/core/use-cases/decidir-pedido";
import { alterarDisciplina } from "@/core/use-cases/gerenciar-disciplinas";
import { moverDocumento } from "@/core/use-cases/mover-documento";
import { criarSubpasta } from "@/core/use-cases/organizar-subpastas";
import { cancelarPedido, pedirAprovacao } from "@/core/use-cases/pedir-aprovacao";
import { retomarRevisao } from "@/core/use-cases/retomar-revisao";
import { AGORA, codigoDoErro, diasDepois, type MontagemDeProjeto, type Pessoa } from "../apoio/cenario";
import { usarArmazenamento } from "../apoio/envio";
import { usarBancoDeTeste } from "./apoio/banco-de-teste";

const { consultar, fotografar, unitOfWork, cenario } = usarBancoDeTeste();
const { aberto, contextoDe, transferido, confirmar, enviar } = usarArmazenamento();

const CODIGO = "RIA-ARQ-EX-PL-F001";
const INEXISTENTE = naoEncontrado().dados;
const nomeDe = (final: string) => `${CODIGO}-${final}`;

let ria: MontagemDeProjeto;
let rafael: Pessoa;
let ana: Pessoa & { membroId: string };
let bia: Pessoa & { membroId: string };
let edu: Pessoa & { membroId: string };
let obra: Pessoa;
let leitor: Pessoa;
let liberado: Pessoa & { membroId: string };
let equipes: Record<"arquitetura" | "estrutura", string>;

beforeEach(async () => {
  ria = await cenario.projeto("RIA");
  rafael = ria.coordenador;
  equipes = {
    arquitetura: (await cenario.equipe(ria, "Arquitetura", ["ARQ", "PAI"])).id,
    estrutura: (await cenario.equipe(ria, "Estrutura", ["EST"])).id,
  };
  ana = await cenario.membro(ria, "ana", "PROJETISTA", equipes.arquitetura);
  bia = await cenario.membro(ria, "bia", "PROJETISTA", equipes.arquitetura);
  edu = await cenario.membro(ria, "edu", "PROJETISTA", equipes.estrutura);
  obra = await cenario.membro(ria, "obra", "OBRA");
  leitor = await cenario.membro(ria, "leitor", "LEITOR");
  liberado = await cenario.membro(ria, "liberado", "PROJETISTA", equipes.estrutura);
});

const recusa = async (acao: Promise<unknown>) =>
  acao.then(
    () => "SEM ERRO",
    (erro: unknown) => (erro instanceof ErroDeDominio ? erro.dados : erro),
  );
const conflito = (mensagem: string) => ({ codigo: "CONFLITO", mensagem });

type OutrosDados = Omit<Parameters<typeof enviar>[1], "projetoId" | "nome">;
const mandar = (final: string, outros: OutrosDados = {}, pessoa: Pessoa = ana) =>
  enviar(pessoa, { projetoId: ria.id, nome: nomeDe(final), ...outros });
const preparar = (final: string, pessoa: Pessoa = ana) => transferido(pessoa, { projetoId: ria.id, nome: nomeDe(final) });

interface Alvo {
  readonly documentoId: string;
  readonly numero?: number;
  readonly versao?: number;
  readonly oQueMudou?: string;
}
const pedir = (alvo: Alvo, contexto: Contexto = ana.em()) =>
  pedirAprovacao(contexto, { projetoId: ria.id, numero: 0, versao: 1, ...alvo });
const doPedido = (submissaoId: string) => ({ projetoId: ria.id, submissaoId });
const cancelar = (submissaoId: string, contexto: Contexto = ana.em()) => cancelarPedido(contexto, doPedido(submissaoId));
const aprovar = (submissaoId: string, contexto: Contexto = rafael.em()) => aprovarPedido(contexto, doPedido(submissaoId));
const devolver = (submissaoId: string, contexto: Contexto = rafael.em(), motivo = "Falta a cota do eixo B") =>
  devolverPedido(contexto, { ...doPedido(submissaoId), motivo });

const idDaRevisao = async (documentoId: string, numero: number): Promise<string> =>
  (await consultar<{ id: string }>("SELECT id FROM cde.revisao WHERE documento_id = $1 AND numero = $2", [documentoId, numero]))[0].id;
const retomar = async (documentoId: string, numero: number, pessoa: Pessoa = ana) =>
  retomarRevisao(pessoa.em(), { projetoId: ria.id, documentoId, revisaoId: await idDaRevisao(documentoId, numero) });

/** Como `R01 WIP v2`. */
const estados = async (documentoId: string) =>
  (
    await consultar("SELECT numero, estado, versao_atual AS versao FROM cde.revisao WHERE documento_id = $1 ORDER BY numero", [
      documentoId,
    ])
  ).map(({ numero, estado, versao }) => `R0${numero} ${estado} v${versao}`);
/** Como `R01 v2 PDF`. */
const arquivos = async () =>
  (
    await consultar(
      `SELECT r.numero, a.versao_interna AS versao, a.formato FROM cde.arquivo a JOIN cde.revisao r ON r.id = a.revisao_id
       ORDER BY r.numero, a.versao_interna, a.formato`,
    )
  ).map(({ numero, versao, formato }) => `R0${numero} v${versao} ${formato}`);
const submissao = async (id: string) => (await consultar("SELECT * FROM cde.submissao WHERE id = $1", [id]))[0];
const situacoes = async () =>
  (await consultar("SELECT situacao FROM cde.submissao ORDER BY pedida_em, id")).map(({ situacao }) => situacao);

const DO_FLUXO = ["APROVACAO_PEDIDA", "PEDIDO_CANCELADO", "PEDIDO_DEVOLVIDO", "REVISAO_COMPARTILHADA", "REVISAO_ARQUIVADA"];
const eventos = () =>
  consultar(
    `SELECT tipo, projeto_id, ator_usuario_id AS quem, alvo_tipo, alvo_id, antes, depois, ocorrido_em AS quando
     FROM cde.evento WHERE tipo = ANY($1) ORDER BY id`,
    [DO_FLUXO],
  );
const fato = (tipo: string, { usuario }: Pessoa, documentoId: string, depois: object, quando = AGORA) => ({
  tipo,
  projeto_id: ria.id,
  quem: usuario.id,
  alvo_tipo: "DOCUMENTO",
  alvo_id: documentoId,
  antes: null,
  depois,
  quando,
});

/** Direto no banco, também do `WIP`. O caminho da aplicação está em publicacao-e-lote.test.ts. */
const publicar = (documentoId: string, numero: number) =>
  consultar(
    `UPDATE cde.revisao SET estado = 'PUBLICADO', publicada_em = $3, publicada_por = $4, ressalvas = 'Conferir o shaft',
       compartilhada_em = coalesce(compartilhada_em, $3)
     WHERE documento_id = $1 AND numero = $2`,
    [documentoId, numero, AGORA, rafael.usuario.id],
  );

const liberar = (...liberados: ("WIP" | "COMPARTILHADO")[]) =>
  unitOfWork.run(({ projetos }) =>
    projetos.salvarLiberacao({
      id: randomUUID(),
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      fase: null,
      pastaId: null,
      para: { tipo: "MEMBRO", id: liberado.membroId },
      estados: liberados,
      validoAte: null,
      liberadaPor: rafael.usuario.id,
      criadaEm: AGORA,
      encerradaEm: null,
    }),
  );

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
const caindo = (pessoa: Pessoa) => ({ ...pessoa.em(), unitOfWork: caindoNoEvento });

describe("cada mudança com o seu evento (F03, C15)", () => {
  it("pedir cria o pedido pendente, com o texto, e a revisão segue como estava", async () => {
    await mandar("R00.pdf");
    const { documentoId } = await mandar("R00.pdf");
    const { submissaoId } = await pedir({ documentoId, versao: 2, oQueMudou: "  Escada\r\nnova " }, ana.em(diasDepois(1)));
    const revisaoId = await idDaRevisao(documentoId, 0);
    expect(await submissao(submissaoId)).toEqual({
      id: submissaoId,
      projeto_id: ria.id,
      revisao_id: revisaoId,
      versao: 2,
      situacao: "PENDENTE",
      o_que_mudou: "Escada\nnova",
      pedida_por: ana.usuario.id,
      pedida_em: diasDepois(1),
      decidida_por: null,
      decidida_em: null,
      motivo: null,
    });
    expect(await estados(documentoId)).toEqual(["R00 WIP v2"]);
    const depois = { revisaoId, codigo: CODIGO, numero: 0, submissaoId, versao: 2, oQueMudou: "Escada\nnova" };
    expect(await eventos()).toEqual([fato("APROVACAO_PEDIDA", ana, documentoId, depois, diasDepois(1))]);
  });

  it("cancelar encerra o pedido, também o de outra pessoa da equipe", async () => {
    const { documentoId } = await mandar("R00.pdf");
    const { submissaoId } = await pedir({ documentoId });
    const antes = await submissao(submissaoId);
    await cancelar(submissaoId, bia.em(diasDepois(1)));
    expect(await submissao(submissaoId)).toEqual({
      ...antes,
      situacao: "CANCELADA",
      decidida_por: bia.usuario.id,
      decidida_em: diasDepois(1),
    });
    expect(await estados(documentoId)).toEqual(["R00 WIP v1"]);
    const depois = { revisaoId: antes.revisao_id, codigo: CODIGO, numero: 0, submissaoId, versao: 1 };
    expect((await eventos()).slice(1)).toEqual([fato("PEDIDO_CANCELADO", bia, documentoId, depois, diasDepois(1))]);
  });

  it("devolver grava o motivo, e a revisão segue em WIP", async () => {
    const { documentoId } = await mandar("R00.pdf");
    const { submissaoId } = await pedir({ documentoId });
    const antes = await submissao(submissaoId);
    await devolver(submissaoId, rafael.em(diasDepois(1)), " Falta a cota\tdo eixo B\r\nRever a escada ");
    const motivo = "Falta a cota do eixo B\nRever a escada";
    expect(await submissao(submissaoId)).toEqual({
      ...antes,
      situacao: "DEVOLVIDA",
      decidida_por: rafael.usuario.id,
      decidida_em: diasDepois(1),
      motivo,
    });
    expect(await estados(documentoId)).toEqual(["R00 WIP v1"]);
    const daRevisao = { revisaoId: antes.revisao_id, codigo: CODIGO, numero: 0 };
    const depois = { ...daRevisao, submissaoId, versao: 1, motivo, conteudoProprio: false };
    expect((await eventos()).slice(1)).toEqual([fato("PEDIDO_DEVOLVIDO", rafael, documentoId, depois, diasDepois(1))]);
  });

  it("aprovar compartilha a revisão e arquiva só a compartilhada anterior, cada coisa com o seu evento", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await publicar(documentoId, 0);
    await mandar("R01.pdf");
    await aprovar((await pedir({ documentoId, numero: 1 })).submissaoId);
    // Sem nenhuma compartilhada antes, nada foi arquivado.
    expect((await eventos()).map(({ tipo }) => tipo)).toEqual(["APROVACAO_PEDIDA", "REVISAO_COMPARTILHADA"]);
    await mandar("R02.pdf");
    const { submissaoId } = await pedir({ documentoId, numero: 2 });
    const revisoes = () => consultar("SELECT * FROM cde.revisao WHERE documento_id = $1 ORDER BY numero", [documentoId]);
    const [r00, r01, r02] = await revisoes();
    const pedido = await submissao(submissaoId);
    await aprovar(submissaoId, rafael.em(diasDepois(1)));

    expect(await estados(documentoId)).toEqual(["R00 PUBLICADO v1", "R01 ARQUIVADO v1", "R02 COMPARTILHADO v1"]);
    // A publicada não muda, e a arquivada mantém a data em que circulou.
    expect(await revisoes()).toEqual([
      r00,
      { ...r01, estado: "ARQUIVADO" },
      { ...r02, estado: "COMPARTILHADO", compartilhada_em: diasDepois(1) },
    ]);
    expect(r01.compartilhada_em).toEqual(AGORA);
    expect(await submissao(submissaoId)).toEqual({
      ...pedido,
      situacao: "APROVADA",
      decidida_por: rafael.usuario.id,
      decidida_em: diasDepois(1),
    });

    const da = ({ id, codigo, numero }: typeof r00) => ({ revisaoId: id, codigo, numero });
    const compartilhou = { ...da(r02), submissaoId, versao: 1, conteudoProprio: false };
    const arquivou = { ...da(r01), substituidaPor: da(r02), saiuDe: "COMPARTILHADO" };
    expect((await eventos()).slice(3)).toEqual([
      fato("REVISAO_COMPARTILHADA", rafael, documentoId, compartilhou, diasDepois(1)),
      fato("REVISAO_ARQUIVADA", rafael, documentoId, arquivou, diasDepois(1)),
    ]);
  });

  it("se a gravação falha, nada muda, e repetir conclui", async () => {
    const { documentoId } = await mandar("R00.pdf");
    const nadaMudaCom = async (acao: () => Promise<unknown>) => {
      const antes = await fotografar();
      await expect(acao()).rejects.toThrow("caiu");
      expect(await fotografar()).toEqual(antes);
    };
    await nadaMudaCom(() => pedir({ documentoId }, caindo(ana)));
    const primeiro = await pedir({ documentoId });
    await nadaMudaCom(() => cancelar(primeiro.submissaoId, caindo(ana)));
    await nadaMudaCom(() => devolver(primeiro.submissaoId, caindo(rafael)));
    await aprovar(primeiro.submissaoId);

    // Com uma compartilhada a arquivar, três linhas já tinham mudado quando o evento falhou.
    await mandar("R01.pdf");
    const segundo = await pedir({ documentoId, numero: 1 });
    await nadaMudaCom(() => aprovar(segundo.submissaoId, caindo(rafael)));
    expect(await estados(documentoId)).toEqual(["R00 COMPARTILHADO v1", "R01 WIP v1"]);
    await aprovar(segundo.submissaoId);
    expect(await estados(documentoId)).toEqual(["R00 ARQUIVADO v1", "R01 COMPARTILHADO v1"]);
  });
});

describe("pedir (F03, C16)", () => {
  it("repetir, da mesma pessoa e versão, devolve o mesmo resultado, sem outro pedido nem evento", async () => {
    const { documentoId } = await mandar("R00.pdf");
    const primeiro = await pedir({ documentoId, oQueMudou: "Escada nova" });
    const antes = await fotografar();
    expect(await pedir({ documentoId, oQueMudou: "Escada nova" }, ana.em(diasDepois(1)))).toEqual(primeiro);
    expect(await pedir({ documentoId })).toEqual(primeiro);
    expect(await fotografar()).toEqual(antes);
  });

  it("outra pessoa da equipe, ou outra versão, é CONFLITO", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await pedir({ documentoId });
    const antes = await fotografar();
    const jaEspera = conflito("A R00 já espera a decisão da coordenação.");
    expect(await recusa(pedir({ documentoId }, bia.em()))).toEqual(jaEspera);
    expect(await recusa(pedir({ documentoId, versao: 2 }))).toEqual(jaEspera);
    expect(await fotografar()).toEqual(antes);
  });

  it("depois de cancelado ou devolvido, é um pedido novo, mesmo sem mudar nada; depois de aprovado, é CONFLITO", async () => {
    const { documentoId } = await mandar("R00.pdf");
    const ids: string[] = [];
    for (const [dia, encerrar] of [cancelar, devolver, aprovar].entries()) {
      const { submissaoId } = await pedir({ documentoId }, ana.em(diasDepois(dia)));
      ids.push(submissaoId);
      await encerrar(submissaoId);
    }
    expect(new Set(ids).size).toBe(3);
    expect(await situacoes()).toEqual(["CANCELADA", "DEVOLVIDA", "APROVADA"]);
    expect(await recusa(pedir({ documentoId }))).toEqual(
      conflito("Só se pede aprovação de uma revisão em WIP, e a R00 não está em WIP."),
    );
  });

  it("a versão que a pessoa via precisa ser a atual, e um texto inválido é recusado no campo", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R00.pdf");
    const antes = await fotografar();
    expect(await recusa(pedir({ documentoId, versao: 1 }))).toEqual(
      conflito("A R00 mudou, e a versão atual é a v2. Confira-a antes de pedir aprovação."),
    );
    const longo = pedir({ documentoId, versao: 2, oQueMudou: "a".repeat(1001) });
    expect(await recusa(longo)).toMatchObject({ codigo: "INVALIDO", campo: "oQueMudou" });
    expect(await fotografar()).toEqual(antes);
  });
});

describe("congelamento (F03, C17)", () => {
  const ENVIAR = "A R01 espera a decisão da coordenação. Cancele o pedido para enviar outro arquivo.";
  const RETOMAR = "A R01 espera a decisão da coordenação. Cancele o pedido para retomar uma revisão.";

  it.each(["R01.pdf", "R01.dwg", "R02.pdf"])(
    "um envio de %s iniciado antes do pedido é recusado ao confirmar, sem deixar arquivo",
    async (final) => {
      const { documentoId } = await mandar("R00.pdf");
      await mandar("R01.pdf");
      const iniciado = await preparar(final);
      const { submissaoId } = await pedir({ documentoId, numero: 1 });
      const [antes, gravados] = [await estados(documentoId), await arquivos()];
      const enviados = () => consultar("SELECT id FROM cde.evento WHERE tipo IN ('ARQUIVO_ENVIADO', 'REVISAO_ARQUIVADA')");
      const eventosAntes = await enviados();

      expect(await recusa(confirmar(ana, iniciado))).toEqual(conflito(ENVIAR));
      expect([await estados(documentoId), await arquivos()]).toEqual([antes, gravados]);
      expect(await enviados()).toEqual(eventosAntes);
      expect(await submissao(submissaoId)).toMatchObject({ situacao: "PENDENTE" });
      expect(
        await consultar("SELECT situacao, motivo_da_recusa AS motivo, arquivo_id FROM cde.envio WHERE id = $1", [iniciado.envioId]),
      ).toEqual([{ situacao: "RECUSADO", motivo: ENVIAR, arquivo_id: null }]);
      for (const chave of [`pendentes/${iniciado.envioId}`, `projetos/${ria.id}/${iniciado.envioId}`]) {
        expect(await aberto().emDisco.ler(chave), chave).toBeNull();
      }
    },
  );

  it("um pedido feito enquanto o arquivo era copiado também vale", async () => {
    const { documentoId } = await mandar("R00.pdf");
    const iniciado = await preparar("R00.dwg");
    const { storage } = aberto();
    const armazenamento = {
      createUploadTicket: storage.createUploadTicket.bind(storage),
      getObjectMetadata: storage.getObjectMetadata.bind(storage),
      createDownloadUrl: storage.createDownloadUrl.bind(storage),
      discardObject: storage.discardObject.bind(storage),
      async promoteObject(pedido: Parameters<typeof storage.promoteObject>[0]) {
        const copiado = await storage.promoteObject(pedido);
        await pedir({ documentoId });
        return copiado;
      },
    };
    expect(await recusa(confirmarEnvio(contextoDe(ana, { armazenamento }), iniciado))).toEqual(
      conflito(ENVIAR.replace("R01", "R00")),
    );
    expect(await arquivos()).toEqual(["R00 v1 PDF"]);
    expect(await aberto().emDisco.ler(`projetos/${ria.id}/${iniciado.envioId}`)).toBeNull();
  });

  it("um envio novo é recusado já na conferência e ao iniciar, sem reservar nada", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R01.pdf");
    await pedir({ documentoId, numero: 1 });
    const antes = await fotografar();
    for (const final of ["R01.dwg", "R02.pdf"]) {
      const lote = { projetoId: ria.id, arquivos: [{ nome: nomeDe(final), tamanho: 1 }] };
      const [linha] = await conferirLote(contextoDe(ana), lote);
      expect(linha.problemas, final).toEqual([{ campo: "NOME", mensagem: ENVIAR }]);
      expect(await recusa(preparar(final)), final).toMatchObject({ mensagem: ENVIAR });
    }
    expect(await fotografar()).toEqual(antes);
  });

  it("nenhuma revisão do documento é retomada, e a que não voltaria de qualquer modo diz o próprio motivo", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R01.pdf");
    await pedir({ documentoId, numero: 1 });
    const antes = await fotografar();
    expect(await recusa(retomar(documentoId, 0))).toEqual(conflito(RETOMAR));
    expect(await recusa(retomar(documentoId, 1))).toEqual(
      conflito("Só uma revisão arquivada pode ser retomada, e a R01 não está em Arquivado."),
    );
    expect(await fotografar()).toEqual(antes);
  });

  it("mover o documento funciona, e outro documento segue recebendo arquivos", async () => {
    const { documentoId } = await mandar("R00.pdf");
    const { submissaoId } = await pedir({ documentoId });
    const lugar = { projetoId: ria.id, disciplinaId: ria.disciplinas.ARQ, fase: "EXECUTIVO", maeId: null } as const;
    await criarSubpasta(ana.em(), { ...lugar, nome: "Plantas" });
    const [{ id: destinoId }] = await consultar<{ id: string }>("SELECT id FROM cde.pasta");
    await moverDocumento(ana.em(), { projetoId: ria.id, documentoId, destinoId });
    expect(await consultar("SELECT pasta_id FROM cde.documento WHERE id = $1", [documentoId])).toEqual([{ pasta_id: destinoId }]);
    expect(await submissao(submissaoId)).toMatchObject({ situacao: "PENDENTE" });
    await expect(enviar(ana, { projetoId: ria.id, nome: "RIA-ARQ-EX-PL-F002-R00.pdf" })).resolves.toMatchObject({ numero: 0 });
  });

  it("quem perdeu a disciplina e confirma um envio já iniciado recebe o mesmo com e sem pedido pendente (C26)", async () => {
    const folhas = ["F001", "F002"].map((folha) => `RIA-ARQ-EX-PL-${folha}`);
    const enviados = [];
    for (const folha of folhas) enviados.push(await enviar(ana, { projetoId: ria.id, nome: `${folha}-R00.pdf` }));
    const iniciados = [];
    for (const folha of folhas) iniciados.push(await transferido(ana, { projetoId: ria.id, nome: `${folha}-R00.dwg` }));
    const origem = { codigo: "ARQ", nome: "Arquitetura", equipeId: equipes.arquitetura };
    await alterarDisciplina(rafael.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      ...origem,
      equipeId: equipes.estrutura,
      origem,
    });
    const { submissaoId } = await pedir({ documentoId: enviados[1].documentoId }, edu.em());

    const [semPedido, comPedido] = [await recusa(confirmar(ana, iniciados[0])), await recusa(confirmar(ana, iniciados[1]))];
    expect(comPedido).toEqual(semPedido);
    // A mensagem é a da permissão: ela é conferida antes de qualquer coisa que dependa das revisões.
    expect(semPedido).toEqual(conflito("Só os projetistas da equipe da disciplina enviam arquivos dela."));
    expect(await submissao(submissaoId)).toMatchObject({ situacao: "PENDENTE" });
    expect(await arquivos()).toEqual(["R00 v1 PDF", "R00 v1 PDF"]);
  });

  it("o motivo não chega a quem não envia: a resposta é a mesma sem pedido, pendente, cancelado ou devolvido (C26)", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R01.pdf");
    await liberar("WIP", "COMPARTILHADO");
    const respostas = async () => {
      const cada: Record<string, unknown> = {};
      for (const [quem, pessoa] of Object.entries({ rafael, edu, obra, leitor, liberado })) {
        const lote = { projetoId: ria.id, arquivos: [{ nome: nomeDe("R01.pdf"), tamanho: 1 }] };
        cada[quem] = [
          await recusa(retomar(documentoId, 0, pessoa)),
          await recusa(retomar(documentoId, 1, pessoa)),
          await recusa(preparar("R01.dwg", pessoa)),
          await conferirLote(contextoDe(pessoa), lote).catch((erro: ErroDeDominio) => erro.dados),
        ];
      }
      return cada;
    };
    const semPedido = await respostas();
    const { submissaoId } = await pedir({ documentoId, numero: 1 });
    expect(await respostas(), "pendente").toEqual(semPedido);
    await cancelar(submissaoId);
    expect(await respostas(), "cancelado").toEqual(semPedido);
    await devolver((await pedir({ documentoId, numero: 1 }, ana.em(diasDepois(1)))).submissaoId);
    expect(await respostas(), "devolvido").toEqual(semPedido);
    expect(JSON.stringify(semPedido)).toContain("NEGADO");
  });
});

describe("destravar (F03, C18)", () => {
  /** Com a R00 arquivada, para poder ser retomada. */
  async function comPedido() {
    const { documentoId } = await mandar("R00.pdf");
    await mandar("R01.pdf");
    const { submissaoId } = await pedir({ documentoId, numero: 1 });
    expect(await codigoDoErro(retomar(documentoId, 0))).toBe("CONFLITO");
    expect(await codigoDoErro(preparar("R01.dwg"))).not.toBeNull();
    return { documentoId, submissaoId };
  }

  it.each([
    // Só a devolução encerra a versão que a coordenação avaliou.
    ["cancelar", cancelar, 1],
    ["devolver", devolver, 2],
  ] as const)("%s volta a aceitar a mesma revisão, a seguinte e a retomada", async (_, encerrar, versao) => {
    const { documentoId, submissaoId } = await comPedido();
    await encerrar(submissaoId);
    expect(await mandar("R01.dwg")).toMatchObject({ numero: 1, versaoInterna: versao });
    expect(await arquivos()).toEqual(["R00 v1 PDF", "R01 v1 PDF", `R01 v${versao} DWG`].toSorted());
    await retomar(documentoId, 0);
    expect(await estados(documentoId)).toEqual(["R00 WIP v1", `R01 ARQUIVADO v${versao}`]);
    expect(await mandar("R02.pdf")).toMatchObject({ numero: 2, versaoInterna: 1 });
  });

  it.each([["cancelar", cancelar], ["devolver", devolver]] as const)(
    "%s deixa concluir um envio que começou antes do pedido",
    async (_, encerrar) => {
      const { documentoId } = await mandar("R00.pdf");
      const iniciado = await preparar("R01.pdf");
      const { submissaoId } = await pedir({ documentoId });
      await encerrar(submissaoId);
      expect(await confirmar(ana, iniciado)).toMatchObject({ numero: 1, versaoInterna: 1 });
      expect(await estados(documentoId)).toEqual(["R00 ARQUIVADO v1", "R01 WIP v1"]);
    },
  );

  it("a versão devolvida não recebe mais nada, também se um novo pedido foi feito e cancelado", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await devolver((await pedir({ documentoId })).submissaoId);
    await cancelar((await pedir({ documentoId }, ana.em(diasDepois(1)))).submissaoId);
    expect(await mandar("R00.dwg")).toMatchObject({ versaoInterna: 2 });
    // Aberta a versão nova, ela completa os formatos como qualquer outra.
    expect(await mandar("R00.pdf")).toMatchObject({ versaoInterna: 2 });
    expect(await estados(documentoId)).toEqual(["R00 WIP v2"]);
    await aprovar((await pedir({ documentoId, versao: 2 }, ana.em(diasDepois(2)))).submissaoId);
    expect(await estados(documentoId)).toEqual(["R00 COMPARTILHADO v2"]);
  });

  it("depois de aprovada, o documento recebe a revisão seguinte, e só ela", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await aprovar((await pedir({ documentoId })).submissaoId);
    expect(await recusa(preparar("R00.dwg"))).toMatchObject({ mensagem: expect.stringContaining("Use R01") });
    await mandar("R01.pdf");
    expect(await estados(documentoId)).toEqual(["R00 COMPARTILHADO v1", "R01 WIP v1"]);
  });
});

describe("decidir", () => {
  it("o pedido já decidido não aceita outra decisão nem cancelamento, e a resposta diz o que houve e quem foi", async () => {
    const { documentoId } = await mandar("R00.pdf");
    const casos = [
      ["Pedido já cancelado por bia.", (id: string) => cancelar(id, bia.em())],
      ["Já devolvida por coord-ria.", (id: string) => devolver(id)],
      ["Já aprovada por coord-ria.", (id: string) => aprovar(id)],
    ] as const;
    for (const [dia, [mensagem, decidir]] of casos.entries()) {
      const { submissaoId } = await pedir({ documentoId }, ana.em(diasDepois(dia)));
      await decidir(submissaoId);
      const antes = await fotografar();
      for (const outra of [aprovar(submissaoId), devolver(submissaoId), cancelar(submissaoId)]) {
        expect(await recusa(outra)).toEqual(conflito(mensagem));
      }
      expect(await fotografar()).toEqual(antes);
    }
  });

  it("diz o nome também de quem já saiu do projeto", async () => {
    const { documentoId } = await mandar("R00.pdf");
    const { submissaoId } = await pedir({ documentoId });
    await cancelar(submissaoId, bia.em());
    await removerMembro(rafael.em(), { projetoId: ria.id, membroId: bia.membroId });
    expect(await recusa(aprovar(submissaoId))).toEqual(conflito("Pedido já cancelado por bia."));
  });

  it("devolver sem motivo, ou com um inválido, é INVALIDO, e nada muda", async () => {
    const { documentoId } = await mandar("R00.pdf");
    const { submissaoId } = await pedir({ documentoId });
    const antes = await fotografar();
    for (const motivo of ["", " \n\t ", "a".repeat(1001), "a\u0000"]) {
      expect(await recusa(devolver(submissaoId, rafael.em(), motivo))).toMatchObject({ codigo: "INVALIDO", campo: "motivo" });
    }
    expect(await fotografar()).toEqual(antes);
  });

  it("trocar a equipe da disciplina passa o pedido à nova; a saída de quem pediu não o afeta", async () => {
    const { documentoId } = await mandar("R00.pdf");
    const { submissaoId } = await pedir({ documentoId });
    await removerMembro(rafael.em(), { projetoId: ria.id, membroId: ana.membroId });
    const origem = { codigo: "ARQ", nome: "Arquitetura", equipeId: equipes.arquitetura };
    await alterarDisciplina(rafael.em(), {
      projetoId: ria.id,
      disciplinaId: ria.disciplinas.ARQ,
      ...origem,
      equipeId: equipes.estrutura,
      origem,
    });
    expect(await submissao(submissaoId)).toMatchObject({ situacao: "PENDENTE" });
    expect(await recusa(cancelar(submissaoId, bia.em()))).toEqual(INEXISTENTE);
    await cancelar(submissaoId, edu.em());
    const { submissaoId: novo } = await pedir({ documentoId }, edu.em(diasDepois(1)));
    await aprovar(novo);
    expect(await estados(documentoId)).toEqual(["R00 COMPARTILHADO v1"]);
  });
});

describe("conteúdo próprio (F03, C23)", () => {
  const virarCoordenador = ({ membroId }: { membroId: string }) =>
    alterarMembro(rafael.em(), { projetoId: ria.id, membroId, papel: "COORDENADOR" });
  const ultimoEvento = async () => {
    const { tipo, quem, depois } = (await eventos()).at(-1)!;
    return [tipo, quem, (depois as { conteudoProprio: boolean }).conteudoProprio];
  };

  it.each([
    ["REVISAO_COMPARTILHADA", aprovar],
    ["PEDIDO_DEVOLVIDO", devolver],
  ] as const)("quem pediu, ou enviou um arquivo da versão atual, decide, e o evento registra: %s", async (tipo, decidir) => {
    // A bia enviou; a ana só pediu.
    const { documentoId } = await mandar("R00.pdf", {}, bia);
    const { submissaoId } = await pedir({ documentoId });
    await virarCoordenador(ana);
    await decidir(submissaoId, ana.em());
    expect(await ultimoEvento()).toEqual([tipo, ana.usuario.id, true]);

    // Agora a bia pede, e quem decide só enviou o PDF, que a v2 herda.
    const outro = await enviar(edu, { projetoId: ria.id, nome: "RIA-EST-EX-PL-F001-R00.pdf" });
    await enviar(liberado, { projetoId: ria.id, nome: "RIA-EST-EX-PL-F001-R00.dwg" });
    await enviar(liberado, { projetoId: ria.id, nome: "RIA-EST-EX-PL-F001-R00.dwg" });
    const segundo = await pedir({ documentoId: outro.documentoId, versao: 2 }, liberado.em());
    await virarCoordenador(edu);
    await decidir(segundo.submissaoId, edu.em());
    expect(await ultimoEvento()).toEqual([tipo, edu.usuario.id, true]);
  });

  it("quem só enviou um arquivo já substituído, ou não tem nada nele, não decide sobre conteúdo próprio", async () => {
    const { documentoId } = await mandar("R00.pdf", {}, bia);
    await mandar("R00.pdf");
    const { submissaoId } = await pedir({ documentoId, versao: 2 });
    await virarCoordenador(bia);
    await devolver(submissaoId, bia.em());
    expect(await ultimoEvento()).toEqual(["PEDIDO_DEVOLVIDO", bia.usuario.id, false]);
    await aprovar((await pedir({ documentoId, versao: 2 }, ana.em(diasDepois(1)))).submissaoId);
    expect(await ultimoEvento()).toEqual(["REVISAO_COMPARTILHADA", rafael.usuario.id, false]);
  });
});

describe("quem pede e quem decide", () => {
  const PEDIR = { codigo: "NEGADO", mensagem: "Só os projetistas da equipe da disciplina pedem aprovação ou cancelam o pedido." };
  const DECIDIR = { codigo: "NEGADO", mensagem: "Só a coordenação aprova ou devolve um pedido." };

  it.each<[EstadoDaRevisao, string]>([
    ["WIP", "pendente"],
    ["COMPARTILHADO", "aprovado"],
    ["PUBLICADO", "aprovado"],
  ])(
    "em %s, com o pedido %s: quem vê a revisão recebe NEGADO; quem não a vê, o mesmo de uma inexistente; nada é gravado",
    async (estado) => {
      const { documentoId } = await mandar("R00.pdf");
      const { submissaoId } = await pedir({ documentoId });
      await liberar("WIP", "COMPARTILHADO");
      if (estado !== "WIP") await aprovar(submissaoId);
      if (estado === "PUBLICADO") await publicar(documentoId, 0);
      const ipe = await cenario.projeto("IPE");
      const pessoas = { edu, obra, leitor, liberado, admin: await cenario.administrador(), estranho: await cenario.conta("estranho") };
      const veem = { WIP: ["liberado"], COMPARTILHADO: ["edu", "liberado"], PUBLICADO: ["edu", "obra", "leitor", "liberado"] };
      const antes = await fotografar();

      for (const [quem, pessoa] of Object.entries(pessoas)) {
        const ve = (veem[estado as keyof typeof veem] as string[]).includes(quem);
        // Um motivo e uma versão inválidos não mudam a resposta: a permissão vem antes.
        for (const versao of [1, 9]) expect(await recusa(pedir({ documentoId, versao }, pessoa.em())), quem).toEqual(ve ? PEDIR : INEXISTENTE);
        expect(await recusa(cancelar(submissaoId, pessoa.em())), quem).toEqual(ve ? PEDIR : INEXISTENTE);
        expect(await recusa(aprovar(submissaoId, pessoa.em())), quem).toEqual(ve ? DECIDIR : INEXISTENTE);
        expect(await recusa(devolver(submissaoId, pessoa.em(), "")), quem).toEqual(ve ? DECIDIR : INEXISTENTE);
      }
      for (const deFora of [ipe.coordenador, rafael]) {
        const noIpe = { projetoId: ipe.id, submissaoId };
        expect(await recusa(aprovarPedido(deFora.em(), noIpe))).toEqual(INEXISTENTE);
        expect(await recusa(devolverPedido(deFora.em(), { ...noIpe, motivo: "x" }))).toEqual(INEXISTENTE);
        expect(await recusa(cancelarPedido(deFora.em(), noIpe))).toEqual(INEXISTENTE);
        expect(await recusa(pedirAprovacao(deFora.em(), { projetoId: ipe.id, documentoId, numero: 0, versao: 1 }))).toEqual(INEXISTENTE);
      }
      // Cada papel só faz a sua parte.
      expect(await recusa(pedir({ documentoId }, rafael.em()))).toEqual(PEDIR);
      expect(await recusa(cancelar(submissaoId, rafael.em()))).toEqual(PEDIR);
      expect(await recusa(aprovar(submissaoId, ana.em()))).toEqual(DECIDIR);
      expect(await recusa(devolver(submissaoId, ana.em()))).toEqual(DECIDIR);
      expect(await fotografar()).toEqual(antes);
    },
  );

  it("um documento, um RXX ou um pedido que não existe é NAO_ENCONTRADO também para quem poderia agir", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await pedir({ documentoId });
    const antes = await fotografar();
    for (const id of [randomUUID(), "x"]) {
      expect(await recusa(pedir({ documentoId: id }))).toEqual(INEXISTENTE);
      expect(await recusa(cancelar(id))).toEqual(INEXISTENTE);
      expect(await recusa(aprovar(id))).toEqual(INEXISTENTE);
      expect(await recusa(devolver(id))).toEqual(INEXISTENTE);
    }
    expect(await recusa(pedir({ documentoId, numero: 1 }))).toEqual(INEXISTENTE);
    expect(await fotografar()).toEqual(antes);
  });

  it("quem vê só a compartilhada não descobre a WIP nem o pedido dela", async () => {
    const { documentoId } = await mandar("R00.pdf");
    await aprovar((await pedir({ documentoId })).submissaoId);
    await mandar("R01.pdf");
    const { submissaoId } = await pedir({ documentoId, numero: 1 }, ana.em(diasDepois(1)));
    expect(await recusa(pedir({ documentoId, numero: 0 }, edu.em()))).toEqual(PEDIR);
    for (const numero of [1, 2]) expect(await recusa(pedir({ documentoId, numero }, edu.em()))).toEqual(INEXISTENTE);
    for (const id of [submissaoId, randomUUID()]) {
      expect(await recusa(aprovar(id, edu.em()))).toEqual(INEXISTENTE);
      expect(await recusa(cancelar(id, edu.em()))).toEqual(INEXISTENTE);
    }
  });
});
