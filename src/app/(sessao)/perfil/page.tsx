import type { Metadata } from "next";
import { Cartao, TituloDoCartao } from "@/components/domain/Cartao";
import { ColunaCentral } from "@/components/domain/ColunaCentral";
import { TituloDaPagina } from "@/components/domain/TituloDaPagina";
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
        <div className="grid gap-4 md:pt-2">
          <TituloDaPagina>Meu perfil</TituloDaPagina>
          <Cartao role="group" aria-labelledby="dados" className="grid gap-4">
            <TituloDoCartao id="dados">Seus dados</TituloDoCartao>
            <FormularioDePerfil nome={nome} email={email} />
          </Cartao>
          <Cartao role="group" aria-labelledby="senha" className="grid gap-4">
            <div>
              <TituloDoCartao id="senha">Senha</TituloDoCartao>
              <p className="text-xs text-muted-foreground">Trocá-la encerra o acesso em outros aparelhos.</p>
            </div>
            <FormularioDeSenha />
          </Cartao>
        </div>
      </ColunaCentral>
    </MolduraDaConta>
  );
}
