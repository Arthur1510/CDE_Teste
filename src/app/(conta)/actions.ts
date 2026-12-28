"use server";

import { after } from "next/server";
import { z } from "zod";
import { negado } from "@/core/domain/erros";
import { lerNome } from "@/core/domain/nome";
import { lerEmail } from "@/core/domain/usuario";
import { aceitarConvite } from "@/core/use-cases/aceitar-convite";
import { confirmarConta, criarContaPorConvite, entrarNaConta, entrarPorConvite } from "@/core/use-cases/entrar-na-conta";
import { credencialDeTeste } from "@/infra/container";
import { actionAutenticada, actionPublica } from "../_servidor/criar-action";
import { destinoSeguro } from "./destino";

const texto = z.string();
const aoEntrar = (voltar?: string) => ({ destino: destinoSeguro(voltar) });

export const entrar = actionPublica(
  z.object({ email: texto, senha: texto, voltar: texto.optional() }),
  async ({ voltar, ...credencial }, contexto) => {
    await entrarNaConta(contexto, credencial);
    return aoEntrar(voltar);
  },
);

export const entrarComoUsuarioDeTeste = actionPublica(
  z.object({ email: texto, voltar: texto.optional() }),
  async ({ email, voltar }, contexto) => {
    const credencial = credencialDeTeste(email);
    if (!credencial) throw negado();
    await entrarNaConta(contexto, credencial);
    return aoEntrar(voltar);
  },
);

// Nestas duas, o envio fica para depois da resposta: a demora dele diria se o e-mail tem conta.
export const cadastrar = actionPublica(z.object({ nome: texto, email: texto }), async (dados, { auth }) => {
  const conta = { nome: lerNome(dados.nome), email: lerEmail(dados.email) };
  after(() => auth.cadastrar(conta));
});

export const pedirRecuperacao = actionPublica(z.object({ email: texto }), async (dados, { auth }) => {
  const email = lerEmail(dados.email);
  after(() => auth.pedirRecuperacao(email));
});

export const criarSenha = actionPublica(z.object({ codigo: texto, senha: texto }), async (dados, contexto) => {
  await confirmarConta(contexto, dados);
  return aoEntrar();
});

export const criarContaDoConvite = actionPublica(
  z.object({ token: texto, nome: texto, senha: texto }),
  async (dados, contexto) => {
    await criarContaPorConvite(contexto, dados);
    return aoEntrar();
  },
);

export const entrarPeloConvite = actionPublica(z.object({ token: texto, senha: texto }), async (dados, contexto) => {
  await entrarPorConvite(contexto, dados);
  return aoEntrar();
});

export const aceitarConviteAberto = actionAutenticada(z.object({ token: texto }), async ({ token }, sessao) => {
  await aceitarConvite(sessao, token);
  return aoEntrar();
});

export const sair = actionAutenticada(z.object({}), (_, { auth }) => auth.sair());
