import { useState, useRef } from 'react';
import { ArrowLeft, Play, Loader2, AlertCircle, Table2, Database, Trash2, Copy, Check } from 'lucide-react';
import { FlagPhotoBackdrop, TricolorStripe, EagleSeal } from '@/components/Patriotic';

interface Props {
  onBack: () => void;
}

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

const US = {
  red: '#b31942',
  blue: '#0a3161',
  blueDeep: '#06203f',
  white: '#fff8e7',
  gold: '#c9a84c',
  goldLight: '#e8c97a',
  green: '#2ecc71',
  error: '#f87171',
  text: 'rgba(255,255,255,0.65)',
  textDim: 'rgba(255,255,255,0.4)',
  border: 'rgba(201,168,76,0.2)',
};

const CINZEL = "'Cinzel', serif";
const PLAYFAIR = "'Playfair Display', serif";
const INTER = "'Inter', sans-serif";
const MONO = "'JetBrains Mono', 'Fira Code', 'SF Mono', monospace";

interface QueryResult {
  rows: Record<string, unknown>[];
  rowCount: number;
  affectedRows: number;
}

const SAMPLE_QUERIES = [
  { label: 'List all tables', sql: "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;" },
  { label: 'View candidates', sql: 'SELECT candidate_id, candidate_name, party, contest_name FROM ballot_candidates ORDER BY candidate_name LIMIT 50;' },
  { label: 'Check encrypted ballots', sql: 'SELECT id, receipt_hash, tracker_code, verified, cast_at FROM encrypted_ballots ORDER BY cast_at DESC LIMIT 20;' },
  { label: 'Count votes per candidate', sql: 'SELECT candidate_id, COUNT(*) as vote_count FROM encrypted_ballots GROUP BY candidate_id ORDER BY vote_count DESC;' },
  { label: 'List profiles', sql: 'SELECT id, username, nickname, party_affiliation, has_voted, created_at FROM profiles ORDER BY created_at DESC LIMIT 50;' },
  { label: 'Audit log (recent)', sql: 'SELECT * FROM audit_log ORDER BY sequence_number DESC LIMIT 20;' },
];

