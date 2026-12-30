import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface ResearchSource {
  title: string;
  url: string;
  snippet?: string;
}

interface ResearchRequestBody {
  query?: string;
  focus?: 'brief' | 'case-study' | 'standards' | 'checklist';
}

const FOCUS_PROMPTS: Record<NonNullable<ResearchRequestBody['focus']>, string> = {
  brief:
    'Structure the answer as a crisp executive technical brief with: 1. Key Findings, 2. Evidence & Data Points, 3. Practical Implications for Urban Disaster Response, and 4. Recommended Next Actions.',
  'case-study':
    'Focus on real-world documented disaster response case studies and deployments, highlighting measurable outcomes, challenges, and lessons learned.',
  standards:
    'Focus on internationally recognized standards, frameworks, engineering codes, and operational guidelines (e.g., FEMA, UNDRR, ISO, NFPA where relevant).',
  checklist:
    'Structure the output as an actionable emergency operations checklist grouped by preparedness, active response, and recovery phases.',
};

function extractSourcesFromSteps(steps: unknown[], reportText: string): ResearchSource[] {
  const seen = new Set<string>();
  const sources: ResearchSource[] = [];

  const pushSource = (url: string, title?: string, snippet?: string) => {
    const cleanUrl = url.trim().replace(/[),.;]+$/, '');
    if (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')) return;
    if (seen.has(cleanUrl)) return;
    seen.add(cleanUrl);
    let hostLabel = cleanUrl;
    try {
      hostLabel = new URL(cleanUrl).hostname.replace(/^www\./, '');
    } catch {
      // keep raw url
    }
    sources.push({
      url: cleanUrl,
      title: (title && title.trim()) || hostLabel,
      snippet: snippet?.trim(),
    });
  };

  for (const rawStep of steps) {
    if (!rawStep || typeof rawStep !== 'object') continue;
    const step = rawStep as Record<string, unknown>;
    if (step.type === 'url_context_result' && Array.isArray(step.result)) {
      for (const item of step.result) {
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          if (rec.status === 'success' && typeof rec.url === 'string' && rec.url) {
            pushSource(rec.url, undefined, 'Fetched live via URL Context');
          }
        }
      }
    }
    if (step.type === 'google_search_result' && step.result) {
      const results = Array.isArray(step.result) ? step.result : [step.result];
      for (const item of results) {
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          const url =
            (typeof rec.url === 'string' && rec.url) ||
            (typeof rec.uri === 'string' && rec.uri) ||
            (typeof rec.link === 'string' && rec.link) ||
            '';
          const title =
            (typeof rec.title === 'string' && rec.title) ||
            (typeof rec.name === 'string' && rec.name) ||
            undefined;
          const snippet =
            (typeof rec.snippet === 'string' && rec.snippet) ||
            (typeof rec.rendered_content === 'string' && rec.rendered_content.slice(0, 180)) ||
            undefined;
          if (url) pushSource(url, title, snippet);
        }
      }
    }
    // Also inspect grounding citations embedded inside model_output content parts
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const part of step.content) {
        if (part && typeof part === 'object') {
          const annotations = (part as Record<string, unknown>).annotations;
          if (Array.isArray(annotations)) {
            for (const ann of annotations) {
              if (ann && typeof ann === 'object') {
                const a = ann as Record<string, unknown>;
                const url =
                  (typeof a.source === 'string' && a.source) ||
                  (typeof a.url === 'string' && a.url) ||
                  (typeof a.uri === 'string' && a.uri) ||
                  '';
                const title = typeof a.title === 'string' ? a.title : undefined;
                if (url) pushSource(url, title);
              }
            }
          }
        }
      }
    }
  }

  // Fallback: extract markdown links from synthesized report
  const mdLinkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let match: RegExpExecArray | null;
  while ((match = mdLinkRegex.exec(reportText)) !== null) {
    pushSource(match[2], match[1]);
  }

  return sources.slice(0, 16);
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/research', async (req, res) => {
    const body = (req.body ?? {}) as ResearchRequestBody;
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    const focus = body.focus && body.focus in FOCUS_PROMPTS ? body.focus : 'brief';

    if (!query || query.length < 3) {
      res.status(400).json({ error: 'Please enter a research question (at least 3 characters).' });
      return;
    }

    if (query.length > 1000) {
      res.status(400).json({ error: 'Research query must be under 1,000 characters.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable grounded research.',
      });
      return;
    }

    const startedAt = Date.now();
    const hasUrls = /https?:\/\/[^\s)]+/i.test(query);
    try {
      const ai = new GoogleGenAI({ apiKey });
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Research topic: ${query}\n\n${FOCUS_PROMPTS[focus]}`,
        system_instruction: hasUrls
          ? 'You are an emergency management and disaster-response research analyst supporting a smart-city command center simulation (AEGIS). Use the URL Context tool to read the provided public URLs and cite them accurately with markdown links. Do not invent URLs or statistics. Be concise and operationally practical.'
          : 'You are an emergency management and disaster-response research analyst supporting a smart-city command center simulation (AEGIS). Provide a well-structured, accurate brief grounded in established emergency-management principles and widely recognized standards (such as FEMA, UNDRR, NFPA, and ISO). Do not invent specific web URLs or fake citations when no live search results or URLs are supplied.',
        ...(hasUrls ? { tools: [{ type: 'url_context' }] } : {}),
        generation_config: {
          thinking_level: 'medium',
        },
        store: false,
      });

      const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
      let reportText = '';
      const thoughts: string[] = [];
      const searchQueries: string[] = [];
      const urlsReviewed: string[] = [];

      for (const rawStep of steps) {
        if (!rawStep || typeof rawStep !== 'object') continue;
        const step = rawStep as Record<string, unknown>;

        if (step.type === 'model_output' && Array.isArray(step.content)) {
          for (const part of step.content) {
            if (part && typeof part === 'object') {
              const p = part as Record<string, unknown>;
              if (p.type === 'text' && typeof p.text === 'string') {
                reportText += p.text;
              }
            }
          }
        } else if (step.type === 'thought' && Array.isArray(step.summary)) {
          const text = step.summary
            .filter(
              (c): c is { type: string; text: string } =>
                Boolean(c) &&
                typeof c === 'object' &&
                (c as Record<string, unknown>).type === 'text' &&
                typeof (c as Record<string, unknown>).text === 'string',
            )
            .map((c) => c.text.trim())
            .join(' ');
          if (text) thoughts.push(text);
        } else if (step.type === 'google_search_call') {
          const args = step.arguments as Record<string, unknown> | undefined;
          const qList = args?.queries;
          if (Array.isArray(qList)) {
            for (const q of qList) {
              if (typeof q === 'string' && q.trim() && !searchQueries.includes(q.trim())) {
                searchQueries.push(q.trim());
              }
            }
          } else if (typeof args?.query === 'string' && args.query.trim()) {
            const q = args.query.trim();
            if (!searchQueries.includes(q)) searchQueries.push(q);
          }
        } else if (step.type === 'url_context_call') {
          const args = step.arguments as Record<string, unknown> | undefined;
          const urls = args?.urls;
          if (Array.isArray(urls)) {
            for (const u of urls) {
              if (typeof u === 'string' && !urlsReviewed.includes(u)) urlsReviewed.push(u);
            }
          }
        }
      }

      if (!reportText && typeof interaction.output_text === 'string') {
        reportText = interaction.output_text;
      }

      const sources = extractSourcesFromSteps(steps, reportText);

      res.json({
        model: 'gemini-helium',
        groundedMode: hasUrls ? 'url_context' : 'model_brief',
        query,
        focus,
        reportText,
        thoughts,
        searchQueries,
        urlsReviewed,
        sources,
        elapsedMs: Date.now() - startedAt,
        usage: interaction.usage ?? null,
      });
    } catch (err: unknown) {
      const errObj = err && typeof err === 'object' ? (err as Record<string, unknown>) : {};
      const statusCode =
        typeof errObj.status === 'number'
          ? errObj.status
          : typeof errObj.statusCode === 'number'
            ? errObj.statusCode
            : 502;
      const msg = err instanceof Error ? err.message : 'Research request failed.';
      console.error(`[/api/research] HTTP ${statusCode}: ${msg.slice(0, 220)}`);
      const isAuth = statusCode === 401 || statusCode === 403 || /PERMISSION_DENIED|API_KEY_INVALID/i.test(msg);
      const isQuota = statusCode === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg);
      const status = isAuth ? 403 : isQuota ? 429 : 502;
      const friendly = isAuth
        ? 'API key permission denied or invalid. Please check GEMINI_API_KEY in Settings > Secrets.'
        : isQuota
          ? 'API rate limit or quota reached. Please wait a moment and try again.'
          : 'Unable to complete research request right now. Please try again.';
      res.status(status).json({ error: friendly });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AEGIS server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start AEGIS server:', err);
  process.exit(1);
});
