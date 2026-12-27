import { Cabecalho, LinkDeAcao } from "../../partes";

/** A mesma tela para convite vencido, usado, cancelado e inexistente. */
export default function ConviteNaoEncontrado() {
  return (
    <>
      <Cabecalho titulo="Convite não encontrado ou vencido">Peça um novo link à coordenação do projeto.</Cabecalho>
      <LinkDeAcao href="/projetos">Ir para Meus projetos</LinkDeAcao>
    </>
  );
}
