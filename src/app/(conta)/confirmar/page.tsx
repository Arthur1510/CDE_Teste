import type { Metadata } from "next";
import { Cabecalho, LinkDeTexto, Rodape } from "../partes";
import { FormularioDeSenha } from "./formulario";

export const metadata: Metadata = { title: "Criar a senha · CDE" };

/** Não confere o código: programas de e-mail abrem os links sozinhos, e só o envio do formulário pode gastá-lo. */
export default async function PaginaDeConfirmacao({ searchParams }: PageProps<"/confirmar">) {
  const { codigo } = await searchParams;
  return (
    <>
      <Cabecalho titulo="Crie a sua senha">Ela substitui a anterior e encerra o acesso em outros aparelhos.</Cabecalho>
      <FormularioDeSenha codigo={typeof codigo === "string" ? codigo : ""} />
      <Rodape>
        <LinkDeTexto href="/recuperar">Pedir um novo link</LinkDeTexto>
      </Rodape>
    </>
  );
}
