import { OPCOES_DE_PAPEL } from "@/core/domain/membro";
import { LinkDeTexto } from "../../../../../(conta)/partes";
import { abrirAba, caminhoDaAba, TelaDeConfiguracoes, tituloDaAba } from "../tela";
import { TabelaDePermissoes } from "./tabela";

export const generateMetadata = tituloDaAba("PERMISSOES");

export default async function PaginaDePermissoes({ params }: PageProps<"/p/[projetoId]/configuracoes/permissoes">) {
  const aberto = await abrirAba((await params).projetoId, "PERMISSOES");
  return (
    <TelaDeConfiguracoes aberto={aberto} aba="PERMISSOES">
      <div className="min-h-0 flex-1 overflow-auto">
        <p className="max-w-200 px-4 py-3 text-muted-foreground md:px-6">
          Os quatro papéis são fixos, e algumas destas funções ainda não estão disponíveis. Para mudar o papel ou a
          equipe de alguém, use{" "}
          <LinkDeTexto href={caminhoDaAba(aberto.projeto.id, "MEMBROS")}>Membros</LinkDeTexto>.
        </p>
        <TabelaDePermissoes papeis={OPCOES_DE_PAPEL.map(({ nome }) => nome)} />
      </div>
    </TelaDeConfiguracoes>
  );
}
