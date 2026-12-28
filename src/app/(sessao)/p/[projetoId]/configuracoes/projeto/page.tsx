import { abrirAba, TelaDeConfiguracoes, tituloDaAba } from "../tela";
import { FormularioDoProjeto } from "./formulario";

export const generateMetadata = tituloDaAba("PROJETO");

export default async function PaginaDoProjeto({ params }: PageProps<"/p/[projetoId]/configuracoes/projeto">) {
  const aberto = await abrirAba((await params).projetoId, "PROJETO");
  const { projeto, allowedActions } = aberto;
  return (
    <TelaDeConfiguracoes aberto={aberto} aba="PROJETO">
      <div className="overflow-auto p-4">
        <div className="max-w-100">
          {allowedActions.renomear.permitida && (
            <FormularioDoProjeto projetoId={projeto.id} nome={projeto.nome} codigo={projeto.codigo} />
          )}
        </div>
      </div>
    </TelaDeConfiguracoes>
  );
}
