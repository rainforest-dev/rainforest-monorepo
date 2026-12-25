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

## Human needed

Every summary carries `<!-- claude-review-human-needed: yes|no -->` and a one-line
`<!-- claude-review-reason: ... -->`. Answer `yes` when any of these holds, and `no` only when
none does:

- it can delete or lose data: a destructive migration, or code that removes or overwrites
  stored notebooks, books, memories or other user data in a way it did not before;
- it opens a new way in from outside: a new public route, API endpoint or MCP tool that
  exposes data or accepts writes, or authentication removed or loosened on an existing one;
- it changes the review rules themselves: this file, `.claude/agents/review-*.md`, the
  `Claude Review` workflow, or which checks a merge requires;
- it changes what agents are told to do: `AGENTS.md`, `CLAUDE.md`, or a skill;
- you cannot tell whether one of these holds.

An ordinary app, library, dependency, infrastructure or CI change is `no`.

## Merging

An agent may merge a PR without asking the owner when all of these hold on the PR's
current head:

- every CI check is green;
- Claude Review reports no blocking finding;
- its verdict is `claude-review-human-needed: no`, and `claude-review-head` names that commit.

On `yes`, or when there is no verdict, leave the PR open and tell the owner the reason. A
`yes` does not fail the `Claude Review` check, so do not turn on GitHub auto-merge before
reading the verdict. A loop PR (head branch `loop/`) is merged only by the owner or by the
loop's dispatcher under its own gates.

Merging is not applying: only the owner runs `terraform apply`.

## Not worth a comment

Formatting, import order and `../` imports (prettier and lint fail on those), naming
taste, and anything in code the PR did not change.
