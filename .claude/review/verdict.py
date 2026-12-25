#!/usr/bin/env python3
"""Turns what the reviewers answered into one published verdict, for the Claude Review workflow.

`prepare` writes the reviewers' summary and cuts the whole diff into parts a model can read.
`decide` reads the first verdict and says whether a second model must look.
`settle` writes the final summary. Every doubt ends in `yes` (needs the owner) or in a blocking
count that fails the check; nothing here can make an answer looser.

The source is the vault's `rainforest-core:reviewer` skill; `scripts/sync-review-agents.py` renders
it into each repo as `.claude/review/verdict.py`. CI runs the copy on the base branch.
"""

import argparse
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

BOT = "github-actions[bot]"
SUMMARY = "<!-- claude-review-summary -->"
BLOCKING = "\U0001f534 blocking"
WORK = Path(".claude-review-work")
SUMMARY_FILE = Path(".claude-review-summary.md")
ANSWERS = {"yes", "no", "unsure"}
LOCKS = re.compile(r"(^|/)(pnpm-lock\.yaml|package-lock\.json|uv\.lock|\.terraform\.lock\.hcl)$", re.I)
# One Read call returns at most about 25,000 tokens and cuts very long lines.
PART_BYTES, PART_LINES, LINE_CHARS = 30_000, 1_500, 1_500
HISTORY = re.compile(r"^- `[0-9a-f]{8}` (?:yes|no): .*$", re.M)
ALREADY = "This commit was already judged to need the owner: "


def single(text: str, key: str) -> str | None:
    """The value of a marker written exactly once, or None."""
    found = re.findall(rf"^<!-- claude-review-{key}: (.*) -->[ \t]*$", text.replace("\r\n", "\n"), re.M)
    return found[0].strip() if len(found) == 1 else None


# A run's log: the array of messages Claude Code writes.

def read_log(path: str | None) -> list[dict]:
    try:
        rows = json.loads(Path(path).read_text(encoding="utf-8")) if path else []
    except (OSError, ValueError):
        return []
    return [r for r in rows if isinstance(r, dict)] if isinstance(rows, list) else []


def result_text(rows: list[dict]) -> str:
    results = [r for r in rows if r.get("type") == "result"]
    return str(results[-1].get("result") or "") if results else ""


def model_of(rows: list[dict]) -> str:
    return next((str(r.get("model") or "") for r in rows if r.get("type") == "system" and r.get("subtype") == "init"), "")


def unread(rows: list[dict], parts: dict[str, int]) -> list[str]:
    """The diff parts whose lines this run did not all open with Read."""
    calls, seen = {}, {name: set() for name in parts}
    for row in rows:
        content = (row.get("message") or {}).get("content")
        for block in content if isinstance(content, list) else []:
            if not isinstance(block, dict):
                continue
            if block.get("type") == "tool_use" and block.get("name") == "Read":
                calls[block.get("id")] = block.get("input") or {}
            elif block.get("type") == "tool_result" and block.get("tool_use_id") in calls and not block.get("is_error"):
                given = calls[block["tool_use_id"]]
                path = Path(str(given.get("file_path") or ""))
                if path.name in parts and path.parent.parts[-2:] == (WORK.name, "diff"):
                    first = max(int(given.get("offset") or 1), 1)
                    last = first + int(given["limit"]) - 1 if given.get("limit") else parts[path.name]
                    seen[path.name].update(range(first, min(last, parts[path.name]) + 1))
    return [name for name, lines in parts.items() if len(seen[name]) < lines]


# The diff, in parts.

def git(*args: str) -> str:
    proc = subprocess.run(["git", *args], capture_output=True, timeout=120, check=True)
    return proc.stdout.decode("utf-8", "replace")


def split_diff(text: str) -> list[str]:
    parts, lines, size = [], [], 0
    for line in text.split("\n"):
        for at in range(0, max(len(line), 1), LINE_CHARS):
            piece = line[at:at + LINE_CHARS]
            cost = len(piece.encode()) + 1
            if lines and (size + cost > PART_BYTES or len(lines) >= PART_LINES):
                parts.append("\n".join(lines))
                lines, size = [], 0
            lines.append(piece)
            size += cost
    return parts + ["\n".join(lines)]


