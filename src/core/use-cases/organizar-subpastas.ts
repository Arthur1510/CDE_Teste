import { invalido, naoEncontrado } from "@/core/domain/erros";
import { pastaCriada, pastaExcluida, pastaMovida, pastaRenomeada } from "@/core/domain/eventos";
import {
  comDescendentes,
  excluirPasta,
  moverPasta,
  novaPasta,
  renomearPasta,
  type Pasta,
} from "@/core/domain/pasta";
import { exigirOrganizarPasta } from "@/core/domain/policies";
import type { Repositorios } from "@/core/ports/unit-of-work";
import {
  disciplinasQueOrganiza,
  exigirPasta,
  mudarDocumentos,
  pastasDaPessoa,
  type DocumentosAcessados,
  type DocumentosAMudar,
} from "./acessar-documentos";
import type { Contexto } from "./contexto";
import { informarMudancaDeAcesso, NINGUEM_AFETADO, type MudancaInformada } from "./informar-mudanca-de-acesso";
import { registrarEventos } from "./registrar-eventos";

interface PastaAcessada extends DocumentosAMudar {
  readonly pasta: Pasta;
  /** As que a pessoa vê, de onde sai o destino. */
  readonly visiveis: readonly Pasta[];
}

/** Trava o projeto e confere, nesta ordem, se a pessoa vê a subpasta e se pode organizá-la. */
async function organizarPasta(
  repositorios: Repositorios,
  contexto: Contexto,
  { projetoId, pastaId }: { projetoId: string; pastaId: string },
): Promise<PastaAcessada> {
  const acessado = await mudarDocumentos(repositorios, contexto, projetoId);
  const visiveis = await pastasDaPessoa(repositorios, acessado);
  const pasta = exigirPasta(visiveis, pastaId);
  exigirOrganizarPasta(acessado.acesso, acessado.disciplinas.find(({ id }) => id === pasta.disciplinaId)!);
  return { ...acessado, pasta, visiveis };
}

const autoria = ({ usuario }: DocumentosAcessados, { agora }: Contexto) => ({ usuarioId: usuario.id, agora });

/** Quem não organiza só vê uma fase se houver algo visível nela, como em `listarDocumentos`. */
async function veAFase(
  { documentos }: Repositorios,
  acessado: DocumentosAcessados,
  { disciplinaId, fase }: { disciplinaId: string; fase: string },
): Promise<boolean> {
  if (disciplinasQueOrganiza(acessado).includes(disciplinaId)) return true;
  const { contagens } = await documentos.arvore(acessado.escopo, []);
  return contagens.some((lugar) => lugar.disciplinaId === disciplinaId && lugar.fase === fase);
}

/** `maeId` nulo: direto na fase. */
export const criarSubpasta = (
  contexto: Contexto,
  dados: { projetoId: string; disciplinaId: string; fase: string; maeId: string | null; nome: string },
): Promise<{ readonly pastaId: string }> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const acessado = await mudarDocumentos(repositorios, contexto, dados.projetoId);
    const disciplina = acessado.disciplinas.find(({ id }) => id === dados.disciplinaId);
    if (!disciplina || !(await veAFase(repositorios, acessado, dados))) throw naoEncontrado();
    exigirOrganizarPasta(acessado.acesso, disciplina);

    const fase = acessado.estrutura.fasesPorDisciplina[disciplina.id]?.find((prevista) => prevista === dados.fase);
    if (!fase) throw invalido(`Esta fase não está prevista para ${disciplina.nome}.`, "fase");
    if (dados.maeId !== null) exigirPasta(await pastasDaPessoa(repositorios, acessado), dados.maeId);
    const pasta = novaPasta(
      { projetoId: acessado.projeto.id, disciplinaId: disciplina.id, fase, maeId: dados.maeId, nome: dados.nome },
      acessado.dadosDaVisibilidade.pastas,
      contexto.agora,
    );
    await repositorios.documentos.salvarPasta(pasta);
    await registrarEventos(repositorios, pastaCriada(pasta, autoria(acessado, contexto)));
    return { pastaId: pasta.id };
  });

export const renomearSubpasta = (
  contexto: Contexto,
  dados: { projetoId: string; pastaId: string; nome: string },
): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const acessada = await organizarPasta(repositorios, contexto, dados);
    const { pasta: antes } = acessada;
    const depois = renomearPasta(antes, dados.nome, acessada.dadosDaVisibilidade.pastas);
    if (depois.nome === antes.nome) return;
    await repositorios.documentos.salvarPasta(depois);
    await registrarEventos(repositorios, pastaRenomeada(antes, depois, autoria(acessada, contexto)));
  });

/** Com tudo o que está dentro. `destinoId` nulo: direto na fase. */
export const moverSubpasta = (
  contexto: Contexto,
  dados: { projetoId: string; pastaId: string; destinoId: string | null },
): Promise<MudancaInformada> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { documentos } = repositorios;
    const acessada = await organizarPasta(repositorios, contexto, dados);
    const { pasta: antes, visiveis, dadosDaVisibilidade } = acessada;
    if (dados.destinoId === antes.maeId) return NINGUEM_AFETADO;
    if (dados.destinoId !== null) exigirPasta(visiveis, dados.destinoId);

    const { pastas } = dadosDaVisibilidade;
    const depois = moverPasta(antes, dados.destinoId, pastas);
    const levados = await documentos.semEscopo.documentosDasPastas(comDescendentes(antes.id, pastas));
    await documentos.salvarPasta(depois);
    await registrarEventos(repositorios, pastaMovida(antes, depois, autoria(acessada, contexto)));
    const pastasDepois = pastas.map((pasta) => (pasta.id === depois.id ? depois : pasta));
    return informarMudancaDeAcesso(
      repositorios,
      contexto,
      acessada,
      { dados: dadosDaVisibilidade, documentos: levados },
      { dados: { ...dadosDaVisibilidade, pastas: pastasDepois }, documentos: levados },
    );
  });

/** Encerra as liberações dela na mesma transação, e tudo fica em um só evento. */
export const excluirSubpasta = (contexto: Contexto, dados: { projetoId: string; pastaId: string }): Promise<void> =>
  contexto.unitOfWork.run(async (repositorios) => {
    const { documentos, projetos } = repositorios;
    const acessada = await organizarPasta(repositorios, contexto, dados);
    const { pasta: antes, dadosDaVisibilidade } = acessada;
    const ocupacao = {
      documentos: (await documentos.semEscopo.documentosDasPastas([antes.id])).length,
      subpastas: dadosDaVisibilidade.pastas.filter(({ maeId }) => maeId === antes.id).length,
    };
    const { agora } = contexto;
    await documentos.salvarPasta(excluirPasta(antes, ocupacao, agora));
    const emAberto = dadosDaVisibilidade.liberacoes.filter(({ pastaId }) => pastaId === antes.id);
    for (const liberacao of emAberto) await projetos.salvarLiberacao({ ...liberacao, encerradaEm: agora });
    await registrarEventos(
      repositorios,
      pastaExcluida(
        antes,
        autoria(acessada, contexto),
        emAberto.map(({ id }) => id),
      ),
    );
  });
