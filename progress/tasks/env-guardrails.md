# Handoff: safe progress pushes + landing checks in CI

Two tasks from the 2026-12-07 retro of the Casa Totora thread. The owner approved both ("vamos con la 1 y la 2") and wants them done in this thread. The owner writes in Spanish; answer in Spanish.

Blocks: `env-progress-push` and `landing-checks` in `progress/progress.md`.

## 1. env-progress-push: a script for progress pushes

### What went wrong

Every session writes the progress file in one shared checkout, `.claude/worktrees/progress`, as rule 3 of `~/.claude/CLAUDE.md` ("Progress file") says. On 2026-12-07 another session ran `git checkout --detach origin/main` there while this thread was committing. The commit `Progress: Casa Totora redesign pushed to PR #19` was lost without any error, and `git log -1` showed the other session's `fd76f06`. It was noticed by chance and redone (`7e43371`). The rule's retries only cover a rejected push, not a checkout that another session moves.

### Confirmed

- A script, `progress-push`, in `~/night-queue/` (local git repo, no remote), so every session in every repo uses it. Each call:
  1. makes its own worktree: `git worktree add --detach "$(mktemp -d)" origin/main` (after `git fetch`);
  2. applies the edit, commits `Progress: <what>`, and pushes with `git push origin HEAD:main`; if the push is rejected it fetches, starts again from `origin/main`, re-applies the edit, and tries up to three times;
  3. checks that the commit is on `origin/main`, then removes the worktree, even when a step fails;
  4. refuses a commit that changes anything outside `progress/`, because the owner allows these pushes without asking only for `progress/` commits.
- Rule 3 of `~/.claude/CLAUDE.md` shrinks to one line that points to the script. Update the spec `~/night-queue/docs/specs/2026-12-07-progress-file-design.md` (§ "fixed worktree", around line 178) to match.
- Retire `.claude/worktrees/progress` once nothing uses it. Check `~/night-queue/run.sh` and the `night-run` skill (`~/.claude/skills/night-run/`, copy in `~/night-queue/skill/`) for that path first.

### Open: decide in the brainstorm

- How the caller hands over the edit: an edit command the script runs inside its worktree, a patch file, or "append a log line + replace a block's field" subcommands. Re-applying the edit after a rejected push needs it to be repeatable.
- Whether the script also takes the log line's timestamp (`date '+%F %H:%M'`) so callers stop formatting it.

### Reference

- This handoff was written with the manual version of the same pattern: a throwaway worktree under the session scratchpad, removed after the push.

## 2. landing-checks: type and translation checks in CI

### What went wrong

`.github/workflows/ci.yml` checks and tests `sesiones/`, but for the landing it only runs `npm run build:all`. Nothing type-checks the landing or checks its translations.

- `npx tsc --noEmit` reports 32 errors, all `TS2322` in `pages/SurfSchoolPage.tsx` around line 385 (`Type 'Element' is not assignable to type 'string'`: `<FormattedMessage>` passed into props typed `string`). They were already on main, so every thread filters them out by hand.
- The Casa Totora thread checked by hand, with a one-off script, that every `casaPage.*` key existed in the four locales. A missing key only shows in production.

### Confirmed

- Fix the 32 errors without changing what the page shows. Using `intl.formatMessage` where a prop wants a string is the likely fix; compare the Surf School page before and after with screenshots.
- Add a `check` script to the root `package.json` (`tsc --noEmit`) and run it in `ci.yml` before the build.
- Add a translation test that CI runs:
  - the four files in `i18n/locales/` (`es`, `en-US`, `fr`, `pt-BR`; wired in `i18n/messages.ts`) have the same set of keys;
  - every fixed id used in the landing's `.tsx` files (`id="…"`, `formatMessage({ id: '…' })`) exists in the locales. Ids built at run time (for example `` `casaPage.booking.${option}` `` in `pages/CasaTotoraPage.tsx`) can't be checked this way; skip them, and say so in the test.
- Work on a new branch from `main` and open its own PR. Merging deploys.

### Open: decide in the brainstorm

- Which test runner. The landing has none; `sesiones/` uses Vitest. Node 24 (CI and local, v24.22.1) can run `node --test` on `.ts` files without new dependencies. Pick the lightest one.

## Practical notes

- `git stash list` holds an old `stash@{0}: Initial commit` that belongs to the owner; don't pop or drop it.
- `SEO_IMPLEMENTATION_PLAN.md` is untracked in the repo root and unrelated; leave it alone.
- The dev server may already be running on http://localhost:3000. For screenshots, `sesiones/` has Playwright as a dependency (`sesiones/scripts/shots.mjs` shows how it is used).
- Open PRs on this repo right now: #19 (Casa Totora, waiting for the owner to test and merge).

## Suggested skills

- `superpowers:brainstorming`: settle the two Open points with the owner before writing a spec.
- `superpowers:writing-plans`, then `superpowers:subagent-driven-development`: the repo's workflow is brainstorm → spec → plan → subagent execution → review → PR.
- `tdd`: write the translation test red first, against a deliberately missing key.
- `writing-for-agents`: before rewriting rule 3 of `~/.claude/CLAUDE.md`.
- `superpowers:verification-before-completion`: before pushing either change.
