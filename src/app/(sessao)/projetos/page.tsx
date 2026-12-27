import type { Metadata } from "next";
import { Suspense } from "react";
import { DataTableCarregando, DataTableComFalha } from "@/components/domain/DataTable";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import { consultarPerfil } from "@/core/use-cases/consultar-perfil";
import { listarMeusProjetos } from "@/core/use-cases/listar-meus-projetos";
import { carregarPagina } from "../../_servidor/sessao";
import { MolduraDaConta } from "../moldura";
import { MeusProjetos } from "./meus-projetos";

const CAMINHO = "/projetos";

export const metadata: Metadata = { title: "Meus projetos · CDE" };

const titulo = <h1 className="text-lg font-semibold">Meus projetos</h1>;

async function Lista({ email }: { email: string }) {
  const { projetos, podeCriarProjeto } = await carregarPagina(CAMINHO, listarMeusProjetos);
  return (
    <MeusProjetos
      titulo={titulo}
      email={email}
      novoProjeto={{ permitida: podeCriarProjeto, motivoDoBloqueio: null }}
      projetos={projetos.map(({ projeto, papel, equipe }) => ({
        id: projeto.id,
        codigo: projeto.codigo,
        nome: projeto.nome,
        papel: papel && [papel.nome, equipe].filter(Boolean).join(" · "),
        // Quem administra sem ser membro não tem Documentos.
        endereco: `/p/${projeto.id}/${papel ? "documentos" : "configuracoes/projeto"}`,
      }))}
    />
  );
}

export default async function PaginaDeProjetos() {
  const { nome, email } = await carregarPagina(CAMINHO, consultarPerfil);
  return (
    <MolduraDaConta nome={nome}>
      <DataTableComFalha>
        <Suspense
          fallback={
            <ListaComPainel titulo={titulo}>
              <DataTableCarregando colunas={["Projeto", "Código", "Seu papel"]} />
            </ListaComPainel>
          }
        >
          <Lista email={email} />
        </Suspense>
      </DataTableComFalha>
    </MolduraDaConta>
  );
}
