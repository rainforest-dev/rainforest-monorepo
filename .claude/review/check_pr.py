#!/usr/bin/env python3
"""The part of the merge policy that a program decides, not a model.

`floor` compares a PR's paths and changed lines with a fixed list and prints one result:
`yes` (needs the owner), `suspect` (a second model must look) or `none` (no opinion). The result
can only make a model's verdict stricter.

`gate` is the last check before an agent merges: it runs the same list again on the PR's current
head and confirms the base, the checks and the published verdict.

Always run the copy on the default branch, never the PR's own. In a repo, that is:

    git fetch origin main && f=$(mktemp) && git show origin/main:.claude/review/check_pr.py > "$f"
    python3 -I "$f" gate --pr 12

The source is the vault's `rainforest-core:reviewer` skill; `scripts/sync-review-agents.py` renders
it into each repo as `.claude/review/check_pr.py`.
"""

import argparse
import json
import re
import subprocess
import sys
import tomllib
from collections import Counter
from typing import NamedTuple

NONE, SUSPECT, YES = "none", "suspect", "yes"
RANK = {NONE: 0, SUSPECT: 1, YES: 2}
POLICY_FILES = (".claude/review/merge-policy.md", ".claude/review/check_pr.py")
CLAUDE_REVIEW = "Claude Review"
PASSED = {"success", "skipped"}
REVIEW_BOT = "github-actions[bot]"
SUMMARY = "<!-- claude-review-summary -->"
MARKER = re.compile(r"^<!-- claude-review-([a-z-]+): ?(.*?) -->[ \t]*$", re.M)


class CheckError(Exception):
    """The check could not be made. The caller must treat it as `yes`."""


class Hit(NamedTuple):
    level: str
    path: str
    line: int
    rule: str

    def __str__(self) -> str:
        path = re.sub(r"[^\w./@+-]", "?", self.path)[:120]
        return f"{path}{f':{self.line}' if self.line else ''} ({self.rule})"


class Change(NamedTuple):
    path: str
    before: str | None
    after: str | None
    added: list[tuple[int, str]]
    removed: list[tuple[int, str]]


# Paths. Matching ignores case. A rename is a deletion plus an addition, so it cannot hide a path.

AGENT_TEXT = re.compile(r"(^|/)(agents|claude|gemini|antigravity|review|skill)(\.(local|override))?\.md$|(^|/)skills/.*\.md$")
AGENT_CONFIG = re.compile(
    r"(^|/)\.mcp\.json$|(^|/)mcp_config\.json$|(^|/)\.claude/settings[^/]*\.json$"
    r"|(^|/)\.(codex/config\.toml|gemini/settings\.json|agents/settings[^/]*\.json)$"
    r"|(^|/)(\.claude-plugin/)?plugin\.json$")
PLUGIN_MANIFEST = re.compile(r"(^|/)plugin\.json$")
AGENT_DIR = re.compile(r"(^|/)\.(claude|codex|gemini|agents)(/|$)|(^|/)plugins/[^/]+/hooks/|(^|/)hooks\.json$")
REVIEW_RULES = re.compile(
    r"^\.github/workflows/claude-review\.ya?ml$|^ai-resources/review/|(^|/)skills/reviewer/"
    r"|^scripts/sync-review-agents\.py$")
SKILL_CODE = re.compile(r"(^|/)skills/")
WORKFLOW_FILE = re.compile(r"^\.github/workflows/")
WORKFLOW = re.compile(r"^\.github/(workflows|actions)/|(^|/)action\.ya?ml$")
PROSE = re.compile(r"\.(md|mdx|txt|rst|canvas)$")
TESTS = re.compile(r"(^|/)(tests?|__tests__|[^/]*-e2e|e2e|fixtures|stories)/|\.(test|spec|stories)\.[a-z]+$|(^|/)test_[^/]+\.py$")
LOCKS = re.compile(r"(^|/)(pnpm-lock\.yaml|package-lock\.json|uv\.lock|\.terraform\.lock\.hcl)$")

# Lines, added or removed, outside prose, tests and lock files.

