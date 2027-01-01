import type { Metadata } from "next";
import { cache, Suspense } from "react";
import { DataTableComFalha } from "@/components/domain/DataTable";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { ErroDeDominio } from "@/core/domain/erros";
import { abrirApontamento } from "@/core/use-cases/abrir-apontamento";
import { abrirProjeto } from "@/core/use-cases/abrir-projeto";
import { listarApontamentos } from "@/core/use-cases/listar-apontamentos";
import type { ParametrosDaUrl } from "@/core/use-cases/parametros-da-url";
import { carregarPagina, type Sessao } from "../../../../_servidor/sessao";
import { MolduraDoProjeto } from "../../../moldura";
import { consultaDe } from "../documentos/endereco";
import { Apontamentos } from "./apontamentos";
import { lerEstadoDosApontamentos } from "./endereco";
import { ApontamentosCarregando } from "./carregando";
import { montarTelaDeApontamentos } from "./tela";

type Propriedades = PageProps<"/p/[projetoId]/apontamentos">;

const caminhoDaTela = (projetoId: string, consulta: string) =>
  `/p/${projetoId}/apontamentos${consulta && `?${consulta}`}`;

/** Fora do `Suspense`: para OBRA, LEITOR, adminGeral não membro e projeto alheio, responde 404 (C31/C49). */
const abrirTela = cache((projetoId: string, consulta: string) =>
  carregarPagina(caminhoDaTela(projetoId, consulta), (sessao) =>
    abrirProjeto(sessao, { projetoId, tela: "APONTAMENTOS" }),
  ),
);

export async function generateMetadata({ params, searchParams }: Propriedades): Promise<Metadata> {
  await abrirTela((await params).projetoId, consultaDe(await searchParams));
  return { title: "Apontamentos · CDE" };
}

/** Se o apontamento da URL não existe ou saiu do escopo, não derruba a lista. */
async function carregarDetalhe(sessao: Sessao, projetoId: string, apontamentoId: string) {
  try {
    return await abrirApontamento(sessao, { projetoId, apontamentoId });
  } catch (erro) {
    if (erro instanceof ErroDeDominio && erro.codigo === "NAO_ENCONTRADO") return null;
    throw erro;
  }
}

async function Conteudo({
  projetoId,
  parametros,
}: {
  readonly projetoId: string;
  readonly parametros: ParametrosDaUrl;
}) {
  const tela = await carregarPagina(caminhoDaTela(projetoId, consultaDe(parametros)), async (sessao) => {
    const estado = lerEstadoDosApontamentos(parametros);
    const [lista, aberto] = await Promise.all([
      listarApontamentos(sessao, {
        projetoId,
        filtros: {
          status: estado.status,
          ...(estado.disciplinaId ? { disciplinaId: estado.disciplinaId } : {}),
          ...(estado.prioridade ? { prioridade: estado.prioridade } : {}),
          ...(estado.responsavelId ? { responsavelId: estado.responsavelId } : {}),
          ...(estado.visibilidade ? { visibilidade: estado.visibilidade } : {}),
          ...(estado.vinculo !== "TODOS" ? { vinculo: estado.vinculo } : {}),
          ...(estado.documentoId ? { documentoId: estado.documentoId } : {}),
          ...(estado.busca !== "" ? { busca: estado.busca } : {}),
        },
        ordem: estado.ordem,
        sentido: estado.sentido,
        pagina: estado.pagina,
      }),
      estado.apontamentoId ? carregarDetalhe(sessao, projetoId, estado.apontamentoId) : Promise.resolve(null),
    ]);

    return montarTelaDeApontamentos({ projetoId, estado, lista, aberto });
  });

  return <Apontamentos tela={tela} />;
}

const titulo = <TituloDaPagina>Apontamentos</TituloDaPagina>;

export default async function PaginaDeApontamentos({ params, searchParams }: Propriedades) {
  const { projetoId } = await params;
  const parametros = await searchParams;
  const aberto = await abrirTela(projetoId, consultaDe(parametros));
  const visao = lerEstadoDosApontamentos(parametros).visaoNaUrl ?? "cards";

  return (
    <MolduraDoProjeto aberto={aberto} tela="APONTAMENTOS">
      <DataTableComFalha titulo={titulo}>
        <Suspense fallback={<ApontamentosCarregando visao={visao} />}>
          <Conteudo projetoId={projetoId} parametros={parametros} />
        </Suspense>
      </DataTableComFalha>
    </MolduraDoProjeto>
  );
}