export default function SqlEditor({ onBack }: Props) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<{ sql: string; success: boolean; ts: number }[]>([]);
  const [copied, setCopied] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  async function runQuery() {
    const sql = query.trim();
    if (!sql) return;

    setLoading(true);
    setError('');
    setResult(null);

    try {
      const response = await fetch(`${SUPABASE_URL}/functions/v1/sql-editor`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({ sql }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || `Query failed (${response.status})`);
      }

      setResult(data as QueryResult);
      setHistory(h => [{ sql, success: true, ts: Date.now() }, ...h].slice(0, 15));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      setHistory(h => [{ sql, success: false, ts: Date.now() }, ...h].slice(0, 15));
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      runQuery();
    }
  }

  function clearAll() {
    setQuery('');
    setResult(null);
    setError('');
  }

  function copyResults() {
    if (!result) return;
    const headers = Object.keys(result.rows[0] ?? {});
    const csv = [
      headers.join(','),
      ...result.rows.map(r => headers.map(h => {
        const v = r[h];
        if (v === null || v === undefined) return '';
        if (typeof v === 'object') return JSON.stringify(v);
        return String(v).replace(/,/g, ';');
      }).join(',')),
    ].join('\n');
    navigator.clipboard.writeText(csv);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const columns = result && result.rows.length > 0 ? Object.keys(result.rows[0]) : [];

  function formatCell(value: unknown): string {
    if (value === null || value === undefined) return 'NULL';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }

  return (
    <div className="fixed inset-0 overflow-hidden flex flex-col">
      <FlagPhotoBackdrop stars={30} />

      <div className="relative z-10 min-h-full flex flex-col">
        <TricolorStripe />

        {/* Header */}
        <header
          className="relative flex items-center justify-between px-4 sm:px-5 py-3 flex-shrink-0 z-30"
          style={{
            background: 'rgba(0,0,0,0.88)',
            backdropFilter: 'blur(12px)',
            borderBottom: `1px solid ${US.border}`,
          }}
        >
          <button onClick={onBack}
            className="flex items-center gap-2 rounded-full px-3 py-1.5 transition-colors hover:bg-white/[0.06]"
            style={{ color: US.white }}>
            <ArrowLeft size={18} style={{ color: US.gold }} />
            <span className="text-xs font-medium" style={{ fontFamily: INTER }}>Back</span>
          </button>
          <div className="flex items-center gap-2">
            <Database size={12} style={{ color: US.gold }} />
            <span className="text-[9px] font-bold uppercase tracking-[0.28em]" style={{ color: US.gold, fontFamily: CINZEL }}>
              SQL EDITOR
            </span>
          </div>
        </header>

        {/* Title bar */}
        <div className="relative px-4 sm:px-5 py-4 flex items-center gap-4 flex-shrink-0"
          style={{
            background: 'linear-gradient(135deg, rgba(20,20,28,0.5) 0%, rgba(10,10,14,0.3) 60%, rgba(10,49,97,0.15) 100%)',
            borderBottom: `1px solid ${US.border}`,
          }}>
          <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" style={{ opacity: 0.05 }}>
            <EagleSeal size={80} />
          </div>
          <div className="flex-shrink-0 w-11 h-11 rounded-full flex items-center justify-center"
            style={{ background: 'rgba(201,168,76,0.08)', border: `1px solid ${US.border}` }}>
            <Database size={22} style={{ color: US.gold }} />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold leading-tight" style={{ color: US.white, fontFamily: PLAYFAIR }}>
              Database Console
            </h1>
            <p className="text-[10px] mt-0.5" style={{ color: US.textDim, fontFamily: CINZEL }}>
              RUN RAW SQL · CTRL+ENTER TO EXECUTE
            </p>
          </div>
        </div>

        <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">

          {/* Left: Sample queries + History */}
          <aside
            className="flex-shrink-0 lg:w-64 flex flex-col overflow-y-auto cd-scroll border-b lg:border-b-0 lg:border-r"
            style={{ borderColor: US.border, background: 'rgba(6,6,8,0.4)' }}
          >
            <div className="px-4 py-3" style={{ borderBottom: `1px solid ${US.border}` }}>
              <span className="text-[9px] font-bold uppercase tracking-wider" style={{ color: US.goldLight, fontFamily: CINZEL }}>
                Quick Queries
              </span>
            </div>
            <div className="p-2 space-y-1">
              {SAMPLE_QUERIES.map((q) => (
                <button
                  key={q.label}
                  onClick={() => { setQuery(q.sql); textareaRef.current?.focus(); }}
                  className="w-full text-left px-3 py-2 rounded-md text-xs transition-all"
                  style={{
                    color: US.text,
                    fontFamily: INTER,
                    background: 'transparent',
                    border: '1px solid transparent',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'rgba(201,168,76,0.08)'; e.currentTarget.style.borderColor = 'rgba(201,168,76,0.15)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = 'transparent'; }}
                >
                  {q.label}
                </button>
              ))}
            </div>

            {history.length > 0 && (
              <>
                <div className="px-4 py-3 mt-1" style={{ borderTop: `1px solid ${US.border}`, borderBottom: `1px solid ${US.border}` }}>
                  <span className="text-[9px] font-bold uppercase tracking-wider" style={{ color: US.goldLight, fontFamily: CINZEL }}>
                    History
                  </span>
                </div>
                <div className="p-2 space-y-1">
                  {history.map((h, i) => (
                    <button
                      key={i}
                      onClick={() => { setQuery(h.sql); textareaRef.current?.focus(); }}
                      className="w-full text-left px-3 py-2 rounded-md transition-all"
                      style={{
                        color: US.textDim,
                        fontFamily: MONO,
                        fontSize: 10,
                        background: 'transparent',
                        border: '1px solid transparent',
                      }}
                      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(201,168,76,0.06)'; }}
                      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                    >
                      <span style={{ color: h.success ? US.green : US.error }}>●</span>{' '}
                      {h.sql.slice(0, 40)}{h.sql.length > 40 ? '…' : ''}
                    </button>
                  ))}
                </div>
              </>
            )}
          </aside>

          {/* Right: Editor + Results */}
          <div className="flex-1 flex flex-col overflow-hidden min-w-0">

            {/* Editor area */}
            <div className="flex-shrink-0 p-4" style={{ borderBottom: `1px solid ${US.border}` }}>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-[9px] font-bold uppercase tracking-wider" style={{ color: US.textDim, fontFamily: CINZEL }}>
                    Query Editor
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {query && (
                    <button
                      onClick={clearAll}
                      className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider transition-opacity"
                      style={{ color: US.textDim, border: `1px solid ${US.border}`, fontFamily: CINZEL, background: 'transparent' }}
                    >
                      <Trash2 size={12} /> Clear
                    </button>
                  )}
                  <button
                    onClick={runQuery}
                    disabled={loading || !query.trim()}
                    className="flex items-center gap-2 rounded-full px-5 py-2 text-[11px] font-bold uppercase tracking-wider transition-all disabled:opacity-40"
                    style={{
                      background: 'linear-gradient(135deg, rgba(46,204,113,0.15) 0%, rgba(46,204,113,0.25) 100%)',
                      border: '1px solid rgba(46,204,113,0.4)',
                      color: US.green,
                      fontFamily: CINZEL,
                    }}
                  >
                    {loading ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                    Run
                  </button>
                </div>
              </div>
              <div
                className="relative rounded-lg overflow-hidden"
                style={{
                  border: `1px solid ${US.border}`,
                  background: 'rgba(3,7,18,0.8)',
                }}
              >
                <textarea
                  ref={textareaRef}
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  onKeyDown={handleKeyDown}
                  spellCheck={false}
                  placeholder="Enter SQL here...&#10;Example: SELECT * FROM profiles LIMIT 10;&#10;&#10;Press Ctrl+Enter to execute."
                  className="w-full px-4 py-3 text-sm outline-none resize-none cd-scroll"
                  style={{
                    color: US.white,
                    fontFamily: MONO,
                    lineHeight: 1.6,
                    minHeight: 120,
                    maxHeight: 240,
                    background: 'transparent',
                  }}
                />
              </div>
            </div>

            {/* Results area */}
            <div className="flex-1 overflow-y-auto cd-scroll p-4 min-h-0">
              {error && (
                <div
                  className="rounded-lg p-4 mb-4 flex items-start gap-3"
                  style={{
                    background: 'rgba(248,113,113,0.08)',
                    border: '1px solid rgba(248,113,113,0.3)',
                  }}
                >
                  <AlertCircle size={18} className="flex-shrink-0 mt-0.5" style={{ color: US.error }} />
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: US.error, fontFamily: CINZEL }}>
                      Query Error
                    </p>
                    <pre className="text-sm whitespace-pre-wrap break-words" style={{ color: US.white, fontFamily: MONO }}>
                      {error}
                    </pre>
                  </div>
                </div>
              )}

              {result && !error && (
                <>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <Table2 size={14} style={{ color: US.green }} />
                      <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: US.green, fontFamily: CINZEL }}>
                        Success · {result.rows.length} row{result.rows.length !== 1 ? 's' : ''}
                        {result.affectedRows > 0 && ` · ${result.affectedRows} affected`}
                      </span>
                    </div>
                    {result.rows.length > 0 && (
                      <button
                        onClick={copyResults}
                        className="flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider transition-opacity"
                        style={{ color: US.goldLight, border: `1px solid ${US.border}`, fontFamily: CINZEL, background: 'transparent' }}
                      >
                        {copied ? <><Check size={12} /> Copied</> : <><Copy size={12} /> Copy CSV</>}
                      </button>
                    )}
                  </div>

                  {result.rows.length === 0 ? (
                    <div
                      className="rounded-lg p-8 text-center"
                      style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid ${US.border}` }}
                    >
                      <p className="text-sm" style={{ color: US.textDim, fontFamily: INTER }}>
                        Query executed successfully — no rows returned.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-lg overflow-hidden" style={{ border: `1px solid ${US.border}` }}>
                      <div className="overflow-x-auto cd-scroll">
                        <table className="w-full" style={{ borderCollapse: 'collapse' }}>
                          <thead>
                            <tr style={{ background: 'rgba(10,49,97,0.3)' }}>
                              {columns.map((col) => (
                                <th
                                  key={col}
                                  className="text-left px-3 py-2 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap"
                                  style={{
                                    color: US.goldLight,
                                    fontFamily: CINZEL,
                                    borderBottom: `1px solid ${US.border}`,
                                    borderRight: `1px solid ${US.border}`,
                                  }}
                                >
                                  {col}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {result.rows.map((row, i) => (
                              <tr
                                key={i}
                                style={{
                                  background: i % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'transparent',
                                }}
                              >
                                {columns.map((col) => (
                                  <td
                                    key={col}
                                    className="px-3 py-2 text-xs whitespace-nowrap"
                                    style={{
                                      color: row[col] === null ? US.textDim : US.white,
                                      fontFamily: MONO,
                                      borderBottom: `1px solid ${US.border}`,
                                      borderRight: `1px solid ${US.border}`,
                                      maxWidth: 400,
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                    }}
                                  >
                                    {formatCell(row[col])}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}

              {!result && !error && !loading && (
                <div
                  className="rounded-lg p-12 text-center"
                  style={{ background: 'rgba(255,255,255,0.02)', border: `1px solid ${US.border}` }}
                >
                  <Database size={40} className="mx-auto mb-3" style={{ color: US.textDim, opacity: 0.5 }} />
                  <p className="text-sm mb-1" style={{ color: US.text, fontFamily: INTER }}>
                    Write a SQL query and press Run
                  </p>
                  <p className="text-xs" style={{ color: US.textDim, fontFamily: INTER }}>
                    Or pick a sample query from the left panel to get started
                  </p>
                </div>
              )}

              {loading && (
                <div className="flex items-center justify-center py-12">
                  <div className="flex flex-col items-center gap-3">
                    <Loader2 size={28} className="animate-spin" style={{ color: US.gold }} />
                    <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: US.textDim, fontFamily: CINZEL }}>
                      Executing query…
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer watermark */}
        <div className="fixed bottom-3 right-3 pointer-events-none" style={{ opacity: 0.03 }}>
          <Database size={100} style={{ color: US.gold }} />
        </div>
      </div>
    </div>
  );
}
