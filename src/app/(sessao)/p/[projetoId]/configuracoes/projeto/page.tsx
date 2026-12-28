import { Cartao, TituloDoCartao } from "@/components/domain/Cartao";
import { ColunaCentral } from "@/components/domain/ColunaCentral";
import { abrirAba, TelaDeConfiguracoes, tituloDaAba } from "../tela";
import { FormularioDoProjeto } from "./formulario";

export const generateMetadata = tituloDaAba("PROJETO");

export default async function PaginaDoProjeto({ params }: PageProps<"/p/[projetoId]/configuracoes/projeto">) {
  const aberto = await abrirAba((await params).projetoId, "PROJETO");
  const { projeto, allowedActions } = aberto;
  return (
    <TelaDeConfiguracoes aberto={aberto} aba="PROJETO">
      <ColunaCentral largura="formulario">
        {allowedActions.renomear.permitida && (
          <Cartao className="grid gap-4">
            <TituloDoCartao>Dados do projeto</TituloDoCartao>
            <FormularioDoProjeto projetoId={projeto.id} nome={projeto.nome} codigo={projeto.codigo} />
          </Cartao>
        )}
      </ColunaCentral>
    </TelaDeConfiguracoes>
  );
}
