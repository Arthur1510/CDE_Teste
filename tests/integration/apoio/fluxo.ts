import { randomUUID } from "node:crypto";
import { beforeEach } from "vitest";
import type { EstadoLiberavel } from "@/core/domain/liberacao-pasta";
import type { Fase } from "@/core/domain/fase";
import { ErroDeDominio } from "@/core/domain/erros";
import type { IUnitOfWork, Repositorios } from "@/core/ports/unit-of-work";
import type { Contexto } from "@/core/use-cases/contexto";
import { aprovarPedido, devolverPedido } from "@/core/use-cases/decidir-pedido";
import { cancelarPedido, pedirAprovacao } from "@/core/use-cases/pedir-aprovacao";
import { publicarRevisao } from "@/core/use-cases/publicar-revisao";
import { AGORA, diasDepois, type MontagemDeProjeto, type Pessoa } from "../../apoio/cenario";
import { usarArmazenamento } from "../../apoio/envio";
import type { usarBancoDeTeste } from "./banco-de-teste";

export const recusa = async (acao: Promise<unknown>) =>
  acao.then(
    () => "SEM ERRO",
    (erro: unknown) => (erro instanceof ErroDeDominio ? erro.dados : erro),
  );
export const conflito = (mensagem: string) => ({ codigo: "CONFLITO", mensagem });

type Membro = Pessoa & { readonly membroId: string };

export interface ProjetoComFluxo {
  readonly ria: MontagemDeProjeto;
  readonly equipes: Record<"arquitetura" | "estrutura", string>;
  /** `rafael` coordena, `ana` e `bia` são de Arquitetura (ARQ e PAI), e `edu` e `liberado`, de Estrutura. */
  readonly pessoas: Record<"rafael", Pessoa> &
    Record<"ana" | "bia" | "edu" | "obra" | "leitor" | "liberado", Membro>;
}

