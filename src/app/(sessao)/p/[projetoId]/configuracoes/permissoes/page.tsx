import { Cartao } from "@/components/domain/Cartao";
import { OPCOES_DE_PAPEL } from "@/core/domain/membro";
import { LinkDeTexto } from "../../../../../(conta)/partes";
import { abrirAba, caminhoDaAba, TelaDeConfiguracoes, tituloDaAba } from "../tela";
import { TabelaDePermissoes } from "./tabela";

export const generateMetadata = tituloDaAba("PERMISSOES");

export default async function PaginaDePermissoes({ params }: PageProps<"/p/[projetoId]/configuracoes/permissoes">) {
  const aberto = await abrirAba((await params).projetoId, "PERMISSOES");
  return (
    <TelaDeConfiguracoes aberto={aberto} aba="PERMISSOES">
      <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 py-4 md:px-6 md:pb-6">
        <p className="max-w-200 text-muted-foreground">
          Os quatro papéis são fixos, e algumas destas funções ainda não estão disponíveis. Para mudar o papel ou a
          equipe de alguém, use{" "}
          <LinkDeTexto href={caminhoDaAba(aberto.projeto.id, "MEMBROS")}>Membros</LinkDeTexto>.
        </p>
        <Cartao className="min-h-0 overflow-auto p-0 md:p-0">
          <TabelaDePermissoes papeis={OPCOES_DE_PAPEL.map(({ nome }) => nome)} />
        </Cartao>
      </div>
    </TelaDeConfiguracoes>
  );
}
