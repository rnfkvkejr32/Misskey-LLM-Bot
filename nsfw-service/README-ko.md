# open_nsfw 최신형 대체 프로젝트 (opennsfw2 기반)

이 프로젝트는 Yahoo `open_nsfw`와 비슷한 목적의 분류를 **Python 3 + Docker Compose + FastAPI + CLI** 형태로 다시 구성한 예제입니다.

## 구성
- `nsfw-api`: HTTP API 서버
- `nsfw-cli`: 일회성 CLI 실행용 서비스
- 모델 가중치는 `/models`에 캐시됩니다.
- 입력 이미지 폴더는 `./input`, 결과 저장용은 `./output`입니다.

## 빠른 시작
```bash
mkdir -p input output cache
cp /경로/이미지.jpg ./input/test.jpg

# 모델 가중치가 없을 때만 최초 1회 실행
docker compose run --rm --build --no-deps --entrypoint python nsfw-cli -c "import opennsfw2 as n2; n2.make_open_nsfw_model()"
docker compose up -d --build nsfw-api
```

브라우저:
- API 문서: `http://localhost:8088/docs`
- 상태 확인: `http://localhost:8088/healthz`

## API 보안 설정

- 호스트에서는 127.0.0.1:8088에만 연결합니다. 같은 Docker 네트워크의 봇은 nsfw-api:8000을 사용합니다. 별도 사용자 인증은 없으므로 외부에 공개하지 마세요.
- API는 일반 사용자 권한으로 실행합니다. 모델과 입력 폴더는 읽기 전용이며 CLI에서만 결과 폴더를 사용합니다. API 사용자가 모델과 입력 파일을 읽을 수 있어야 합니다.
- 서버가 받는 파일은 한 요청당 한 개, 기본 20 MiB까지입니다. 요청 전체에는 추가로 64 KiB의 폼 데이터를 허용합니다. JSON은 64 KiB까지입니다. 본문 수신 제한은 30초이며 한 프로세스가 동시에 처리하는 POST 요청은 4개까지입니다.
- 확장자와 실제 포맷이 일치해야 합니다. 이미지는 한 변이 최대 8,192픽셀이며 총 2천만 픽셀까지입니다. 일괄 요청은 최대 16개 및 합계 6,400만 픽셀까지입니다.
- 경로 API는 /data/input/ 하위 일반 파일의 절대 경로만 허용합니다. 상위 경로 이동이나 심볼릭 링크는 거부합니다. 입력 폴더에는 판별에 사용할 이미지만 두세요.
- 크기 초과는 HTTP 413, 포맷 불일치는 415, 접근 제한은 403, 처리 중인 요청이 많으면 429를 반환합니다.

## API 사용 예시
### 1) 서버에 직접 업로드
```bash
curl -X POST "http://localhost:8088/predict/upload" \
  -F "file=@./input/test.jpg"
```

### 2) 마운트된 경로 기준으로 파일 지정
```bash
curl -X POST "http://localhost:8088/predict/path?path=/data/input/test.jpg"
```

### 3) 여러 파일 일괄 처리
```bash
curl -X POST "http://localhost:8088/predict/paths" \
  -H "Content-Type: application/json" \
  -d '{
    "paths": [
      "/data/input/test1.jpg",
      "/data/input/test2.png"
    ]
  }'
```

## CLI 사용 예시
### 단일 파일
```bash
docker compose run --rm nsfw-cli /data/input/test.jpg --pretty
```

### 폴더 전체
```bash
docker compose run --rm nsfw-cli /data/input --recursive --pretty
```

### CSV 저장
```bash
docker compose run --rm nsfw-cli /data/input --recursive --csv /data/output/results.csv --pretty
```

## 분류 기준
기본 기준은 아래처럼 잡혀 있습니다.
- `score < 0.2` → `safe`
- `score > 0.8` → `nsfw`
- 그 사이는 `review`

필요하면 `docker-compose.yml`의 환경변수로 조정하세요.

## Apple Silicon(macOS) 메모
기본값은 네이티브 아키텍처로 두었습니다.
만약 ARM64 wheel 문제나 TensorFlow 관련 호환 문제가 생기면, `docker-compose.yml` 각 서비스에 아래 줄을 추가해 x86 에뮬레이션으로 시도할 수 있습니다.

```yaml
platform: linux/amd64
```

이 경우 속도는 느려질 수 있습니다.

## 주의
- 이 모델은 광범위한 모든 부적절 콘텐츠를 판별하는 범용 안전 필터가 아닙니다.
- 주로 pornographic image 쪽 분류를 목표로 합니다.
- 실제 서비스에서는 사람 검토 또는 별도 정책 로직을 함께 두는 것이 안전합니다.


## 검증 메모

- 초기 버전은 `opennsfw2`만 넣고 TensorFlow 백엔드를 명시하지 않아, 실제 런타임에서 `ModuleNotFoundError: No module named 'tensorflow'`가 날 수 있었습니다.
- 현재 버전은 `tensorflow==2.20.0`와 `KERAS_BACKEND=tensorflow`를 추가했습니다.
- 가중치가 없으면 위의 초기화 명령에서 다운로드가 필요합니다. API는 캐시에 쓰지 못합니다.

## 격리 테스트

이 폴더에서 모델을 준비한 뒤 실행합니다. 상위 프로젝트에서 실행한다면 cache 경로를 상위 프로젝트의 cache로 바꾸세요. 테스트 입력은 컨테이너 내 임시 폴더에만 만듭니다.

```bash
docker build -t nsfw-api:test .
docker run --rm --network none --read-only --user 65534:65534 --cap-drop ALL \
  --security-opt no-new-privileges -e HOME=/tmp -e KERAS_HOME=/tmp/keras -e KERAS_BACKEND=tensorflow \
  --tmpfs /tmp:rw,nosuid,nodev,noexec,size=192m,mode=1777 \
  --tmpfs /data/input:rw,nosuid,nodev,noexec,size=96m,mode=1777 \
  -v "$PWD/cache:/models:ro" -v "$PWD/tests:/tests:ro" nsfw-api:test python -m unittest discover -s /tests -v
```
