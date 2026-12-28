---
name: revisar-frontend
description: Fotografa as telas em várias larguras e pede a um revisor isolado que as compare com o design system (ex.: /revisar-frontend ou /revisar-frontend pastas). Use depois de criar ou mudar telas.
---

# Revisar Frontend

## 1. Capturar
- Tudo: `npm run revisar:telas`
- Uma tela: `npm run revisar:telas -- -g "<tela>"`, com os nomes de `tests/revisao-visual/capturar.spec.ts`.

O comando refaz o build e usa a porta 3100, a mesma de `npm run test:e2e`: não rode os dois ao mesmo tempo. As imagens ficam em `.local/revisao-visual/`, fora do Git.

Tela nova que não está na lista: acrescente-a ao arquivo antes de capturar. Se a captura falhar, pare e mostre o erro; não revise imagens antigas.

## 2. Revisar
Chame o agente `revisor-de-frontend` em contexto limpo. Informe **só** a pasta e as telas a examinar. Não conte o que mudou nem o que você espera encontrar.

Se o agente não estiver disponível na sessão, use um agente genérico e mande-o seguir `.claude/agents/revisor-de-frontend.md`.

## 3. Conferir e apresentar
1. Abra as capturas dos achados Altos e Médios e descarte o que não se confirma.
2. Mostre ao usuário a tabela de achados e a sua recomendação.
3. **Só corrija com o aval do usuário.** Mudança de regra visual entra primeiro em `docs/design-system.md`.

## 4. Fechar
Depois de corrigir, capture de novo as telas afetadas e confira. Achado que se mede (alinhamento, largura, rolagem) vira teste em `tests/e2e/layout.spec.ts`, para não voltar.
