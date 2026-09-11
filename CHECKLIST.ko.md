# 설치 체크리스트

- [ ] Discord Developer Portal에서 봇 토큰 생성
- [ ] Message Content Intent 활성화
- [ ] 본인의 Discord 사용자 ID 복사
- [ ] `discord-bot/.env.example`을 `discord-bot/.env`로 복사
- [ ] `DISCORD_BOT_TOKEN` 입력
- [ ] `DISCORD_ALLOWED_USER_IDS` 입력
- [ ] 기존 Misskey `.env`의 `COMFYUI_` 설정을 Discord `.env`에도 동일하게 반영
- [ ] 기존 `workflows` 폴더에 실제 API 워크플로 JSON 존재
- [ ] Docker Compose에 `discord-comfy-bot` 서비스 추가
- [ ] Mac에서 ComfyUI Desktop 실행
- [ ] `docker compose up -d --build discord-comfy-bot` 실행
- [ ] `docker compose logs -f discord-comfy-bot`에서 로그인 및 ComfyUI 연결 확인
- [ ] Discord DM에서 `/img 정사각형 테스트 이미지` 실행