/** Tudo pelos casos de uso, do envio à publicação. O projeto é montado de novo em cada teste. */
export function usarFluxo({ consultar, unitOfWork, cenario }: ReturnType<typeof usarBancoDeTeste>) {
  const { enviar, transferido, confirmar, contextoDe } = usarArmazenamento();
  let montado: ProjetoComFluxo;

  beforeEach(async () => {
    const ria = await cenario.projeto("RIA");
    const equipes = {
      arquitetura: (await cenario.equipe(ria, "Arquitetura", ["ARQ", "PAI"])).id,
      estrutura: (await cenario.equipe(ria, "Estrutura", ["EST"])).id,
    };
    montado = {
      ria,
      equipes,
      pessoas: {
        rafael: ria.coordenador,
        ana: await cenario.membro(ria, "ana", "PROJETISTA", equipes.arquitetura),
        bia: await cenario.membro(ria, "bia", "PROJETISTA", equipes.arquitetura),
        edu: await cenario.membro(ria, "edu", "PROJETISTA", equipes.estrutura),
        obra: await cenario.membro(ria, "obra", "OBRA"),
        leitor: await cenario.membro(ria, "leitor", "LEITOR"),
        liberado: await cenario.membro(ria, "liberado", "PROJETISTA", equipes.estrutura),
      },
    };
  });

  const projetoId = () => montado.ria.id;
  const rafael = () => montado.pessoas.rafael;
  const ana = () => montado.pessoas.ana;

  const idDaRevisao = async (documentoId: string, numero: number): Promise<string> =>
    (
      await consultar<{ id: string }>("SELECT id FROM cde.revisao WHERE documento_id = $1 AND numero = $2", [
        documentoId,
        numero,
      ])
    )[0].id;

  /** `folha`: como `ARQ-EX-PL-F001`. */
  const mandar = async (
    final: string,
    {
      folha = "ARQ-EX-PL-F001",
      pessoa = ana(),
      ...outros
    }: { folha?: string; pessoa?: Pessoa; titulo?: string; oQueMudou?: string; agora?: Date } = {},
  ) => (await enviar(pessoa, { projetoId: projetoId(), nome: `RIA-${folha}-${final}`, ...outros })).documentoId;

  const pedir = async (
    documentoId: string,
    numero: number,
    { versao = 1, oQueMudou, contexto = ana().em() }: { versao?: number; oQueMudou?: string; contexto?: Contexto } = {},
  ) => (await pedirAprovacao(contexto, { projetoId: projetoId(), documentoId, numero, versao, oQueMudou })).submissaoId;
  const cancelar = (submissaoId: string, contexto: Contexto = ana().em()) =>
    cancelarPedido(contexto, { projetoId: projetoId(), submissaoId });
  const aprovar = (submissaoId: string, contexto: Contexto = rafael().em()) =>
    aprovarPedido(contexto, { projetoId: projetoId(), submissaoId });
  const devolver = (submissaoId: string, contexto: Contexto = rafael().em(), motivo = "Falta a cota do eixo B") =>
    devolverPedido(contexto, { projetoId: projetoId(), submissaoId, motivo });
  const publicar = async (
    documentoId: string,
    numero: number,
    { ressalvas = null, contexto = rafael().em() }: { ressalvas?: string | null; contexto?: Contexto } = {},
  ) =>
    publicarRevisao(contexto, {
      projetoId: projetoId(),
      documentoId,
      revisaoId: await idDaRevisao(documentoId, numero),
      ressalvas,
    });

  type OpcoesDoCiclo = NonNullable<Parameters<typeof mandar>[1]> & { readonly doPedido?: string; readonly dia?: number };
  /** Envia o PDF, pede a aprovação e aprova. */
  async function compartilhar(rxx: `R0${number}`, { doPedido, dia = 0, ...envio }: OpcoesDoCiclo = {}): Promise<string> {
    const { pessoa = ana() } = envio;
    const documentoId = await mandar(`${rxx}.pdf`, envio);
    const contexto = pessoa.em(diasDepois(dia));
    const submissaoId = await pedir(documentoId, Number(rxx.slice(1)), { oQueMudou: doPedido, contexto });
    await aprovar(submissaoId, rafael().em(diasDepois(dia)));
    return documentoId;
  }

  const liberar = (
    para: Membro,
    estados: readonly EstadoLiberavel[],
    lugar: { disciplina?: string; fase?: Fase | null } = {},
  ) =>
    unitOfWork.run(({ projetos }) =>
      projetos.salvarLiberacao({
        id: randomUUID(),
        projetoId: projetoId(),
        disciplinaId: montado.ria.disciplinas[lugar.disciplina ?? "ARQ"],
        fase: lugar.fase ?? null,
        pastaId: null,
        para: { tipo: "MEMBRO", id: para.membroId },
        estados,
        validoAte: null,
        liberadaPor: rafael().usuario.id,
        criadaEm: AGORA,
        encerradaEm: null,
      }),
    );

  /** Como `R01 WIP`. */
  const estados = async (documentoId: string) =>
    (
      await consultar("SELECT numero, estado FROM cde.revisao WHERE documento_id = $1 ORDER BY numero", [documentoId])
    ).map(({ numero, estado }) => `R0${numero} ${estado}`);
  const eventos = (...tipos: string[]) =>
    consultar(
      `SELECT tipo, projeto_id, ator_usuario_id AS quem, alvo_tipo, alvo_id, antes, depois, ocorrido_em AS quando
       FROM cde.evento WHERE tipo = ANY($1) ORDER BY id`,
      [tipos],
    );

  return {
    projeto: () => montado,
    idDaRevisao,
    mandar,
    transferido,
    confirmar,
    contextoDe,
    pedir,
    cancelar,
    aprovar,
    devolver,
    publicar,
    compartilhar,
    liberar,
    estados,
    eventos,
  };
}

/** Falha na última gravação da transação, com todas as outras já feitas. `quando`: a partir de que chamada, da primeira. */
export function caindoNoEvento(unitOfWork: IUnitOfWork, cai: (chamada: number) => boolean = () => true): IUnitOfWork {
  let chamadas = 0;
  return {
    run: (fn) =>
      unitOfWork.run((repositorios) =>
        fn({
          ...repositorios,
          eventos: {
            doDocumento: repositorios.eventos.doDocumento.bind(repositorios.eventos),
            consultarAuditoria: repositorios.eventos.consultarAuditoria.bind(repositorios.eventos),
            pessoasDoProjeto: repositorios.eventos.pessoasDoProjeto.bind(repositorios.eventos),
            nomesDaAuditoria: repositorios.eventos.nomesDaAuditoria.bind(repositorios.eventos),
            ultimasRevisoesBaixadas: repositorios.eventos.ultimasRevisoesBaixadas.bind(repositorios.eventos),
            async registrar(eventos) {
              chamadas += 1;
              if (cai(chamadas)) throw new Error("caiu: relation cde.evento");
              await repositorios.eventos.registrar(eventos);
            },
          },
        } satisfies Repositorios),
      ),
  };
}
