import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Shared Gemini client for structured editing commands and YouTube packaging
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Dedicated v1beta client for gemini-3.5-transcribe audio transcription
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const app = express();
app.use(express.json({ limit: '25mb' }));

function formatApiError(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; statusCode?: number; message?: string };
  const status = e?.status || e?.statusCode || 500;
  const raw = e?.message || 'Unexpected AI service error.';
  if (raw.includes('API_KEY_INVALID') || status === 401 || status === 403) {
    return {
      status: 403,
      message: 'Please check your API key in Settings > Secrets and try again.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return {
      status: 429,
      message: 'API quota limit reached. Please wait a moment or check your billing tier in Settings > Secrets.',
    };
  }
  return { status: status >= 400 && status < 600 ? status : 500, message: raw };
}

function safeParseJson<T>(text: string | undefined, fallback: T): T {
  if (!text) return fallback;
  const trimmed = text.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    return fallback;
  }
}

function getFreeAiConfig(): { baseUrl: string; apiKey: string; model: string } | null {
  const apiKey = process.env.FREEAI_API_KEY?.trim();
  if (!apiKey) return null;
  const rawBase = (process.env.FREEAI_BASE_URL || 'https://www.freeai.com/api/v1').trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(rawBase);
    if (parsed.protocol !== 'https:') return null;
    return {
      baseUrl: parsed.toString().replace(/\/+$/, ''),
      apiKey,
      model: (process.env.FREEAI_MODEL || 'auto/chat:free').trim(),
    };
  } catch {
    return null;
  }
}

