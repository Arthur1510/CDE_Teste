"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const ITEM = "min-h-11 md:min-h-8";

export function UserMenu({ nome, papel, sair }: { nome: string; papel?: string; sair: (dados: Record<string, never>) => Promise<unknown> }) {
  const router = useRouter();
  const [saindo, iniciar] = useTransition();

  const encerrar = () =>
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

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={saindo}
        className="flex h-11 min-w-0 items-center gap-2 rounded-md px-2 text-right outline-none focus-visible:ring-3 focus-visible:ring-shell-foreground"
      >
        <span className="sr-only">Conta: </span>
        <span className="grid min-w-0 leading-4">
          <span className="truncate text-xs font-semibold">{nome}</span>
          {papel && <span className="truncate text-xs">{papel}</span>}
        </span>
        <ChevronDown aria-hidden className="size-4 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem className={ITEM} render={<Link href="/projetos" />}>
          Meus projetos
        </DropdownMenuItem>
        <DropdownMenuItem className={ITEM} render={<Link href="/perfil" />}>
          Meu perfil e senha
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className={ITEM} onClick={encerrar}>
          Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
