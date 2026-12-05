#!/usr/bin/env python3
"""hermes-a1 서버의 새벽 MVP 봇 기록을 읽어 README.md와 apps.json을 만든다.

읽는 곳(모두 읽기만 함):
  ~/.local/state/nightly-mvp/history.jsonl, keeps.jsonl
  ~/nightly-mvp/work/<실행>/IDEA.json, RESULT.json, KEEP, app/, .git
  ~/logs/nightly-mvp/<실행>/run.log   (실패한 실행의 사유)

데모는 이 저장소가 띄우지 않는다. 보관해서 공개 저장소(jeiel85/mvp-<slug>)로 올라간 앱은
그 저장소의 GitHub Pages가 데모이고, 여기서는 그 주소로 링크만 건다. Pages가 켜져 있는지는
gh로 확인한다(서버의 gh 로그인).

사용: python3 scripts/build.py   (저장소 루트에서)
"""
from __future__ import annotations

import json
import os
import re
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path

HOME = Path.home()
STATE = HOME / ".local/state/nightly-mvp"
WORK = HOME / "nightly-mvp/work"
LOGS = HOME / "logs/nightly-mvp"
REPO_RE = re.compile(r"^https://github\.com/([A-Za-z0-9-]+/[A-Za-z0-9._-]+)$")
KEEP_DAYS = int(os.environ.get("NIGHTLY_MVP_KEEP_DAYS", "45"))
KST = timezone(timedelta(hours=9))
CODE_EXT = {".js", ".mjs", ".html", ".css"}
JOB_KO = {"trend": "트렌드에서 새로 만듦", "new": "요청으로 새로 만듦", "improve": "고치기"}


def jsonl(p: Path) -> list[dict]:
    try:
        return [json.loads(l) for l in p.read_text(encoding="utf-8").splitlines() if l.strip()]
    except FileNotFoundError:
        return []


def load(p: Path) -> dict:
    try:
        v = json.loads(p.read_text(encoding="utf-8"))
        return v if isinstance(v, dict) else {}
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def code_size(app: Path) -> tuple[int, int]:
    files = lines = 0
    for f in app.rglob("*"):
        if f.is_file() and not f.is_symlink() and "node_modules" not in f.parts:
            files += 1
            if f.suffix in CODE_EXT:
                lines += sum(1 for _ in f.open(encoding="utf-8", errors="replace"))
    return files, lines


def commits(folder: Path) -> list[str]:
    try:
        out = subprocess.run(["git", "-C", str(folder), "log", "--reverse", "--format=%ad %s",
                              "--date=format:%Y-%m-%d %H:%M"],
                             capture_output=True, text=True, timeout=30, check=True).stdout
    except (subprocess.SubprocessError, OSError):
        return []
    return [l for l in out.splitlines() if l.strip()]


def pages_url(repo: str | None) -> str | None:
    """공개 저장소에 Pages가 켜져 있으면 그 주소, 아니면 None."""
    m = REPO_RE.match(repo or "")
    if not m:
        return None
    try:
        out = subprocess.run(["gh", "api", f"repos/{m.group(1)}/pages", "--jq", ".html_url"],
                             capture_output=True, text=True, timeout=30)
    except (subprocess.SubprocessError, OSError):
        return None
    url = out.stdout.strip()
    return url if out.returncode == 0 and url.startswith("https://") else None


def fail_reason(stamp: str) -> str:
    try:
        lines = (LOGS / stamp / "run.log").read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        return "기록 없음"
    for l in reversed(lines):
        if "FAIL:" in l:
            return l.split("FAIL:", 1)[1].strip()
    return "결과 파일 없음"


def tests_of(summary: str) -> str:
    m = re.search(r"(\d+)\s*tests?\s*pass", summary or "")
    return m.group(1) if m else "-"


