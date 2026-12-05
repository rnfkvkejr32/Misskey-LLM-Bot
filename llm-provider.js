// Transport adapter shared verbatim by both independently built Docker services.
export function readLlmProvider(env, defaultUrl) {
  const provider = (env.LLM_PROVIDER || 'auto').trim().toLowerCase();
  if (!['auto', 'ollama', 'omlx', 'openai'].includes(provider)) {
    throw new Error('LLM_PROVIDER must be auto, ollama, omlx or openai.');
  }
  const raw = (env.LLM_API_URL || (provider === 'omlx' ? 'http://host.docker.internal:8000/v1/chat/completions' : defaultUrl)).trim();
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('LLM_API_URL must be an HTTP(S) endpoint without embedded credentials, query or fragment.');
  }
  url.pathname = url.pathname.replace(/\/+$/, '');
  if (url.pathname.endsWith('/v1')) url.pathname += '/chat/completions';
  const native = /\/api\/chat$/i.test(url.pathname);
  if ((provider === 'omlx' || provider === 'openai') && native) throw new Error('Use /v1/chat/completions for the selected LLM_PROVIDER.');
  if (provider !== 'auto' && !native && !/\/v1\/chat\/completions$/i.test(url.pathname)) throw new Error('LLM_API_URL must end in /v1 or /v1/chat/completions (or /api/chat for Ollama).');
  const key = (env.LLM_API_KEY || '').trim();
  if (provider === 'omlx' && (!key || key === 'ollama' || key.includes('XXX_FILLTERED_XXX'))) throw new Error('Set a valid LLM_API_KEY for oMLX.');
  const setting = (env.LLM_THINKING || 'auto').trim().toLowerCase();
  if (!['auto', 'true', 'false', 'on', 'off', '1', '0'].includes(setting)) throw new Error('LLM_THINKING must be auto, true or false.');
  return {llmProvider: provider, llmApiUrl: url.toString(), llmApiKey: key || (provider === 'auto' || provider === 'ollama' ? 'ollama' : ''),
    llmNative: native, llmThinking: setting === 'auto' ? undefined : ['true','on','1'].includes(setting)};
}

export function llmHeaders(config) {
  return {'Content-Type':'application/json', ...(config.llmApiKey ? {Authorization:`Bearer ${config.llmApiKey}`} : {})};
}

export function llmModelsUrl(config) {
  const url = new URL(config.llmApiUrl);
  url.pathname = config.llmNative ? url.pathname.replace(/\/api\/chat$/, '/api/tags') : url.pathname.replace(/\/chat\/completions$/, '/models');
  return url.toString();
}

export function convertNativeMessages(messages) {
  return messages.map(message => {
    if (!Array.isArray(message.content)) return message;
    const text = [], images = [];
    for (const part of message.content) {
      if (part?.type === 'text') text.push(part.text || '');
      else if (part?.type === 'image_url') {
        const match = String(part.image_url?.url || '').match(/^data:[^;]+;base64,(.+)$/s);
        if (match) images.push(match[1]);
      }
    }
    return {role:message.role, content:text.join('\n').trim(), ...(images.length ? {images} : {})};
  });
}

export function buildLlmPayload(config, messages, {temperature,maxTokens,auxiliary=false,thinking} = {}) {
  if (config.llmNative) return {model:config.llmModel,messages:convertNativeMessages(messages),stream:false,options:{temperature,num_predict:maxTokens}};
  const payload = {model:config.llmModel,messages,max_tokens:maxTokens,temperature,stream:false};
  if (config.llmProvider === 'omlx') {
    const enabled = auxiliary ? false : (thinking ?? config.llmThinking);
    if (enabled !== undefined) payload.chat_template_kwargs = {enable_thinking:enabled};
  }
  return payload;
}

function contentText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map(p => typeof p === 'string' ? p : p?.type === 'text' ? p.text || '' : '').join('');
  return '';
}

export function extractLlmText(data, config = {}) {
  if (!data || typeof data !== 'object') return '';
  const choice = data.choices?.[0];
  const message = choice?.message ?? data.message;
  const content = message?.content ?? choice?.text ?? data.response ?? data.output_text;
  let text = contentText(content).trim();
  if (config.llmProvider === 'omlx') {
    // Never use reasoning_content as a fallback. Also handle raw think tags defensively.
    if (/<think(?:\s[^>]*)?>/i.test(text)) {
      text = text.replace(/<think(?:\s[^>]*)?>[\s\S]*?<\/think>/gi, '').trim();
      if (/<think(?:\s[^>]*)?>/i.test(text)) return '';
    }
    if (/<\/think>/i.test(text)) text = text.split(/<\/think>/i).pop().trim();
  }
  return text;
}

export async function requestLlm(http, config, messages, options) {
  const payload = buildLlmPayload(config,messages,options);
  const send = async body => {
    try {
      return await http.post(config.llmApiUrl,body,{headers:llmHeaders(config),timeout:options.timeoutMs});
    } catch (error) {
      // Do not propagate Axios config, authorization, request content or raw upstream errors.
      const status = error?.response?.status;
      const code = String(error?.code || '').replace(/[^A-Z0-9_]/gi,'').slice(0,40);
      throw new Error(`LLM request failed${status ? ` (HTTP ${status})` : code ? ` (${code})` : ''}.`);
    }
  };
  const response = await send(payload);
  if (config.llmProvider !== 'omlx') return response;
  const choice = response.data?.choices?.[0];
  const thinkingPossible = payload.chat_template_kwargs?.enable_thinking !== false;
  // A length-limited reasoning response may not contain a final answer. Never publish it.
  // No automatic retry here: existing callers retain their bounded retry/fallback policies.
  if (thinkingPossible && choice?.finish_reason === 'length') {
    return {...response, data:{...response.data, choices:[{...choice,message:{...choice.message,content:''}}]}};
  }
  return response;
}
