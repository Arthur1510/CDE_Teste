"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Campo, Formulario } from "@/components/domain/Formulario";
import { Button } from "@/components/ui/button";
import { aceitarConviteAberto, criarContaDoConvite, entrarPeloConvite } from "../../actions";
import { CampoDeSenhaNova } from "../../campo-de-senha";
import { LinkDeTexto, Rodape } from "../../partes";

/** Só com o link em mãos se chega aqui; mesmo assim, a tela não diz se o e-mail já tem conta antes de uma tentativa. */
export function EntradaPeloConvite({ token, email }: { token: string; email: string }) {
  const router = useRouter();
  const [modo, setModo] = useState<"INICIAL" | "CRIAR" | "ENTRAR" | "JA_EXISTIA">("INICIAL");
  /** O que a action recusou, para não se perder na troca de formulário. */
  const [recusado, setRecusado] = useState({ nome: "", senha: "" });
  const concluir = ({ destino }: { destino: string }) => router.replace(destino);
  const campoDoEmail = <Campo nome="email" rotulo="E-mail" type="email" value={email} readOnly autoComplete="username" />;

  if (modo === "ENTRAR" || modo === "JA_EXISTIA") {
    return (
      <>
        {modo === "JA_EXISTIA" && (
          <p role="status" className="rounded-lg bg-selected px-3 py-2">
            Já existe uma conta com este e-mail. Entre para aceitar o convite. Se você ainda não criou a senha, use
            “Esqueci a senha”.
          </p>
        )}
        <Formulario
          key="entrar"
          rotulo="Entrar no projeto"
          enviar={({ senha }) => entrarPeloConvite({ token, senha })}
          aoConcluir={concluir}
        >
          {campoDoEmail}
          <Campo
            nome="senha"
            rotulo="Senha"
            type="password"
            autoComplete="current-password"
            defaultValue={recusado.senha}
            autoFocus
            required
          />
        </Formulario>
        <Rodape>
          <Button variant="link" className="h-auto p-0 font-normal" onClick={() => setModo("CRIAR")}>
            Ainda não tenho conta
          </Button>
          <LinkDeTexto href="/recuperar">Esqueci a senha</LinkDeTexto>
        </Rodape>
      </>
    );
  }

  return (
    <>
      <Formulario
        key="criar"
        rotulo="Criar conta e entrar no projeto"
        enviar={async ({ nome, senha }) => {
          const resultado = await criarContaDoConvite({ token, nome, senha });
          if (!resultado.ok && resultado.erro.codigo === "CONFLITO") {
            setRecusado({ nome, senha });
            setModo("JA_EXISTIA");
          }
          return resultado;
        }}
        aoConcluir={concluir}
      >
        {campoDoEmail}
        <Campo
          nome="nome"
          rotulo="Nome"
          autoComplete="name"
          defaultValue={recusado.nome}
          autoFocus={modo === "CRIAR"}
          required
        />
        <CampoDeSenhaNova rotulo="Crie uma senha" valorInicial={recusado.senha} />
      </Formulario>
      <Rodape>
        <Button variant="link" className="h-auto p-0 font-normal" onClick={() => setModo("ENTRAR")}>
          Já tenho conta
        </Button>
      </Rodape>
    </>
  );
}

export function AceiteDoConvite({ token }: { token: string }) {
  const router = useRouter();
  return (
    <Formulario
      rotulo="Entrar no projeto"
      enviar={() => aceitarConviteAberto({ token })}
      aoConcluir={({ destino }) => router.replace(destino)}
    />
  );
}