SUSPECT_LINES = [
    ("volume or stored data", re.compile(
        r"persistent_?volume|\bPersistentVolumeClaim\b|\bdocker_volume\b|\bvolume_name\b|\bprevent_destroy\b"
        r"|\bDROP\s+(TABLE|DATABASE|SCHEMA|COLUMN)\b|\bTRUNCATE\b", re.I)),
    ("generated password or key", re.compile(r"\brandom_(password|bytes|id|string)\b|\bencryption_key\b", re.I)),
    ("tunnel, DNS or Access", re.compile(
        r"\bcloudflare_[a-z_]+|\bingress_rule\b|\bkind:\s*Ingress\b|\bdns_records?\b|\bzero_trust\b", re.I)),
    ("network range", re.compile(r"\b\d{1,3}(\.\d{1,3}){3}/\d{1,2}\b|\b0\.0\.0\.0\b|\bNodePort\b|\bLoadBalancer\b")),
    ("login settings", re.compile(
        r"\ballowed_(emails?|users?|email_domains|origins)\b|\b(disable|skip|no)_?auth\w*\b"
        r"|\bauth(entication)?_?(enabled|disabled|required)\b", re.I)),
    ("new HTTP method", re.compile(
        r"\bexport\s+(async\s+)?(const|function)\s+(POST|PUT|PATCH|DELETE)\b"
        r"|\bmethods?\s*[:=]\s*\[?\s*[\"'](POST|PUT|PATCH|DELETE)\b")),
]

WRITE_GRANT = re.compile(r"[\"']?([\w-]+)[\"']?\s*:\s*[\"']?(write|write-all|admin)\b")
SECRET_NAME = re.compile(r"\bsecrets\s*\.\s*(\w+)|\bsecrets\s*(\[[^\]]*\]?)|\b(toJSON\(\s*secrets\s*\))|\bsecrets\s*:\s*(inherit)\b", re.I)
AGENT_GRANT = re.compile(
    r"allowed_?tools|allowed_bots|allowed_non_write_users|additional_permissions|mcp[-_]config|permission-mode"
    r"|dangerously|\bBash\(|\bmcp__", re.I)
AGENT_ACTION = re.compile(r"claude-code-action|claude-code-base-action|\bclaude\s+(-p|--print)\b|\bcodex\s+exec\b|gemini-cli", re.I)
AGENT_TRIGGER = re.compile(
    r"^\s*-?\s*[\"']?(issue_comment|issues|pull_request_review|pull_request_review_comment|discussion|discussion_comment"
    r"|repository_dispatch|workflow_run)[\"']?\s*:?\s*$|^\s*[\"']?on[\"']?\s*:.*\b(issue_comment|issues|pull_request_review"
    r"|discussion|repository_dispatch|workflow_run)")


def code_lines(text: str | None) -> str:
    return "\n".join(line for line in (text or "").splitlines() if not line.lstrip().startswith("#"))


def workflow_hits(change: Change) -> list[Hit]:
    before, after = code_lines(change.before), code_lines(change.after)
    added = [(n, line) for n, line in change.added if not line.lstrip().startswith("#")]

    def at(pattern: re.Pattern) -> int:
        return next((n for n, line in added if pattern.search(line)), 0)

    hits = []

    def yes(rule: str, pattern: re.Pattern | None = None) -> None:
        hits.append(Hit(YES, change.path, at(pattern) if pattern else 0, rule))

    target = re.compile(r"\bpull_request_target\b")
    if len(target.findall(after)) > len(target.findall(before)):
        yes("CI trigger pull_request_target", target)
    grants = Counter(WRITE_GRANT.findall(after)) - Counter(WRITE_GRANT.findall(before))
    if grants:
        yes("CI write permission: " + ", ".join(sorted({name for name, _ in grants})), WRITE_GRANT)
    limits = re.compile(r"^\s*[\"']?permissions[\"']?\s*:", re.M)
    if change.after is not None and len(limits.findall(after)) < len(limits.findall(before)):
        yes("CI permissions limit removed")
    if change.before is None and WORKFLOW_FILE.search(change.path.lower()) and not limits.search(after):
        yes("new workflow without a permissions limit")

    def secrets(text: str) -> Counter:
        names = Counter("".join(groups) for groups in SECRET_NAME.findall(text))
        return Counter({n: c for n, c in names.items() if n.upper() != "GITHUB_TOKEN"})

    if new := secrets(after) - secrets(before):
        yes("CI secret: " + ", ".join(sorted(re.sub(r"\W+", " ", n).strip() for n in new)), SECRET_NAME)
    if AGENT_ACTION.search(after):
        if not AGENT_ACTION.search(before):
            yes("CI starts an agent", AGENT_ACTION)
        elif at(AGENT_GRANT):
            yes("agent tools or permissions in CI", AGENT_GRANT)
        if at(AGENT_TRIGGER):
            yes("outside content starts an agent", AGENT_TRIGGER)
    forged = re.compile(r"claude-review-")
    if at(forged):
        yes("CI writes review markers", forged)
    return hits or [Hit(SUSPECT, change.path, 0, "CI workflow")]


