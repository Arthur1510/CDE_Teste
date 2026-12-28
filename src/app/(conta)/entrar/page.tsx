import type { Metadata } from "next";
import { listarUsuariosDeTeste } from "@/infra/container";
import { quemEntrou } from "../../_servidor/sessao";
import { destinoSeguro } from "../destino";
import { Cabecalho, LinkDeTexto, Rodape } from "../partes";
import { AtalhoDeTeste, FormularioDeEntrada } from "./formularios";

export const metadata: Metadata = { title: "Entrar · CDE" };

export default async function PaginaDeEntrada({ searchParams }: PageProps<"/entrar">) {
  const { voltar } = await searchParams;
  const destino = typeof voltar === "string" ? voltar : undefined;
  const atual = await quemEntrou();
  const usuariosDeTeste = await listarUsuariosDeTeste();

  return (
    <>
      <Cabecalho titulo="Entrar no CDE">Use o e-mail em que você recebeu o convite.</Cabecalho>
      {atual && (
        <p className="rounded-md bg-selected px-3 py-2">
          Você já entrou como {atual.email}. <LinkDeTexto href={destinoSeguro(destino)}>Continuar</LinkDeTexto>
        </p>
      )}
      <FormularioDeEntrada voltar={destino} />
      <Rodape>
        <LinkDeTexto href="/cadastro">Criar conta</LinkDeTexto>
        <LinkDeTexto href="/recuperar">Esqueci a senha</LinkDeTexto>
      </Rodape>
      {usuariosDeTeste && <AtalhoDeTeste usuarios={usuariosDeTeste} voltar={destino} />}
    </>
  );
}
