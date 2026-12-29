import { cn } from "cn";
import Link from "next/link";
import type { ReactNode } from "react";
import { SUPERFICIE } from "@/components/domain/Cartao";
import { buttonVariants } from "@/components/ui/button";

export const CartaoCentral = ({ children }: { children: ReactNode }) => (
  <main className="flex min-h-dvh flex-col items-center gap-6 px-4 py-8 sm:justify-center">
    <p className="text-[1.75rem] leading-8 font-bold text-primary">CDE</p>
    <div data-slot="conta" className={cn(SUPERFICIE, "grid w-full max-w-105 gap-4 p-6 sm:p-8")}>
      {children}
    </div>
  </main>
);

export function Cabecalho({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <header className="grid gap-1">
      <h1 className="text-xl font-bold">{titulo}</h1>
      {children && <p className="text-muted-foreground">{children}</p>}
    </header>
  );
}

export function LinkDeTexto({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="rounded-sm text-primary underline-offset-4 outline-none in-[p]:underline hover:underline focus-visible:ring-3 focus-visible:ring-ring"
    >
      {children}
    </Link>
  );
}

export function LinkDeAcao({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={cn(buttonVariants(), "h-11 w-full md:h-10")}>
      {children}
    </Link>
  );
}

export const Rodape = ({ children }: { children: ReactNode }) => (
  <nav className="flex flex-wrap justify-between gap-x-4 gap-y-3">{children}</nav>
);
