## Misskey Ollama Bot v1.1.0

This update focuses on image-generation usability and safer moderation visibility.

### Added
- image aspect ratio presets for `/img` commands
  - `square`
  - `portrait`
  - `landscape`
  - `정사각형`
  - `세로`
  - `가로`
- direct size parsing such as `/img 1024x1024 ...`
- startup log entry for NSFW filter verification:
  - `NSFW filter config.`

### Improved
- cleaner image command parsing
- easier verification that NSFW filtering is active
- public generated-image replies remain clamped to `home`

### Reminder
- generated images are still reviewed by the NSFW filter before Misskey upload
- keep your real `.env` out of Git
