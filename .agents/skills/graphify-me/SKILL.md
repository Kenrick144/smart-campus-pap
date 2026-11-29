---
name: graphify-me
description: Map Smart Campus source-code relationships with Graphify to understand modules, dependencies, API routes, data flows and architecture. Use when exploring architecture, tracing changes or planning refactors.
license: MIT
compatibility: Requires Graphify CLI installed separately and a local shell. Graph generation is opt-in.
metadata:
  source: https://github.com/devxit/graphify-me
  adapted-for: Smart Campus
---

# Graphify for Smart Campus

Use Graphify to understand the existing codebase before large changes. This project-local skill does not install Graphify or run it automatically.

## Safety rules

- Never read, print, copy, index, export or commit .env, .env.*, credentials, tokens, API keys, private keys, or secret-bearing files.
- Do not include secrets, personal student data, attendance records or production database contents in a graph.
- Do not run graphify watch, install hooks, connect Obsidian, or create/commit graph artifacts unless the user explicitly asks.
- Do not modify Supabase schema, migrations, RLS policies or production data as part of graph generation.
- Prefer source-code-only extraction. Exclude generated output, dependency folders, build artifacts and data exports.

## Smart Campus mapping priorities

When analyzing the repository, identify relationships among:
- Next.js App Router pages, layouts, route handlers, server actions and middleware
- React components, hooks, UI state and client/server boundaries
- TypeScript domain types, validators, services and data-access modules
- Supabase Auth, profiles, roles, permissions, RLS policies and database access
- Students, teachers, staff, classes, subjects, rooms and timetables
- Attendance, justifications, QR codes, temporary codes, PC reservations and PC Agent
- Untis import/export boundaries and external integrations

## Recommended workflow

1. Inspect repository structure and existing Graphify configuration before running commands.
2. Confirm Graphify CLI is installed and check its current help/version. Do not assume command flags from older versions.
3. Ask before generating or refreshing a graph if this could create files or consume significant resources.
4. Run code-only extraction using the syntax supported by the installed CLI. Exclude secrets and non-code data explicitly.
5. Review graph output for accidental sensitive paths or data before sharing or committing it.
6. Use the graph to trace dependencies, identify impacted modules and plan small, testable changes.
7. Report coverage gaps. A graph is an aid to navigation, not proof that all runtime dependencies or authorization paths were captured.

## Completion report

State the CLI version, extraction command, included/excluded scope, output location, known gaps and whether any files were changed. Never claim Graphify was installed or executed unless the command actually succeeded.
