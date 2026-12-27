"use client";

import { Campo } from "@/components/domain/Formulario";
import { pedirRecuperacao } from "../actions";
import { PedidoDeLink } from "../pedido-de-link";

export const FormularioDeRecuperacao = () => (
  <PedidoDeLink
    titulo="Criar nova senha"
    explicacao="Enviaremos um link para o seu e-mail."
    enviar={({ email }) => pedirRecuperacao({ email })}
    campos={<Campo nome="email" rotulo="E-mail" type="email" autoComplete="email" required />}
  />
);
