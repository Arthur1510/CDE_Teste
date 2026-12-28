"use client";

import { useRouter } from "next/navigation";
import { Formulario } from "@/components/domain/Formulario";
import { criarSenha } from "../actions";
import { CampoDeSenhaNova } from "../campo-de-senha";

export function FormularioDeSenha({ codigo }: { codigo: string }) {
  const router = useRouter();
  return (
    <Formulario
      rotulo="Criar senha e entrar"
      enviar={({ senha }) => criarSenha({ codigo, senha })}
      aoConcluir={({ destino }) => router.replace(destino)}
    >
      <CampoDeSenhaNova rotulo="Nova senha" />
    </Formulario>
  );
}