def flat(value, path: str = "") -> Counter:
    if isinstance(value, dict):
        out = Counter({f"{path}{{}}": 1})
        for key, item in value.items():
            out += flat(item, f"{path}/{key}")
        return out
    if isinstance(value, list):
        out = Counter()
        for item in value:
            out += Counter({f"{path}[]{json.dumps(item, sort_keys=True, default=str)}": 1})
        return out
    return Counter({f"{path}={json.dumps(value, default=str)}": 1})


def parse_config(path: str, text: str | None) -> dict:
    if text is None or not text.strip():
        return {}
    data = tomllib.loads(text) if path.endswith(".toml") else json.loads(text)
    if not isinstance(data, dict):
        raise ValueError("not an object")
    return data


LIMIT_KEY = re.compile(r"/(deny|ask|sandbox|disabled\w*|exclude\w*)\b|/(enabled|disabled)=", re.I)
MANIFEST_POWER = re.compile(r"^/(hooks|mcpServers|permissions|agents|commands|skills|lspServers|monitors)\b", re.I)


def config_hits(change: Change) -> list[Hit]:
    """Something added needs the owner; a pure removal needs a second look, unless it lifts a limit."""
    try:
        before, after = (flat(parse_config(change.path.lower(), t)) for t in (change.before, change.after))
    except (ValueError, RecursionError):
        return [Hit(YES, change.path, 0, "agent config that cannot be read")]
    added, removed = after - before, before - after
    if PLUGIN_MANIFEST.search(change.path.lower()):
        added = Counter({k: v for k, v in added.items() if MANIFEST_POWER.search(k)})
        removed = Counter({k: v for k, v in removed.items() if MANIFEST_POWER.search(k)})
    if any(key != "{}" for key in added):
        return [Hit(YES, change.path, 0, "agent gains a tool, permission or hook")]
    if any(LIMIT_KEY.search(key) for key in removed):
        return [Hit(YES, change.path, 0, "agent limit removed")]
    return [Hit(SUSPECT, change.path, 0, "agent config, removal only")] if removed else []


def change_hits(change: Change) -> list[Hit]:
    path = change.path.lower()
    if REVIEW_RULES.search(path) or path in POLICY_FILES:
        return [Hit(YES, change.path, 0, "review rules")]
    if AGENT_TEXT.search(path):
        return [Hit(YES, change.path, 0, "agent instructions")]
    if AGENT_CONFIG.search(path):
        return config_hits(change)
    if AGENT_DIR.search(path):
        return [Hit(YES, change.path, 0, "agent files or hooks")]
    if WORKFLOW.search(path):
        return workflow_hits(change)
    if SKILL_CODE.search(path) and not TESTS.search(path):
        return [Hit(SUSPECT, change.path, 0, "skill code")]
    if PROSE.search(path) or TESTS.search(path) or LOCKS.search(path):
        return []
    if change.before is None and change.after is None:
        return [Hit(SUSPECT, change.path, 0, "submodule or unreadable file")]
    hits = []
    for rule, pattern in SUSPECT_LINES:
        line = next((n for n, text in change.added + change.removed if pattern.search(text)), None)
        if line is not None:
            hits.append(Hit(SUSPECT, change.path, line, rule))
    return hits


def floor(changes: list[Change]) -> tuple[str, list[Hit]]:
    hits = sorted((h for c in changes for h in change_hits(c)), key=lambda h: -RANK[h.level])
    return (hits[0].level if hits else NONE), hits


# Git.

