"use client";

import { cn } from "cn";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ActionBar } from "@/components/domain/ActionBar";
import { SUPERFICIE } from "@/components/domain/Cartao";
import { ACIONA_A_LINHA, DataTable, type Coluna } from "@/components/domain/DataTable";
import { EstadoVazio } from "@/components/domain/EstadoVazio";
import { Campo, Formulario } from "@/components/domain/Formulario";
import { InspectorPanel } from "@/components/domain/InspectorPanel";
import { ResultadoDoConvite, type ConviteEntregue } from "@/components/domain/LinkDoConvite";
import { ListaComPainel } from "@/components/domain/ListaComPainel";
import { Skeleton } from "@/components/ui/skeleton";
import type { EstadoDaAcao } from "@/core/domain/policies";
import { criarProjeto } from "./actions";
import { DesenhoDoProjeto } from "./desenho";

interface ProjetoNaLista {
  readonly id: string;
  readonly codigo: string;
  readonly nome: string;
  readonly papel: string | null;
  readonly endereco: string;
  readonly pendencias: readonly { readonly rotulo: string; readonly endereco: string }[];
}

const ETIQUETA_PENDENCIA =
  "relative z-1 inline-flex w-fit items-center rounded bg-highlight px-2 py-0.5 text-xs font-semibold text-highlight-foreground tabular-nums outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring";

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
  {
    titulo: "Pendentes",
    semRotuloNaLista: true,
    celula: ({ pendencias }) =>
      pendencias.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {pendencias.map(({ rotulo, endereco }) => (
            <Link key={endereco} href={endereco} className={ETIQUETA_PENDENCIA}>
              {rotulo}
            </Link>
          ))}
        </div>
      ),
  },
];

const CARTOES = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-4";

const Cartoes = ({ projetos }: { projetos: readonly ProjetoNaLista[] }) => (
  <ul aria-label="Meus projetos" className={CARTOES}>
    {projetos.map(({ id, codigo, nome, papel, endereco, pendencias }) => (
      <li key={id} className={cn(SUPERFICIE, "relative overflow-hidden hover:shadow-md")}>
        <DesenhoDoProjeto codigo={codigo} />
        <div className="grid gap-1 p-4 md:p-5">
          <Link href={endereco} className={cn(ACIONA_A_LINHA, "justify-self-start text-lg font-bold")}>
            {nome}
          </Link>
          <p className="text-muted-foreground">
            <span className="font-mono text-xs">{codigo}</span> · {papel ?? "Não é membro"}
          </p>
          {pendencias.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {pendencias.map((item) => (
                <Link key={item.endereco} href={item.endereco} className={ETIQUETA_PENDENCIA}>
                  {item.rotulo}
                </Link>
              ))}
            </div>
          )}
        </div>
      </li>
    ))}
  </ul>
);

export const CartoesCarregando = () => (
  <div role="status">
    <span className="sr-only">Carregando…</span>
    <div aria-hidden className={CARTOES}>
      {Array.from({ length: 3 }, (_, indice) => (
        <div key={indice} className={cn(SUPERFICIE, "overflow-hidden")}>
          <Skeleton className="h-39 rounded-none" />
          <div className="grid gap-3 p-4 md:p-5">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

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
  // Quem cria projetos vê todos os que existem, e uma lista longa pede linhas e ordenação.
  const emCartoes = !novoProjeto.permitida && projetos.length > 0;

  return (
    <ListaComPainel
      titulo={titulo}
      emCartoes={emCartoes}
      acoes={
        <ActionBar
          acoes={[{ rotulo: "Novo projeto", estado: novoProjeto, tipo: "PRINCIPAL", aoAcionar: () => setCriando(true) }]}
        />
      }
      painel={criando && <PainelDeNovoProjeto email={email} aoFechar={() => setCriando(false)} />}
    >
      {emCartoes ? (
        <Cartoes projetos={projetos} />
      ) : (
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
      )}
    </ListaComPainel>
  );
}

function PainelDeNovoProjeto({ email, aoFechar }: { email: string; aoFechar: () => void }) {
  const router = useRouter();
  const [entregue, setEntregue] = useState<ConviteEntregue | null>(null);

  if (entregue) {
    return (
      <InspectorPanel titulo="Projeto criado" aoFechar={aoFechar}>
        <ResultadoDoConvite {...entregue} />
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
          if (criado.link || criado.emailEnviado !== null) return setEntregue(criado);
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
