import dotenv from 'dotenv';
import axios from 'axios';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import FormData from 'form-data';
import {
  AttachmentBuilder,
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  Partials,
} from 'discord.js';

dotenv.config();

function parseBoolean(value, fallback = false) {
  if (value == null || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function parseNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function trimTrailingSlash(value) {
  return String(value || '').replace(/\/+$/, '');
}

function parseIdSet(value) {
  return new Set(
    String(value || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );
}

function sanitizeFilename(filename, fallback = 'generated.png') {
  const cleaned = String(filename || fallback)
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .slice(0, 180);
  return cleaned || fallback;
}

function guessMimeType(filename, fallback = 'image/png') {
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.png')) return 'image/png';
  return fallback;
}

function isSupportedVisionMime(mimeType) {
  return ['image/png', 'image/jpeg', 'image/webp'].includes(String(mimeType || '').toLowerCase());
}

function safeErrorDetails(error) {
  const raw = error?.response?.data ?? error?.message ?? String(error);
  let text;
  try {
    text = typeof raw === 'string' ? raw : JSON.stringify(raw);
  } catch {
    text = String(raw);
  }
  return text.slice(0, 1200);
}

const config = {
  discordToken: process.env.DISCORD_BOT_TOKEN?.trim() || '',
  allowedUserIds: parseIdSet(process.env.DISCORD_ALLOWED_USER_IDS),
  ownerUserIds: parseIdSet(process.env.DISCORD_OWNER_USER_IDS),
  unauthorizedReply: parseBoolean(process.env.DISCORD_UNAUTHORIZED_REPLY, false),
  unauthorizedReplyText:
    process.env.DISCORD_UNAUTHORIZED_REPLY_TEXT?.trim() || '이 봇을 사용할 권한이 없어요.',
  maxReplyChars: Math.min(1950, Math.max(500, parseNumber(process.env.DISCORD_MAX_REPLY_CHARS, 1900))),
  logLevel: process.env.LOG_LEVEL?.trim().toLowerCase() || 'info',

  llmApiUrl: trimTrailingSlash(
    process.env.LLM_API_URL?.trim() || 'http://host.docker.internal:11434/v1/chat/completions',
  ),
  llmApiKey: process.env.LLM_API_KEY?.trim() || 'ollama',
  llmModel: process.env.LLM_MODEL?.trim() || '',
  maxTokens: Math.max(1, parseNumber(process.env.MAX_TOKENS, 2000)),
  temperature: parseNumber(process.env.TEMPERATURE, 0.7),
  requestTimeoutMs: Math.max(1000, parseNumber(process.env.REQUEST_TIMEOUT_MS, 240000)),
  maxMemory: Math.max(0, parseNumber(process.env.MAX_MEMORY, 100)),
  systemPrompt:
    process.env.DISCORD_SYSTEM_PROMPT?.trim() ||
    '너는 Discord 개인 메시지에서 동작하는 친절한 한국어 AI 봇이야. 자연스럽고 이해하기 쉽게 답해.',
  memoryFile: process.env.DISCORD_MEMORY_FILE?.trim() || '/app/data/conversations.json',
  persistMemory: parseBoolean(process.env.DISCORD_PERSIST_MEMORY, true),

  enableImageUnderstanding: parseBoolean(process.env.ENABLE_IMAGE_UNDERSTANDING, true),
  visionMaxImages: Math.max(1, parseNumber(process.env.VISION_MAX_IMAGES, 4)),
  visionMaxImageBytes: Math.max(1024, parseNumber(process.env.VISION_MAX_IMAGE_BYTES, 8 * 1024 * 1024)),
  visionTimeoutMs: Math.max(1000, parseNumber(process.env.VISION_TIMEOUT_MS, 60000)),
  visionDefaultPrompt:
    process.env.VISION_DEFAULT_PROMPT?.trim() || '첨부 이미지를 보고 필요한 경우 한국어로 설명해줘.',

  enableImageGeneration: parseBoolean(process.env.ENABLE_IMAGE_GENERATION, true),
  comfyBaseUrl: trimTrailingSlash(
    process.env.COMFYUI_BASE_URL?.trim() || 'http://host.docker.internal:8000',
  ),
  comfyWorkflowFile:
    process.env.COMFYUI_WORKFLOW_FILE?.trim() || '/app/workflows/anima_base_v1.0_api.json',
  comfyDiffusionModel:
    process.env.COMFYUI_DIFFUSION_MODEL?.trim() || 'anima-base-v1.0.safetensors',
  comfyTextEncoder:
    process.env.COMFYUI_TEXT_ENCODER?.trim() || 'qwen_3_06b_base.safetensors',
  comfyVae: process.env.COMFYUI_VAE?.trim() || 'qwen_image_vae.safetensors',
  comfyWidth: Math.max(64, parseNumber(process.env.COMFYUI_WIDTH, 832)),
  comfyHeight: Math.max(64, parseNumber(process.env.COMFYUI_HEIGHT, 1216)),
  comfyBatchSize: Math.max(1, parseNumber(process.env.COMFYUI_BATCH_SIZE, 1)),
  comfySteps: Math.max(1, parseNumber(process.env.COMFYUI_STEPS, 30)),
  comfyCfg: parseNumber(process.env.COMFYUI_CFG, 4.5),
  comfySampler: process.env.COMFYUI_SAMPLER?.trim() || 'dpmpp_2m_sde_gpu',
  comfyScheduler: process.env.COMFYUI_SCHEDULER?.trim() || 'normal',
  comfyPositivePrefix:
    process.env.COMFYUI_POSITIVE_PREFIX?.trim() ||
    'masterpiece, best quality, highres, absurdres, newest, safe, solo, 1girl',
  comfyNegative:
    process.env.COMFYUI_NEGATIVE?.trim() ||
    'worst quality, low quality, nsfw, lowres, score_1, score_2, score_3, signature, jpeg artifacts, jaggy lines, aliasing, blurry, bad anatomy, bad hands, extra fingers, missing fingers, extra arms, extra legs, cropped hands',
  comfyDenoise: parseNumber(process.env.COMFYUI_DENOISE, 1.0),
  imageCommandPrefixes: (process.env.IMAGE_COMMAND_PREFIXES || '/img,/image,/그림,!img,!그림')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
  imageTimeoutSec: Math.max(5, parseNumber(process.env.IMAGE_TIMEOUT_SEC, 600)),
  imagePollIntervalMs: Math.max(200, parseNumber(process.env.IMAGE_POLL_INTERVAL_MS, 2000)),
  maxPendingImagesPerUser: Math.max(
    1,
    parseNumber(process.env.DISCORD_MAX_PENDING_IMAGES_PER_USER, 3),
  ),
  reactionEmojiOnImageQueue:
    process.env.REACTION_EMOJI_ON_IMAGE_QUEUE?.trim() || '❤️',

  enableNsfwFilter: parseBoolean(process.env.ENABLE_NSFW_FILTER, true),
  nsfwApiBaseUrl: trimTrailingSlash(
    process.env.NSFW_API_BASE_URL?.trim() || 'http://nsfw-api:8000',
  ),
  nsfwRequestTimeoutMs: Math.max(
    1000,
    parseNumber(process.env.NSFW_REQUEST_TIMEOUT_MS, 120000),
  ),
  nsfwBlockReview: parseBoolean(process.env.NSFW_BLOCK_REVIEW, true),
  nsfwBlockScore: parseNumber(process.env.NSFW_BLOCK_SCORE, 0.8),
  nsfwQuarantineDir:
    process.env.NSFW_QUARANTINE_DIR?.trim() || '/app/quarantine',
  nsfwDiscordMode: process.env.NSFW_DISCORD_MODE?.trim().toLowerCase() || 'spoiler',
  imageBlockedReplyText:
    process.env.IMAGE_BLOCKED_REPLY_TEXT?.trim() ||
    '생성된 이미지가 안전 기준에 맞지 않아 첨부하지 않았어요.',
};

const required = [
  ['DISCORD_BOT_TOKEN', config.discordToken],
  ['DISCORD_ALLOWED_USER_IDS', config.allowedUserIds.size > 0 ? 'configured' : ''],
  ['LLM_MODEL', config.llmModel],
];

for (const [name, value] of required) {
  if (!value) {
    console.error(`[fatal] Missing required environment variable: ${name}`);
    process.exit(1);
  }
}

function log(level, message, extra = undefined) {
  const order = { error: 0, warn: 1, info: 2, debug: 3 };
  const current = order[config.logLevel] ?? order.info;
  const target = order[level] ?? order.info;
  if (target > current) return;

  if (extra === undefined) {
    console.log(`[${level}] ${message}`);
  } else {
    console.log(`[${level}] ${message}`, extra);
  }
}

const llmHttp = axios.create({ timeout: config.requestTimeoutMs });
const comfyHttp = axios.create({
  baseURL: config.comfyBaseUrl,
  timeout: 30000,
});

const client = new Client({
  intents: [GatewayIntentBits.DirectMessages, GatewayIntentBits.MessageContent],
  partials: [Partials.Channel],
});

const memoryByUser = new Map();
const activeTextUsers = new Set();
const pendingImagesByUser = new Map();
const comfyClientId = `discord-llm-${crypto.randomUUID()}`;
let comfyWorkflowTemplate = null;
let memorySaveTimer = null;
let shuttingDown = false;

function getHistory(userId) {
  return memoryByUser.get(userId) || [];
}

function trimHistory(history) {
  const output = Array.isArray(history) ? history.filter((item) => item?.role && item?.content) : [];
  if (config.maxMemory <= 0) return [];
  return output.slice(-config.maxMemory);
}

function addMemory(userId, role, content) {
  if (config.maxMemory <= 0) return;
  const value = String(content || '').trim();
  if (!value) return;

  const history = getHistory(userId);
  history.push({ role, content: value });
  memoryByUser.set(userId, trimHistory(history));
  scheduleMemorySave();
}

function clearMemory(userId) {
  memoryByUser.delete(userId);
  scheduleMemorySave();
}

async function loadMemory() {
  if (!config.persistMemory) return;

  try {
    const raw = await fs.readFile(config.memoryFile, 'utf8');
    const parsed = JSON.parse(raw);
    const conversations = parsed?.conversations || {};

    for (const [userId, history] of Object.entries(conversations)) {
      if (!config.allowedUserIds.has(userId)) continue;
      memoryByUser.set(userId, trimHistory(history));
    }

    log('info', 'Loaded persistent Discord conversation memory.', {
      users: memoryByUser.size,
      file: config.memoryFile,
    });
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      log('warn', 'Could not load persistent memory.', safeErrorDetails(error));
    }
  }
}

function scheduleMemorySave() {
  if (!config.persistMemory || memorySaveTimer) return;
  memorySaveTimer = setTimeout(() => {
    memorySaveTimer = null;
    saveMemory().catch((error) => {
      log('warn', 'Could not save persistent memory.', safeErrorDetails(error));
    });
  }, 500);
  memorySaveTimer.unref?.();
}

async function saveMemory() {
  if (!config.persistMemory) return;

  const directory = path.dirname(config.memoryFile);
  await fs.mkdir(directory, { recursive: true });

  const conversations = {};
  for (const [userId, history] of memoryByUser.entries()) {
    conversations[userId] = trimHistory(history);
  }

  const payload = JSON.stringify(
    {
      version: 1,
      updatedAt: new Date().toISOString(),
      conversations,
    },
    null,
    2,
  );

  const tempPath = `${config.memoryFile}.${process.pid}.tmp`;
  await fs.writeFile(tempPath, payload, 'utf8');
  await fs.rename(tempPath, config.memoryFile);
}

function splitDiscordText(text) {
  const normalized = String(text || '').trim();
  if (!normalized) return [];
  const chunks = [];
  let rest = normalized;

  while (rest.length > config.maxReplyChars) {
    const window = rest.slice(0, config.maxReplyChars);
    const newline = window.lastIndexOf('\n');
    const space = window.lastIndexOf(' ');
    const cut = Math.max(newline, space, Math.floor(config.maxReplyChars * 0.6));
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trimStart();
  }

  if (rest) chunks.push(rest);
  return chunks;
}

async function sendTextReply(message, text) {
  const chunks = splitDiscordText(text);
  if (chunks.length === 0) return;

  await message.reply({
    content: chunks[0],
    allowedMentions: { repliedUser: false },
  });

  for (const chunk of chunks.slice(1)) {
    await message.channel.send({ content: chunk });
  }
}

async function withTyping(channel, task) {
  await channel.sendTyping().catch(() => {});
  const interval = setInterval(() => {
    channel.sendTyping().catch(() => {});
  }, 8000);
  interval.unref?.();

  try {
    return await task();
  } finally {
    clearInterval(interval);
  }
}

function extractLlmText(data) {
  if (!data || typeof data !== 'object') return '';

  const content = data?.choices?.[0]?.message?.content ?? data?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part?.type === 'text') return part.text || '';
        return '';
      })
      .join('')
      .trim();
  }

  if (typeof data.response === 'string') return data.response.trim();
  if (typeof data.output_text === 'string') return data.output_text.trim();
  return '';
}