def git(cwd: str, *args: str) -> str:
    proc = subprocess.run(["git", "-C", cwd, *args], capture_output=True, timeout=120)
    if proc.returncode != 0:
        raise CheckError(f"git {args[0]} failed: {proc.stderr.decode('utf-8', 'replace').strip()[:200]}")
    return proc.stdout.decode("utf-8", "replace")


HUNK = re.compile(r"^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@")


def changed_lines(patch: str) -> tuple[list[tuple[int, str]], list[tuple[int, str]]]:
    added, removed, old, new, inside = [], [], 0, 0, False
    for line in patch.split("\n"):
        if m := HUNK.match(line):
            old, new, inside = int(m[1]), int(m[2]), True
        elif inside and line.startswith("+"):
            added.append((new, line[1:]))
            new += 1
        elif inside and line.startswith("-"):
            removed.append((old, line[1:]))
            old += 1
    return added, removed


def read_changes(cwd: str, base: str, head: str) -> list[Change]:
    fork = git(cwd, "merge-base", base, head).strip()
    raw = git(cwd, "diff", "--raw", "-z", "--no-renames", "--no-ext-diff", "--abbrev=40", fork, head)
    fields = raw.split("\0")
    changes = []
    for meta, path in zip(fields[0::2], fields[1::2]):
        old_mode, new_mode, old, new, _ = meta.lstrip(":").split(" ")
        link = "160000" in (old_mode, new_mode)
        before, after = (None if link or not oid.strip("0") else git(cwd, "cat-file", "blob", oid) for oid in (old, new))
        patch = git(cwd, "diff", "--no-renames", "--no-ext-diff", "--no-textconv", "--text", "-U0", fork, head, "--",
                    f":(literal,top){path}")
        changes.append(Change(path, before, after, *changed_lines(patch)))
    return changes


def policy_version(cwd: str, base: str) -> str:
    """Changes when the standard or this list changes, so an older verdict is seen to be older."""
    return "-".join(git(cwd, "rev-parse", f"{base}:{path}").strip()[:12] for path in POLICY_FILES)


# The published verdict and the gate.

def read_markers(body: str) -> dict[str, str]:
    markers: dict[str, str] = {}
    for key, value in MARKER.findall(body.replace("\r\n", "\n")):
        if key in markers:
            raise CheckError(f"the summary repeats {key}")
        markers[key] = value.strip()
    return markers


def verdict_problems(markers: dict[str, str], head: str, base: str, policy: str, level: str) -> list[str]:
    """Why this published verdict does not allow a merge. Empty when it does."""
    if markers.get("head") != head:
        return [f"the verdict is for commit {markers.get('head') or 'unknown'}, the PR is at {head}"]
    problems = []
    if markers.get("base") != base:
        problems.append(f"the verdict was given against base {markers.get('base') or 'unknown'}, not {base}")
    if markers.get("policy") != policy:
        problems.append("the merge policy changed since the review; run it again")
    if markers.get("blocking") != "0":
        problems.append(f"blocking findings: {markers.get('blocking') or 'unknown'}")
    if markers.get("human-needed") != "no" or not markers.get("reason"):
        problems.append(f"needs the owner: {markers.get('reason') or 'no readable verdict'}")
    seen = markers.get("floor", "").split(":")[0].strip()
    if seen not in RANK or RANK[seen] < RANK[level]:
        problems.append(f"the review saw the fixed list as {seen or 'unknown'}, now it is {level}")
    return problems


def check_problems(runs: list[dict], statuses: list[dict]) -> list[str]:
    """A skipped check passes. Claude Review itself must have run and succeeded."""
    latest: dict[tuple, dict] = {}
    for run in sorted(runs, key=lambda r: (str(r.get("started_at") or ""), r.get("id") or 0)):
        latest[((run.get("app") or {}).get("slug"), run.get("name"))] = run
    results = [(str(r.get("name")), r.get("conclusion") if r.get("status") == "completed" else r.get("status"))
               for r in latest.values()]
    contexts = [(str(s.get("context")), s.get("state")) for s in statuses]
    problems = [f"check {name} is {state or 'unknown'}" for name, state in results + contexts if state not in PASSED]
    if (CLAUDE_REVIEW, "success") not in results:
        problems.append(f"no successful {CLAUDE_REVIEW} on this commit")
    return problems


