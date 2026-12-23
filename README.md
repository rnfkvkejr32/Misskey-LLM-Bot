<p align="center">
  <img src="docs/assets/banner.png" alt="Misskey LLM Bot" width="100%" />
</p>

<h1 align="center">Misskey LLM Bot</h1>

<p align="center">
  Self-hosted Misskey and Discord AI bots with oMLX, Ollama, web search, multimodal image understanding, and optional ComfyUI image generation.
</p>

<p align="center">
  <strong>English</strong> · <a href="./README.ko.md">한국어</a>
</p>

## Overview

Misskey LLM Bot is a Docker Compose-based derivative of [MisskeyLLM](https://github.com/Eidenz/MisskeyLLM), designed for everyday self-hosted operation. It responds to Misskey mentions and replies, provides an optional Discord DM bot, and connects to a separately running LLM server.

The **4.4.0 + oMLX + Vision v2** update adds oMLX support and Misskey image understanding while retaining the existing 4.4.0 web-search pipeline and ComfyUI integration. Existing Ollama and OpenAI-compatible text API configurations remain supported.

## Features

- Misskey mentions, replies, local and federated users, relationship-based access control, and optional automatic follow-back.
- Discord DM conversations with a user allowlist and optional persistent conversation history.
- oMLX, Ollama (OpenAI-compatible and native chat APIs), and other OpenAI-compatible chat endpoints.
- Per-request oMLX Thinking control; reasoning content is excluded from visible replies.
- Automatic and explicit web search through SearXNG, with source selection, relevance checks, multilingual retry, and source links.
- PNG, JPEG, and WebP image understanding with a compatible vision-language model (VLM).
- Misskey Vision v2: automatic handling of attachment URLs from local storage, public object storage such as Cloudflare R2, and compatible CDNs.
- Optional ComfyUI image generation with aspect-ratio presets, custom resolution, and OpenNSFW2 review.
- WebSocket reconnection, visibility-aware replies, Docker Compose deployment, and an Apple Silicon-friendly host workflow.

## What's new

| Component | Change |
| --- | --- |
| LLM provider | Added `LLM_PROVIDER` and `LLM_THINKING` without replacing the existing provider configuration. |
| Misskey | Added image attachment retrieval and multimodal input through `misskey-vision.js`. |
| Storage | Uses the URL returned by Misskey; no R2-specific code or hardcoded storage domain. |
| Security | Attachment requests do not receive Misskey API tokens; DNS/IP checks, pinned connections, redirect checks, size and image signature checks are applied. |
| Web search | Existing 4.4.0 search pipeline retained. Ordinary image requests bypass automatic search. |
| Discord / ComfyUI | Existing image understanding and image generation paths retained; Discord also supports the new LLM adapter. |

## Screenshots

The existing project illustrations show the original bot overview and reply flow.

<p align="center">
  <img src="docs/images/screenshot-overview.svg" alt="Bot overview" width="100%" />
</p>

<p align="center">
  <img src="docs/images/screenshot-reply.svg" alt="Reply example" width="100%" />
</p>

## Project structure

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

The two bots have independent Docker build contexts and environment files. Keep both copies of `llm-provider.js` synchronized when modifying the provider adapter.

## Requirements

- Docker Engine and Docker Compose.
- A Misskey bot account and API token with the permissions required by the enabled features.
- An available LLM server and model. Image understanding requires a VLM and an API that accepts image inputs.
- For Discord: a bot token, allowed user IDs, and a configured Discord bot account.
- For web search: a separately running SearXNG service accessible to the bots.
- For image generation: a separate ComfyUI server, compatible workflow and models; OpenNSFW2 is included as a Compose service for optional generated-image review.

The Compose file references the external network `misskey-ai-search`. This network must exist before starting the stack, and the SearXNG service must be reachable on it if web search is enabled. The current Compose file does not launch an Ollama or oMLX server.

## Quick start

Run the following in the project root. If updating an existing installation, back up the project privately and keep the existing `.env` files. Do not overwrite active configuration with example files.

### 1. Configure the bots

For a new installation:

```bash
cp .env.example .env
# Only if using Discord:
cp discord-bot/.env.example discord-bot/.env
```

Set the Misskey account and access policy in the root `.env`:

```dotenv
MISSKEY_BASE_URL=https://misskey.example.com
MISSKEY_TOKEN=YOUR_MISSKEY_BOT_TOKEN
ACCESS_MODE=following_or_local
ALLOWED_INSTANCE=misskey.example.com
AUTO_FOLLOW_BACK=false
ENABLE_AUTO_POST=false
REPLY_VISIBILITY_MODE=inherit
```

For Discord, configure `discord-bot/.env` separately:

```dotenv
DISCORD_BOT_TOKEN=YOUR_DISCORD_BOT_TOKEN
DISCORD_ALLOWED_USER_IDS=YOUR_DISCORD_USER_ID
DISCORD_OWNER_USER_IDS=YOUR_DISCORD_USER_ID
DISCORD_PERSIST_MEMORY=true
```

Replace placeholders with your own values. Never commit real credentials.

### 2. Select an LLM provider

Apply **one** of the following configurations to each enabled bot's environment file. Keep your own system prompt and other settings.

#### oMLX (Apple Silicon example)

Start oMLX on the host, install a model, configure an API key, and confirm the model ID or alias exposed by its API.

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

`qwen4:35b-a3b` is an example user-configured alias, not a universal model ID. The tested model was `mlx-community/Qwen4-35B-A3B-oQ8e-mtp` on oMLX v0.8.5. Adjust model, memory, context, and generation limits to your hardware.

Use `/v1/models` to check the available model IDs. `host.docker.internal` is the host address used in the Docker Desktop setup; change it for other deployments if needed. Keep the API private and authenticated.

`LLM_THINKING=true`, `false`, or `auto` controls ordinary oMLX generation. Short internal tasks such as search routing, query generation, evidence evaluation and output compression request Thinking off. Do not lock Thinking on in the server if you want these per-request overrides to work. `MAX_TOKENS` includes reasoning as well as the answer; increase it only within the model/server limits if responses are cut off.

#### Ollama (host server)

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

The native Ollama chat API is also supported: set `LLM_API_URL=http://host.docker.internal:11434/api/chat`. For a text-only model, set `ENABLE_IMAGE_UNDERSTANDING=false`.

#### Other OpenAI-compatible API

```dotenv
LLM_PROVIDER=openai
LLM_THINKING=auto
LLM_API_URL=https://llm.example.com/v1/chat/completions
LLM_API_KEY=YOUR_API_KEY
LLM_MODEL=YOUR_MODEL_ID
```

`LLM_PROVIDER=auto` retains URL-based compatibility for existing configurations. Other providers and models may differ in multimodal support and API parameters. Using a remote provider sends submitted content to that provider.

### 3. Set up optional services

If the external network does not already exist:

```bash
docker network create misskey-ai-search
```

If SearXNG is running separately, connect/configure it on this network and set the following in both bot environment files as needed:

```dotenv
ENABLE_WEB_SEARCH=true
ENABLE_AUTO_WEB_SEARCH=true
SEARXNG_BASE_URL=http://misskey-searxng:8080
```

Set `ENABLE_WEB_SEARCH=false` when not using SearXNG. The existing 4.4.0 search parameters can otherwise be retained.

### 4. Build and run

On first setup of image review or after clearing the model cache, prepare the weights once. The API mounts the model and input directories read-only. Skip this step if the weights are present.

```bash
docker compose run --rm --build --no-deps --entrypoint python nsfw-cli -c "import opennsfw2 as n2; n2.make_open_nsfw_model()"
```

Misskey only (with the generated-image review service when needed):

```bash
docker compose up -d --build misskey-llm-bot nsfw-api
```

Both bots:

```bash
docker compose up -d --build misskey-llm-bot discord-llm-bot nsfw-api
```

For an existing installation with SearXNG and NSFW services already running, rebuild only the updated bots:

```bash
docker compose build misskey-llm-bot discord-llm-bot
docker compose up -d --no-deps --force-recreate misskey-llm-bot discord-llm-bot
```

For Misskey-only updates, omit `discord-llm-bot` from both commands. Check the logs:

```bash
docker compose ps
docker compose logs -f --tail=80 misskey-llm-bot
# If Discord is enabled:
docker compose logs -f --tail=80 discord-llm-bot
```

Use `sudo` where your Docker installation requires it.

## Image understanding (Vision v2)

### Misskey

Attach a supported image to a mention or reply addressed to the bot. Ask a question about it, or let the default prompt describe the image. An image is not a web-search query and does not require ComfyUI.

In the root `.env`:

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
VISION_DEFAULT_PROMPT=Describe the attached image in the user's language.
```

| Setting | Purpose |
| --- | --- |
| `VISION_MAX_IMAGES` | Default 4; configurable from 1 to 8. |
| `VISION_MAX_IMAGE_BYTES` | Default 8 MiB per image; total downloaded bytes are capped at 32 MiB per request. |
| `VISION_TIMEOUT_MS` | Download timeout per image. LLM requests use `REQUEST_TIMEOUT_MS`. |
| `VISION_USE_THUMBNAILS` | Prefer thumbnails when enabled; otherwise prefer originals. A fallback thumbnail may be used when no original URL exists. |
| `VISION_MAX_CONCURRENT` | Limit simultaneous Misskey vision requests (default 2). |
| `VISION_ALLOWED_HOSTS` | Empty enables automatic public URL handling. Optionally restrict external storage to exact comma-separated hostnames. The configured Misskey origin is separately recognized, subject to IP checks. |
| `VISION_BLOCKED_CIDRS` | Additional blocked network ranges; use this for internal networks that use publicly routable address ranges. Existing `WEB_FETCH_BLOCKED_CIDRS` rules are also applied. |
| `VISION_ALLOW_PRIVATE_MISSKEY_ORIGIN` | Default false. Narrow opt-in for direct `/files/<key>` downloads from the configured Misskey origin when it resolves to a private address. Does not allow arbitrary private storage hosts. |

The bot uses `files` and `fileIds`, and refreshes the note through `/api/notes/show` when necessary. It validates the attachment URL, downloads the image without passing API credentials, and sends Base64 image parts to the configured LLM. Explicit `/search` and image-generation commands retain priority; ordinary image requests skip automatic search. Download or analysis failures return an error instead of searching the web for an unrelated answer.

Storage handling is based on the attachment URL, not on guessing the storage vendor. Public R2/S3-compatible storage and CDNs do not need separate provider settings if their URLs pass the security checks. Private buckets need an accessible public or signed URL; direct S3 credentials and arbitrary private storage endpoints are not supported. MIME and file-header checks are not full image decoding or malware scanning.

Misskey image analysis does not store image data or the resulting descriptions in shared text conversation history. Followers-only and specified notes receive restricted analysis replies rather than broadening their audience. A later message without the image does not automatically resend it to the model.

### Discord

Send an attachment in an authorized DM. Configure `ENABLE_IMAGE_UNDERSTANDING`, `VISION_MAX_IMAGES`, `VISION_MAX_IMAGE_BYTES`, `VISION_TIMEOUT_MS`, and `VISION_DEFAULT_PROMPT` in `discord-bot/.env`. The Misskey-specific storage policies above do not configure the Discord downloader. Discord's existing vision flow and text-history behavior are retained.

## ComfyUI image generation

ComfyUI is separate from the LLM server. When oMLX uses port 8000, use a different ComfyUI port such as 8188. Set the actual workflow and model filenames installed on your host in each bot's environment file.

Example using the included Anima Turbo workflow:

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

The `workflows/` directory is mounted at `/app/workflows`. Existing working workflow and sampling settings may be kept. OpenNSFW2 reviews generated images, not every incoming Misskey post or attachment. Generated-image replies retain the existing visibility safety handling (`public` becomes `home` in Misskey). Disable `ENABLE_IMAGE_GENERATION` if not using ComfyUI.

## Usage examples

Replace `@bot` with your bot's Misskey username. In Discord DM, omit the mention.

```text
@bot Hello!
@bot /search Explain Apple Silicon.
@bot /local Translate this sentence into Korean.
@bot [attach an image] What is in this image?
@bot /img A whale flying through a blue sky
@bot /img square A universe inside a glass bottle
@bot /img portrait A winter greenhouse
@bot /img landscape A floating island
@bot /img 1024x1024 A dreamy night sky
```

Misskey also supports `/검색`, `/로컬`, `/검색안함`, `/nosearch`, `/image`, `/그림`, and the aspect-ratio aliases `정사각형`, `세로`, `가로`. Discord supports its configured command prefixes and `/help`, `/status`, and `/reset`. Automatic search can be used without an explicit command when the router judges it necessary.

## Access control and visibility

Misskey `ACCESS_MODE` supports `off`, `local_only`, `followers_only`, `following_only`, `followers_or_local`, `following_or_local`, and `mutual_or_local`. Choose a policy suitable for your instance; `off` removes this access restriction.

```dotenv
ACCESS_MODE=following_or_local
ALLOWED_INSTANCE=misskey.example.com
AUTO_FOLLOW_BACK=false
AUTO_FOLLOW_LOCAL_ONLY=true
REPLY_VISIBILITY_MODE=inherit
```

Enable `AUTO_FOLLOW_BACK` only if desired. `AUTO_FOLLOW_LOCAL_ONLY=true` limits automatic follow-back to local-instance users. Normal text replies inherit note visibility by default; generated images and Vision v2 replies use their respective additional visibility safeguards. Discord access is controlled separately by its allowed-user IDs.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| HTTP 401 | Verify API key, endpoint and selected provider. Check model listing with authentication. |
| HTTP 507 with oMLX | Check memory guard and loaded models. In the tested Apple Silicon environment, stopping Ollama resolved competing-memory admission failures. |
| No image understanding | Check that the selected model is a VLM, `ENABLE_IMAGE_UNDERSTANDING=true`, and the latest `bot.js`, `misskey-vision.js`, and Dockerfile are in use. Rebuild and recreate Misskey. |
| Attachment download blocked | Check the actual storage URL, DNS, allowlist, blocked CIDRs and file size. Do not disable security checks just to make a request succeed. |
| Search has no usable evidence | This can occur when collected sources fail relevance/evidence checks. Inspect the search logs; it is not necessarily a connection error. |
| Empty or slow Thinking response | Check LLM timeout, context and token budget; avoid forcing Thinking on for internal tasks. |
| ComfyUI unavailable | Check host port, workflow path, filenames, model availability, and NSFW service connectivity. |

For Misskey Vision v2, successful execution normally includes the following log messages:

```text
Misskey vision v2 config.
Received mention/reply.
Misskey attachment metadata resolved.
Misskey vision attachment downloaded.
Prepared Misskey vision attachments.
Misskey vision reply completed.
```

The `storage` field distinguishes `misskey-origin` and `external`. `hasFiles` in `Reply sent` refers to the outgoing reply, not whether an incoming image was received.

## Security and privacy

- Keep `.env`, `discord-bot/.env`, real API tokens, local backups, database/history files, model caches, quarantine files and private images out of Git. `.env.example` must contain placeholders only for secrets. Check staged contents before pushing; `.gitignore` does not remove previously tracked files.
- Restrict access to bot accounts, keep LLM endpoints authenticated and off the public internet, and review federation access rules.
- Attachment requests in Vision v2 use credential-free HTTP(S), validated DNS/IP targets, pinned connections, restricted redirects and bounded downloads. These are mitigations, not a guarantee against every possible vulnerability.
- If an earlier pre-v2 Misskey vision patch was used to attempt attachment downloads, rotate the Misskey API token as a precaution. The early version could forward it to an external storage host.
- Use a local LLM if images or text must remain on your infrastructure. Discord may retain textual history; secure its data volume. Backups containing credentials must be stored privately.

## Verification and updating

The operator confirmed ordinary conversation, web search, image understanding in Misskey and Discord, Cloudflare R2 attachment retrieval, and ComfyUI generation in the oMLX deployment on December 5, 2026. This was a functional test, not a long-term reliability audit. Other storage providers, private endpoints and all hardware/model combinations have not been tested in production.

Use Node.js 24 (minimum 20.19.0) to run both bots' checks from the repository root. The tests use local fixtures and do not need production credentials. CI reports dependency advisories and fails on high or critical severity.

```bash
npm ci --omit=dev --ignore-scripts
npm --prefix discord-bot ci --omit=dev --ignore-scripts
npm run check && npm --prefix discord-bot run check
npm test
npm audit --omit=dev
npm --prefix discord-bot audit --omit=dev
```

For updates, back up the working project and environment files, review changes before applying them, and rebuild only the modified services. To switch back to Ollama, restore the prior model/URL/key configuration and set `LLM_PROVIDER=ollama` (or `auto`). Disable vision when using a text-only model. Restore the backed-up source and Dockerfiles if a full rollback is needed. Avoid running both memory-intensive engines at once unless the host has sufficient memory.

## License and upstream

MIT. See [LICENSE](./LICENSE) and [UPSTREAM.md](./UPSTREAM.md) for the license and upstream attribution.
