import { Cartao, TituloDoCartao } from "@/components/domain/Cartao";
import { ColunaCentral } from "@/components/domain/ColunaCentral";
import { formatarTamanho } from "@/components/lib/texto-exibido";
import { OPCOES_DE_FORMATO } from "@/core/domain/formato";
import { consultarArmazenamento } from "@/core/use-cases/consultar-armazenamento";
import { carregarPagina } from "../../../../../_servidor/sessao";
import { abrirAba, caminhoDaAba, TelaDeConfiguracoes, tituloDaAba } from "../tela";
import { FormatosAceitos } from "./formatos-aceitos";
import { EspacoUsado } from "./espaco-usado";
import { FormularioDoProjeto } from "./formulario";

export const generateMetadata = tituloDaAba("PROJETO");

export default async function PaginaDoProjeto({ params }: PageProps<"/p/[projetoId]/configuracoes/projeto">) {
  const aberto = await abrirAba((await params).projetoId, "PROJETO");
  const { projeto, allowedActions } = aberto;
  const armazenamento = await carregarPagina(caminhoDaAba(projeto.id, "PROJETO"), (sessao) =>
    consultarArmazenamento(sessao, { projetoId: projeto.id }),
  );
  return (
    <TelaDeConfiguracoes aberto={aberto} aba="PROJETO">
      <ColunaCentral largura="formulario">
        <div className="grid grid-cols-1 gap-4">
          {allowedActions.renomear.permitida && (
            <Cartao className="grid gap-4">
              <TituloDoCartao>Dados do projeto</TituloDoCartao>
              <FormularioDoProjeto projetoId={projeto.id} nome={projeto.nome} codigo={projeto.codigo} />
            </Cartao>
          )}
          {armazenamento && (
            <>
              <EspacoUsado espaco={armazenamento.espaco} />
              {armazenamento.allowedActions.definirFormatos.permitida && (
                <Cartao role="region" aria-labelledby="envio-de-arquivos" className="grid gap-4">
                  <div className="grid gap-1">
                    <TituloDoCartao id="envio-de-arquivos">Envio de arquivos</TituloDoCartao>
                    <p>Cada arquivo pode ter até {formatarTamanho(armazenamento.tamanhoMaximo)}.</p>
                  </div>
                  <FormatosAceitos
                    projetoId={projeto.id}
                    formatosAceitos={armazenamento.formatosAceitos}
                    opcoes={OPCOES_DE_FORMATO.map(({ valor, nome }) => ({ valor, nome }))}
                  />
                </Cartao>
              )}
            </>
          )}
        </div>
      </ColunaCentral>
    </TelaDeConfiguracoes>
  );
}
