# 이 저장소

MVP 봇(하루 3번, 06·12·18시)이 만든 앱의 목록과 작업량(`README.md`, `apps.json`), 그리고 완성된 앱 전부의 데모(`docs/<앱>/`,
GitHub Pages https://jeiel85.github.io/mvp-list/)를 둡니다. 보관한 앱은 따로 저장소(`jeiel85/mvp-<앱>`)도 있습니다.

hermes-a1 서버에서 봇이 실행될 때마다 `mvp-list-sync.service`(hermes-setting `nightly-mvp/list-sync.sh`)가
`scripts/build.py`로 다시 만들어 푸시합니다. 직접 고치지 마세요. 손으로 돌릴 때:

```bash
cd ~/projects/mvp-list && python3 scripts/build.py && git add -A && git commit -m '목록 갱신' && git push
```