function isOllamaNativeApi(url) {
  return /\/api\/chat\/?$/i.test(url);
}

function convertMessagesForNativeOllama(messages) {
  return messages.map((message) => {
    if (!Array.isArray(message.content)) return message;

    const textParts = [];
    const images = [];
    for (const part of message.content) {
      if (part?.type === 'text') {
        textParts.push(part.text || '');
      } else if (part?.type === 'image_url') {
        const url = part.image_url?.url || '';
        const match = String(url).match(/^data:[^;]+;base64,(.+)$/s);
        if (match) images.push(match[1]);
      }
    }

    return {
      role: message.role,
      content: textParts.join('\n').trim(),
      ...(images.length > 0 ? { images } : {}),
    };
  });
}

async function generateWithLlm(messages) {
  const headers = { 'Content-Type': 'application/json' };
  if (config.llmApiKey) headers.Authorization = `Bearer ${config.llmApiKey}`;

  const native = isOllamaNativeApi(config.llmApiUrl);
  const payload = native
    ? {
        model: config.llmModel,
        messages: convertMessagesForNativeOllama(messages),
        stream: false,
        options: { temperature: config.temperature },
      }
    : {
        model: config.llmModel,
        messages,
        max_tokens: config.maxTokens,
        temperature: config.temperature,
        stream: false,
      };

  const response = await llmHttp.post(config.llmApiUrl, payload, { headers });
  const text = extractLlmText(response.data);
  if (!text) throw new Error('LLM returned an empty response.');
  return text;
}