def gh(path: str) -> object:
    proc = subprocess.run(["gh", "api", path], capture_output=True, text=True, timeout=120)
    if proc.returncode != 0:
        raise CheckError(f"gh api {path.split('?')[0]} failed: {proc.stderr.strip()[:200]}")
    return json.loads(proc.stdout)


def gh_pages(path: str, key: str | None = None) -> list[dict]:
    out: list[dict] = []
    for page in range(1, 31):
        data = gh(f"{path}{'&' if '?' in path else '?'}per_page=100&page={page}")
        rows = data[key] if key else data
        out += rows
        if len(rows) < 100:
            return out
    raise CheckError(f"too many results for {path}")


def gate(cwd: str, repo: str, number: int) -> tuple[str, list[str], str, list[Hit]]:
    pr = gh(f"repos/{repo}/pulls/{number}")
    head, base, default = pr["head"]["sha"], pr["base"]["ref"], pr["base"]["repo"]["default_branch"]
    problems = []
    if pr["state"] != "open":
        problems.append(f"the PR is {pr['state']}")
    if pr["draft"]:
        problems.append("the PR is a draft")
    if (pr["head"].get("repo") or {}).get("full_name") != pr["base"]["repo"]["full_name"]:
        problems.append("the PR comes from a fork")
    if base != default:
        problems.append(f"the base is {base}, not {default}")
    if pr["mergeable"] is not True:
        problems.append("the PR has a conflict" if pr["mergeable"] is False else "GitHub has not worked out whether it merges")

    git(cwd, "fetch", "--quiet", "origin", f"+refs/heads/{default}:refs/remotes/origin/{default}", f"refs/pull/{number}/head")
    trunk = f"origin/{default}"
    level, hits = floor(read_changes(cwd, trunk, head))
    if level == YES:
        problems.append("fixed list: " + describe(hits))

    problems += check_problems(gh_pages(f"repos/{repo}/commits/{head}/check-runs", "check_runs"),
                               gh_pages(f"repos/{repo}/commits/{head}/status", "statuses"))
    summaries = [c["body"] for c in gh_pages(f"repos/{repo}/issues/{number}/comments")
                 if c["user"]["login"] == REVIEW_BOT and c["body"].lstrip().startswith(SUMMARY)]
    if not summaries:
        problems.append("no Claude Review summary")
    else:
        try:
            problems += verdict_problems(read_markers(summaries[-1]), head, default, policy_version(cwd, trunk), level)
        except CheckError as exc:
            problems.append(str(exc))
    return head, problems, level, hits


def describe(hits: list[Hit], limit: int = 5) -> str:
    top = [h for h in hits if h.level == hits[0].level] if hits else []
    more = f" and {len(top) - limit} more" if len(top) > limit else ""
    return "; ".join(map(str, top[:limit])) + more


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("floor", "gate"):
        cmd = sub.add_parser(name)
        cmd.add_argument("--repo-dir", default=".", help="the checkout to read (default: here)")
        if name == "floor":
            cmd.add_argument("--base", required=True, help="e.g. origin/main")
            cmd.add_argument("--head", required=True)
        else:
            cmd.add_argument("--pr", required=True, type=int)
            cmd.add_argument("--repo", help="owner/name (default: from the origin remote)")
    args = parser.parse_args(argv)
    try:
        if args.command == "floor":
            level, hits = floor(read_changes(args.repo_dir, args.base, args.head))
            print(f"floor={level}")
            print(f"hits={describe(hits)}")
            print(f"policy={policy_version(args.repo_dir, args.base)}")
            return 0
        remote = re.sub(r"\.git$", "", git(args.repo_dir, "remote", "get-url", "origin").strip().rstrip("/"))
        repo = args.repo or "/".join(re.split(r"[/:]", remote)[-2:])
        head, problems, level, _ = gate(args.repo_dir, repo, args.pr)
    except (CheckError, KeyError, TypeError, ValueError, OSError, subprocess.TimeoutExpired) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    if problems:
        print(f"do not merge #{args.pr} at {head}:")
        for problem in problems:
            print(f"- {problem}")
        return 1
    print(f"ok to merge #{args.pr} at {head} (fixed list: {level})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
