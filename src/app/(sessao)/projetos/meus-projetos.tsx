"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ActionBar } from "@/components/domain/ActionBar";
import { ACIONA_A_LINHA, DataTable, type Coluna } from "@/components/domain/DataTable";
import { EstadoVazio } from "@/components/domain/EstadoVazio";
import { Campo, Formulario } from "@/components/domain/Formulario";
import { InspectorPanel } from "@/components/domain/InspectorPanel";
import { LinkDoConvite, type LinkCriado } from "@/components/domain/LinkDoConvite";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import type { EstadoDaAcao } from "@/core/domain/policies";
import { criarProjeto } from "./actions";

interface ProjetoNaLista {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
  readonly papel: string | null;
  readonly endereco: string;
}

const COLUNAS: readonly Coluna<ProjetoNaLista>[] = [
  {
    titulo: "Projeto",
    ordenarPor: ({ nome }) => nome,
    celula: ({ nome, endereco }) => (
      <Link href={endereco} className={ACIONA_A_LINHA}>
        {nome}
      </Link>
    ),
  },
  {
    titulo: "Código",
    ordenarPor: ({ codigo }) => codigo,
    celula: ({ codigo }) => <span className="font-mono text-xs">{codigo}</span>,
  },
  {
    titulo: "Seu papel",
    ordenarPor: ({ papel }) => papel ?? "",
    celula: ({ papel }) => papel ?? <span className="text-muted-foreground">Não é membro</span>,
  },
];

export function MeusProjetos({
  titulo,
  email,
  novoProjeto,
  projetos,
}: {
  titulo: ReactNode;
  email: string;
  novoProjeto: EstadoDaAcao;
  projetos: readonly ProjetoNaLista[];
}) {
  const [criando, setCriando] = useState(false);

  return (
    <ListaComPainel
      titulo={titulo}
      acoes={
        <ActionBar
          acoes={[{ rotulo: "Novo projeto", estado: novoProjeto, tipo: "PRINCIPAL", aoAcionar: () => setCriando(true) }]}
        />
      }
      painel={criando && <PainelDeNovoProjeto email={email} aoFechar={() => setCriando(false)} />}
    >
      <DataTable
        rotulo="Meus projetos"
        colunas={COLUNAS}
        itens={projetos}
        chave={({ id }) => id}
        vazio={
          novoProjeto.permitida ? (
            <EstadoVazio titulo="Ainda não há projetos">Crie o primeiro em “Novo projeto”.</EstadoVazio>
          ) : (
            <EstadoVazio titulo="Você ainda não participa de nenhum projeto">
              Peça à coordenação do projeto um convite para{" "}
              <strong className="text-foreground wrap-anywhere">{email}</strong>.
            </EstadoVazio>
          )
        }
      />
    </ListaComPainel>
  );
}

function PainelDeNovoProjeto({ email, aoFechar }: { email: string; aoFechar: () => void }) {
  const router = useRouter();
  const [convite, setConvite] = useState<LinkCriado | null>(null);

  if (convite) {
    return (
      <InspectorPanel titulo="Projeto criado" aoFechar={aoFechar}>
        <LinkDoConvite {...convite} />
      </InspectorPanel>
    );
  }
  return (
    <InspectorPanel titulo="Novo projeto" aoFechar={aoFechar}>
      <Formulario
        rotulo="Criar projeto"
        enviar={({ nome, codigo, email: emailDoCoordenador }) => criarProjeto({ nome, codigo, emailDoCoordenador })}
        aoConcluir={(criado) => {
          router.refresh();
          if (criado) return setConvite(criado);
          toast.success("Projeto criado");
          aoFechar();
        }}
      >
        <Campo nome="nome" rotulo="Nome" autoComplete="off" required />
        <Campo
          nome="codigo"
          rotulo="Código"
          ajuda="De 2 a 6 letras maiúsculas ou números. Fará parte do nome dos arquivos e não poderá ser mudado."
          autoComplete="off"
          maxLength={6}
          required
        />
        <Campo
          nome="email"
          rotulo="E-mail do coordenador"
          ajuda={`Se for você, informe o seu: ${email}.`}
          type="email"
          autoComplete="off"
          required
        />
      </Formulario>
    </InspectorPanel>
  );
}
