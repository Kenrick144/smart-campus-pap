# Emil Kowalski — Agent Skills

This directory contains the complete project-local copy of the **20 skills** from [emilkowalski/skills](https://github.com/emilkowalski/skills), pinned to source commit `cdc447ac47ade70daa931b5134a56f9ba0b26e95`.

## Installed location

The skills live in `.agents/skills/<skill-name>/`. This is the project-level Agent Skills location used by Codex and several compatible coding agents. They are versioned with this repository, so a fresh checkout retains the same instructions.

## Included skills

- `animate-expo`
- `animate`
- `animation-performance`
- `animation-vocabulary`
- `apple-design`
- `ask-emil`
- `ask-sonner`
- `break-ui`
- `choreograph`
- `emil-design-eng`
- `find-animation-opportunities`
- `gestures`
- `improve-animations`
- `learn-taste`
- `mobile-native`
- `pick-ui-library`
- `prototype`
- `remove-animations`
- `review-animations`
- `write-swift`

## Integrity check

Run:

```bash
node scripts/verify-agent-skills.mjs
```

The check confirms that all 29 upstream files are present, every skill has a `SKILL.md`, and every file matches its pinned upstream Git blob SHA.

## Updating

Review the upstream repository first, then update the pinned source commit and copied files together. The original CLI install command is:

```bash
npx skills@latest add emilkowalski/skills -a codex --copy -y
```

Do not update this folder independently of `.agents/skills/skills-manifest.json` and the verification test.

## Attribution and licence

Copyright and licence terms are retained in [LICENSE](./LICENSE). These skill instructions are supplied by Emil Kowalski's upstream repository; they do not automatically authorize changes to application code. Review and approval rules inside individual skills still apply.

## Additional Smart Campus skills

The following project-local skills were selected for the Next.js + TypeScript + Supabase application:

- `graphify-me` — map code relationships; installation and graph generation remain opt-in.
- `unslop` — remove generic AI-style wording from project copy.
- `frontend-design` — build distinctive, responsive interfaces.
- `code-review-and-quality` — review correctness, readability, architecture, security and performance.
- `accessibility-engineering` — audit WCAG 2.2 AA and keyboard/screen-reader behavior.
- `api-and-interface-design` — design consistent API contracts.
- `debugging-and-error-recovery` and `systematic-debugging` — diagnose defects before changing code.
- `brainstorming` — clarify scope and design before implementation.
- `next-bundle-optimizer` — audit Next.js browser bundle size.
- `security-audit` — project-specific security checks for Supabase RLS, roles, QR codes, temporary codes and the PC Agent.

Sources: `devxit/graphify-me`, `cursor/plugins`, `anthropics/skills`, `addyosmani/agent-skills`, `obra/superpowers`, `vercel/next.js` and Cloudflare's `security-audit-skill`. The original Apple Design skill is included above from `emilkowalski/skills`.

Compatibility note: the Next.js runtime verification skill was not copied because its current upstream version requires Next.js 16.3+ and Turbopack; this project version has not been confirmed to meet those requirements. The old `vercel-labs/next-skills` repository is archived/moved; the bundle optimizer was selected from the current `vercel/next.js` skills directory instead. No directly applicable skill was selected from `mattpocock/skills`; its current content focuses on skill authoring/invocation conventions rather than this app's engineering stack. Superpowers was selected by individual skills rather than installing its full plugin suite.

These files are repository-local. They do not install CLI tools, dependencies, Graphify itself, or global machine settings.