def prepare(log: str, base: str, head: str) -> int:
    text = result_text(read_log(log))
    at = re.search(rf"^{re.escape(SUMMARY)}$", text, re.M)
    SUMMARY_FILE.write_text(text[at.start():] + "\n" if at else "", encoding="utf-8")
    shutil.rmtree(WORK, ignore_errors=True)
    (WORK / "diff").mkdir(parents=True)
    names = git("diff", "--name-only", "--no-renames", "-z", f"{base}...{head}").split("\0")
    locks = [n for n in names if n and LOCKS.search(n)]
    diff = git("diff", "--no-renames", "--no-ext-diff", f"{base}...{head}", "--", ".",
               *(f":(exclude,literal,top){n}" for n in locks))
    if locks:
        diff += "\nLock files changed, contents left out: " + ", ".join(locks)
    parts = split_diff(diff)
    for i, part in enumerate(parts, 1):
        (WORK / "diff" / f"{i:03}.txt").write_text(part + "\n", encoding="utf-8")
    return len(parts)


def part_lines() -> dict[str, int]:
    return {p.name: p.read_text(encoding="utf-8").count("\n") for p in sorted((WORK / "diff").glob("*.txt"))}


# What the PR already carries. Only the workflow's own comments count.

def comments(path: str) -> list[dict]:
    pages = json.loads(Path(path).read_text(encoding="utf-8"))
    return [c for page in pages for c in (page if isinstance(page, list) else [page])]


def last_summary(rows: list[dict]) -> str:
    ours = [c["body"] for c in rows if c["user"]["login"] == BOT and c["body"].lstrip().startswith(SUMMARY)]
    return ours[-1] if ours else ""


def blocking_threads(rows: list[dict]) -> list[dict]:
    return [{
        "path": c["path"], "line": c.get("line") or c.get("original_line"), "finding": c["body"],
        "replies": [{"author": r["user"]["login"], "body": r["body"]} for r in rows if r.get("in_reply_to_id") == c["id"]],
    } for c in rows if c["user"]["login"] == BOT and not c.get("in_reply_to_id") and c["body"].lstrip().startswith(BLOCKING)]


# The verdict.

def decide(rows: list[dict], floor: str, summary: str, last: str, threads: list[dict], parts: dict[str, int],
           head: str, base: str, policy: str) -> dict:
    text, model = result_text(rows), model_of(rows)
    verdict, reason = single(text, "human-needed"), single(text, "reason")
    if verdict not in ANSWERS or not reason:
        verdict, reason = "yes", "The review gave no single readable verdict with a reason."
    if verdict == "no" and (missed := unread(rows, parts)):
        verdict, reason = "unsure", f"The reviewer said no but left {len(missed)} of {len(parts)} parts of the diff unread."
    first, doubt, was_yes = verdict, "", single(last, "human-needed") == "yes"
    if was_yes and bool(policy) and (single(last, "head"), single(last, "base"), single(last, "policy")) == (head, base, policy):
        verdict, reason = "yes", ALREADY + (single(last, "reason") or "no reason was kept").removeprefix(ALREADY)
    if floor != "yes" and verdict == "unsure":
        doubt = reason
    elif floor != "yes" and verdict == "no" and was_yes:
        doubt = "An earlier version of this PR needed the owner; check that its cause is gone: " + (single(last, "reason") or "")
    elif floor not in ("yes", "none") and verdict == "no":
        doubt = "The first reviewer said no, but the fixed list marked these places."
    blocking = single(summary, "blocking")
    blocking = int(blocking) if blocking and blocking.isdigit() else None
    confirm = len(threads) if blocking == 0 else 0
    second = "" if not model else "sonnet" if "opus" in model else "opus"
    return {"verdict": verdict, "reason": reason, "first": first, "model": model, "doubt": doubt, "blocking": blocking,
            "confirm": confirm, "replied": sum(1 for t in threads if t["replies"]), "second": second,
            "ask": bool(second and (doubt or confirm)), "history": HISTORY.findall(last.replace("\r\n", "\n"))}


def clean(text: str) -> str:
    return re.sub(r"[\r\n]", "", text.replace("-->", ""))


