# Review guide

Pull requests here are reviewed by the subagents in `.claude/agents/review-*.md`.
The `Claude Review` workflow runs the ones the changed paths call for, checks their
findings and posts them as inline comments plus one summary. The loop runs the same
subagents before it opens a PR.

| Reviewer              | Runs when the PR changes                                                                                                 | Asks                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| `review-correctness`  | anything                                                                                                                 | Does the change do what it says without breaking what it touches?            |
| `review-privacy`      | anything                                                                                                                 | Does private data, a secret or a home-network detail reach this public repo? |
| `review-architecture` | `apps/*/src/**`, `libs/**`, `apps/*/astro.config.*`, `apps/*/next.config.*`, `package.json` files, `pnpm-workspace.yaml` | Does it keep the import, barrel, bundle and theme rules in CLAUDE.md?        |
| `review-tests`        | source under `apps/**` or `libs/**` (not docs, not config only)                                                          | Would a test fail if this behaviour broke tomorrow?                          |
| `review-spec`         | a head branch starting with `loop/`                                                                                      | Does it meet the task's acceptance criteria, and are its claims backed?      |

Skip every reviewer except `review-correctness` and `review-privacy` when the PR
changes only Markdown under `docs/` or a README.

## Rules reviewers cite

- CLAUDE.md "Imports", "Module Boundaries", "Shared Theme", "pnpm Catalogs",
  "A green `astro build` says nothing about `astro dev`"
- AGENTS.md "Commit and push gates", "Attaching screenshots to a PR"
- `apps/personal-memories/README.md` "Data directory": private data stays outside
  the repository

## Severity

`🔴 blocking`: merging breaks behaviour, leaks private data, or breaks a rule above.
`🟡 optional`: everything else. An optional finding never holds a merge.

## Merging and when the owner is needed

[.claude/review/merge-policy.md](.claude/review/merge-policy.md) says when a PR needs the owner
and when an agent may merge it. It is shared by every repo and rendered by
`scripts/sync-review-agents.py` in the vault; edit the source, never the copy.

The branch rule on `main` requires `Claude Review` and `main`. Renaming a required check, or changing when it
runs, changes what a merge requires. GitHub does not require the other checks, but the merge policy
still wants them green.

Here, "delete or lose data" includes a destructive migration or code that overwrites stored
notebooks, books or memories, and "a new way in" includes a route, API endpoint
or MCP tool that gives out non-public data or accepts writes.
Merging to `main` also releases: the site deploys to Vercel and affected Docker images are
published.

### Also needs the owner

Nothing beyond the policy.

## Not worth a comment

Formatting, import order and `../` imports (prettier and lint fail on those), naming
taste, and anything in code the PR did not change.
