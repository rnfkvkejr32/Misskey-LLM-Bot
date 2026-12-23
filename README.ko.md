<p align="center">
  <img src="docs/assets/banner.png" alt="Misskey LLM Bot" width="100%" />
</p>

<h1 align="center">Misskey LLM Bot</h1>

<p align="center">
  oMLX, Ollama, 웹 검색, 멀티모달 이미지 인식 및 선택적 ComfyUI 이미지 생성을 지원하는 셀프 호스팅 Misskey·Discord AI 봇입니다.
</p>

<p align="center">
  <a href="./README.md">English</a> · <strong>한국어</strong>
</p>

## 개요

Misskey LLM Bot은 [MisskeyLLM](https://github.com/Eidenz/MisskeyLLM)을 기반으로 실제 상시 운영에 맞게 구성한 Docker Compose 프로젝트입니다. Misskey 멘션과 답글에 응답하며, 선택적으로 Discord 개인 메시지(DM) 봇을 운영할 수 있습니다. LLM 추론 서버는 별도로 실행합니다.

**4.4.0 + oMLX + Vision v2** 업데이트는 기존 4.4.0 웹 검색 파이프라인과 ComfyUI 연동을 유지하면서 oMLX 지원 및 Misskey 이미지 인식 기능을 추가합니다. 기존 Ollama와 OpenAI 호환 텍스트 API 설정도 계속 사용할 수 있습니다.

## 주요 기능

- Misskey 멘션 및 답글 처리, 로컬·연합 사용자 지원, 관계 기반 접근 제어 및 선택적 자동 맞팔.
- 허용 사용자 목록 기반 Discord DM 대화 및 선택적 대화 기록 저장.
- oMLX, Ollama(OpenAI 호환 및 native chat API), 기타 OpenAI 호환 채팅 API 지원.
- 요청별 oMLX Thinking 제어 및 최종 답변에서 추론 내용 분리.
- SearXNG를 통한 자동·강제 웹 검색, 출처 선별, 관련성 검증, 다국어 재검색 및 출처 링크 제공.
- 이미지 입력을 지원하는 VLM을 통한 PNG, JPEG, WebP 이미지 인식.
- Misskey Vision v2: 내부 저장소, Cloudflare R2 등 공개 오브젝트 스토리지 및 호환 CDN의 첨부파일 URL 자동 처리.
- ComfyUI 이미지 생성, 비율 프리셋 및 사용자 지정 해상도, OpenNSFW2를 통한 생성 이미지 검사.
- WebSocket 재연결, 공개 범위를 고려한 답글 처리, Docker Compose 배포 및 Apple Silicon 친화적 호스트 구성.

## 업데이트 내용

| 구성 요소 | 변경 사항 |
| --- | --- |
| LLM 공급자 | 기존 설정을 유지하며 `LLM_PROVIDER` 및 `LLM_THINKING` 추가. |
| Misskey | `misskey-vision.js`를 통해 첨부파일 수집 및 멀티모달 입력 추가. |
| 저장소 | Misskey가 반환하는 URL 사용. R2 전용 코드 또는 특정 도메인 하드코딩 없음. |
| 보안 | 이미지 다운로드에 Misskey API 토큰을 전달하지 않으며 DNS/IP 검사, IP 고정 연결, 리디렉션, 크기 및 파일 헤더 검증 적용. |
| 웹 검색 | 기존 4.4.0 검색 파이프라인 유지. 일반 첨부 이미지 요청은 자동 검색 생략. |
| Discord / ComfyUI | 기존 이미지 인식 및 생성 경로 유지. Discord에도 신규 LLM 어댑터 적용. |

## 스크린샷

기존 프로젝트의 봇 개요 및 답글 흐름 예시입니다.

<p align="center">
  <img src="docs/images/screenshot-overview.svg" alt="봇 개요" width="100%" />
</p>

<p align="center">
  <img src="docs/images/screenshot-reply.svg" alt="답글 예시" width="100%" />
</p>

## 프로젝트 구조

```text
.
├── bot.js
├── llm-provider.js
├── misskey-vision.js
├── Dockerfile
├── docker-compose.yml
├── package.json
├── .env.example
├── discord-bot/
│   ├── bot.js
│   ├── llm-provider.js
│   ├── Dockerfile
│   └── .env.example
├── nsfw-service/
├── workflows/
├── docs/
├── README.md
└── README.ko.md
```

두 봇은 독립적인 Docker 빌드 컨텍스트와 환경 파일을 사용합니다. LLM 어댑터를 수정할 경우 두 `llm-provider.js` 복사본의 내용을 동일하게 유지합니다.

## 요구 사항

- Docker Engine 및 Docker Compose.
- Misskey 봇 계정과 활성화할 기능에 필요한 권한을 갖춘 API 토큰.
- 사용 가능한 LLM 서버와 모델. 이미지 인식에는 VLM 및 이미지 입력을 처리할 수 있는 API가 필요합니다.
- Discord 사용 시 봇 토큰, 허용 사용자 ID 및 Discord 봇 계정 설정.
- 웹 검색 사용 시 봇이 접근할 수 있도록 별도로 실행한 SearXNG.
- 이미지 생성 사용 시 별도 ComfyUI 서버, 호환 워크플로우 및 모델. 생성 이미지 검사용 OpenNSFW2는 Compose 서비스에 포함됩니다.

Compose 파일은 외부 네트워크 `misskey-ai-search`를 참조하므로 실행 전에 해당 네트워크가 존재해야 합니다. 웹 검색을 사용하려면 이 네트워크에서 SearXNG에 접근할 수 있어야 합니다. 현재 Compose 파일은 Ollama 또는 oMLX 서버를 함께 실행하지 않습니다.

## 빠른 시작

프로젝트 루트에서 작업합니다. 기존 운영 환경을 업데이트하는 경우 프로젝트를 안전하게 백업하고 현재 `.env` 파일을 유지합니다. 실제 설정 파일을 예시 파일로 덮어쓰지 않습니다.

### 1. 봇 설정

신규 설치 시:

```bash
cp .env.example .env
# Discord를 사용할 경우에만 실행:
cp discord-bot/.env.example discord-bot/.env
```

루트 `.env`에 Misskey 계정과 접근 정책을 설정합니다.

```dotenv
MISSKEY_BASE_URL=https://misskey.example.com
MISSKEY_TOKEN=YOUR_MISSKEY_BOT_TOKEN
ACCESS_MODE=following_or_local
ALLOWED_INSTANCE=misskey.example.com
AUTO_FOLLOW_BACK=false
ENABLE_AUTO_POST=false
REPLY_VISIBILITY_MODE=inherit
```

Discord는 별도의 `discord-bot/.env`에서 설정합니다.

```dotenv
DISCORD_BOT_TOKEN=YOUR_DISCORD_BOT_TOKEN
DISCORD_ALLOWED_USER_IDS=YOUR_DISCORD_USER_ID
DISCORD_OWNER_USER_IDS=YOUR_DISCORD_USER_ID
DISCORD_PERSIST_MEMORY=true
```

예시 값을 실제 환경에 맞게 변경하되 인증정보는 Git에 등록하지 않습니다.

### 2. LLM 공급자 선택

사용하는 각 봇의 환경 파일에 아래 설정 중 **하나**를 적용합니다. 기존 시스템 프롬프트 및 기타 설정은 유지할 수 있습니다.

#### oMLX (Apple Silicon 구성 예시)

호스트에서 oMLX를 실행하고 모델을 설치한 후 API 키 및 API에 표시되는 모델 ID 또는 별칭을 확인합니다.

```dotenv
LLM_PROVIDER=omlx
LLM_THINKING=true
LLM_API_URL=http://host.docker.internal:8000/v1/chat/completions
LLM_API_KEY=YOUR_OMLX_API_KEY
LLM_MODEL=qwen4:35b-a3b
MAX_TOKENS=8192
TEMPERATURE=1.0
REQUEST_TIMEOUT_MS=240000
```

`qwen4:35b-a3b`는 사용자가 설정한 별칭 예시이며 모든 환경에서 공통으로 사용되는 모델 ID가 아닙니다. 실제 검증에는 oMLX v0.8.5와 `mlx-community/Qwen4-35B-A3B-oQ8e-mtp` 모델을 사용했습니다. 모델, 메모리 제한, 컨텍스트 및 생성 토큰 예산은 하드웨어에 맞게 조정합니다.

`/v1/models`에서 모델 ID를 확인할 수 있습니다. `host.docker.internal`은 Docker Desktop 환경에서 호스트에 접근하기 위한 주소이며 다른 환경에서는 필요에 따라 변경합니다. API는 인증을 적용하고 외부 인터넷에 공개하지 않습니다.

`LLM_THINKING=true`, `false`, `auto`로 일반 oMLX 응답의 Thinking을 제어합니다. 검색 여부 판단, 검색어 생성, 근거 평가, 출력 길이 축약 등 짧은 내부 작업은 Thinking OFF를 요청합니다. 요청별 제어를 사용하려면 서버에서 Thinking을 강제로 ON으로 고정하지 않습니다. `MAX_TOKENS`에는 추론과 최종 답변이 모두 포함되며, 응답이 잘린다면 모델과 서버의 허용 범위 안에서 조정합니다.

#### Ollama (호스트 서버)

```dotenv
LLM_PROVIDER=ollama
LLM_THINKING=auto
LLM_API_URL=http://host.docker.internal:11434/v1/chat/completions
LLM_API_KEY=ollama
LLM_MODEL=qwen2.5:7b
MAX_TOKENS=2000
TEMPERATURE=0.7
REQUEST_TIMEOUT_MS=240000
```

Ollama native chat API도 지원합니다. 사용하려면 `LLM_API_URL=http://host.docker.internal:11434/api/chat`으로 변경합니다. 텍스트 전용 모델은 `ENABLE_IMAGE_UNDERSTANDING=false`로 설정합니다.

#### 기타 OpenAI 호환 API

```dotenv
LLM_PROVIDER=openai
LLM_THINKING=auto
LLM_API_URL=https://llm.example.com/v1/chat/completions
LLM_API_KEY=YOUR_API_KEY
LLM_MODEL=YOUR_MODEL_ID
```

`LLM_PROVIDER=auto`는 기존 URL 기반 호환 동작을 유지합니다. 공급자 및 모델에 따라 멀티모달 입력과 API 파라미터 지원 범위가 달라질 수 있습니다. 외부 공급자를 사용하면 요청 내용이 해당 공급자에게 전달됩니다.

### 3. 선택적 서비스 설정

외부 네트워크가 아직 없다면 생성합니다.

```bash
docker network create misskey-ai-search
```

별도 실행한 SearXNG를 이 네트워크에 연결하고, 필요한 경우 두 봇의 환경 파일에 다음을 설정합니다.

```dotenv
ENABLE_WEB_SEARCH=true
ENABLE_AUTO_WEB_SEARCH=true
SEARXNG_BASE_URL=http://misskey-searxng:8080
```

SearXNG를 사용하지 않는 경우 `ENABLE_WEB_SEARCH=false`로 설정합니다. 기존 4.4.0 검색 세부 설정은 그대로 유지할 수 있습니다.

### 4. 빌드 및 실행

이미지 검사를 처음 설치하거나 모델 캐시를 비운 경우 아래 명령으로 가중치를 먼저 준비합니다. API는 모델과 입력 폴더를 읽기 전용으로 사용합니다. 기존 가중치가 있으면 이 단계는 건너뜁니다.

```bash
docker compose run --rm --build --no-deps --entrypoint python nsfw-cli -c "import opennsfw2 as n2; n2.make_open_nsfw_model()"
```

Misskey만 실행 (필요한 생성 이미지 검사 서비스 포함):

```bash
docker compose up -d --build misskey-llm-bot nsfw-api
```

두 봇 모두 실행:

```bash
docker compose up -d --build misskey-llm-bot discord-llm-bot nsfw-api
```

SearXNG 및 NSFW 서비스가 이미 실행 중인 기존 환경에서는 변경된 봇만 재빌드할 수 있습니다.

```bash
docker compose build misskey-llm-bot discord-llm-bot
docker compose up -d --no-deps --force-recreate misskey-llm-bot discord-llm-bot
```

Misskey만 업데이트할 경우 두 명령에서 `discord-llm-bot`을 제외합니다. 로그를 확인합니다.

```bash
docker compose ps
docker compose logs -f --tail=80 misskey-llm-bot
# Discord 사용 시:
docker compose logs -f --tail=80 discord-llm-bot
```

Docker 실행 권한에 따라 명령 앞에 `sudo`를 붙입니다.

## 이미지 인식 (Vision v2)

### Misskey

봇을 멘션하거나 봇에게 답글을 작성하면서 지원되는 이미지를 첨부합니다. 이미지에 대해 질문하거나 기본 프롬프트로 설명하도록 할 수 있습니다. 이미지 인식은 웹 검색이나 ComfyUI 이미지 생성과 별개의 기능입니다.

루트 `.env` 설정:

```dotenv
ENABLE_IMAGE_UNDERSTANDING=true
VISION_MAX_IMAGES=4
VISION_MAX_IMAGE_BYTES=8388608
VISION_TIMEOUT_MS=60000
VISION_USE_THUMBNAILS=false
VISION_MAX_CONCURRENT=2
VISION_ALLOWED_HOSTS=
VISION_BLOCKED_CIDRS=
VISION_ALLOW_PRIVATE_MISSKEY_ORIGIN=false
VISION_DEFAULT_PROMPT=첨부 이미지를 자연스럽게 분석해줘.
```

| 설정 | 설명 |
| --- | --- |
| `VISION_MAX_IMAGES` | 기본 4개, 1~8개 범위로 설정 가능. |
| `VISION_MAX_IMAGE_BYTES` | 기본 파일당 8 MiB. 요청당 실제 다운로드 총량은 최대 32 MiB. |
| `VISION_TIMEOUT_MS` | 이미지 1개 다운로드 제한 시간. LLM 응답은 `REQUEST_TIMEOUT_MS` 사용. |
| `VISION_USE_THUMBNAILS` | 활성화 시 썸네일 우선. 기본은 원본 우선이며 원본 URL이 없으면 썸네일을 대체 사용 가능. |
| `VISION_MAX_CONCURRENT` | 동시 Misskey 이미지 인식 요청 제한 (기본 2개). |
| `VISION_ALLOWED_HOSTS` | 비워두면 공개 URL 자동 처리. 외부 스토리지를 제한하려면 정확한 호스트명을 쉼표로 구분하여 지정. 설정된 Misskey origin은 별도로 인식하되 IP 검사 적용. |
| `VISION_BLOCKED_CIDRS` | 추가 차단 네트워크. 내부에서 공인 IP 대역을 사용하면 해당 대역을 지정. 기존 `WEB_FETCH_BLOCKED_CIDRS`도 적용. |
| `VISION_ALLOW_PRIVATE_MISSKEY_ORIGIN` | 기본 false. 설정된 Misskey origin이 사설 IP를 반환하는 환경에서 직접 `/files/<key>` 다운로드에 한정하여 선택적으로 허용. 임의의 사설 스토리지 주소는 허용하지 않음. |

봇은 `files` 및 `fileIds`를 확인하고 필요한 경우 `/api/notes/show`를 통해 노트를 재조회합니다. 첨부파일 URL을 검증하고 인증정보를 전달하지 않은 채 이미지를 다운로드하여 Base64 이미지 입력을 LLM에 전송합니다. 명시적 `/검색` 및 이미지 생성 명령의 우선순위는 유지하며, 일반 이미지 요청은 자동 웹 검색을 건너뜁니다. 다운로드 또는 분석에 실패하더라도 관계없는 웹 검색으로 대체하지 않고 오류를 안내합니다.

저장소 제조사를 식별하는 대신 첨부파일 URL을 기준으로 처리합니다. 공개 R2/S3 호환 스토리지와 CDN은 URL이 보안 검사를 통과하면 별도의 공급자 설정 없이 처리할 수 있습니다. 비공개 버킷은 접근 가능한 공개 또는 서명된 URL을 제공해야 하며, 직접적인 S3 인증정보 사용과 임의의 사설 스토리지 주소는 지원하지 않습니다. MIME 및 파일 헤더 검사는 전체 이미지 디코딩 검사나 악성코드 검사를 의미하지 않습니다.

Misskey 이미지 인식은 이미지 데이터 및 분석 내용을 공유 텍스트 대화 기록에 저장하지 않습니다. 팔로워 공개 및 지정 공개 노트의 분석 답글은 원래 공개 범위를 넓히지 않도록 제한합니다. 이후 이미지를 첨부하지 않은 메시지에서는 이전 이미지가 자동으로 다시 전달되지 않습니다.

### Discord

허용된 사용자가 DM에 이미지를 첨부하여 질문하면 됩니다. `discord-bot/.env`에서 `ENABLE_IMAGE_UNDERSTANDING`, `VISION_MAX_IMAGES`, `VISION_MAX_IMAGE_BYTES`, `VISION_TIMEOUT_MS`, `VISION_DEFAULT_PROMPT`를 설정합니다. 위의 Misskey 전용 저장소 정책은 Discord 다운로드에 적용되지 않습니다. Discord의 기존 이미지 인식 흐름 및 텍스트 대화 기록 처리 방식은 유지합니다.

## ComfyUI 이미지 생성

ComfyUI는 LLM 서버와 별도로 실행합니다. oMLX가 8000 포트를 사용한다면 ComfyUI는 8188 등 다른 포트를 사용합니다. 실제로 설치한 워크플로우와 모델 파일명을 각 봇의 환경 파일에 지정합니다.

포함된 Anima Turbo 워크플로우를 사용한 예시:

```dotenv
ENABLE_IMAGE_GENERATION=true
COMFYUI_BASE_URL=http://host.docker.internal:8188
COMFYUI_WORKFLOW_FILE=/app/workflows/anima_turboV11_api.json
COMFYUI_DIFFUSION_MODEL=anima_turboV11.safetensors
COMFYUI_TEXT_ENCODER=qwen_3_06b_base.safetensors
COMFYUI_VAE=qwen_image_vae.safetensors
COMFYUI_WIDTH=832
COMFYUI_HEIGHT=1216
COMFYUI_STEPS=10
COMFYUI_CFG=1
COMFYUI_SAMPLER=euler
COMFYUI_SCHEDULER=simple
ENABLE_NSFW_FILTER=true
NSFW_API_BASE_URL=http://nsfw-api:8000
```

`workflows/`는 컨테이너의 `/app/workflows`에 마운트됩니다. 기존에 정상 동작하던 워크플로우와 샘플링 설정을 유지할 수 있습니다. OpenNSFW2는 생성된 이미지의 검사용이며 모든 Misskey 게시물이나 수신 첨부파일을 검사하는 기능은 아닙니다. 생성 이미지 답글은 기존 공개 범위 안전 처리를 유지합니다(Misskey의 `public`은 `home`으로 보정). ComfyUI를 사용하지 않으면 `ENABLE_IMAGE_GENERATION=false`로 설정합니다.

## 사용 예시

`@bot`을 실제 Misskey 봇 계정 이름으로 변경합니다. Discord DM에서는 멘션 없이 입력합니다.

```text
@bot 안녕?
@bot /검색 Apple Silicon에 대해 알려줘.
@bot /로컬 이 문장을 영어로 번역해줘.
@bot [이미지 첨부] 이 이미지에 대해 설명해줘.
@bot /img 푸른 하늘을 나는 고래
@bot /img 정사각형 유리병 속 우주
@bot /img 세로 겨울 온실
@bot /img 가로 하늘에 떠 있는 섬
@bot /img 1024x1024 꿈같은 밤하늘
```

Misskey는 `/search`, `/local`, `/검색안함`, `/nosearch`, `/image`, `/그림` 및 `square`, `portrait`, `landscape` 비율도 지원합니다. Discord는 설정된 명령어 접두사와 `/help`, `/status`, `/reset`을 지원합니다. 명시적인 명령이 없어도 검색 판단 로직에 따라 자동 웹 검색을 수행할 수 있습니다.

## 접근 제어 및 공개 범위

Misskey `ACCESS_MODE`는 `off`, `local_only`, `followers_only`, `following_only`, `followers_or_local`, `following_or_local`, `mutual_or_local`을 지원합니다. 인스턴스 운영 정책에 맞게 선택합니다. `off`는 해당 접근 제한을 해제합니다.

```dotenv
ACCESS_MODE=following_or_local
ALLOWED_INSTANCE=misskey.example.com
AUTO_FOLLOW_BACK=false
AUTO_FOLLOW_LOCAL_ONLY=true
REPLY_VISIBILITY_MODE=inherit
```

자동 맞팔은 필요한 경우에만 `AUTO_FOLLOW_BACK=true`로 활성화합니다. `AUTO_FOLLOW_LOCAL_ONLY=true`는 로컬 인스턴스 사용자에게만 자동 맞팔합니다. 일반 텍스트 답글은 기본적으로 원본 공개 범위를 상속하며, 생성 이미지 및 Vision v2 답글에는 각각 추가 공개 범위 보호 정책을 적용합니다. Discord 접근 제어는 별도 허용 사용자 ID로 관리합니다.

## 문제 해결

| 증상 | 확인 사항 |
| --- | --- |
| HTTP 401 | API 키, API 주소, 공급자 설정 및 인증을 적용한 모델 목록 확인. |
| oMLX HTTP 507 | 메모리 가드 및 로드된 모델 확인. 실제 Apple Silicon 환경에서는 Ollama 종료 후 메모리 부족에 의한 모델 로드 실패가 해결됨. |
| 이미지 인식 실패 | VLM 사용 여부, `ENABLE_IMAGE_UNDERSTANDING=true`, 최신 `bot.js`, `misskey-vision.js`, Dockerfile 적용 여부 확인 후 Misskey 재빌드. |
| 첨부파일 다운로드 차단 | 실제 저장소 URL, DNS, 허용 호스트, 차단 CIDR, 파일 크기 확인. 단순히 성공시키기 위해 보안 검사를 해제하지 않음. |
| 검색 근거 부족 | 관련성 또는 근거 검증을 통과한 자료가 없을 수 있음. 검색 로그 확인. 반드시 연결 장애를 의미하지는 않음. |
| Thinking 응답이 비거나 지연됨 | LLM 제한 시간, 컨텍스트, 토큰 예산 확인. 내부 작업까지 Thinking 강제 ON하지 않도록 설정. |
| ComfyUI 연결 실패 | 호스트 포트, 워크플로우 경로, 파일명, 모델 설치 여부, NSFW 서비스 연결 확인. |

Misskey Vision v2가 정상적으로 작동할 때 일반적으로 다음 로그가 출력됩니다.

```text
Misskey vision v2 config.
Received mention/reply.
Misskey attachment metadata resolved.
Misskey vision attachment downloaded.
Prepared Misskey vision attachments.
Misskey vision reply completed.
```

`storage` 값은 `misskey-origin` 또는 `external`로 표시됩니다. `Reply sent`의 `hasFiles`는 발신 답글의 첨부파일 여부이며 수신 이미지 감지 여부가 아닙니다.

## 보안 및 개인정보 보호

- `.env`, `discord-bot/.env`, 실제 API 토큰, 로컬 백업, 데이터베이스·대화 기록, 모델 캐시, 격리 파일 및 비공개 이미지는 Git에 등록하지 않습니다. `.env.example`의 비밀값은 예시 값만 사용하고 커밋 전 스테이징 내용을 점검합니다. `.gitignore`는 기존 추적 파일을 자동으로 제거하지 않습니다.
- 봇 접근 권한을 제한하고 LLM API에 인증을 적용하여 외부 인터넷에 공개하지 않습니다. 연합 인스턴스 접근 정책도 확인합니다.
- Vision v2는 인증정보 없는 HTTP(S) 다운로드, DNS/IP 검증, IP 고정 연결, 리디렉션 검사 및 다운로드 크기 제한을 적용합니다. 이는 위험 완화 조치이며 모든 취약점에 대한 안전을 보장하지 않습니다.
- Vision v2 이전 초기 Misskey 이미지 인식 패치로 다운로드를 실제 시도한 적이 있다면 Misskey API 토큰 재발급을 권장합니다. 초기 버전은 외부 저장소에 토큰을 전달할 가능성이 있었습니다.
- 이미지와 텍스트를 내부 환경에 유지해야 한다면 로컬 LLM을 사용합니다. Discord의 텍스트 대화 기록 저장 볼륨과 인증정보가 포함된 백업도 안전하게 관리합니다.

## 검증 결과 및 업데이트

2026년 12월 5일 실제 운영 환경에서 oMLX를 이용한 일반 대화, 웹 검색, Misskey 및 Discord 이미지 인식, Cloudflare R2 첨부파일 수집, ComfyUI 이미지 생성이 정상 동작함을 운영자가 확인했습니다. 이는 기능 검증이며 장시간 안정성 감사는 아닙니다. 다른 저장소 공급자, 사설 엔드포인트 및 모든 하드웨어·모델 조합은 실제 운영 검증되지 않았습니다.

프로젝트 루트에서 Node.js 24(최소 20.19.0)로 두 봇을 함께 검사합니다. 테스트는 로컬 예제 데이터를 사용하며 운영 계정이나 토큰이 필요 없습니다. GitHub Actions는 두 봇의 의존성 보안 경고를 보고하고, 높음 또는 심각 등급이 있으면 검사에 실패합니다.

```bash
npm ci --omit=dev --ignore-scripts
npm --prefix discord-bot ci --omit=dev --ignore-scripts
npm run check && npm --prefix discord-bot run check
npm test
npm audit --omit=dev
npm --prefix discord-bot audit --omit=dev
```

업데이트 전 정상 작동하는 프로젝트 및 환경 파일을 백업하고 변경 사항을 확인한 후 변경된 서비스만 재빌드합니다. Ollama로 복귀하려면 기존 모델·URL·키를 복원하고 `LLM_PROVIDER=ollama` 또는 `auto`를 사용합니다. 텍스트 전용 모델은 이미지 인식을 비활성화합니다. 코드까지 원복해야 하는 경우 백업된 소스와 Dockerfile을 복원합니다. 메모리 여유가 충분하지 않다면 두 추론 엔진을 동시에 구동하지 않습니다.

## 라이선스 및 원본 기반

MIT. 자세한 라이선스 및 원본 프로젝트 정보는 [LICENSE](./LICENSE), [UPSTREAM.md](./UPSTREAM.md)를 참고하세요.
