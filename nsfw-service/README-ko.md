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

docker compose build
docker compose up -d nsfw-api
```

브라우저:
- API 문서: `http://localhost:8088/docs`
- 상태 확인: `http://localhost:8088/healthz`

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
- `opennsfw2`는 첫 모델 생성 시 가중치를 자동 다운로드할 수 있으므로, 첫 추론 시점에 네트워크가 필요할 수 있습니다.
