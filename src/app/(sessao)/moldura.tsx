import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AppShell, type ProjetoNoShell } from "@/components/domain/AppShell";
import { COOKIE_DO_MENU } from "@/components/lib/menu-lembrado";
import type { Tela } from "@/core/domain/menu";
import type { ProjetoAberto } from "@/core/use-cases/abrir-projeto";
import { sair } from "../(conta)/actions";

export const MolduraDaConta = ({ nome, children }: { nome: string; children: ReactNode }) => (
  <AppShell pessoa={{ nome }} sair={sair}>
    {children}
  </AppShell>
);

export async function MolduraDoProjeto({
  aberto: { projeto, pessoa, papel, menu },
  tela,
  busca,
  children,
}: {
  aberto: ProjetoAberto;
  tela: Tela;
  busca?: ProjetoNoShell["busca"];
  children: ReactNode;
}) {
  const menuAberto = (await cookies()).get(COOKIE_DO_MENU)?.value === "1";
  return (
    <AppShell
      pessoa={{ nome: pessoa.nome, papel: papel?.nome ?? "Administrador geral" }}
      projeto={{ id: projeto.id, nome: projeto.nome, menu, telaAtual: tela, menuAberto, busca }}
      sair={sair}
    >
      {children}
    </AppShell>
  );
}
