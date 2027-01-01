import { cn } from "cn";

/** O número no menu e no sino. Quem o usa já o diz no nome do link, para leitores de tela. */
export const Contador = ({ contagem, className }: { contagem: number; className?: string }) => (
  <strong
    aria-hidden
    className={cn(
      "absolute grid h-5 min-w-5 place-items-center rounded-full bg-highlight px-1 text-xs leading-none font-bold text-highlight-foreground tabular-nums",
      className,
    )}
  >
    {contagem > 99 ? "99+" : contagem}
  </strong>
);
