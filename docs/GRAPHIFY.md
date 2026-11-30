# Graphify no Smart Campus PAP

O Graphify é usado para criar um grafo local de conhecimento do repositório, permitindo explorar dependências, subsistemas e impacto de alterações. Esta integração não altera a aplicação, o schema Supabase, os dados, nem os workflows de produção.

## Instalação no Windows (PowerShell)

Pré-requisitos: Python 3.11.5–3.14 e `uv` instalado.

```powershell
uv tool install graphifyy
graphify install --project --platform codex
```

Abrir a pasta raiz deste repositório no ambiente Codex e executar a skill Graphify:

```text
$graphify . --code-only
```

Se o ambiente expuser o comando como `/graphify`, usar `/graphify . --code-only`.

## Atualizar o grafo

Depois de alterações relevantes ou de um `git pull`, executar na raiz do repositório:

```powershell
graphify update . --code-only
```

Os artefactos são gerados em `graphify-out/` (HTML, relatório Markdown e JSON). São resultados locais; não os adicionar ao Git por defeito.

## Consultar o grafo

```powershell
graphify query "Como se relacionam os módulos Horários e Presenças?"
graphify explain "AttendanceWorkspace"
graphify path "app/horarios/page.tsx" "app/api/attendance/records/route.ts"
```

Os nomes usados em `query`, `explain` e `path` devem corresponder a nós existentes no grafo; ajustar a consulta se o nó não existir.

## Regras de segurança e âmbito

- Executar a análise a partir da raiz de `Kenrick144/smart-campus-pap`.
- Usar `--code-only` para manter a análise focada no código e evitar processamento semântico de documentos ou media.
- Nunca incluir `.env`, tokens, credenciais, dados pessoais de alunos ou exports de produção no grafo.
- Não executar migrações Supabase, não alterar dados e não publicar artefactos do grafo sem autorização explícita.
- Manter o trabalho funcional em branches próprias e integrar alterações em `main` apenas após revisão e testes.
- O Graphify é uma ferramenta de análise; não substitui ESLint, TypeScript, testes, CI nem revisão humana.

## Referências

- Repositório oficial: https://github.com/Graphify-Labs/graphify
- Documentação: https://docs.graphify.com
