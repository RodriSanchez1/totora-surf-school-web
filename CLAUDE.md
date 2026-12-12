# Totora Surf School web

**Start here:** read `progress/progress.md` first: what is pending, each task's stage, and the log. Read it from `origin/main` (`git fetch && git show origin/main:progress/progress.md`). Keep it current as `~/.claude/CLAUDE.md` ("Progress file") says.

Two projects share this repo and one GitHub Pages deploy (`npm run build:all`, `.github/workflows/deploy.yml`):

- **Landing** (React + Vite, repo root): served at `/`. Context in `memory-bank/PROJECT_BRIEF.md`; rules in `.clinerules`.
- **Sessions site and video editor** (Astro, `sesiones/`): served at `/sesiones/`. Before working there, read `sesiones/AGENTS.md`.

Specs and plans: `docs/superpowers/specs/`, `docs/superpowers/plans/`.

## UI changes show in their PR

A PR that changes anything a person sees (a page, a screen, a component, a state, a text) carries screenshots of every changed screen and state, at 390 px and 1280 px, so the owner can review it from the PR alone.

- Before and after, side by side, when the screen existed before; take "before" from `main`.
- Under each image, one line: what changed and what to look at.
- Images live on the `pr-screenshots` branch, in a folder named after the PR's branch, and the PR body embeds them from `https://raw.githubusercontent.com/RodriSanchez1/totora-surf-school-web/pr-screenshots/<folder>/<file>.png`. Push them from a throwaway worktree of that branch (create it with `git switch --orphan` the first time); it is never merged.
- The repo is public: captures show demo or generated data only (demo students, test clips, test accounts).
- A screen the run cannot capture (no browser in the sandbox) goes in the PR under "Owner checks", with its URL, width and the steps to reach it.
