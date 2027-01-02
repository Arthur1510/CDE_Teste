import {
  agruparAvisos,
  assuntoDoEvento,
  avisosDoEvento,
  janelaDoGrupo,
  type AvisoDevido,
  type DadosDoEvento,
} from "@/core/domain/aviso";
import type { EventoAuditavel } from "@/core/domain/eventos";
import type { Repositorios } from "@/core/ports/unit-of-work";

type DadosDoProjeto = Pick<DadosDoEvento, "membros" | "visibilidade">;
type AlvosDoEvento = Omit<DadosDoEvento, keyof DadosDoProjeto>;
type Assunto = NonNullable<ReturnType<typeof assuntoDoEvento>>;

/** Um apontamento não depende de fase, subpasta nem liberação: só os documentos pedem o resto do escopo. */
async function lerProjeto(
  { projetos, documentos }: Repositorios,
  projetoId: string,
  comDocumentos: boolean,
): Promise<DadosDoProjeto> {
  return {
    membros: (await projetos.membrosAtivos(projetoId)).map(({ membro }) => membro),
    visibilidade: {
      disciplinasDoProjeto: await projetos.disciplinas(projetoId),
      fasesDaObra: comDocumentos ? (await projetos.estrutura(projetoId)).fasesDaObra : [],
      liberacoes: comDocumentos ? await projetos.liberacoes(projetoId) : [],
      pastas: comDocumentos ? await documentos.semEscopo.pastas(projetoId) : [],
    },
  };
}

const SEM_ALVOS: AlvosDoEvento = { documento: null, apontamento: null, ultimasBaixadas: new Map() };

async function lerAlvos(
  { documentos, apontamentos, eventos }: Repositorios,
  projetoId: string,
  assunto: Assunto,
): Promise<AlvosDoEvento> {
  switch (assunto.tipo) {
    case "REVISAO":
      return {
        ...SEM_ALVOS,
        documento: await documentos.semEscopo.documento(assunto.documentoId),
        // Só a revisão que começa a valer para alguém substitui a que a pessoa baixou.
        ...(assunto.estado !== "WIP" && {
          ultimasBaixadas: await eventos.ultimasRevisoesBaixadas(assunto.documentoId),
        }),
      };
    case "APONTAMENTO": {
      const [apontamento = null] = await apontamentos.semEscopo.porIds(projetoId, [assunto.apontamentoId]);
      return { ...SEM_ALVOS, apontamento };
    }
    case "LIBERACAO":
      return SEM_ALVOS;
  }
}

/** Chamado só por `registrarEventos`. Os eventos de uma chamada são do mesmo projeto e do mesmo instante. */
export async function notificar(repositorios: Repositorios, eventos: readonly EventoAuditavel[]): Promise<void> {
  const comAssunto = eventos.flatMap((evento) => {
    const assunto = assuntoDoEvento(evento);
    return assunto && evento.projetoId !== null ? [{ evento, assunto, projetoId: evento.projetoId }] : [];
  });
  // Baixar e abrir pranchas saem aqui, sem nenhuma consulta.
  if (comAssunto.length === 0) return;

  const [{ projetoId, evento: primeiro }] = comAssunto;
  const doProjeto = await lerProjeto(
    repositorios,
    projetoId,
    comAssunto.some(({ assunto }) => assunto.tipo === "REVISAO"),
  );
  const devidos: AvisoDevido[] = [];
  for (const { evento, assunto } of comAssunto) {
    const dados = { ...doProjeto, ...(await lerAlvos(repositorios, projetoId, assunto)) };
    devidos.push(...avisosDoEvento(evento, dados));
  }
  if (devidos.length === 0) return;

  const membroIds = [...new Set(devidos.map(({ membroId }) => membroId))];
  const existentes = await repositorios.avisos.gruposRecentes(membroIds, janelaDoGrupo(primeiro.ocorridoEm));
  await repositorios.avisos.criar(agruparAvisos(devidos, existentes));
}
