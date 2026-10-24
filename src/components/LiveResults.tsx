import { useEffect, useState, useCallback } from 'react';
import { TrendingUp, RefreshCw, ArrowLeft } from 'lucide-react';
import { fetchLiveTally, supabase, type TallyRow } from '@/lib/supabase';
import { PatrioticBackdrop, TricolorStripe, EagleSeal } from '@/components/Patriotic';

interface Props {
  highlightedCandidateId?: string;
  onBack?: () => void;
}

const PARTY_COLORS: Record<string, string> = {
  Democratic: '#0a3161',
  Republican: '#b31942',
  Libertarian: '#c9a84c',
  Green: '#2e7a4a',
  Independent: '#6a4e18',
};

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
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'anonymous_ballot_box' },
        () => {
          setLivePulse(true);
          load();
          setTimeout(() => setLivePulse(false), 1500);
        },
      )
      .subscribe();

    return () => { supabase.removeChannel(ch); };
  }, [load]);

  const maxVotes = Math.max(1, ...tally.map(t => t.vote_count));
  const leading = tally[0];

  return (
    <div className="fixed inset-0 overflow-y-auto">
      <PatrioticBackdrop stars={50} />

      <div className="relative z-10 max-w-2xl mx-auto px-4 py-10">
        {/* Header */}
        <div className="flex items-center gap-3 mb-2">
          <EagleSeal size={40} />
          <div>
            <p className="font-cinzel text-[10px] tracking-[0.3em]" style={{ color: 'rgba(201,168,76,0.85)' }}>
              UNITED STATES FEDERAL VOTING AUTHORITY
            </p>
            <h1 className="font-playfair font-black text-2xl sm:text-3xl" style={{ color: 'white' }}>
              Live Polling Results
            </h1>
          </div>
        </div>
        <p className="text-sm mb-1" style={{ color: 'rgba(255,255,255,0.55)' }}>
          Presidential Election · Precinct 14 · Updated in real time as ballots are cast.
        </p>
        <p className="font-cinzel text-[10px] tracking-[0.25em] mb-8" style={{ color: 'rgba(179,25,66,0.85)' }}>
          IN GOD WE TRUST · ONE NATION, INDIVISIBLE
        </p>

        {onBack && (
          <button
            onClick={onBack}
            className="mb-4 btn-secondary inline-flex items-center gap-2"
          >
            <ArrowLeft size={12} /> BACK
          </button>
        )}

        {/* Stats strip */}
        <div className="flex flex-wrap gap-3 mb-6">
          <div className="flex-1 min-w-[100px] us-panel px-3 sm:px-4 py-3">
            <p className="font-cinzel text-[9px] tracking-widest" style={{ color: 'rgba(201,168,76,0.8)' }}>
              TOTAL BALLOTS
            </p>
            <p className="font-playfair font-black text-xl sm:text-2xl" style={{ color: 'white' }}>
              {totalVotes.toLocaleString()}
            </p>
          </div>
          <div className="flex-1 min-w-[100px] us-panel px-3 sm:px-4 py-3">
            <p className="font-cinzel text-[9px] tracking-widest" style={{ color: 'rgba(201,168,76,0.8)' }}>
              LEADING
            </p>
            <p className="font-playfair font-black text-xl sm:text-2xl truncate" style={{ color: 'white' }}>
              {loading ? '—' : leading?.candidate_name ?? '—'}
            </p>
          </div>
          <div className="flex-1 min-w-[100px] us-panel px-3 sm:px-4 py-3 flex items-center gap-2">
            <RefreshCw size={12} style={{ color: livePulse ? '#2ecc71' : 'rgba(46,204,113,0.4)', animation: livePulse ? 'spin 0.8s linear' : 'none' }} />
            <div>
              <p className="font-cinzel text-[9px] tracking-widest" style={{ color: 'rgba(201,168,76,0.8)' }}>
                STATUS
              </p>
              <p className="font-playfair font-black text-sm" style={{ color: livePulse ? '#2ecc71' : 'rgba(46,204,113,0.6)' }}>
                {livePulse ? 'UPDATING' : 'LIVE'}
              </p>
            </div>
          </div>
        </div>

        {/* Bar graph */}
        <div className="us-panel overflow-hidden">
          <TricolorStripe />
          <div className="px-4 sm:px-6 py-4 flex items-center justify-between" style={{ borderBottom: '1px solid rgba(201,168,76,0.15)' }}>
            <p className="font-cinzel text-xs tracking-widest flex items-center gap-2" style={{ color: 'rgba(201,168,76,0.85)' }}>
              <TrendingUp size={13} /> OFFICIAL TALLY
            </p>
            {lastUpdated && (
              <p className="font-mono text-[10px]" style={{ color: 'rgba(255,255,255,0.4)' }}>
                {lastUpdated.toLocaleTimeString()}
              </p>
            )}
          </div>

          <div className="p-4 sm:p-6 space-y-5">
            {loading ? (
              <p className="text-center py-8 text-sm" style={{ color: 'rgba(255,255,255,0.4)' }}>
                Loading live results…
              </p>
            ) : error ? (
              <p className="text-center py-8 text-sm" style={{ color: '#e05555' }}>{error}</p>
            ) : tally.length === 0 ? (
              <p className="text-center py-8 text-sm" style={{ color: 'rgba(255,255,255,0.4)' }}>
                No ballots cast yet.
              </p>
            ) : (
              tally.map((row, i) => {
                const pct = totalVotes > 0 ? (row.vote_count / totalVotes) * 100 : 0;
                const barWidth = (row.vote_count / maxVotes) * 100;
                const color = PARTY_COLORS[row.party] ?? '#c9a84c';
                const isHighlighted = highlightedCandidateId === row.candidate_id;
                const isLeading = i === 0;

                return (
                  <div key={row.candidate_id}>
                    <div className="flex items-start justify-between mb-1.5 gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        {isLeading && (
                          <span className="font-cinzel text-[8px] font-bold tracking-widest px-1.5 py-0.5 rounded flex-shrink-0" style={{ background: 'rgba(201,168,76,0.2)', color: '#c9a84c' }}>
                            LEAD
                          </span>
                        )}
                        <span className="font-cinzel text-sm font-semibold truncate" style={{ color: isHighlighted ? '#c9a84c' : 'white' }}>
                          {row.candidate_name}
                        </span>
                        {isHighlighted && (
                          <span className="font-mono text-[9px] px-1.5 py-0.5 rounded flex-shrink-0" style={{ background: 'rgba(46,204,113,0.15)', color: '#2ecc71' }}>
                            YOUR VOTE
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-xs flex-shrink-0" style={{ color: 'rgba(255,255,255,0.6)' }}>
                        {row.vote_count} · {pct.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-8 rounded overflow-hidden" style={{ background: 'rgba(255,255,255,0.05)' }}>
                      <div
                        className="h-full rounded flex items-center justify-end pr-2 transition-all duration-700 ease-out"
                        style={{
                          width: `${barWidth}%`,
                          background: `linear-gradient(90deg, ${color}aa 0%, ${color} 100%)`,
                          boxShadow: isLeading ? `0 0 16px ${color}66` : 'none',
                        }}
                      >
                        {barWidth > 12 && (
                          <span className="font-cinzel text-[9px] tracking-widest" style={{ color: 'rgba(255,255,255,0.8)' }}>
                            {row.party.toUpperCase()}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Disclaimer */}
        <p className="text-center text-[11px] mt-6 max-w-md mx-auto" style={{ color: 'rgba(255,255,255,0.4)' }}>
          Live tally is an aggregate count. Individual ballots remain anonymous and sealed — no vote can be traced to a voter.
        </p>
      </div>
    </div>
  );
}
