#!/usr/bin/env python3
"""hermes-a1 서버의 새벽 MVP 봇 기록을 읽어 README.md와 apps.json을 만든다.

읽는 곳(모두 읽기만 함):
  ~/.local/state/nightly-mvp/history.jsonl, keeps.jsonl
  ~/nightly-mvp/work/<실행>/IDEA.json, RESULT.json, KEEP, app/, .git
  ~/logs/nightly-mvp/<실행>/run.log   (실패한 실행의 사유)
  ~/nightly-mvp/site/<앱>/            (데모 파일 → docs/<앱>/, 이 저장소의 GitHub Pages로 공개)

완성된 앱은 보관 여부와 상관없이 모두 여기 docs/에 데모를 둔다(2026-12-07 — 앱마다 저장소를
만들지 않고 한 곳에 모음). 서버에서 7일 뒤 정리된 앱도 지난 apps.json과 docs/<앱>/을 이어받아
목록과 데모가 계속 쌓인다(상태 "정리됨"). 앱별 저장소는 주인이 보관한 앱만 따로 만든다. 공개 저장소이므로 서버 주소(Tailscale 100.64/10)가 든 데모는 그 앱만
빼고 경고를 남긴다. 보관한 앱은 저장소(jeiel85/mvp-<slug>) 링크도 단다.

사용: python3 scripts/build.py   (저장소 루트에서)
"""
from __future__ import annotations

import html
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

HOME = Path.home()
STATE = HOME / ".local/state/nightly-mvp"
WORK = HOME / "nightly-mvp/work"
LOGS = HOME / "logs/nightly-mvp"
SITE = HOME / "nightly-mvp/site"
PAGES_URL = "https://jeiel85.github.io/mvp-list"
DOCS = Path("docs")
TS_RE = re.compile(rb"(^|[^0-9])100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.[0-9]{1,3}\.[0-9]{1,3}")
KEEP_DAYS = int(os.environ.get("NIGHTLY_MVP_KEEP_DAYS", "7"))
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


def fail_reason(stamp: str) -> str:
    try:
        lines = (LOGS / stamp / "run.log").read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        return "기록 없음"
    for l in reversed(lines):
        if "FAIL:" in l:
            return l.split("FAIL:", 1)[1].strip()
    return "결과 파일 없음"


def text_of(v) -> str:
    """RESULT.json은 모델이 쓰므로 글이어야 할 값이 dict로 오기도 한다. 그 앱 하나 때문에 목록 전체가 멈추지 않게 한다."""
    if isinstance(v, str):
        return v
    if isinstance(v, dict) and isinstance(v.get("passed"), int):
        return f"{v['passed']} tests pass, {v.get('failed', 0)} fail"
    return json.dumps(v, ensure_ascii=False) if v else ""


def list_of(v) -> list[str]:
    return [text_of(x) for x in v] if isinstance(v, list) else [text_of(v)] if v else []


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
            "title": idea.get("title_ko") or slug or stamp, "one_liner": idea.get("one_liner_ko", ""),
            "target_user": idea.get("target_user_ko", ""), "monetization": idea.get("monetization_ko", ""),
            "source": idea.get("source_url", ""), "inspired_by": idea.get("inspired_by", ""),
            "state": ("보관" if kept else "진행 중") if ok else "실패",
            "fail_reason": "" if ok else fail_reason(stamp),
            "runs": [{"run": r.get("run"), "job": r.get("job"), "status": r.get("status"),
                      "tests": r.get("tests"), "smoke": r.get("smoke")} for r in app_runs],
            "commits": commits(folder),
            "files": files, "code_lines": lines,
            "tests": tests_of(text_of(result.get("test_summary"))),
            "test_summary": text_of(result.get("test_summary")),
            "done": list_of(result.get("features_done")), "not_done": list_of(result.get("not_done")),
            "next": list_of(result.get("next_steps_ko")),
            "kept": kept, "repo": repos.get(d), "prune_after": due,
            "demo": f"{PAGES_URL}/{d}/" if ok and (SITE / d).is_dir() else None,
        })
    return apps