async function callFreeAiJson<T>(
  systemInstruction: string,
  userPrompt: string,
  schema: Record<string, unknown>
): Promise<T | null> {
  const cfg = getFreeAiConfig();
  if (!cfg) return null;
  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0.35,
      messages: [
        {
          role: 'system',
          content: `${systemInstruction}\nReturn ONLY valid JSON matching this JSON Schema (no markdown fences, no commentary):\n${JSON.stringify(schema)}`,
        },
        { role: 'user', content: userPrompt },
      ],
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`FreeAI error (${res.status}): ${text.slice(0, 200) || res.statusText}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data?.choices?.[0]?.message?.content;
  return safeParseJson<T | null>(content, null);
}

async function generateStructuredJson<T>(
  systemInstruction: string,
  userPrompt: string,
  schema: Record<string, unknown>
): Promise<{ data: T | null; provider: 'freeai' | 'gemini' }> {
  const freeCfg = getFreeAiConfig();
  if (freeCfg) {
    try {
      const freeParsed = await callFreeAiJson<T>(systemInstruction, userPrompt, schema);
      if (freeParsed) {
        return { data: freeParsed, provider: 'freeai' };
      }
    } catch (err) {
      if (!process.env.GEMINI_API_KEY) throw err;
    }
  }
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: userPrompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
  });
  return {
    data: safeParseJson<T | null>(interaction.output_text, null),
    provider: 'gemini',
  };
}

function ensureTextAiKey(res: Response): boolean {
  if (!getFreeAiConfig() && !process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'No AI API key configured. Add FREEAI_API_KEY or GEMINI_API_KEY in Settings > Secrets.',
    });
    return false;
  }
  return true;
}

function ensureApiKey(res: Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    });
    return false;
  }
  return true;
}

app.get('/api/health', (_req: Request, res: Response) => {
  const freeCfg = getFreeAiConfig();
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  res.json({
    ok: true,
    hasKey: Boolean(freeCfg || hasGemini),
    provider: freeCfg ? 'freeai' : hasGemini ? 'gemini' : 'none',
    hasFreeAI: Boolean(freeCfg),
    freeAiBaseUrl: freeCfg?.baseUrl || process.env.FREEAI_BASE_URL || 'https://www.freeai.com/api/v1',
    hasGemini,
  });
});

app.get('/api/ai-verify', async (_req: Request, res: Response) => {
  const freeCfg = getFreeAiConfig();
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  if (freeCfg) {
    try {
      const checkRes = await fetch(`${freeCfg.baseUrl}/models`, {
        headers: { Authorization: `Bearer ${freeCfg.apiKey}` },
      });
      if (!checkRes.ok) {
        const errText = await checkRes.text().catch(() => '');
        res.status(checkRes.status).json({
          ok: false,
          provider: 'freeai',
          baseUrl: freeCfg.baseUrl,
          model: freeCfg.model,
          error: `FreeAI rejected request (${checkRes.status}): ${errText.slice(0, 180) || checkRes.statusText}`,
        });
        return;
      }
      const payload = (await checkRes.json()) as { data?: Array<{ id?: string }> };
      const models = (payload.data || []).map((m) => m.id).filter(Boolean).slice(0, 8);
      res.json({
        ok: true,
        provider: 'freeai',
        baseUrl: freeCfg.baseUrl,
        model: freeCfg.model,
        modelCount: payload.data?.length || 0,
        sampleModels: models,
      });
      return;
    } catch (err) {
      res.status(502).json({
        ok: false,
        provider: 'freeai',
        baseUrl: freeCfg.baseUrl,
        error: err instanceof Error ? err.message : 'Network error verifying FreeAI endpoint.',
      });
      return;
    }
  }
  res.json({
    ok: hasGemini,
    provider: hasGemini ? 'gemini' : 'none',
    message: hasGemini
      ? 'GEMINI_API_KEY is active. Add FREEAI_API_KEY in Settings > Secrets to verify FreeAI.'
      : 'No API key found. Add FREEAI_API_KEY in Settings > Secrets.',
  });
});

app.post('/api/ai-edit', async (req: Request, res: Response) => {
  if (!ensureTextAiKey(res)) return;
  try {
    const {
      instruction,
      duration = 0,
      aspectRatio = '16:9',
      clips = [],
      subtitles = [],
      silenceRanges = [],
      projectName = 'Untitled Video',
    } = req.body ?? {};

    if (!instruction || typeof instruction !== 'string' || !instruction.trim()) {
      res.status(400).json({ error: 'Please enter editing instructions for the AI agent.' });
      return;
    }

    const compactClips = Array.isArray(clips)
      ? clips.slice(0, 60).map((c) => ({
          id: c.id,
          name: c.name,
          start: c.start,
          inPoint: c.inPoint,
          outPoint: c.outPoint,
          duration: Number(((c.outPoint - c.inPoint) / Math.max(0.25, c.speed || 1)).toFixed(2)),
          speed: c.speed,
        }))
      : [];

    const compactSubs = Array.isArray(subtitles)
      ? subtitles.slice(0, 80).map((s) => ({ start: s.start, end: s.end, text: s.text }))
      : [];

    const compactSilences = Array.isArray(silenceRanges)
      ? silenceRanges
          .slice(0, 80)
          .filter((r) => r && Number.isFinite(Number(r.start)) && Number.isFinite(Number(r.end)) && Number(r.end) > Number(r.start))
          .map((r) => ({ start: Number(Number(r.start).toFixed(2)), end: Number(Number(r.end).toFixed(2)) }))
      : [];

    const systemInstruction = `You are FrameCut AI, a senior YouTube video editing director.
The user will describe edits in Hindi, Hinglish, or English. Translate their intent into a precise, executable JSON edit plan for their timeline.
Always reply in a friendly, crisp tone matching the user's language (Hinglish if they write Hinglish, English if English).
Only reference timestamps strictly inside [0, ${Math.max(1, Number(duration) || 60).toFixed(2)}].
Valid musicPreset values: "none" | "lofi-chill" | "upbeat-vlog" | "cinematic-ambient" | "tech-pulse" | "dramatic-tension".
Valid colorFilter values: "none" | "cinematic" | "warm-vlog" | "cool-tech" | "crisp-pop" | "moody-dark" | "vintage".
Valid subtitleStyle values: "creator-pop" | "hormozi" | "clean-doc" | "minimal-bottom".
Valid aspectRatio values: "16:9" | "9:16" | "1:1".
Valid transition values: "none" | "crossfade" | "zoom-punch" | "whip-slide".
Valid sfx type values: "whoosh" | "pop" | "ding" | "chime" | "riser" | "bass-drop".
Valid overlay type values: "text" | "lower-third" | "cta" | "badge".
If the user asks to remove silences/pauses, set removeSilences: true.
If the user asks for subtitles/captions and existing subtitles are sparse, include suggestedSubtitles inside the video duration matching the language requested (Hinglish/English).
If the user doesn't request changing a field, omit or keep it conservative.`;

    const prompt = JSON.stringify({
      projectName,
      durationSeconds: Number(duration) || 0,
      currentAspectRatio: aspectRatio,
      userInstruction: instruction.trim(),
      timelineClips: compactClips,
      detectedSilenceRanges: compactSilences,
      existingSubtitles: compactSubs,
    });

    const editSchema: Record<string, unknown> = {
      type: 'object',
      properties: {
        summary: { type: 'string', description: 'Short friendly summary of all planned edits in the user language.' },
        actions: {
          type: 'array',
          items: { type: 'string' },
          description: 'Concise bullet descriptions of each edit step to preview before applying.',
        },
        removeSilences: { type: 'boolean' },
        trimStart: { type: 'number', description: 'Seconds to trim from start of video, or 0.' },
        trimEnd: { type: 'number', description: 'Seconds to cut from end of video, or 0.' },
        cutRanges: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              start: { type: 'number' },
              end: { type: 'number' },
              reason: { type: 'string' },
            },
            required: ['start', 'end'],
          },
        },
        aspectRatio: { type: 'string', enum: ['16:9', '9:16', '1:1'] },
        musicPreset: {
          type: 'string',
          enum: ['none', 'lofi-chill', 'upbeat-vlog', 'cinematic-ambient', 'tech-pulse', 'dramatic-tension'],
        },
        musicVolume: { type: 'number', description: '0.05 to 0.6' },
        duckOnSpeech: { type: 'boolean' },
        colorFilter: {
          type: 'string',
          enum: ['none', 'cinematic', 'warm-vlog', 'cool-tech', 'crisp-pop', 'moody-dark', 'vintage'],
        },
        transition: {
          type: 'string',
          enum: ['none', 'crossfade', 'zoom-punch', 'whip-slide'],
        },
        speedMultiplier: { type: 'number', description: 'Optional clip speed 0.5 to 2.0' },
        enableSubtitles: { type: 'boolean' },
        subtitleStyle: {
          type: 'string',
          enum: ['creator-pop', 'hormozi', 'clean-doc', 'minimal-bottom'],
        },
        sfxCues: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              time: { type: 'number' },
              type: { type: 'string', enum: ['whoosh', 'pop', 'ding', 'chime', 'riser', 'bass-drop'] },
              label: { type: 'string' },
            },
            required: ['time', 'type'],
          },
        },
        overlays: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['text', 'lower-third', 'cta', 'badge'] },
              text: { type: 'string' },
              subtext: { type: 'string' },
              start: { type: 'number' },
              end: { type: 'number' },
              x: { type: 'number', description: '0 to 100 percentage' },
              y: { type: 'number', description: '0 to 100 percentage' },
            },
            required: ['type', 'text', 'start', 'end'],
          },
        },
        suggestedSubtitles: {
          type: 'array',
          description: 'Optional subtitle cues to add if the user asks for captions and existing captions are empty/sparse.',
          items: {
            type: 'object',
            properties: {
              start: { type: 'number' },
              end: { type: 'number' },
              text: { type: 'string' },
            },
            required: ['start', 'end', 'text'],
          },
        },
      },
      required: ['summary', 'actions'],
    };

    const { data: parsed, provider } = await generateStructuredJson<Record<string, unknown>>(
      systemInstruction,
      prompt,
      editSchema
    );
    if (!parsed) {
      res.status(502).json({ error: 'The AI agent returned an unexpected response. Please try again.' });
      return;
    }

    res.json({ plan: parsed, provider });
  } catch (err) {
    const info = formatApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

app.post('/api/transcribe', async (req: Request, res: Response) => {
  if (!ensureApiKey(res)) return;
  try {
    const {
      audioBase64,
      mimeType = 'audio/wav',
      duration = 30,
      language = 'Hinglish',
    } = req.body ?? {};

    if (!audioBase64 || typeof audioBase64 !== 'string') {
      res.status(400).json({ error: 'Missing extracted audio data for transcription.' });
      return;
    }

    const transcribeInteraction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: `Transcribe this video audio accurately in ${language} (if spoken in Hindi/English mix, use clean Roman Hinglish script for readability).`,
        },
      ],
      store: false,
    });

    const transcriptText = transcribeInteraction.output_text?.trim() || '';
    if (!transcriptText) {
      res.status(200).json({ transcript: '', subtitles: [] });
      return;
    }

    const segmentInteraction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `Convert the transcript into crisp YouTube subtitle cues evenly distributed across [0, ${Math.max(2, Number(duration)).toFixed(2)}] seconds. Keep each cue 3 to 7 words long so it reads cleanly in creator pop captions.`,
      input: `Language: ${language}\nDuration: ${Number(duration).toFixed(2)}s\nTranscript:\n${transcriptText}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              start: { type: 'number' },
              end: { type: 'number' },
              text: { type: 'string' },
            },
            required: ['start', 'end', 'text'],
          },
        },
      },
    });

    const subtitles = safeParseJson<Array<{ start: number; end: number; text: string }>>(
      segmentInteraction.output_text,
      []
    );

    res.json({ transcript: transcriptText, subtitles });
  } catch (err) {
    const info = formatApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

app.post('/api/youtube-kit', async (req: Request, res: Response) => {
  if (!ensureTextAiKey(res)) return;
  try {
    const {
      projectName = 'My YouTube Video',
      duration = 120,
      transcript = '',
      topic = '',
      style = 'High-energy creator',
    } = req.body ?? {};

    const kitSchema: Record<string, unknown> = {
      type: 'object',
      properties: {
        titles: { type: 'array', items: { type: 'string' } },
        hookIdea: { type: 'string' },
        description: { type: 'string' },
        chapters: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              seconds: { type: 'number' },
              time: { type: 'string' },
              title: { type: 'string' },
            },
            required: ['seconds', 'time', 'title'],
          },
        },
        tags: { type: 'array', items: { type: 'string' } },
      },
      required: ['titles', 'hookIdea', 'description', 'chapters', 'tags'],
    };

    const { data: kit, provider } = await generateStructuredJson<Record<string, unknown>>(
      'You are a YouTube growth strategist. Generate high-CTR titles, a clean SEO description, timestamped chapters within the video duration, searchable tags, and a punchy opening hook suggestion. Match Hinglish/English naturally based on input.',
      JSON.stringify({
        projectName,
        durationSeconds: Number(duration) || 120,
        topic,
        style,
        transcript: typeof transcript === 'string' ? transcript.slice(0, 6000) : '',
      }),
      kitSchema
    );
    if (!kit) {
      res.status(502).json({ error: 'Could not generate YouTube Kit. Please try again.' });
      return;
    }

    res.json({ kit, provider });
  } catch (err) {
    const info = formatApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

app.post('/api/flow-prompts', async (req: Request, res: Response) => {
  if (!ensureTextAiKey(res)) return;
  try {
    const {
      idea = '',
      aspectRatio = '16:9',
      style = 'Cinematic 4K',
      count = 4,
      transcript = '',
    } = req.body ?? {};

    if (!idea && !transcript) {
      res.status(400).json({ error: 'Please describe your video scene or topic first.' });
      return;
    }

    const safeCount = Math.min(6, Math.max(2, Number(count) || 4));
    const shotsSchema: Record<string, unknown> = {
      type: 'object',
      properties: {
        shots: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              suggestedTime: { type: 'string', description: 'e.g. 00:05 - 00:11' },
              duration: { type: 'string', description: 'e.g. 6s' },
              camera: { type: 'string' },
              prompt: { type: 'string', description: 'Detailed prompt ready to paste into Google Flow.' },
            },
            required: ['title', 'suggestedTime', 'duration', 'camera', 'prompt'],
          },
        },
      },
      required: ['shots'],
    };

    const { data, provider } = await generateStructuredJson<{
      shots: Array<{ title: string; suggestedTime: string; duration: string; camera: string; prompt: string }>;
    }>(
      'You are a Google Flow & Veo cinematographer. Generate copy-ready, highly detailed B-roll video shot prompts optimized for Google Flow (camera movement, lens, lighting, subject action, mood, ambient sound). Keep each prompt vivid and self-contained.',
      JSON.stringify({
        videoIdea: String(idea).slice(0, 1200),
        aspectRatio,
        visualStyle: style,
        shotCount: safeCount,
        timelineContext: String(transcript).slice(0, 2000),
      }),
      shotsSchema
    );
    res.json({ shots: data?.shots || [], provider });
  } catch (err) {
    const info = formatApiError(err);
    res.status(info.status).json({ error: info.message });
  }
});

async function start() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Vite 8 still calls transport.connect() in /@vite/client even with ws: false
    // in middleware mode, causing "WebSocket closed without opened." behind the proxy.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) return next();
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* WebSocket disabled (ws: false) */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          );
        res.setHeader('Cache-Control', 'no-cache');
        res.type('application/javascript').send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, '../dist');
    const altDist = path.resolve(__dirname, '.');
    const staticRoot = path.basename(__dirname) === 'dist' ? altDist : distPath;
    app.use(express.static(staticRoot));
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'API route not found.' });
    });
    app.get('*', (_req, res) => {
      res.sendFile(path.join(staticRoot, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FrameCut server running on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
