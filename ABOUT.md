# 이 저장소

- `README.md`, `apps.json`: 앱별 작업량 목록
- `docs/`: 데모(GitHub Pages, https://jeiel85.github.io/mvp-list/)

모두 `scripts/build.py`가 hermes-a1 서버의 새벽 MVP 봇 기록으로 만듭니다. 직접 고치지 말고 서버에서 다시 만드세요.

```bash
cd ~/projects/mvp-list && python3 scripts/build.py && git add -A && git commit -m '목록 갱신' && git push
```

공개 저장소입니다. 서버 주소(Tailscale)가 들어간 데모가 있으면 `build.py`가 멈추고 복사하지 않습니다.
