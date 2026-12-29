"use client";

import { useState } from "react";
import { NativeSelectOption } from "@/components/ui/native-select";
import type { DescricaoDoPapel } from "@/core/domain/membro";
import { CampoDeSelecao } from "./Formulario";

export interface OpcoesDeFuncao {
  readonly papeis: readonly DescricaoDoPapel[];
  readonly equipes: readonly { readonly id: string; readonly nome: string }[];
}

/** Papel e, só quando ele exige, equipe. Dentro de um `Formulario`, chegam como `papel` e `equipeId`. */
export function CamposDeFuncao({
  papeis,
  equipes,
  inicial,
}: OpcoesDeFuncao & { inicial?: { readonly papel: string; readonly equipeId: string | null } }) {
  const [valor, setValor] = useState(inicial?.papel ?? "");
  const escolhido = papeis.find((opcao) => opcao.valor === valor);

  return (
    <>
      <CampoDeSelecao
        nome="papel"
        rotulo="Papel"
        value={valor}
        onChange={(evento) => setValor(evento.target.value)}
        ajuda={escolhido && `Poderá ${escolhido.resumo.charAt(0).toLowerCase()}${escolhido.resumo.slice(1)}`}
      >
        {!inicial && <NativeSelectOption value="">Escolha o papel</NativeSelectOption>}
        {papeis.map((papel) => (
          <NativeSelectOption key={papel.valor} value={papel.valor}>
            {papel.nome}
          </NativeSelectOption>
        ))}
      </CampoDeSelecao>
      {escolhido?.exigeEquipe && (
        <CampoDeSelecao
          nome="equipeId"
          rotulo="Equipe"
          defaultValue={inicial?.equipeId ?? ""}
          ajuda={equipes.length === 0 ? "Ainda não há equipes. Crie uma na aba Equipes." : undefined}
        >
          <NativeSelectOption value="">Escolha a equipe</NativeSelectOption>
          {equipes.map(({ id, nome }) => (
            <NativeSelectOption key={id} value={id}>
              {nome}
            </NativeSelectOption>
          ))}
        </CampoDeSelecao>
      )}
    </>
  );
}
