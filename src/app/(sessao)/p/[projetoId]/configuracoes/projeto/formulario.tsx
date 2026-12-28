"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Campo, Formulario } from "@/components/domain/Formulario";
import { alterarProjeto } from "../actions";

export function FormularioDoProjeto({
  projetoId,
  nome,
  codigo,
}: {
  projetoId: string;
  nome: string;
  codigo: string;
}) {
  const router = useRouter();
  return (
    <Formulario
      rotulo="Salvar"
      enviar={(valores) => alterarProjeto({ projetoId, nome: valores.nome })}
      aoConcluir={() => {
        toast.success("Projeto salvo");
        router.refresh();
      }}
    >
      <Campo nome="nome" rotulo="Nome" autoComplete="off" defaultValue={nome} required />
      <Campo
        nome="codigo"
        rotulo="Código"
        value={codigo}
        readOnly
        ajuda="Não pode ser mudado, porque faz parte do nome dos arquivos."
      />
    </Formulario>
  );
}
