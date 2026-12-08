# Totora Surf School web

**Start here:** read `progress/progress.md` first: what is pending, each task's stage, and the log. Read it from `origin/main` (`git fetch && git show origin/main:progress/progress.md`). Keep it current as `~/.claude/CLAUDE.md` ("Progress file") says.

Two projects share this repo and one GitHub Pages deploy (`npm run build:all`, `.github/workflows/deploy.yml`):

- **Landing** (React + Vite, repo root): served at `/`. Context in `memory-bank/PROJECT_BRIEF.md`; rules in `.clinerules`.
- **Sessions site and video editor** (Astro, `sesiones/`): served at `/sesiones/`. Before working there, read `sesiones/AGENTS.md`.

Specs and plans: `docs/superpowers/specs/`, `docs/superpowers/plans/`.
