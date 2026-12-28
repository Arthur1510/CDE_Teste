import type { Metadata } from "next";
import { ColunaCentral } from "@/components/domain/ColunaCentral";
import { consultarPerfil } from "@/core/use-cases/consultar-perfil";
import { carregarPagina } from "../../_servidor/sessao";
import { MolduraDaConta } from "../moldura";
import { FormularioDePerfil, FormularioDeSenha } from "./formularios";

export const metadata: Metadata = { title: "Meu perfil · CDE" };

export default async function PaginaDePerfil() {
  const { nome, email } = await carregarPagina("/perfil", consultarPerfil);
  return (
    <MolduraDaConta nome={nome}>
      <ColunaCentral largura="formulario">
        <div className="grid gap-6">
          <h1 className="text-lg font-semibold">Meu perfil</h1>
          <FormularioDePerfil nome={nome} email={email} />
          <section aria-labelledby="senha" className="grid gap-4 border-t pt-6">
            <div className="grid gap-1">
              <h2 id="senha" className="font-semibold">
                Senha
              </h2>
              <p className="text-muted-foreground">Trocá-la encerra o acesso em outros aparelhos.</p>
            </div>
            <FormularioDeSenha />
          </section>
        </div>
      </ColunaCentral>
    </MolduraDaConta>
  );
}
