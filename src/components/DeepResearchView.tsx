import { useState, type ReactNode } from 'react';
import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  Globe,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';

type ResearchFocus = 'brief' | 'case-study' | 'standards' | 'checklist';

interface ResearchSource {
  title: string;
  url: string;
  snippet?: string;
}

interface ResearchResponse {
  model: string;
  groundedMode?: 'url_context' | 'model_brief';
  query: string;
  focus: ResearchFocus;
  reportText: string;
  thoughts: string[];
  searchQueries: string[];
  urlsReviewed: string[];
  sources: ResearchSource[];
  elapsedMs: number;
  usage: { total_tokens?: number; input_tokens?: number; output_tokens?: number } | null;
}

const PRESET_TOPICS: Array<{ label: string; query: string; focus: ResearchFocus }> = [
  {
    label: 'Urban Flood Warning',
    query: 'Recent advances in real-time urban flash flood early warning systems and IoT water sensor networks',
    focus: 'brief',
  },
  {
    label: 'AI Evacuation Routing',
    query: 'Dynamic evacuation pathfinding algorithms (A*, Dijkstra, multi-agent routing) under road blockages in disasters',
    focus: 'case-study',
  },
  {
    label: 'Hospital Seismic Codes',
    query: 'International seismic resilience standards and backup power guidelines for emergency hospitals and bridges',
    focus: 'standards',
  },
  {
    label: 'EOC AI Checklist',
    query: 'Operational checklist for deploying explainable AI decision support safely inside emergency operations centers',
    focus: 'checklist',
  },
];

