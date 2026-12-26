# Design System & Guia de UI — [Nome do Produto]

> Contrato visual para evitar *Visual Drift* entre sessões e agentes de IA.

---

## 1. Direção Visual e Densidade
- **Kit base:** `shadcn/ui` (Tailwind CSS + Radix) — instalar primitivas sempre via `npx shadcn@latest add <comp>`.
- **Referência estética:** [ex.: Trimble Modus — alta densidade informacional, barras estreitas, foco em dados técnicos].
- **Tipografia:**
  - Interface: `[ex.: Open Sans / Inter]`
  - Códigos técnicos (pranchas, revisões, IDs): `font-mono` obrigatório.
  - Datas, contadores e tamanhos de arquivo: `tabular-nums` obrigatório.

---

## 2. Tokens Semânticos (Definidos em `src/app/globals.css`)
> **Proibido** usar cores soltas do Tailwind (`bg-green-500`, `text-amber-600`) para estados de domínio. Use sempre variáveis CSS semânticas via componente dedicado.

| Estado de Domínio | Token Background | Token Foreground | Componente Obrigatório |
| :--- | :--- | :--- | :--- |
| `WIP` | `--status-wip-bg` | `--status-wip-fg` | `<RevisionStatusBadge />` |
| `SHARED` | `--status-shared-bg` | `--status-shared-fg` | `<RevisionStatusBadge />` |
| `PUBLISHED` | `--status-published-bg` | `--status-published-fg` | `<RevisionStatusBadge />` |
| `ARCHIVED` | `--status-archived-bg` | `--status-archived-fg` | `<RevisionStatusBadge />` |

---

## 3. Arquitetura do App Shell e Telas Principais
- **App Shell:** Top Navbar fixa (`h-12`) + Rail lateral (`w-12`) + Área de trabalho (`h-screen overflow-hidden`, scroll interno).
- **Tela 1 — [ex.: Workspace / Pastas]:** Árvore colapsável (`w-64`) + DataTable densa (`h-10`/linha) + Painel Inspetor lateral (`Sheet` / `w-[440px]`).
- **Tela 2 — [ex.: Fila de Aprovação]:** Split view Master-Detail (`45%` lista / `55%` mesa de decisão).
- **URL como estado:** pasta ativa, item selecionado e filtros sincronizados na query string (`?folder=&doc=&state=`).

---

## 4. Contratos Obrigatórios de Comportamento
1. **Zero lógica de permissão no JSX:** botões e menus leem exclusivamente `allowedActions.*` retornado pelo servidor.
2. **4 Estados por tela/componente de dados:** `Loading` (`Skeleton` preservando altura), `Empty` (com CTA claro), `Error` (mensagem acionável) e `Populated`.
3. **Sem modais empilhados:** detalhes secundários usam painel lateral (`Sheet`), reservando `Dialog`/`AlertDialog` para ações focadas (ex.: Upload, confirmação de publicação).
