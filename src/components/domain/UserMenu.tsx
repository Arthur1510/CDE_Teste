"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { confirmarSaida } from "../hooks/use-aviso-ao-sair";
import { CARTAO_DOS_AVISOS_POR_EMAIL, OPCAO_DO_RESUMO } from "../lib/avisos-por-email";

const ITEM = "min-h-11 md:min-h-9";

const iniciais = (nome: string) => {
  const partes = nome.trim().split(/\s+/);
  return [partes[0], partes.length > 1 ? partes.at(-1) : ""].map((parte) => parte?.charAt(0).toUpperCase()).join("");
};

export function UserMenu({ nome, papel, sair }: { nome: string; papel?: string; sair: (dados: Record<string, never>) => Promise<unknown> }) {
  const router = useRouter();
  const [saindo, iniciar] = useTransition();
  // Em Meu perfil a página não muda: o Next.js não rola de novo até a opção, e o menu devolveria o foco ao botão.
  // Nas outras a opção ainda não existe, e é ela que se dá o foco ao aparecer.
  const [opcaoNaTela, setOpcaoNaTela] = useState<HTMLElement | null>(null);

  const encerrar = () => {
    if (!confirmarSaida()) return;
    iniciar(async () => {
      try {
        await sair({});
        router.replace("/entrar");
        // Esvazia o que o Next.js guarda para "voltar": sem isto, a tela anterior reapareceria depois da saída.
        router.refresh();
      } catch {
        toast.error("Não foi possível sair. Confira a sua conexão e tente de novo.");
      }
    });
  };

  const irParaAOpcao = () => {
    // O menu dá o foco sem rolar.
    opcaoNaTela?.scrollIntoView({ block: "center" });
    return opcaoNaTela;
  };

  return (
    <DropdownMenu onOpenChange={(aberto) => aberto && setOpcaoNaTela(null)}>
      <DropdownMenuTrigger
        disabled={saindo}
        className="flex h-11 min-w-0 items-center gap-2 rounded-lg px-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
      >
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-strong text-xs font-bold text-primary-foreground"
        >
          {iniciais(nome)}
        </span>
        <span className="sr-only">Conta: </span>
        <span className="grid min-w-0 leading-4 max-md:sr-only">
          <span className="truncate text-xs font-semibold">{nome}</span>
          {papel && <span className="truncate text-xs text-muted-foreground">{papel}</span>}
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" finalFocus={opcaoNaTela ? irParaAOpcao : undefined} className="w-56">
        <DropdownMenuItem className={ITEM} render={<Link href="/projetos" />}>
          Meus projetos
        </DropdownMenuItem>
        <DropdownMenuItem className={ITEM} render={<Link href="/perfil" />}>
          Meu perfil e senha
        </DropdownMenuItem>
        <DropdownMenuItem
          className={ITEM}
          onClick={() => setOpcaoNaTela(document.getElementById(OPCAO_DO_RESUMO))}
          render={<Link href={`/perfil#${CARTAO_DOS_AVISOS_POR_EMAIL}`} />}
        >
          Avisos por e-mail
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className={ITEM} onClick={encerrar}>
          Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
