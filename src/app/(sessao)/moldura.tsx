import type { ReactNode } from "react";
import { AppShell } from "@/components/domain/AppShell";
import type { Tela } from "@/core/domain/menu";
import type { ProjetoAberto } from "@/core/use-cases/abrir-projeto";
import { sair } from "../(conta)/actions";

export const MolduraDaConta = ({ nome, children }: { nome: string; children: ReactNode }) => (
  <AppShell pessoa={{ nome }} sair={sair}>
    {children}
  </AppShell>
);

export const MolduraDoProjeto = ({
  aberto: { projeto, pessoa, papel, menu },
  tela,
  children,
}: {
  aberto: ProjetoAberto;
  tela: Tela;
  children: ReactNode;
}) => (
  <AppShell
    pessoa={{ nome: pessoa.nome, papel: papel?.nome ?? "Administrador geral" }}
    projeto={{ id: projeto.id, nome: projeto.nome, menu, telaAtual: tela }}
    sair={sair}
  >
    {children}
  </AppShell>
);
