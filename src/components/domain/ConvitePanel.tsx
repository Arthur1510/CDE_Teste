"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { CamposDeFuncao, type OpcoesDeFuncao } from "./CamposDeFuncao";
import { Campo, Formulario } from "./Formulario";
import { InspectorPanel } from "./InspectorPanel";
import { LinkDoConvite, type LinkCriado } from "./LinkDoConvite";

export interface ConviteEnviado {
  readonly email: string;
  /** Nulo se a pessoa já tinha conta com e-mail confirmado e entrou no projeto na hora. */
  readonly link: LinkCriado | null;
}

export function ConvitePanel({
  convidar,
  aoConvidar,
  aoFechar,
  ...opcoes
}: OpcoesDeFuncao & {
  convidar: (dados: { email: string; papel: string; equipeId?: string }) => Promise<ResultadoDaAction<ConviteEnviado>>;
  aoConvidar: () => void;
  aoFechar: () => void;
}) {
  const [enviado, setEnviado] = useState<ConviteEnviado | null>(null);

  return (
    <InspectorPanel titulo={enviado ? "Convite criado" : "Convidar"} aoFechar={aoFechar}>
      {enviado ? (
        <>
          {enviado.link ? (
            <LinkDoConvite {...enviado.link} />
          ) : (
            <p role="status" className="rounded-lg bg-selected px-3 py-2 wrap-anywhere">
              {enviado.email} já tem conta e entrou no projeto. Não é preciso enviar um link.
            </p>
          )}
          <Button variant="outline" onClick={() => setEnviado(null)} className="h-11 md:h-10 md:justify-self-start">
            Convidar outra pessoa
          </Button>
        </>
      ) : (
        <Formulario
          rotulo="Criar convite"
          enviar={({ email, papel, equipeId }) => convidar({ email, papel, equipeId })}
          aoConcluir={(convite) => {
            setEnviado(convite);
            aoConvidar();
          }}
        >
          <Campo nome="email" rotulo="E-mail" type="email" autoComplete="off" required />
          <CamposDeFuncao {...opcoes} />
        </Formulario>
      )}
    </InspectorPanel>
  );
}
