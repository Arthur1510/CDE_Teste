"use client";

import { useRouter } from "next/navigation";
import { Campo, Formulario } from "@/components/domain/Formulario";
import type { UsuarioDeTeste } from "@/infra/container";
import { entrar, entrarComoUsuarioDeTeste } from "../actions";

export function FormularioDeEntrada({ voltar }: { voltar?: string }) {
  const router = useRouter();
  return (
    <Formulario
      rotulo="Entrar"
      enviar={({ email, senha }) => entrar({ email, senha, voltar })}
      aoConcluir={({ destino }) => router.replace(destino)}
    >
      <Campo nome="email" rotulo="E-mail" type="email" autoComplete="username" required />
      <Campo nome="senha" rotulo="Senha" type="password" autoComplete="current-password" required />
    </Formulario>
  );
}

export function AtalhoDeTeste({ usuarios, voltar }: { usuarios: readonly UsuarioDeTeste[]; voltar?: string }) {
  const router = useRouter();
  return (
    <section aria-labelledby="usuarios-de-teste" className="grid gap-3 border-t pt-4">
      <h2 id="usuarios-de-teste" className="font-semibold">
        Usuários de teste
      </h2>
      {usuarios.length === 0 ? (
        <p className="text-muted-foreground">
          Nenhum foi criado nesta pasta. Pare o servidor e execute <code className="font-mono">npm run db:semear</code>.
        </p>
      ) : (
        <Formulario
          rotulo="Entrar como usuário de teste"
          secundario
          enviar={({ email }) => entrarComoUsuarioDeTeste({ email, voltar })}
          aoConcluir={({ destino }) => router.replace(destino)}
        >
          <fieldset className="grid gap-1">
            <legend className="sr-only">Papel e equipe</legend>
            {usuarios.map(({ email, descricao }, indice) => (
              <label key={email} className="flex min-h-11 items-center gap-2 md:min-h-8">
                <input type="radio" name="email" value={email} defaultChecked={indice === 0} className="size-4.5 shrink-0 accent-primary" />
                {descricao}
              </label>
            ))}
          </fieldset>
        </Formulario>
      )}
    </section>
  );
}