/** Safely renders simple markdown lines as React nodes (never uses dangerouslySetInnerHTML). */
function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const tokenRegex = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('[')) {
      const m = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (m) {
        parts.push(
          <a
            key={key++}
            href={m[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-700 underline hover:text-sky-900"
          >
            {m[1]}
          </a>,
        );
      } else {
        parts.push(token);
      }
    } else if (token.startsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`')) {
      parts.push(
        <code key={key++} className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px] text-slate-800">
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

function SafeMarkdownReport({ text }: { text: string }) {
  const lines = text.split('\n');
  const elements: ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (idx: number) => {
    if (listItems.length === 0) return;
    elements.push(
      <ul key={`ul-${idx}`} className="list-disc pl-5 space-y-1 text-xs leading-relaxed text-slate-700">
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item)}</li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line) {
      flushList(idx);
      return;
    }
    if (line.startsWith('### ')) {
      flushList(idx);
      elements.push(
        <h4 key={idx} className="pt-3 text-xs font-bold uppercase tracking-wide text-slate-800">
          {renderInline(line.slice(4))}
        </h4>,
      );
    } else if (line.startsWith('## ')) {
      flushList(idx);
      elements.push(
        <h3 key={idx} className="pt-4 font-display text-sm font-bold text-slate-900 border-b border-slate-100 pb-1">
          {renderInline(line.slice(3))}
        </h3>,
      );
    } else if (line.startsWith('# ')) {
      flushList(idx);
      elements.push(
        <h2 key={idx} className="pt-2 font-display text-base font-bold text-slate-900">
          {renderInline(line.slice(2))}
        </h2>,
      );
    } else if (/^[-*]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      listItems.push(line.replace(/^([-*]|\d+\.)\s+/, ''));
    } else {
      flushList(idx);
      elements.push(
        <p key={idx} className="text-xs leading-relaxed text-slate-700">
          {renderInline(line)}
        </p>,
      );
    }
  });
  flushList(lines.length);

  return <div className="space-y-2">{elements}</div>;
}

export default function DeepResearchView() {
  const [query, setQuery] = useState(PRESET_TOPICS[0].query);
  const [focus, setFocus] = useState<ResearchFocus>('brief');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResearchResponse | null>(null);
  const [history, setHistory] = useState<ResearchResponse[]>([]);

  const runResearch = async (targetQuery = query, targetFocus = focus) => {
    const trimmed = targetQuery.trim();
    if (trimmed.length < 3) {
      setError('Please enter at least 3 characters for your research query.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed, focus: targetFocus }),
      });
      const data = (await resp.json()) as ResearchResponse & { error?: string };
      if (!resp.ok) {
        setError(data.error || `Research request failed (${resp.status}).`);
        return;
      }
      setResult(data);
      setHistory((prev) => [data, ...prev.filter((h) => h.query !== data.query)].slice(0, 5));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error contacting research server.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">Disaster Intelligence Research</h1>
          <p className="text-xs text-slate-600">
            Generate structured emergency-management briefs on your standard-tier key. Paste any public https:// URL to read it live via URL Context.
          </p>
        </div>
        <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600">
          Model: gemini-helium · URL Context
        </span>
      </div>

      {/* Query Composer */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {PRESET_TOPICS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setQuery(preset.query);
                setFocus(preset.focus);
              }}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-sky-50 hover:border-sky-200 hover:text-sky-900 transition-colors"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runResearch();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask a disaster-response question or paste a public https:// URL to summarize..."
              className="w-full rounded-md border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
            />
          </div>
          <select
            aria-label="Report format"
            value={focus}
            onChange={(e) => setFocus(e.target.value as ResearchFocus)}
            className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-800"
          >
            <option value="brief">Technical Brief</option>
            <option value="case-study">Case Studies</option>
            <option value="standards">Standards & Codes</option>
            <option value="checklist">Ops Checklist</option>
          </select>
          <button
            type="submit"
            disabled={loading}
            className="flex items-center justify-center gap-1.5 rounded-md bg-sky-700 px-4 py-2 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-60 whitespace-nowrap"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
            {loading ? 'Researching...' : 'Run Research'}
          </button>
        </form>

        {error && (
          <div className="flex items-start gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-700" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Results Area */}
      {loading && (
        <div className="rounded-lg border border-slate-200 bg-white p-8 flex flex-col items-center justify-center gap-2 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-sky-700" />
          <p className="text-sm font-medium text-slate-800">Generating emergency-management research brief...</p>
          <p className="text-xs text-slate-500">Reading any referenced URLs and structuring actionable takeaways.</p>
        </div>
      )}

      {!loading && result && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Synthesized Report */}
          <article className="lg:col-span-8 rounded-lg border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-sky-700" />
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  {result.groundedMode === 'url_context' ? 'URL-Grounded Brief' : 'Research Brief'}
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                {(result.elapsedMs / 1000).toFixed(1)}s
                {result.usage?.total_tokens ? ` · ${result.usage.total_tokens.toLocaleString()} tokens` : ''}
              </span>
            </div>

            {result.reportText ? (
              <SafeMarkdownReport text={result.reportText} />
            ) : (
              <p className="text-xs text-slate-500">No report text returned by the model.</p>
            )}
          </article>

          {/* Proof-of-Work Rail (Search Queries, Thoughts, Citations) */}
          <aside className="lg:col-span-4 flex flex-col gap-3">
            {result.searchQueries.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Search className="h-3.5 w-3.5 text-sky-700" /> Queries Executed ({result.searchQueries.length})
                </div>
                <ul className="space-y-1">
                  {result.searchQueries.map((q, i) => (
                    <li key={i} className="rounded bg-slate-50 px-2 py-1 text-[11px] text-slate-700 border border-slate-100">
                      {q}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.sources.length === 0 && (
              <div className="rounded-lg border border-slate-200 bg-white p-4 text-[11px] leading-relaxed text-slate-600">
                <span className="block font-semibold text-slate-800 mb-1">Standard-Tier Synthesis</span>
                Generated directly by <span className="font-mono">gemini-helium</span>. To fetch and cite a live web page, include any public <span className="font-mono">https://</span> URL in your question.
              </div>
            )}

            {result.sources.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Globe className="h-3.5 w-3.5 text-emerald-700" /> Cited Sources ({result.sources.length})
                </div>
                <ul className="space-y-2 max-h-64 overflow-y-auto aegis-scroll pr-1">
                  {result.sources.map((src) => (
                    <li key={src.url} className="text-[11px]">
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-start gap-1.5 font-medium text-sky-800 hover:underline"
                      >
                        <ExternalLink className="h-3 w-3 shrink-0 mt-0.5 text-sky-600" />
                        <span className="break-words">{src.title}</span>
                      </a>
                      {src.snippet && <p className="mt-0.5 pl-4 text-slate-500 line-clamp-2">{src.snippet}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {result.thoughts.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Sparkles className="h-3.5 w-3.5 text-amber-600" /> Reasoning Trace
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1.5 aegis-scroll pr-1">
                  {result.thoughts.map((t, i) => (
                    <p key={i} className="text-[11px] leading-snug text-slate-600 border-l-2 border-slate-200 pl-2">
                      {t}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {history.length > 1 && (
              <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
                <span className="text-xs font-semibold text-slate-800">Recent Sessions</span>
                <ul className="space-y-1">
                  {history.map((h) => (
                    <li key={h.query}>
                      <button
                        type="button"
                        onClick={() => setResult(h)}
                        className={`w-full text-left rounded px-2 py-1 text-[11px] truncate ${
                          result?.query === h.query
                            ? 'bg-sky-50 text-sky-900 font-medium'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {h.query}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        </div>
      )}

      {!loading && !result && !error && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center">
          <Globe className="mx-auto h-7 w-7 text-slate-400" />
          <h2 className="mt-2 text-sm font-semibold text-slate-800">Ready to run research</h2>
          <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
            Select a preset topic above, enter a question, or paste any public https:// URL to summarize live disaster-response standards and guidelines.
          </p>
        </div>
      )}
    </div>
  );
}
