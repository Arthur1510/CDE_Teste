"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Campo, Formulario } from "@/components/domain/Formulario";
import { CARTAO_DOS_AVISOS_POR_EMAIL, OPCAO_DO_RESUMO } from "@/components/lib/avisos-por-email";
import { alterarPerfil, alterarResumoPorEmail, alterarSenha } from "./actions";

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

const NAO_SALVOU = "Não foi possível salvar. Confira a sua conexão e tente de novo.";

/** Salva ao marcar ou desmarcar, sem botão. */
export function OpcaoDoResumo({ gravado }: { gravado: boolean }) {
  const router = useRouter();
  const id = useId();
  const opcao = useRef<HTMLInputElement>(null);
  const [ligado, setLigado] = useState(gravado);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // O Next.js só rola até o cartão. Sem isto, quem chega pelo teclado teria de passar por todos os campos de cima.
  // Só serve a quem chega de outra página: a quem já está nesta, é o menu da conta que entrega o foco ao fechar.
  useEffect(() => {
    if (location.hash === `#${CARTAO_DOS_AVISOS_POR_EMAIL}`) opcao.current?.focus();
  }, []);

  const salvar = async (resumoPorEmail: boolean) => {
    setErro(null);
    setLigado(resumoPorEmail);
    setSalvando(true);
    const resultado = await alterarResumoPorEmail({ resumoPorEmail }).catch(() => null);
    setSalvando(false);
    if (!resultado?.ok) {
      setLigado(!resumoPorEmail);
      return setErro(resultado?.erro.mensagem ?? NAO_SALVOU);
    }
    toast.success(resumoPorEmail ? "Resumo diário ligado" : "Resumo diário desligado");
    router.refresh();
  };

  return (
    <div className="grid gap-1">
      <label className="flex min-h-11 items-center gap-2 has-aria-disabled:text-muted-foreground md:min-h-10">
        <input
          ref={opcao}
          id={OPCAO_DO_RESUMO}
          type="checkbox"
          checked={ligado}
          // E não `disabled`, que tiraria o foco de quem usa o teclado a cada mudança.
          aria-disabled={salvando}
          aria-describedby={erro ? `${id}-erro ${id}-ajuda` : `${id}-ajuda`}
          onChange={({ target }) => {
            if (!salvando) void salvar(target.checked);
          }}
          className="size-4.5 shrink-0 rounded-sm accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring"
        />
        Receber o resumo diário dos avisos
      </label>
      {erro && (
        <p id={`${id}-erro`} role="alert" className="text-xs text-destructive">
          {erro}
        </p>
      )}
      <p id={`${id}-ajuda`} className="text-xs text-muted-foreground">
        No máximo um e-mail por dia, com os avisos que você ainda não leu em todos os seus projetos. Os convites para
        projetos são enviados mesmo com esta opção desligada.
      </p>
    </div>
  );
}