async function downloadVisionAttachments(message) {
  if (!config.enableImageUnderstanding || message.attachments.size === 0) return [];

  const candidates = [...message.attachments.values()]
    .filter((attachment) => {
      const mime = attachment.contentType || guessMimeType(attachment.name, '');
      return isSupportedVisionMime(mime);
    })
    .slice(0, config.visionMaxImages);

  const images = [];
  for (const attachment of candidates) {
    const mimeType = attachment.contentType || guessMimeType(attachment.name);
    if (attachment.size > config.visionMaxImageBytes) {
      throw new Error(
        `${attachment.name || '이미지'} 파일이 허용 크기(${config.visionMaxImageBytes}바이트)를 초과했어요.`,
      );
    }

    const response = await axios.get(attachment.url, {
      responseType: 'arraybuffer',
      timeout: config.visionTimeoutMs,
      maxContentLength: config.visionMaxImageBytes,
      maxBodyLength: config.visionMaxImageBytes,
    });

    const buffer = Buffer.from(response.data);
    if (buffer.length > config.visionMaxImageBytes) {
      throw new Error(`${attachment.name || '이미지'} 파일이 허용 크기를 초과했어요.`);
    }

    images.push({
      name: attachment.name || 'image',
      mimeType,
      dataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`,
    });
  }

  return images;
}

function buildUserContent(text, images) {
  const cleanedText = String(text || '').trim();
  if (!images.length) return cleanedText;

  return [
    {
      type: 'text',
      text: cleanedText || config.visionDefaultPrompt,
    },
    ...images.map((image) => ({
      type: 'image_url',
      image_url: { url: image.dataUrl },
    })),
  ];
}

function buildLlmMessages(message, text, images) {
  const userId = message.author.id;
  const displayName = message.author.globalName || message.author.username;
  const isOwner = config.ownerUserIds.has(userId);
  const identityContext = [
    `현재 Discord 사용자 이름: ${displayName}`,
    `현재 Discord 사용자 ID: ${userId}`,
    isOwner
      ? '현재 사용자는 봇 소유자다. 자연스러운 상황에서는 사용자를 "주인님"이라고 불러도 된다.'
      : '현재 사용자는 허용된 일반 사용자다. 자연스러운 상황에서는 사용자를 "지휘관"이라고 불러도 된다.',
    '대화는 Discord의 개인 DM에서 진행 중이다.',
  ].join('\n');

  return [
    { role: 'system', content: config.systemPrompt },
    { role: 'system', content: identityContext },
    ...getHistory(userId),
    { role: 'user', content: buildUserContent(text, images) },
  ];
}

function memoryTextForUserMessage(text, images) {
  const cleaned = String(text || '').trim();
  if (!images.length) return cleaned;
  const prefix = `[이미지 ${images.length}개 첨부]`;
  return cleaned ? `${prefix} ${cleaned}` : `${prefix} ${config.visionDefaultPrompt}`;
}

function normalizeCommandSource(text) {
  return String(text || '').trim().replace(/^\s*[:,-]+\s*/, '').trim();
}

function isImageCommand(text) {
  const source = normalizeCommandSource(text);
  return config.imageCommandPrefixes.some((prefix) => source.startsWith(prefix));
}

function clampDimension(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  const rounded = Math.round(number / 64) * 64;
  return Math.max(512, Math.min(1536, rounded));
}

function parseImageRequest(text) {
  const source = normalizeCommandSource(text);
  const prefix = config.imageCommandPrefixes.find((item) => source.startsWith(item));
  if (!prefix) return null;

  const rest = source.slice(prefix.length).trim();
  const parts = rest.split(/\s+/).filter(Boolean);
  const first = String(parts[0] || '').toLowerCase();
  const presets = {
    square: [1024, 1024],
    정사각형: [1024, 1024],
    portrait: [768, 1344],
    vertical: [768, 1344],
    세로: [768, 1344],
    landscape: [1344, 768],
    horizontal: [1344, 768],
    가로: [1344, 768],
  };

  if (presets[first]) {
    const [width, height] = presets[first];
    return { prompt: parts.slice(1).join(' ').trim(), width, height };
  }

  const match = first.match(/^(\d{3,4})x(\d{3,4})$/i);
  if (match) {
    return {
      prompt: parts.slice(1).join(' ').trim(),
      width: clampDimension(match[1], config.comfyWidth),
      height: clampDimension(match[2], config.comfyHeight),
    };
  }

  return {
    prompt: rest,
    width: config.comfyWidth,
    height: config.comfyHeight,
  };
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function findNodeEntry(workflow, classType) {
  return Object.entries(workflow).find(([, node]) => node?.class_type === classType) || null;
}

function getReferencedNodeId(input) {
  return Array.isArray(input) && input.length > 0 ? String(input[0]) : null;
}

function setInput(node, key, value, required = true) {
  if (!node?.inputs) {
    if (required) throw new Error(`Workflow node for ${key} was not found.`);
    return;
  }
  node.inputs[key] = value;
}

function buildComfyPromptPayload({ prompt, messageId, width, height }) {
  if (!comfyWorkflowTemplate) throw new Error('ComfyUI workflow template is not loaded.');

  const workflow = cloneJson(comfyWorkflowTemplate);
  const samplerEntry = findNodeEntry(workflow, 'KSampler');
  const saveEntry = findNodeEntry(workflow, 'SaveImage');
  if (!samplerEntry || !saveEntry) {
    throw new Error('KSampler or SaveImage node was not found in the workflow.');
  }

  const [, sampler] = samplerEntry;
  const [, saveNode] = saveEntry;
  const positiveId = getReferencedNodeId(sampler.inputs?.positive);
  const negativeId = getReferencedNodeId(sampler.inputs?.negative);
  const latentId = getReferencedNodeId(sampler.inputs?.latent_image);
  const modelId = getReferencedNodeId(sampler.inputs?.model);

  const positiveNode = positiveId ? workflow[positiveId] : null;
  const negativeNode = negativeId ? workflow[negativeId] : null;
  const latentNode = latentId ? workflow[latentId] : null;
  const modelNode = modelId ? workflow[modelId] : null;
  const clipLoaderEntry = findNodeEntry(workflow, 'CLIPLoader');
  const vaeLoaderEntry = findNodeEntry(workflow, 'VAELoader');

  const positive = config.comfyPositivePrefix
    ? `${config.comfyPositivePrefix}, ${prompt}`
    : prompt;

  setInput(positiveNode, 'text', positive);
  setInput(negativeNode, 'text', config.comfyNegative);
  setInput(latentNode, 'width', width ?? config.comfyWidth);
  setInput(latentNode, 'height', height ?? config.comfyHeight);
  setInput(latentNode, 'batch_size', config.comfyBatchSize);

  setInput(sampler, 'seed', crypto.randomInt(0, 2 ** 31 - 1));
  setInput(sampler, 'steps', config.comfySteps);
  setInput(sampler, 'cfg', config.comfyCfg);
  setInput(sampler, 'sampler_name', config.comfySampler);
  setInput(sampler, 'scheduler', config.comfyScheduler);
  setInput(sampler, 'denoise', config.comfyDenoise);

  if (modelNode?.class_type === 'UNETLoader') {
    setInput(modelNode, 'unet_name', config.comfyDiffusionModel);
  } else if (modelNode?.class_type === 'CheckpointLoaderSimple') {
    setInput(modelNode, 'ckpt_name', config.comfyDiffusionModel);
  }

  if (clipLoaderEntry) {
    setInput(clipLoaderEntry[1], 'clip_name', config.comfyTextEncoder);
  }
  if (vaeLoaderEntry) {
    setInput(vaeLoaderEntry[1], 'vae_name', config.comfyVae);
  }

  setInput(saveNode, 'filename_prefix', `discord_${messageId}`);

  return {
    prompt: workflow,
    client_id: comfyClientId,
  };
}

async function loadComfyWorkflow() {
  if (!config.enableImageGeneration) return;
  const raw = await fs.readFile(config.comfyWorkflowFile, 'utf8');
  comfyWorkflowTemplate = JSON.parse(raw);
  log('info', 'Loaded ComfyUI workflow.', { file: config.comfyWorkflowFile });
}

async function queueComfyPrompt(payload) {
  const response = await comfyHttp.post('/prompt', payload, { timeout: 30000 });
  const promptId = response.data?.prompt_id;
  if (!promptId) throw new Error('ComfyUI did not return prompt_id.');
  return { promptId, queueNumber: response.data?.number };
}

async function getComfyHistory(promptId) {
  const response = await comfyHttp.get(`/history/${encodeURIComponent(promptId)}`, {
    timeout: 30000,
  });
  return response.data;
}

function extractFirstComfyImage(history, promptId) {
  const entry = history?.[promptId];
  if (!entry?.outputs) return null;
  for (const output of Object.values(entry.outputs)) {
    if (Array.isArray(output?.images) && output.images.length > 0) {
      return output.images[0];
    }
  }
  return null;
}

async function waitForComfyImage(promptId) {
  const startedAt = Date.now();
  const timeoutMs = config.imageTimeoutSec * 1000;

  while (Date.now() - startedAt < timeoutMs) {
    const history = await getComfyHistory(promptId);
    const image = extractFirstComfyImage(history, promptId);
    if (image) return image;
    await new Promise((resolve) => setTimeout(resolve, config.imagePollIntervalMs));
  }

  throw new Error('ComfyUI image generation timed out.');
}

async function downloadComfyImage(imageMeta) {
  const params = new URLSearchParams({
    filename: imageMeta.filename,
    subfolder: imageMeta.subfolder || '',
    type: imageMeta.type || 'output',
  });

  const response = await comfyHttp.get(`/view?${params.toString()}`, {
    responseType: 'arraybuffer',
    timeout: 60000,
  });

  return {
    buffer: Buffer.from(response.data),
    filename: sanitizeFilename(imageMeta.filename || 'generated.png'),
    mimeType: guessMimeType(imageMeta.filename),
  };
}

function fileExtension(filename) {
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'jpg';
  if (lower.endsWith('.webp')) return 'webp';
  return 'png';
}

async function writeQuarantineFile({ buffer, filename, label, score }) {
  if (!config.nsfwQuarantineDir) return null;
  await fs.mkdir(config.nsfwQuarantineDir, { recursive: true });

  const stem = sanitizeFilename(filename, 'image.png')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 80);
  const safeLabel = String(label || 'unknown').replace(/[^a-z0-9_-]+/gi, '_');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const scoreText = Number.isFinite(score) ? score.toFixed(3) : '0.000';
  const target = path.join(
    config.nsfwQuarantineDir,
    `${stem}_${stamp}_${safeLabel}_${scoreText}.${fileExtension(filename)}`,
  );
  await fs.writeFile(target, buffer);
  return target;
}

async function reviewImageForNsfw({ buffer, filename, mimeType, messageId }) {
  if (!config.enableNsfwFilter) {
    return { checked: false, blocked: false, label: 'disabled', score: 0 };
  }

  const form = new FormData();
  form.append('file', buffer, {
    filename,
    contentType: mimeType,
  });

  const response = await axios.post(`${config.nsfwApiBaseUrl}/predict/upload`, form, {
    headers: form.getHeaders(),
    timeout: config.nsfwRequestTimeoutMs,
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
  });

  const raw = response?.data?.result ?? response?.data ?? {};
  const score = Number(raw.score ?? raw.nsfw_score ?? 0);
  const label =
    String(raw.label || '').trim().toLowerCase() ||
    (score >= config.nsfwBlockScore ? 'nsfw' : 'safe');
  const blocked =
    label === 'nsfw' ||
    (config.nsfwBlockReview && label === 'review') ||
    score >= config.nsfwBlockScore;

  let quarantinePath = null;
  if (blocked) {
    quarantinePath = await writeQuarantineFile({ buffer, filename, label, score });
  }

  log('info', 'NSFW review completed.', {
    messageId,
    label,
    score,
    blocked,
    quarantinePath,
  });

  return { checked: true, blocked, label, score, quarantinePath };
}

async function getComfyQueueCounts() {
  const response = await comfyHttp.get('/queue', { timeout: 10000 });
  return {
    running: Array.isArray(response.data?.queue_running)
      ? response.data.queue_running.length
      : 0,
    pending: Array.isArray(response.data?.queue_pending)
      ? response.data.queue_pending.length
      : 0,
  };
}

async function sendGeneratedImage(message, downloaded, review) {
  if (review.blocked && config.nsfwDiscordMode === 'block') {
    await sendTextReply(message, config.imageBlockedReplyText);
    return;
  }

  const spoiler = review.blocked && config.nsfwDiscordMode !== 'allow';
  const attachmentName = spoiler
    ? `SPOILER_${sanitizeFilename(downloaded.filename)}`
    : sanitizeFilename(downloaded.filename);
  const attachment = new AttachmentBuilder(downloaded.buffer, { name: attachmentName });

  await message.reply({
    content: spoiler ? 'NSFW 판정으로 이미지를 스포일러 처리했어요.' : undefined,
    files: [attachment],
    allowedMentions: { repliedUser: false },
  });
}

async function handleImageCommand(message) {
  if (!config.enableImageGeneration) {
    await sendTextReply(message, '현재 이미지 생성 기능이 비활성화되어 있어요.');
    return;
  }

  const parsed = parseImageRequest(message.content);
  if (!parsed?.prompt) {
    await sendTextReply(
      message,
      `사용법: ${config.imageCommandPrefixes[0] || '/img'} [정사각형|세로|가로|832x1216] 프롬프트`,
    );
    return;
  }

  const userId = message.author.id;
  const currentPending = pendingImagesByUser.get(userId) || 0;
  if (currentPending >= config.maxPendingImagesPerUser) {
    await sendTextReply(
      message,
      `이미지 요청은 한 사람당 최대 ${config.maxPendingImagesPerUser}개까지 대기할 수 있어요.`,
    );
    return;
  }

  pendingImagesByUser.set(userId, currentPending + 1);
  let progressMessage = null;

  try {
    const queueBefore = await getComfyQueueCounts().catch(() => ({ running: 0, pending: 0 }));
    progressMessage = await message.reply({
      content: `🎨 ComfyUI 대기열에 요청을 추가하고 있어요. 현재 실행 ${queueBefore.running}개, 대기 ${queueBefore.pending}개`,
      allowedMentions: { repliedUser: false },
    });

    if (config.reactionEmojiOnImageQueue) {
      await message.react(config.reactionEmojiOnImageQueue).catch(() => {});
    }

    const payload = buildComfyPromptPayload({
      prompt: parsed.prompt,
      messageId: message.id,
      width: parsed.width,
      height: parsed.height,
    });
    const queued = await queueComfyPrompt(payload);
    log('info', 'Queued Discord image generation.', {
      userId,
      messageId: message.id,
      promptId: queued.promptId,
      queueNumber: queued.queueNumber ?? null,
    });

    await progressMessage.edit('🎨 그림을 생성하고 있어요. 앞선 작업이 있으면 순서대로 처리됩니다.');
    const imageMeta = await waitForComfyImage(queued.promptId);
    const downloaded = await downloadComfyImage(imageMeta);
    const review = await reviewImageForNsfw({
      buffer: downloaded.buffer,
      filename: downloaded.filename,
      mimeType: downloaded.mimeType,
      messageId: message.id,
    });

    await sendGeneratedImage(message, downloaded, review);
    await progressMessage.edit('✅ 이미지 생성이 완료되었어요.');
  } catch (error) {
    log('error', 'Discord image generation failed.', {
      userId,
      messageId: message.id,
      details: safeErrorDetails(error),
    });
    const errorText =
      '이미지 생성 중 오류가 발생했어요. ComfyUI, 워크플로, 모델 파일과 NSFW API 상태를 확인해 주세요.';
    if (progressMessage) {
      await progressMessage.edit(`❌ ${errorText}`).catch(() => {});
    } else {
      await sendTextReply(message, errorText).catch(() => {});
    }
  } finally {
    const remaining = Math.max(0, (pendingImagesByUser.get(userId) || 1) - 1);
    if (remaining === 0) pendingImagesByUser.delete(userId);
    else pendingImagesByUser.set(userId, remaining);
  }
}

function commandName(text) {
  return String(text || '').trim().split(/\s+/)[0].toLowerCase();
}

async function handleHelp(message) {
  const prefixes = config.imageCommandPrefixes.slice(0, 3).join(', ');
  await sendTextReply(
    message,
    [
      '**사용 방법**',
      '- 일반 메시지: Ollama 로컬 LLM과 대화',
      `- ${prefixes} 프롬프트: ComfyUI 이미지 생성`,
      '- 이미지 첨부 + 질문: 이미지 이해 요청',
      '- `/reset`: 내 대화 기억 초기화',
      '- `/status`: Ollama와 ComfyUI 상태 확인',
      '- `/queue`: 공용 ComfyUI 대기열 확인',
      '- `/help`: 도움말 표시',
      '',
      '이미지 크기 예: `정사각형`, `세로`, `가로`, `832x1216`',
    ].join('\n'),
  );
}

async function checkLlmStatus() {
  try {
    const url = new URL(config.llmApiUrl);
    const modelsUrl = `${url.origin}/v1/models`;
    const headers = config.llmApiKey
      ? { Authorization: `Bearer ${config.llmApiKey}` }
      : {};
    await axios.get(modelsUrl, { headers, timeout: 5000 });
    return { ok: true, detail: config.llmModel };
  } catch (error) {
    return { ok: false, detail: safeErrorDetails(error) };
  }
}

async function checkComfyStatus() {
  if (!config.enableImageGeneration) return { ok: false, detail: '비활성화됨' };
  try {
    await comfyHttp.get('/system_stats', { timeout: 5000 });
    return { ok: true, detail: config.comfyDiffusionModel };
  } catch (error) {
    return { ok: false, detail: safeErrorDetails(error) };
  }
}

async function handleStatus(message) {
  const [llm, comfy] = await Promise.all([checkLlmStatus(), checkComfyStatus()]);
  await sendTextReply(
    message,
    [
      `Ollama: ${llm.ok ? '✅ 정상' : '❌ 연결 실패'} (${llm.detail})`,
      `ComfyUI: ${comfy.ok ? '✅ 정상' : '❌ 확인 실패'} (${comfy.detail})`,
      `대화 기억: ${config.persistMemory ? '영구 저장' : '재시작 시 초기화'} / ${getHistory(message.author.id).length}개 메시지`,
    ].join('\n'),
  );
}

async function handleQueue(message) {
  if (!config.enableImageGeneration) {
    await sendTextReply(message, '현재 이미지 생성 기능이 비활성화되어 있어요.');
    return;
  }
  try {
    const queue = await getComfyQueueCounts();
    await sendTextReply(
      message,
      `ComfyUI 공용 대기열: 실행 중 ${queue.running}개, 대기 중 ${queue.pending}개`,
    );
  } catch (error) {
    log('warn', 'Could not read ComfyUI queue.', safeErrorDetails(error));
    await sendTextReply(message, 'ComfyUI 대기열을 확인하지 못했어요.');
  }
}

async function handleLlmMessage(message) {
  const userId = message.author.id;
  if (activeTextUsers.has(userId)) {
    await sendTextReply(message, '현재 이전 대화 요청을 처리하고 있어요. 잠시 기다려 주세요.');
    return;
  }

  activeTextUsers.add(userId);
  try {
    const images = await downloadVisionAttachments(message);
    const text = String(message.content || '').trim();
    if (!text && images.length === 0) return;

    const memoryText = memoryTextForUserMessage(text, images);
    const messages = buildLlmMessages(message, text, images);

    const responseText = await withTyping(message.channel, () => generateWithLlm(messages));
    await sendTextReply(message, responseText);
    addMemory(userId, 'user', memoryText);
    addMemory(userId, 'assistant', responseText);
  } catch (error) {
    log('error', 'Discord LLM request failed.', {
      userId,
      messageId: message.id,
      details: safeErrorDetails(error),
    });
    await sendTextReply(
      message,
      `응답 생성 중 오류가 발생했어요. ${safeErrorDetails(error).slice(0, 300)}`,
    ).catch(() => {});
  } finally {
    activeTextUsers.delete(userId);
  }
}

async function handleAllowedMessage(message) {
  const cmd = commandName(message.content);

  if (['/help', '!help', '/도움말', '!도움말'].includes(cmd)) {
    await handleHelp(message);
    return;
  }

  if (['/reset', '!reset', '/초기화', '!초기화'].includes(cmd)) {
    clearMemory(message.author.id);
    await sendTextReply(message, '이 Discord 사용자에게 저장된 대화 기억을 초기화했어요.');
    return;
  }

  if (['/status', '!status', '/상태', '!상태'].includes(cmd)) {
    await handleStatus(message);
    return;
  }

  if (['/queue', '!queue', '/대기열', '!대기열'].includes(cmd)) {
    await handleQueue(message);
    return;
  }

  if (isImageCommand(message.content)) {
    await handleImageCommand(message);
    return;
  }

  await handleLlmMessage(message);
}

client.once(Events.ClientReady, (readyClient) => {
  log('info', `Discord bot logged in as ${readyClient.user.tag}.`, {
    allowedUsers: config.allowedUserIds.size,
    model: config.llmModel,
    imageGeneration: config.enableImageGeneration,
    workflow: config.enableImageGeneration ? config.comfyWorkflowFile : null,
  });
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot) return;

  // Strictly accept one-to-one Discord DMs. Guild channels and group DMs are ignored.
  if (message.guildId !== null || message.channel.type !== ChannelType.DM) return;

  if (!config.allowedUserIds.has(message.author.id)) {
    log('info', 'Ignored DM from unauthorized Discord user.', {
      userId: message.author.id,
      username: message.author.username,
    });
    if (config.unauthorizedReply) {
      await message.reply({
        content: config.unauthorizedReplyText,
        allowedMentions: { repliedUser: false },
      }).catch(() => {});
    }
    return;
  }

  try {
    await handleAllowedMessage(message);
  } catch (error) {
    log('error', 'Unhandled Discord message error.', safeErrorDetails(error));
  }
});

client.on(Events.Error, (error) => {
  log('error', 'Discord client error.', safeErrorDetails(error));
});

async function main() {
  await loadMemory();
  await loadComfyWorkflow();
  await client.login(config.discordToken);
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log('info', `Received ${signal}; shutting down.`);

  if (memorySaveTimer) {
    clearTimeout(memorySaveTimer);
    memorySaveTimer = null;
  }
  await saveMemory().catch((error) => {
    log('warn', 'Could not save memory during shutdown.', safeErrorDetails(error));
  });
  client.destroy();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (error) => {
  log('error', 'Unhandled promise rejection.', safeErrorDetails(error));
});
process.on('uncaughtException', (error) => {
  log('error', 'Uncaught exception.', safeErrorDetails(error));
});

main().catch((error) => {
  console.error('[fatal] Failed to start Discord LLM bot.', safeErrorDetails(error));
  process.exit(1);
});
