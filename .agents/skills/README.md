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
