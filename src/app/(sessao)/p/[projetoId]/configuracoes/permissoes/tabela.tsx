"use client";

import { Check } from "lucide-react";
import { DataTable } from "@/components/domain/DataTable";

/** Seção 3 do PRD, na ordem de `OPCOES_DE_PAPEL`: coordenador, projetista, obra e leitor. */
const PERMISSOES: readonly (readonly [string, readonly [string, string, string, string]])[] = [
  ["Ver WIP", ["De todas as equipes", "Só da própria equipe", "Não", "Não"]],
  ["Ver compartilhados", ["Sim", "Sim", "Não", "Não"]],
  ["Ver publicados", ["Sim", "Sim", "Só os vigentes, nas fases que a obra recebe", "Só os vigentes"]],
  ["Ver painel e auditoria", ["Sim", "Não", "Não", "Não"]],
  ["Enviar e pedir aprovação", ["Não", "Da própria equipe", "Não", "Não"]],
  ["Aprovar e devolver", ["Sim", "Não", "Não", "Não"]],
  ["Publicar", ["Sim", "Não", "Não", "Não"]],
  ["Organizar subpastas", ["Em qualquer disciplina", "Nas próprias disciplinas", "Não", "Não"]],
  [
    "Apontamentos",
    [
      "Criar, gerir equipes, tratar e encerrar",
      "Criar, tratar, encerrar os próprios e gerir equipes da disciplina",
      "Não",
      "Não",
    ],
  ],
  ["RFIs", ["Encaminhar, responder e encerrar", "Responder", "Abrir e encerrar", "Não"]],
  ["Liberar acesso a uma pasta", ["Sim", "Não", "Não", "Não"]],
  ["Configurar o projeto", ["Sim", "Não", "Não", "Não"]],
];

const Permissao = ({ valor }: { valor: string }) =>
  valor === "Não" ? (
    <span className="text-muted-foreground">{valor}</span>
  ) : (
    <span className="md:flex md:gap-1.5">
      <Check
        aria-hidden
        className="size-4 shrink-0 text-status-publicado-fg max-md:mr-1.5 max-md:inline max-md:align-[-3px] md:mt-0.5"
      />
      {valor}
    </span>
  );

export function TabelaDePermissoes({ papeis }: { papeis: readonly string[] }) {
  return (
    <DataTable
      rotulo="Permissões de cada papel"
      colunas={[
        { titulo: "Permissão", celula: ([nome]) => <span className="font-semibold">{nome}</span> },
        ...papeis.map((titulo, indice) => ({
          titulo,
          celula: ([, valores]: (typeof PERMISSOES)[number]) => <Permissao valor={valores[indice]} />,
        })),
      ]}
      itens={PERMISSOES}
      chave={([nome]) => nome}
      vazio={null}
    />
  );
}
