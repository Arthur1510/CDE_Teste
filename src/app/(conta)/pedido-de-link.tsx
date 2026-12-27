"use client";

import { useState, type ReactNode } from "react";
import { Formulario, type Valores } from "@/components/domain/Formulario";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { Cabecalho, LinkDeTexto, Rodape } from "./partes";

/** Cadastro e recuperação terminam na mesma mensagem, exista ou não a conta. */
export function PedidoDeLink({
  titulo,
  explicacao,
  enviar,
  campos,
}: {
  titulo: string;
  explicacao: string;
  enviar: (valores: Valores) => Promise<ResultadoDaAction<void>>;
  campos: ReactNode;
}) {
  const [enviado, setEnviado] = useState(false);
  const voltar = (
    <Rodape>
      <LinkDeTexto href="/entrar">Voltar para Entrar</LinkDeTexto>
    </Rodape>
  );

  if (enviado) {
    return (
      <>
        <div role="status" className="grid gap-3">
          <Cabecalho titulo="Veja o seu e-mail" />
          <p>Se o endereço estiver correto, o link chegará em instantes. Abra-o para criar a sua senha.</p>
          <p className="text-xs text-muted-foreground">
            Não chegou? Confira a caixa de spam ou peça outro link em alguns minutos. Esta mensagem é igual para quem já
            tem conta e para quem não tem.
          </p>
        </div>
        {voltar}
      </>
    );
  }

  return (
    <>
      <Cabecalho titulo={titulo}>{explicacao}</Cabecalho>
      <Formulario rotulo="Enviar link" enviar={enviar} aoConcluir={() => setEnviado(true)}>
        {campos}
      </Formulario>
      {voltar}
    </>
  );
}
