import { acessarProjeto } from "@/core/use-cases/contexto";
import { contarAvisos } from "@/core/use-cases/contar-avisos";
import { emitirDownload } from "@/core/use-cases/emitir-download";
import { listarAvisos, type AvisosListados } from "@/core/use-cases/listar-avisos";
import { marcarAvisoLido } from "@/core/use-cases/marcar-avisos-lidos";
import { AGORA, type Pessoa } from "../../apoio/cenario";
import type { usarBancoDeTeste } from "./banco-de-teste";
import type { usarFluxo } from "./fluxo";

/** Os avisos pelos casos de uso, no projeto do fluxo. */
export function usarAvisos(
  { consultar, unitOfWork }: ReturnType<typeof usarBancoDeTeste>,
  { projeto, contextoDe, idDaRevisao }: ReturnType<typeof usarFluxo>,
) {
  const projetoId = () => projeto().ria.id;

  const listar = (
    pessoa: Pessoa,
    { filtro = "todos", pagina = 1, agora = AGORA }: { filtro?: "todos" | "nao-lidos"; pagina?: number; agora?: Date } = {},
  ) => listarAvisos(pessoa.em(agora), { projetoId: projetoId(), parametros: { filtro, pagina: String(pagina) } });

  /** O primeiro da página que a pessoa carregou antes. */
  const abrirAviso = (pessoa: Pessoa, { avisos: [{ grupo }], ultimoId }: AvisosListados, { agora = AGORA }: { agora?: Date } = {}) =>
    marcarAvisoLido(pessoa.em(agora), { projetoId: projetoId(), grupo, ultimoId: ultimoId! });

  /** As frases, da mais nova à mais antiga. */
  const textos = async (pessoa: Pessoa, agora?: Date) => (await listar(pessoa, { agora })).avisos.map(({ texto }) => texto);

  const contar = (pessoa: Pessoa, agora = AGORA) =>
    unitOfWork.run(async (repositorios) => {
      const contexto = pessoa.em(agora);
      const { acesso } = await acessarProjeto(repositorios, contexto, projetoId());
      return contarAvisos(repositorios, contexto, acesso);
    });

  /** Quem a ação avisou, e de quê, direto da tabela. Como `["ana PEDIDO_APROVADO"]`. */
  const avisadosPor = async (acao: () => Promise<unknown>): Promise<string[]> => {
    const [{ ordem }] = await consultar<{ ordem: number }>("SELECT coalesce(max(ordem), 0)::int AS ordem FROM cde.notificacao");
    await acao();
    return (
      await consultar<{ aviso: string }>(
        `SELECT u.nome || ' ' || n.tipo AS aviso FROM cde.notificacao n
         JOIN cde.membro m ON m.id = n.membro_id JOIN cde.usuario u ON u.id = m.usuario_id
         WHERE n.ordem > $1 ORDER BY 1`,
        [ordem],
      )
    ).map(({ aviso }) => aviso);
  };

  const arquivoDa = async (documentoId: string, numero: number) =>
    (
      await consultar<{ id: string }>("SELECT id FROM cde.arquivo WHERE revisao_id = $1 ORDER BY versao_interna DESC LIMIT 1", [
        await idDaRevisao(documentoId, numero),
      ])
    )[0].id;
  const baixar = async (pessoa: Pessoa, documentoId: string, numero: number, agora = AGORA) =>
    emitirDownload(contextoDe(pessoa, { agora }), {
      projetoId: projetoId(),
      arquivoId: await arquivoDa(documentoId, numero),
    });

  return { listar, abrirAviso, textos, contar, avisadosPor, arquivoDa, baixar };
}
