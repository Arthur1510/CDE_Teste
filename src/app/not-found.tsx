import type { Metadata } from "next";
import { Cabecalho, CartaoCentral, LinkDeAcao } from "./(conta)/partes";

export const metadata: Metadata = { title: "Não encontrado · CDE" };

/** A mesma tela para o que não existe e para o que está fora do alcance de quem pediu. */
export default function NaoEncontrado() {
  return (
    <CartaoCentral>
      <Cabecalho titulo="Não encontrado">Este endereço não existe ou você não tem acesso a ele.</Cabecalho>
      <LinkDeAcao href="/projetos">Ir para Meus projetos</LinkDeAcao>
    </CartaoCentral>
  );
}
