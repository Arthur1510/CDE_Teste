import { aceitarConvite as aceitar, hashDoToken, situacaoDoConvite, type Convite } from "@/core/domain/convite";
import { naoEncontrado } from "@/core/domain/erros";
import { conviteAceito } from "@/core/domain/eventos";
import { descreverPapel, type DescricaoDoPapel, type Membro } from "@/core/domain/membro";
import type { Email, Usuario } from "@/core/domain/usuario";
import type { IUnitOfWork, Repositorios } from "@/core/ports/unit-of-work";
import { exigirUsuario, type Contexto } from "./contexto";
import { registrarEventos } from "./registrar-eventos";

export interface ConviteAberto {
  readonly email: Email;
  readonly projeto: string;
  readonly papel: DescricaoDoPapel;
  readonly equipe: string | null;
}

/** Para a tela do link, sem sessão. Vencido, usado, cancelado e inexistente respondem o mesmo. */
export async function consultarConvite(
  { unitOfWork, agora }: { unitOfWork: IUnitOfWork; agora: Date },
  token: string,
): Promise<ConviteAberto> {
  const hash = await hashDoToken(token);
  return unitOfWork.run(async ({ projetos }) => {
    const convite = await projetos.convitePorHash(hash);
    if (!convite || situacaoDoConvite(convite, agora) !== "PENDENTE") throw naoEncontrado();

    const projeto = await projetos.porId(convite.projetoId);
    if (!projeto) throw naoEncontrado();
    const equipes = await projetos.equipes(convite.projetoId);
    return {
      email: convite.email,
      projeto: projeto.nome,
      papel: descreverPapel(convite.papel),
      equipe: equipes.find((equipe) => equipe.id === convite.equipeId)?.nome ?? null,
    };
  });
}

export async function aceitarConvite(contexto: Contexto, token: string): Promise<{ projetoId: string }> {
  const hash = await hashDoToken(token);
  return contexto.unitOfWork.run(async (repositorios) => {
    const { projetos } = repositorios;
    const usuario = await exigirUsuario(repositorios, contexto);
    const encontrado = await projetos.convitePorHash(hash);
    if (!encontrado) throw naoEncontrado();

    await projetos.bloquear(encontrado.projetoId);
    const convite = await projetos.bloquearConvitePorHash(hash);
    if (!convite) throw naoEncontrado();

    const { projetoId } = await vincularPorConvite(repositorios, convite, usuario, {
      usuarioId: usuario.id,
      agora: contexto.agora,
    });
    return { projetoId };
  });
}

/** Com o projeto e o convite já travados. `por` é quem causou o aceite, nem sempre a pessoa convidada. */
export async function vincularPorConvite(
  repositorios: Repositorios,
  convite: Convite,
  usuario: Usuario,
  por: { usuarioId: string; agora: Date },
): Promise<Membro> {
  const aceito = aceitar(convite, usuario, por.agora);
  await repositorios.projetos.salvarConvite(aceito.convite);
  await repositorios.projetos.salvarMembro(aceito.membro);
  await registrarEventos(repositorios, conviteAceito(convite, aceito, por));
  return aceito.membro;
}
