import { useEffect, useState, useCallback } from 'react';
import { TrendingUp, RefreshCw, ArrowLeft, Vote, ShieldCheck } from 'lucide-react';
import { fetchLiveTally, supabase, type TallyRow } from '@/lib/supabase';

interface Props {
  highlightedCandidateId?: string;
  onBack?: () => void;
}

const PARTY_COLORS: Record<string, string> = {
  Democratic: '#0a3161', Republican: '#b31942', Libertarian: '#0066ff',
  Green: '#2e7a4a', Independent: '#6a4e18',
  Progressivists: '#1f6f8b', Inclusivists: '#9a6b1f', Pragmatists: '#4a5568', Innovators: '#b4551f',
};

const CHART_COLORS = ['#0066ff', '#00aa7a', '#ffbf00', '#ff4000', '#627d98'];

export default function LiveResults({ highlightedCandidateId, onBack }: Props) {
  const [tally, setTally] = useState<TallyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [totalVotes, setTotalVotes] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [livePulse, setLivePulse] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await fetchLiveTally();
      setTally(data);
      setTotalVotes(data.reduce((sum, r) => sum + r.vote_count, 0));
      setLastUpdated(new Date());
      setError('');
    } catch {
      setError('Unable to load live results.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const ch = supabase
      .channel('live-results')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'anonymous_ballot_box' }, () => {
        setLivePulse(true);
        load();
        setTimeout(() => setLivePulse(false), 1500);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load]);

  const maxVotes = Math.max(1, ...tally.map(t => t.vote_count));
  const leading = tally[0];

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-30 cp-glass border-b border-slate-200">
        <div className="max-w-2xl mx-auto px-5 py-3 flex items-center gap-3">
          {onBack && (
            <button onClick={onBack} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition-colors">
              <ArrowLeft size={20} />
            </button>
          )}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary-900 flex items-center justify-center flex-shrink-0">
              <Vote size={16} className="text-primary-900" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-base text-primary-900 leading-none">Live Results</p>
              <p className="text-xs text-slate-500 mt-0.5 truncate">Updated in real time as ballots are cast</p>
            </div>
          </div>
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-5 py-6 sm:py-10">
        {/* Stats strip */}
        <div className="grid grid-cols-3 gap-3 mb-6">
          <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm">
            <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Total Ballots</p>
            <p className="font-bold text-2xl text-primary-900 tabular-nums">{totalVotes.toLocaleString()}</p>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm">
            <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Leading</p>
            <p className="font-bold text-lg text-primary-900 truncate">{loading ? '—' : leading?.candidate_name ?? '—'}</p>
          </div>
          <div className="rounded-2xl bg-white border border-slate-200 p-4 shadow-sm">
            <p className="text-xs text-slate-400 uppercase tracking-wider mb-1">Status</p>
            <div className="flex items-center gap-1.5">
              <RefreshCw size={14} className={livePulse ? 'text-accent-500 animate-spin' : 'text-success-500'} />
              <span className={`font-bold text-sm ${livePulse ? 'text-accent-600' : 'text-success-600'}`}>
                {livePulse ? 'Updating' : 'Live'}
              </span>
            </div>
          </div>
        </div>

        {/* Tally chart */}
        <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm">
          <div className="px-5 py-4 flex items-center justify-between border-b border-slate-100">
            <p className="text-sm font-semibold text-slate-700 flex items-center gap-2">
              <TrendingUp size={16} className="text-accent-500" /> Official Tally
            </p>
            {lastUpdated && (
              <p className="text-xs text-slate-400 font-mono">{lastUpdated.toLocaleTimeString()}</p>
            )}
          </div>
          <div className="p-5 space-y-4">
            {loading ? (
              <p className="text-center py-8 text-sm text-slate-400">Loading live results…</p>
            ) : error ? (
              <p className="text-center py-8 text-sm text-error-600">{error}</p>
            ) : tally.length === 0 ? (
              <p className="text-center py-8 text-sm text-slate-400">No ballots cast yet.</p>
            ) : (
              tally.map((row, i) => {
                const pct = totalVotes > 0 ? (row.vote_count / totalVotes) * 100 : 0;
                const barWidth = (row.vote_count / maxVotes) * 100;
                const color = PARTY_COLORS[row.party] ?? CHART_COLORS[i % CHART_COLORS.length];
                const isHighlighted = highlightedCandidateId === row.candidate_id;
                const isLeading = i === 0;
                return (
                  <div key={row.candidate_id}>
                    <div className="flex items-start justify-between mb-1.5 gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        {isLeading && (
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-accent-50 text-accent-600 flex-shrink-0">Lead</span>
                        )}
                        <span className={`text-sm font-semibold truncate ${isHighlighted ? 'text-accent-600' : 'text-slate-800'}`}>
                          {row.candidate_name}
                        </span>
                        {isHighlighted && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-success-50 text-success-600 flex-shrink-0">Your vote</span>
                        )}
                      </div>
                      <span className="text-sm font-mono text-slate-600 flex-shrink-0 tabular-nums">
                        {row.vote_count} · {pct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-3 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-700 ease-out"
                        style={{ width: `${barWidth}%`, background: `linear-gradient(90deg, ${color}aa 0%, ${color} 100%)` }} />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Disclaimer */}
        <div className="mt-6 rounded-2xl bg-primary-50 border border-primary-100 p-4 flex items-start gap-3">
          <ShieldCheck size={18} className="text-primary-600 flex-shrink-0 mt-0.5" />
          <p className="text-xs text-primary-800 leading-relaxed">
            Live tally is an aggregate count. Individual ballots remain anonymous and sealed — no vote can be traced to a voter.
          </p>
        </div>
      </div>
    </div>
  );
}
