"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Formulario, GrupoDeCampos } from "@/components/domain/Formulario";
import type { DescricaoDoFormato, Formato } from "@/core/domain/formato";
import { definirFormatos } from "./actions";

export function FormatosAceitos({
  projetoId,
  formatosAceitos,
  opcoes,
}: {
  projetoId: string;
  formatosAceitos: readonly Formato[];
  opcoes: readonly Pick<DescricaoDoFormato, "valor" | "nome">[];
}) {
  const router = useRouter();
  // O que a tela mostrava ao abrir, e não as props: com elas, salvar desfaria sem aviso a mudança de outra pessoa.
  const [origem, setOrigem] = useState(formatosAceitos);
  const [marcados, setMarcados] = useState(formatosAceitos);

  return (
    <Formulario
      rotulo="Atualizar formatos"
      enviar={() => definirFormatos({ projetoId, formatos: marcados, origem })}
      aoConcluir={() => {
        setOrigem(marcados);
        toast.success("Formatos atualizados");
        router.refresh();
      }}
    >
      <GrupoDeCampos
        nome="formatosAceitos"
        rotulo="Formatos aceitos"
        ajuda="A mudança vale para os próximos envios. O que já foi enviado continua disponível."
      >
        <div className="grid gap-x-6 sm:grid-cols-2">
          {opcoes.map(({ valor, nome }) => (
            <label key={valor} className="flex min-h-11 items-center gap-2 md:min-h-8">
              <input
                type="checkbox"
                checked={marcados.includes(valor)}
                onChange={({ target }) =>
                  setMarcados((atuais) =>
                    target.checked ? [...atuais, valor] : atuais.filter((formato) => formato !== valor),
                  )
                }
                className="size-4.5 shrink-0 accent-primary"
              />
              {nome}
            </label>
          ))}
        </div>
      </GrupoDeCampos>
    </Formulario>
  );
}
