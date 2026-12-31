import { Check } from "lucide-react";
import Link from "next/link";
import type { ReactElement, ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Ordem e filtros de uma lista. Um menu, e não um `select`: nele, passar pelas opções com as setas já abriria cada uma. */
export const MenuDaLista = ({
  opcoes,
  botao,
  children,
}: {
  opcoes: readonly { readonly nome: string; readonly endereco: string; readonly atual: boolean }[];
  botao: ReactElement;
  children: ReactNode;
}) => (
  // Aberto, ele põe elementos ao lado do botão, que as barras de ações contariam como mais ações.
  <div className="contents">
    <DropdownMenu>
      <DropdownMenuTrigger render={botao}>{children}</DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        {opcoes.map(({ nome, endereco, atual }) => (
          <DropdownMenuItem
            key={endereco}
            className="min-h-11"
            render={<Link href={endereco} prefetch={false} aria-current={atual ? "true" : undefined} />}
          >
            <span className="min-w-0 wrap-anywhere">{nome}</span>
            {atual && <Check aria-hidden className="ml-auto text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
);
