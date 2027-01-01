import type { Metadata } from "next";
import { Suspense } from "react";
import { DataTableComFalha } from "@/components/domain/DataTable";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
import { consultarPerfil } from "@/core/use-cases/consultar-perfil";
import { listarMeusProjetos, type PendenciaDoProjeto } from "@/core/use-cases/listar-meus-projetos";
import { carregarPagina } from "../../_servidor/sessao";
import { MolduraDaConta } from "../moldura";
import { CartoesCarregando, MeusProjetos } from "./meus-projetos";

const CAMINHO = "/projetos";

export const metadata: Metadata = { title: "Meus projetos · CDE" };

const titulo = <TituloDaPagina>Meus projetos</TituloDaPagina>;
const tituloDeQuemAdministra = <TituloDaPagina>Todos os projetos</TituloDaPagina>;

function mostrarPendencias(
  projetoId: string,
  pendencia: PendenciaDoProjeto | null,
  apontamentosPendentes: number | null,
) {
  const lista: { readonly rotulo: string; readonly endereco: string }[] = [];
  if (pendencia) {
    const { quantidade } = pendencia;
    if (pendencia.tipo === "PEDIDOS_PARA_DECIDIR") {
      lista.push({
        rotulo: quantidade === 1 ? "1 pedido para decidir" : `${quantidade} pedidos para decidir`,
        endereco: `/p/${projetoId}/aprovacoes`,
      });
    } else {
      lista.push({
        rotulo: quantidade === 1 ? "1 devolvida para corrigir" : `${quantidade} devolvidas para corrigir`,
        endereco: `/p/${projetoId}/documentos?pedido=devolvido`,
      });
    }
  }
  if (apontamentosPendentes !== null && apontamentosPendentes > 0) {
    lista.push({
      rotulo:
        apontamentosPendentes === 1
          ? "1 apontamento pendente"
          : `${apontamentosPendentes} apontamentos pendentes`,
      endereco: `/p/${projetoId}/apontamentos`,
    });
  }
  return lista;
}

async function Lista({ email }: { email: string }) {
  const { projetos, podeCriarProjeto } = await carregarPagina(CAMINHO, listarMeusProjetos);
  return (
    <MeusProjetos
      titulo={podeCriarProjeto ? tituloDeQuemAdministra : titulo}
      email={email}
      novoProjeto={{ permitida: podeCriarProjeto, motivoDoBloqueio: null }}
      projetos={projetos.map(({ projeto, papel, equipe, pendencia, apontamentosPendentes }) => ({
        id: projeto.id,
        codigo: projeto.codigo,
        nome: projeto.nome,
        papel: papel && [papel.nome, equipe].filter(Boolean).join(" · "),
        // Quem administra sem ser membro não tem Documentos.
        endereco: `/p/${projeto.id}/${papel ? "documentos" : "configuracoes/projeto"}`,
        pendencias: mostrarPendencias(projeto.id, pendencia, apontamentosPendentes),
      }))}
    />
  );
}

export default async function PaginaDeProjetos() {
  const { nome, email } = await carregarPagina(CAMINHO, consultarPerfil);
  return (
    <MolduraDaConta nome={nome}>
      <DataTableComFalha titulo={titulo}>
        <Suspense
          fallback={
            <ListaComPainel titulo={titulo} emCartoes>
              <CartoesCarregando />
            </ListaComPainel>
          }
        >
          <Lista email={email} />
        </Suspense>
      </DataTableComFalha>
    </MolduraDaConta>
  );
}
