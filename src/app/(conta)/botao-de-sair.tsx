"use client";

import { useRouter } from "next/navigation";
import { Formulario } from "@/components/domain/Formulario";
import { sair } from "./actions";

/** A pessoa continua na mesma página, já fora da conta. */
export function BotaoDeSair({ rotulo }: { rotulo: string }) {
  const router = useRouter();
  return (
    <Formulario
      rotulo={rotulo}
      enviar={async () => {
        // A única recusa possível é a de quem já estava fora, e o resultado é o mesmo.
        await sair({});
        return { ok: true, dados: null };
      }}
      aoConcluir={() => router.refresh()}
    />
  );
}