def collect() -> list[dict]:
    hist = jsonl(STATE / "history.jsonl")
    repos = {k.get("dir"): k.get("repo") for k in jsonl(STATE / "keeps.jsonl")}
    runs: dict[str, list[dict]] = {}
    for r in hist:
        runs.setdefault(r.get("dir", ""), []).append(r)

    apps = []
    for folder in sorted(p for p in WORK.iterdir() if p.is_dir()):
        stamp = folder.name
        idea, result = load(folder / "IDEA.json"), load(folder / "RESULT.json")
        slug = idea.get("slug", "")
        d = f"{stamp}-{slug}"
        kept = (folder / "KEEP").exists()
        files, lines = code_size(folder / "app") if (folder / "app").is_dir() else (0, 0)
        due = ""
        if not kept:
            due = (datetime.fromtimestamp(folder.stat().st_mtime, KST)
                   + timedelta(days=KEEP_DAYS + 1)).strftime("%Y-%m-%d")
        app_runs = runs.get(d, [])
        ok = bool(result) and bool(app_runs)
        apps.append({
            "date": stamp[:10], "dir": d, "slug": slug,
            "title": idea.get("title_ko", slug), "one_liner": idea.get("one_liner_ko", ""),
            "target_user": idea.get("target_user_ko", ""), "monetization": idea.get("monetization_ko", ""),
            "source": idea.get("source_url", ""), "inspired_by": idea.get("inspired_by", ""),
            "state": ("보관" if kept else "진행 중") if ok else "실패",
            "fail_reason": "" if ok else fail_reason(stamp),
            "runs": [{"run": r.get("run"), "job": r.get("job"), "status": r.get("status"),
                      "tests": r.get("tests"), "smoke": r.get("smoke")} for r in app_runs],
            "commits": commits(folder),
            "files": files, "code_lines": lines,
            "tests": tests_of(result.get("test_summary", "")),
            "test_summary": result.get("test_summary", ""),
            "done": result.get("features_done", []), "not_done": result.get("not_done", []),
            "next": result.get("next_steps_ko", []),
            "kept": kept, "repo": repos.get(d), "prune_after": due,
            "demo": pages_url(repos.get(d)) if ok else None,
        })
    return apps


def md(apps: list[dict]) -> str:
    now = datetime.now(KST).strftime("%Y-%m-%d %H:%M")
    ok = [a for a in apps if a["state"] != "실패"]
    out = [
        "# 새벽 MVP 목록", "",
        f"hermes-a1의 새벽 MVP 봇(`nightly-mvp`)이 만든 앱과 작업량을 정리한 목록입니다. 갱신: {now} KST", "",
        f"- 앱 {len(apps)}개 (완성 {len(ok)} · 실패 {len(apps) - len(ok)}) · 보관 {sum(a['kept'] for a in apps)}개",
        f"- 실행 {sum(len(a['runs']) for a in apps)}회 · 코드 {sum(a['code_lines'] for a in apps):,}줄 · "
        f"테스트 {sum(int(a['tests']) for a in apps if a['tests'].isdigit())}개",
        f"- 보관하지 않은 앱은 마지막 작업 뒤 약 {KEEP_DAYS}일이 지나면 서버에서 정리됩니다.",
        "- 데모는 보관해서 공개 저장소로 올라간 앱만 있습니다(각 저장소의 GitHub Pages).", "",
        "| 날짜 | 앱 | 상태 | 작업 횟수 | 코드(줄) | 테스트 | 최근 작업: 된 것 / 남은 것 | 링크 |",
        "|---|---|---|---|---|---|---|---|",
    ]
    for a in reversed(apps):
        links = []
        if a["demo"]:
            links.append(f"[데모]({a['demo']})")
        if a["repo"]:
            links.append(f"[저장소]({a['repo']})")
        state = a["state"] + (f" (~{a['prune_after']} 정리)" if a["state"] == "진행 중" else "")
        out.append(f"| {a['date']} | [{a['title']}](#{a['slug']}) | {state} | {len(a['runs'])} | "
                   f"{a['code_lines']:,} | {a['tests']} | {len(a['done'])} / {len(a['not_done'])} | "
                   f"{' · '.join(links) or '-'} |")
    out.append("")
    for a in reversed(apps):
        out += [f'<a id="{a["slug"]}"></a>', f"## {a['title']} (`{a['slug']}`)", "", f"> {a['one_liner']}", ""]
        out.append(f"- **상태**: {a['state']}" + (f" — {a['fail_reason']}" if a["fail_reason"] else ""))
        if a["target_user"]:
            out.append(f"- **누구를 위해**: {a['target_user']}")
        if a["monetization"]:
            out.append(f"- **수익 가설**: {a['monetization']}")
        if a["source"]:
            src = a["source"] if a["source"].startswith("http") else "직접 요청"
            out.append(f"- **출처**: {a['inspired_by']} ({src})")
        out.append(f"- **규모**: 파일 {a['files']}개 · 코드 {a['code_lines']:,}줄 · {a['test_summary'] or '테스트 기록 없음'}")
        if a["runs"]:
            out += ["", "**작업 이력**", ""]
            for i, r in enumerate(a["runs"], 1):
                out.append(f"{i}. `{r['run']}` {JOB_KO.get(r['job'], r['job'])} — "
                           f"{'완료' if r['status'] == 'done' else r['status']}")
        for title, key in (("최근 작업에서 된 것", "done"), ("남은 것", "not_done"), ("다음에 할 일", "next")):
            if a[key]:
                out += ["", f"**{title}**", ""] + [f"- {x}" for x in a[key]]
        out.append("")
    return "\n".join(out)


def main() -> None:
    apps = collect()
    Path("apps.json").write_text(json.dumps(apps, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    Path("README.md").write_text(md(apps), encoding="utf-8")
    print(f"{len(apps)} apps")


if __name__ == "__main__":
    main()
