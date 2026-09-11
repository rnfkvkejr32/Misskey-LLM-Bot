# MisskeyLLM Docker Compose edition

이 버전은 **docker compose로 상시 구동**하기 쉽게 정리한 수정본이다.

기본 설계는 두 가지를 모두 지원한다.

1. **호스트 macOS에서 이미 실행 중인 Ollama**에 컨테이너가 붙는 방식
2. **같은 compose 스택 안에서 Ollama까지 같이 실행**하는 방식

## 포함된 수정점

- WebSocket 재연결 버그 수정
- 봇 계정 자동 감지 (`POST /api/i`)
- 답글 기본 공개 범위를 원본 노트 기준으로 상속
- `specified` 답글 시 `visibleUserIds` 포함
- 채널 답글은 원본 `channelId`를 우선 재사용
- 자동 포스트 기본 비활성화
- Ollama OpenAI 호환 API / native API 둘 다 지원
- 컨테이너 종료 시 SIGTERM/SIGINT 정리 처리 추가

## 파일 설명

- `compose.yaml` : docker compose용 기본 스택
- `Dockerfile` : bot 이미지 빌드용
- `.env.example` : 환경 변수 예시
- `bot.js` : 수정된 봇 본체

## 권장 구성

### A. macOS 호스트의 Ollama를 그대로 사용

이 경우 `.env`에서 아래처럼 둔다.

```dotenv
LLM_API_URL=http://host.docker.internal:11434/v1/chat/completions
LLM_API_KEY=ollama
LLM_MODEL=qwen2.5:7b
```

이 방식이 가장 간단하다.

## 실행 방법

### 1) 준비

```bash
cp .env.example .env
```

그 다음 `.env`를 수정한다.

최소 항목 예시:

```dotenv
MISSKEY_BASE_URL=https://your-misskey.example.com
MISSKEY_TOKEN=put_your_misskey_token_here
LLM_API_URL=http://host.docker.internal:11434/v1/chat/completions
LLM_API_KEY=ollama
LLM_MODEL=qwen2.5:7b
SYSTEM_PROMPT=You are a helpful Misskey bot. Reply naturally in Korean unless the user clearly uses another language.
```

### 2) bot만 실행

```bash
docker compose up -d --build
```

로그 확인:

```bash
docker compose logs -f misskey-llm-bot
```

중지:

```bash
docker compose down
```

## Ollama도 compose에서 같이 실행하고 싶다면

공식 Ollama 문서는 CPU-only 컨테이너 예시로 `ollama/ollama` 이미지를 안내한다.

### 1) compose로 Ollama 같이 실행

```bash
docker compose --profile ollama up -d --build
```

### 2) `.env` 수정

호스트 주소 대신 서비스 이름을 사용한다.

```dotenv
LLM_API_URL=http://ollama:11434/v1/chat/completions
LLM_API_KEY=ollama
LLM_MODEL=qwen2.5:7b
```

native API를 쓰고 싶으면:

```dotenv
LLM_API_URL=http://ollama:11434/api/chat
```

### 3) 모델 다운로드

예:

```bash
docker exec -it ollama ollama pull qwen2.5:7b
```

## 자주 쓰는 명령

이미지 재빌드 포함 재시작:

```bash
docker compose up -d --build
```

로그 보기:

```bash
docker compose logs -f misskey-llm-bot
```

컨테이너 상태 보기:

```bash
docker compose ps
```

완전 중지:

```bash
docker compose down
```

Ollama 볼륨까지 삭제:

```bash
docker compose down -v
```

## 주의

- `MISSKEY_TOKEN`에는 적어도 멘션을 읽고 노트를 작성할 수 있는 권한이 필요하다.
- `ENABLE_AUTO_POST=false`로 두면 멘션/답글 응답 전용처럼 동작한다.
- `MISSKEY_CHANNEL_ID`를 비워두면 일반 노트 멘션에도 답한다.
- 이미 macOS 호스트에서 Ollama를 돌리고 있다면 굳이 compose 안에 Ollama를 또 띄우지 않아도 된다.
