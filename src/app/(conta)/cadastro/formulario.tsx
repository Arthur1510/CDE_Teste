"use client";

import { Campo } from "@/components/domain/Formulario";
import { cadastrar } from "../actions";
import { PedidoDeLink } from "../pedido-de-link";

export const FormularioDeCadastro = () => (
  <PedidoDeLink
    titulo="Criar conta"
    explicacao="Enviaremos um link para o seu e-mail. A senha é criada depois de abri-lo."
    enviar={({ nome, email }) => cadastrar({ nome, email })}
    campos={
      <>
        <Campo nome="nome" rotulo="Nome" autoComplete="name" required />
        <Campo nome="email" rotulo="E-mail" type="email" autoComplete="email" required />
      </>
    }
  />
);
