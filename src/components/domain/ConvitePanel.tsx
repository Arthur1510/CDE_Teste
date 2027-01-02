"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { ResultadoDaAction } from "@/core/domain/erros";
import { CamposDeFuncao, type OpcoesDeFuncao } from "./CamposDeFuncao";
import { Campo, Formulario } from "./Formulario";
import { InspectorPanel } from "./InspectorPanel";
import { ResultadoDoConvite, type ConviteEntregue } from "./LinkDoConvite";

export function ConvitePanel({
  convidar,
  aoConvidar,
  aoFechar,
  ...opcoes
}: OpcoesDeFuncao & {
  convidar: (dados: { email: string; papel: string; equipeId?: string }) => Promise<ResultadoDaAction<ConviteEntregue>>;
  aoConvidar: () => void;
  aoFechar: () => void;
}) {
  const [entregue, setEntregue] = useState<ConviteEntregue | null>(null);

  return (
    <InspectorPanel titulo={entregue ? "Convite criado" : "Convidar"} aoFechar={aoFechar}>
      {entregue ? (
        <>
          <ResultadoDoConvite {...entregue} />
          <Button variant="outline" onClick={() => setEntregue(null)} className="h-11 md:h-10 md:justify-self-start">
            Convidar outra pessoa
          </Button>
        </>
      ) : (
        <Formulario
          rotulo="Criar convite"
          enviar={({ email, papel, equipeId }) => convidar({ email, papel, equipeId })}
          aoConcluir={(convite) => {
            setEntregue(convite);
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
