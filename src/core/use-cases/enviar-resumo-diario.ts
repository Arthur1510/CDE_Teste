import { diaDoBrasil } from "@/core/domain/dia";
import { escreverResumo, MAXIMO_DE_AVISOS_POR_PROJETO, type ProjetoDoResumo } from "@/core/domain/resumo-diario";
import type { Usuario } from "@/core/domain/usuario";
import type { Correio, MensagemDeEmail } from "@/core/ports/email-gateway";
import type { ResumoDoDia } from "@/core/ports/notificacao-repository";
import type { IUnitOfWork, Repositorios } from "@/core/ports/unit-of-work";
import { acessarAvisos } from "./acessar-documentos";
import { montarAvisos, type AvisoListado, type DestinoDoAviso } from "./listar-avisos";

const DIAS_DO_RESUMO = 7;
const inicioDoResumo = (agora: Date) => new Date(agora.getTime() - DIAS_DO_RESUMO * 24 * 60 * 60 * 1000);
/** A Vercel encerra a função aos 300 s. O que sobra cabe ao último envio e à gravação dele. */
const TEMPO_MAXIMO = 240_000;
/** Maior que o do adapter de e-mail, que ao vencer fecha a conexão: este só vale se ele não responder. */
const PRAZO_POR_MENSAGEM = 15_000;

/** A rotina diária não tem sessão nem pessoa. */
export interface RotinaDoResumo {
  readonly unitOfWork: IUnitOfWork;
  /** Nulo: nada a fazer. */
  readonly correio: Correio | null;
  readonly relogio: () => Date;
  /** Por execução. Conta também os envios que falham. */
  readonly maximoDeMensagens: number;
  /** Os caminhos no site, a partir de `/`. */
  readonly caminhos: {
    readonly destino: (projetoId: string, destino: DestinoDoAviso) => string;
    readonly avisos: (projetoId: string) => string;
    readonly perfil: string;
  };
  /** Para o log do servidor. */
  readonly relatar: (falha: unknown) => void;
  readonly prazoPorMensagem?: number;
}

/** Só totais: a resposta da rotina não pode dizer quem é ninguém. */
export interface TotaisDoResumo {
  readonly enviados: number;
  readonly falhas: number;
  /**
   * As pessoas a que o limite de mensagens ou de tempo não deixou chegar. Vêm primeiro no dia seguinte. É um teto: os
   * avisos delas não foram lidos com o escopo, e algumas podem não ter nada a receber.
   */
  readonly paraDepois: number;
}

interface ResumoReservado {
  readonly mensagem: MensagemDeEmail;
  /** Os avisos que ele traz ou que conta em "e mais N". */
  readonly avisoIds: readonly string[];
}

const dadosDoAviso = ({ texto, itens }: AvisoListado, enderecoDe: (destino: DestinoDoAviso) => string) => ({
  texto,
  // Campo a campo, para o motivo e as ressalvas, em `detalhe`, não seguirem.
  itens: itens.map(({ texto: frase, codigo, titulo, destino }) => ({
    texto: frase,
    codigo,
    titulo,
    endereco: enderecoDe(destino),
  })),
});

/** Um projeto de cada vez, com o escopo que a pessoa tem agora. */
async function lerAvisos(
  repositorios: Repositorios,
  { unitOfWork, caminhos }: RotinaDoResumo,
  { enderecoDoSite }: Correio,
  { id, identidade }: Usuario,
  agora: Date,
) {
  const desde = inicioDoResumo(agora);
  const projetos: ProjetoDoResumo[] = [];
  const avisoIds: string[] = [];
  for (const projetoId of await repositorios.avisos.projetosAResumir(id, desde)) {
    const acessado = await acessarAvisos(repositorios, { unitOfWork, identidade, agora }, projetoId);
    const { total, grupos, ids } = await repositorios.avisos.listarParaResumo(acessado.escopoDosAvisos, {
      desde,
      maximoDeGrupos: MAXIMO_DE_AVISOS_POR_PROJETO,
    });
    if (total === 0) continue;
    const avisos = await montarAvisos(repositorios, acessado, grupos);
    const { codigo, nome } = acessado.projeto;
    projetos.push({
      codigo,
      nome,
      avisos: avisos.map((aviso) =>
        dadosDoAviso(aviso, (destino) => enderecoDoSite + caminhos.destino(projetoId, destino)),
      ),
      avisosAMais: total - grupos.length,
      endereco: enderecoDoSite + caminhos.avisos(projetoId),
    });
    avisoIds.push(...ids);
  }
  return { projetos, avisoIds };
}

