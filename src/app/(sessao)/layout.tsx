import { Toaster } from "@/components/ui/sonner";

/** Sem dados nem verificação de acesso: um layout não roda de novo a cada navegação, e cada página confere o seu. */
export default function LayoutDeSessao({ children }: LayoutProps<"/">) {
  return (
    <>
      {children}
      <Toaster position="bottom-center" mobileOffset={{ bottom: "4.5rem" }} containerAriaLabel="Confirmações" />
    </>
  );
}