def settle(state: dict, rows: list[dict], summary: str, floor: str, hits: str, parts: dict[str, int],
           head: str, base: str, policy: str) -> str:
    """The comment to publish."""
    text, model = result_text(rows), model_of(rows)
    answer, why = single(text, "second"), single(text, "second-reason")
    if answer not in ANSWERS or not why or not model or model == state["model"]:
        answer = None
    elif answer == "no" and (missed := unread(rows, parts)):
        answer, why = "unsure", f"It said no but left {len(missed)} of {len(parts)} parts of the diff unread."

    verdict, reason = state["verdict"], state["reason"]
    if floor == "yes":
        verdict, reason = "yes", f"Fixed list: {hits}. First reviewer ({state['first']}): {reason}"
    elif verdict != "yes" and (state["ask"] or state["doubt"]):
        said = f"Second reviewer ({model}): {why}"
        question = hits or state["doubt"] or "whether the earlier blocking findings are settled"
        if answer == "no":
            reason = f"{reason} {said}" if reason.startswith("Before apply:") and verdict == "no" else said
        elif answer == "yes":
            reason = said
        elif answer == "unsure":
            reason = f"Both reviewers are unsure. {said}" if verdict == "unsure" else f"The second reviewer is unsure. {said}"
        elif state["ask"]:
            reason = f"The second reviewer gave no usable answer. Open question: {question}"
        else:
            reason = f"The second reviewer did not run. Open question: {question}"
        verdict = "no" if answer == "no" else "yes"

    blocking, dismissed, note = state["blocking"], 0, ""
    if state["confirm"]:
        standing = single(text, "second-blocking") if model and model != state["model"] else None
        standing = min(int(standing), state["confirm"]) if standing and standing.isdigit() else state["confirm"]
        blocking += standing
        dismissed = min(state["replied"], state["confirm"] - standing)
        note = (f"\nThe second reviewer looked again at {state['confirm']} earlier blocking finding(s) that the first no longer "
                f"counts: {standing} still stand(s).\n")

    markers = {"human-needed": verdict, "reason": clean(reason), "first": state["first"],
               "models": ", ".join(m for m in (state["model"], model) if m), "floor": floor + (f": {clean(hits)}" if hits else ""),
               "base": base, "policy": policy, "dismissed": dismissed}
    if blocking is not None:
        markers["blocking"] = blocking
    body = "\n".join(l for l in summary.splitlines() if not l.startswith("<!-- claude-review-"))
    history = (state["history"] + [f"- `{head[:8]}` {verdict}: {clean(reason)[:200]}"])[-20:]
    return "\n".join([SUMMARY, *(f"<!-- claude-review-{k}: {v} -->" for k, v in markers.items()), body, note,
                      "Verdicts so far:", *history, "", f"<!-- claude-review-head: {head} -->", ""])


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("command", choices=("prepare", "decide", "settle"))
    for name in ("log", "base", "head", "floor", "hits", "policy", "issue-comments", "review-comments", "state"):
        parser.add_argument(f"--{name}", default="")
    args = parser.parse_args()
    if args.command == "prepare":
        print(f"parts={prepare(args.log, args.base, args.head)}")
        return 0
    summary, parts = SUMMARY_FILE.read_text(encoding="utf-8"), part_lines()
    where = {"head": args.head, "base": args.base, "policy": args.policy}
    if args.command == "decide":
        threads = blocking_threads(comments(args.review_comments))
        (WORK / "findings.json").write_text(json.dumps(threads, ensure_ascii=False, indent=1), encoding="utf-8")
        state = decide(read_log(args.log), args.floor, summary, last_summary(comments(args.issue_comments)), threads, parts, **where)
        Path(args.state).write_text(json.dumps(state), encoding="utf-8")
        print(f"ask={str(state['ask']).lower()}\nsecond={state['second']}\nconfirm={state['confirm']}\ndoubt={clean(state['doubt'])}")
        return 0
    if not summary.strip():
        print("::warning::The review's final message carried no summary.")
        return 0
    state = json.loads(Path(args.state).read_text(encoding="utf-8"))
    SUMMARY_FILE.write_text(settle(state, read_log(args.log), summary, args.floor, args.hits, parts, **where), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