/** Nulo, sem gravar nada, se não há o que enviar ou se a pessoa já tem um resumo no dia. */
const reservar = (rotina: RotinaDoResumo, correio: Correio, resumo: ResumoDoDia): Promise<ResumoReservado | null> =>
  rotina.unitOfWork.run(async (repositorios) => {
    const agora = rotina.relogio();
    // De novo: a pessoa pode ter desligado o resumo depois de a execução começar.
    const usuario = await repositorios.usuarios.porId(resumo.usuarioId);
    if (!usuario?.resumoPorEmail) return null;
    const { projetos, avisoIds } = await lerAvisos(repositorios, rotina, correio, usuario, agora);
    if (projetos.length === 0 || !(await repositorios.avisos.reservarResumo(resumo, agora))) return null;
    const enderecoDoPerfil = correio.enderecoDoSite + rotina.caminhos.perfil;
    return { mensagem: { para: usuario.email, ...escreverResumo({ projetos, enderecoDoPerfil }) }, avisoIds };
  });

async function enviarNoPrazo({ email }: Correio, mensagem: MensagemDeEmail, prazo: number): Promise<void> {
  let alarme: ReturnType<typeof setTimeout> | undefined;
  const vencimento = new Promise<never>((_, rejeitar) => {
    alarme = setTimeout(() => rejeitar(new Error("O envio do resumo passou do prazo.")), prazo);
  });
  try {
    await Promise.race([email.enviar(mensagem), vencimento]);
  } finally {
    clearTimeout(alarme);
  }
}

/** Nulo: não era preciso enviar. Um erro antes de reservar é lançado, e a pessoa fica sem resumo no dia. */
async function resumirPara(
  rotina: RotinaDoResumo,
  correio: Correio,
  resumo: ResumoDoDia,
): Promise<"ENVIADO" | "FALHOU" | null> {
  const { unitOfWork, relogio, relatar, prazoPorMensagem = PRAZO_POR_MENSAGEM } = rotina;
  const reservado = await reservar(rotina, correio, resumo);
  if (!reservado) return null;

  const situacao = await enviarNoPrazo(correio, reservado.mensagem, prazoPorMensagem).then(
    () => "ENVIADO" as const,
    (falha: unknown) => {
      relatar(falha);
      return "FALHOU" as const;
    },
  );
  // Se isto falhar, a reserva continua a impedir outro envio no dia, e os avisos se repetem no seguinte.
  await unitOfWork
    .run(async ({ avisos }) => {
      const agora = relogio();
      if (situacao === "ENVIADO") await avisos.marcarResumidos(reservado.avisoIds, agora);
      await avisos.concluirResumo(resumo, situacao, agora);
    })
    .catch(relatar);
  return situacao;
}

/** O resumo diário, pessoa por pessoa. Pode rodar mais de uma vez no dia, e ao mesmo tempo: cada pessoa recebe um só. */
export async function enviarResumoDiario(rotina: RotinaDoResumo): Promise<TotaisDoResumo> {
  const { unitOfWork, correio, relogio, maximoDeMensagens, relatar } = rotina;
  const totais = { enviados: 0, falhas: 0, paraDepois: 0 };
  if (!correio) return totais;

  const inicio = relogio();
  const dia = diaDoBrasil(inicio);
  const pessoas = await unitOfWork.run(({ avisos }) => avisos.pessoasAResumir({ dia, desde: inicioDoResumo(inicio) }));

  let mensagens = 0;
  for (const [posicao, usuarioId] of pessoas.entries()) {
    if (mensagens >= maximoDeMensagens || relogio().getTime() - inicio.getTime() >= TEMPO_MAXIMO) {
      return { ...totais, paraDepois: pessoas.length - posicao };
    }
    try {
      const situacao = await resumirPara(rotina, correio, { usuarioId, dia });
      if (situacao === null) continue;
      mensagens += 1;
      totais[situacao === "ENVIADO" ? "enviados" : "falhas"] += 1;
    } catch (falha) {
      relatar(falha);
      totais.falhas += 1;
    }
  }
  return totais;
}