def carry_over(apps: list[dict]) -> list[dict]:
    """서버에서 정리돼 이번에 안 보이는 앱을 지난 apps.json에서 이어받는다(데모는 docs/에 남아 있을 때만)."""
    try:
        old = json.loads(Path("apps.json").read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return apps
    now = {a["dir"] for a in apps}
    for a in old if isinstance(old, list) else []:
        if not isinstance(a, dict) or not a.get("dir") or a["dir"] in now:
            continue
        a["archived"] = True
        if a.get("state") != "실패":
            a["state"] = "정리됨"
        a["prune_after"] = ""
        if a.get("demo") and not (DOCS / a["dir"] / "index.html").is_file():
            a["demo"] = None
        apps.append(a)
    return sorted(apps, key=lambda a: a["dir"])


def md(apps: list[dict]) -> str:
    now = datetime.now(KST).strftime("%Y-%m-%d %H:%M")
    ok = [a for a in apps if a["state"] != "실패"]
    out = [
        "# MVP 목록", "",
        f"hermes-a1의 MVP 봇(`nightly-mvp`, 하루 3번 06·12·18시)이 만든 앱과 작업량을 정리한 목록입니다. 갱신: {now} KST", "",
        f"- 앱 {len(apps)}개 (완성 {len(ok)} · 실패 {len(apps) - len(ok)}) · 보관 {sum(a['kept'] for a in apps)}개",
        f"- 실행 {sum(len(a['runs']) for a in apps)}회 · 코드 {sum(a['code_lines'] for a in apps):,}줄 · "
        f"테스트 {sum(int(a['tests']) for a in apps if a['tests'].isdigit())}개",
        f"- 보관하지 않은 앱은 마지막 작업 뒤 약 {KEEP_DAYS}일이 지나면 서버에서 정리되지만, 목록과 데모는 여기 계속 남습니다.",
        "- 키울 앱은 MVP 개발 봇에게 \"보관해\"라고 하면 따로 저장소(`jeiel85/mvp-<앱>`)가 생깁니다.",
        f"- 완성된 앱은 데모가 GitHub Pages에서 바로 열립니다: {PAGES_URL}/", "",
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
        out.append(f"| {a['date']} | [{a['title']}](#{a['dir']}) | {state} | {len(a['runs'])} | "
                   f"{a['code_lines']:,} | {a['tests']} | {len(a['done'])} / {len(a['not_done'])} | "
                   f"{' · '.join(links) or '-'} |")
    out.append("")
    for a in reversed(apps):
        out += [f'<a id="{a["dir"]}"></a>', f"## {a['title']} (`{a['slug'] or a['dir']}`)", "", f"> {a['one_liner']}", ""]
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


def copy_demos(apps: list[dict]) -> None:
    """서버에 아직 있는 앱의 데모를 일반 파일만 다시 복사한다(숨김 파일·링크 제외).

    정리돼 이어받은 앱(상태 "정리됨" 등, SITE에 없음)의 docs/<앱>/은 그대로 둔다. 목록에 없는 폴더는 지운다.
    서버 주소가 든 파일이 있으면 그 앱의 데모만 통째로 빼고(demo=None) 경고한다. 한 앱 때문에
    목록 전체가 갱신되지 않는 일이 없게 한다.
    """
    DOCS.mkdir(exist_ok=True)
    (DOCS / ".nojekyll").write_bytes(b"")
    live = {a["dir"] for a in apps if not a.get("archived")}
    kept_old = {a["dir"] for a in apps if a.get("archived") and a.get("demo")}
    for d in DOCS.iterdir():
        if d.is_dir() and d.name not in kept_old:
            shutil.rmtree(d)
    for a in apps:
        if not a["demo"] or a["dir"] not in live:
            continue
        src = SITE / a["dir"]
        files: list[tuple[Path, bytes]] = []
        blocked = None
        for f in sorted(src.rglob("*")):
            rel = f.relative_to(src)
            if f.is_symlink() or not f.is_file() or any(p.startswith(".") for p in rel.parts):
                continue
            data = f.read_bytes()
            if TS_RE.search(data):
                blocked = rel
                break
            files.append((rel, data))
        if blocked is not None:
            print(f"경고: {a['dir']}/{blocked}에 서버 주소가 있어 이 앱의 데모는 공개하지 않음", file=sys.stderr)
            a["demo"] = None
            continue
        for rel, data in files:
            out = DOCS / a["dir"] / rel
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(data)


def index_html(apps: list[dict]) -> str:
    e = html.escape
    items = []
    for a in reversed(apps):
        if not a["demo"]:
            continue
        links = [f'<a href="./{e(a["dir"])}/">데모 열기</a>']
        if a["repo"]:
            links.append(f'<a href="{e(a["repo"])}">저장소</a>')
        items.append(
            f'<li><strong>{e(a["title"])}</strong><p>{e(a["one_liner"])}</p>'
            f'<small>{e(a["date"])} · {e(a["state"])} · 작업 {len(a["runs"])}회 · 코드 {a["code_lines"]:,}줄 · '
            f'테스트 {e(a["tests"])}개</small><p>{" · ".join(links)}</p></li>')
    return f"""<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MVP 데모</title>
<style>
:root{{color-scheme:light dark;--fg:#1d1d1f;--bg:#fafafa;--muted:#6b6b70;--card:#fff;--line:#e3e3e8}}
@media (prefers-color-scheme:dark){{:root{{--fg:#f2f2f5;--bg:#121214;--muted:#a0a0a8;--card:#1c1c1f;--line:#2c2c31}}}}
body{{margin:0;padding:24px 16px;font:16px/1.5 system-ui,sans-serif;color:var(--fg);background:var(--bg)}}
main{{max-width:720px;margin:0 auto}} h1{{font-size:1.4rem}}
ul{{list-style:none;padding:0;display:grid;gap:12px}}
li{{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px}}
li p{{margin:4px 0}} small{{color:var(--muted)}} a{{color:inherit}}
</style></head>
<body><main><h1>MVP 데모</h1>
<p><small>봇이 하루 세 번(06·12·18시) 만드는 작은 웹 앱 데모입니다. 작업 내역: <a href="https://github.com/jeiel85/mvp-list">jeiel85/mvp-list</a></small></p>
<ul>
{chr(10).join(items)}
</ul></main></body></html>
"""


def main() -> None:
    apps = carry_over(collect())
    copy_demos(apps)
    (DOCS / "index.html").write_text(index_html(apps), encoding="utf-8")
    Path("apps.json").write_text(json.dumps(apps, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    Path("README.md").write_text(md(apps), encoding="utf-8")
    print(f"{len(apps)} apps")


if __name__ == "__main__":
    main()
