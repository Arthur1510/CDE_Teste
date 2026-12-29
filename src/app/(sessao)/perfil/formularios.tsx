"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Campo, Formulario } from "@/components/domain/Formulario";
import { alterarPerfil, alterarSenha } from "./actions";

export function FormularioDePerfil({ nome, email }: { nome: string; email: string }) {
  const router = useRouter();
  return (
    <Formulario
      rotulo="Salvar"
      enviar={(valores) => alterarPerfil({ nome: valores.nome })}
      aoConcluir={() => {
        toast.success("Perfil salvo");
        router.refresh();
      }}
    >
      <Campo nome="nome" rotulo="Nome" autoComplete="name" defaultValue={nome} required />
      <Campo nome="email" rotulo="E-mail" type="email" value={email} readOnly ajuda="Não pode ser mudado." />
    </Formulario>
  );
}

export function FormularioDeSenha() {
  return (
    <Formulario
      rotulo="Trocar a senha"
      secundario
      enviar={({ senhaAtual, novaSenha }) => alterarSenha({ senhaAtual, novaSenha })}
      aoConcluir={() => toast.success("Senha trocada")}
    >
      <Campo nome="senhaAtual" rotulo="Senha atual" type="password" autoComplete="current-password" required />
      <Campo
        nome="novaSenha"
        rotulo="Nova senha"
        type="password"
        autoComplete="new-password"
        ajuda="Mínimo de 10 caracteres."
        required
      />
    </Formulario>
  );
}
