import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ErroDeDominio } from "@/core/domain/erros";
import { consultarConvite, type ConviteAberto } from "@/core/use-cases/aceitar-convite";
import { obterContainer, quemEntrou } from "../../../_servidor/sessao";
import { BotaoDeSair } from "../../botao-de-sair";
import { Cabecalho, LinkDeTexto, Rodape } from "../../partes";
import { AceiteDoConvite, EntradaPeloConvite } from "./formularios";

export const metadata: Metadata = { title: "Convite · CDE" };

async function abrirConvite(token: string): Promise<ConviteAberto> {
  try {
    return await consultarConvite({ ...(await obterContainer()), agora: new Date() }, token);
  } catch (erro) {
    if (erro instanceof ErroDeDominio && erro.codigo === "NAO_ENCONTRADO") notFound();
    throw erro;
  }
}

const mascarar = (email: string) => `${email[0]}•••${email.slice(email.indexOf("@"))}`;

export default async function PaginaDoConvite({ params }: PageProps<"/convite/[token]">) {
  const { token } = await params;
  const convite = await abrirConvite(token);
  const atual = await quemEntrou();

  if (atual && atual.email !== convite.email) {
    return (
      <>
        <Cabecalho titulo="Este convite é para outra pessoa" />
        <p className="wrap-anywhere">
          Ele foi feito para <strong>{mascarar(convite.email)}</strong>, e você entrou como{" "}
          <strong>{atual.email}</strong>.
        </p>
        <p className="text-muted-foreground">
          Se o convite for seu, saia e entre com aquele e-mail. Senão, peça à coordenação um convite no seu.
        </p>
        <BotaoDeSair rotulo="Sair desta conta" />
        <Rodape>
          <LinkDeTexto href="/projetos">Ir para Meus projetos</LinkDeTexto>
        </Rodape>
      </>
    );
  }

  return (
    <>
      <Cabecalho titulo={`Convite para ${convite.projeto}`} />
      <div className="grid gap-1 rounded-md bg-selected px-3 py-2">
        <p className="font-semibold">{[convite.papel.nome, convite.equipe].filter(Boolean).join(" · ")}</p>
        <p className="text-xs text-muted-foreground">{convite.papel.resumo}</p>
      </div>
      {atual ? <AceiteDoConvite token={token} /> : <EntradaPeloConvite token={token} email={convite.email} />}
    </>
  );
}
