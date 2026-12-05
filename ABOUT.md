# 이 저장소

새벽 MVP 봇이 만든 앱의 목록과 작업량(`README.md`, `apps.json`)만 둡니다. 데모는 여기서 띄우지 않습니다.
보관해서 공개 저장소(`jeiel85/mvp-<앱>`)로 올라간 앱은 그 저장소의 GitHub Pages가 데모이고, 목록은 그 주소로 링크합니다.

hermes-a1 서버에서 봇이 실행될 때마다 `mvp-list-sync.service`(hermes-setting `nightly-mvp/list-sync.sh`)가
`scripts/build.py`로 다시 만들어 푸시합니다. 직접 고치지 마세요. 손으로 돌릴 때:

```bash
cd ~/projects/mvp-list && python3 scripts/build.py && git add -A && git commit -m '목록 갱신' && git push
```
