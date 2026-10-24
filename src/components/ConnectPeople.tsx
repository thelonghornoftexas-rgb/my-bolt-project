import { useEffect, useState, useCallback, useRef } from 'react';
import {
  ArrowLeft, UserPlus, Check, Clock, X,
  Search, Loader2, Vote as VoteIcon, MessageCircle, Bell, UserCircle, Settings as SettingsIcon,
  Lock, Building2, ChevronRight, ShieldCheck, Fingerprint,
  Filter, ArrowUpDown, AlertCircle,
} from 'lucide-react';
import {
  supabase,
  fetchAllProfiles, fetchMyConnections, sendConnectionRequest,
  respondToConnection, fetchUnreadMessageCount,
  type Profile, type ConnectionRow,
} from '@/lib/supabase';

interface Props {
  onBack: () => void;
  currentUserId: string | null;
  onOpenChat: (otherUser: Profile) => void;
  onOpenProfile: (profile: Profile) => void;
  onOpenMyProfile: () => void;
  onOpenSettings: () => void;
}

/* ── Capitol Dispatch palette ──────────────────────────── */
const CD_BG = '#0a0e1a';
const CD_BG_GRAD = 'linear-gradient(180deg, #0c1326 0%, #080d1c 40%, #0a0a14 100%)';
const CD_PANEL = '#101a2e';
const CD_PANEL_LIGHT = '#15213a';
const CD_BORDER = 'rgba(255,255,255,0.08)';
const CD_BORDER_GLOW = 'rgba(201,168,76,0.25)';
const CD_TEXT = '#f0f4ff';
const CD_TEXT_DIM = 'rgba(255,255,255,0.5)';
const CD_GOLD = '#c9a84c';
const CD_GOLD_LIGHT = '#e8c97a';
const CD_RED = '#b31942';
const CD_BLUE = '#0a0a0e';
const CD_BLUE_LIGHT = '#1a1a22';
const CD_CYAN = '#38bdf8';
const CD_GREEN = '#34d399';

const MONO = "'JetBrains Mono', monospace";
const SANS = "'Inter', sans-serif";
const SERIF = "'Playfair Display', serif";

const CLEARANCE_LEVELS = ['Public Trust', 'Confidential', 'Secret', 'Top Secret'];

const CLEARANCE_ORDER: Record<string, number> = {
  'Top Secret': 4,
  'Secret': 3,
  'Confidential': 2,
  'Public Trust': 1,
};

const CLEARANCE_COLORS: Record<string, string> = {
  'Public Trust': CD_GREEN,
  'Confidential': CD_CYAN,
  'Secret': CD_GOLD,
  'Top Secret': '#f87171',
};

type Tab = 'directory' | 'requests' | 'comms';
type SortKey = 'name' | 'clearance' | 'agency' | 'date';

interface Toast {
  id: number;
  nickname: string;
  avatar_url: string | null;
  type: 'request' | 'accepted';
}

function fakeHash(len: number): string {
  const chars = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < len; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

export default function ConnectPeople({ onBack, currentUserId, onOpenChat, onOpenProfile, onOpenMyProfile, onOpenSettings }: Props) {
  const [tab, setTab] = useState<Tab>('directory');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [connections, setConnections] = useState<ConnectionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [filterClearance, setFilterClearance] = useState<string>('');
  const [filterAgency, setFilterAgency] = useState<string>('');
  const [filterEncryption, setFilterEncryption] = useState<string>('');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [showFilters, setShowFilters] = useState(false);

  const prevPendingIds = useRef<Set<string>>(new Set());
  const prevAcceptedIds = useRef<Set<string>>(new Set());
  const toastId = useRef(0);

  function pushToast(t: Omit<Toast, 'id'>) {
    const id = ++toastId.current;
    setToasts(prev => [...prev, { ...t, id }]);
    setTimeout(() => setToasts(prev => prev.filter(x => x.id !== id)), 5000);
  }

  function dismissToast(id: number) {
    setToasts(prev => prev.filter(x => x.id !== id));
  }

  const loadData = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([fetchAllProfiles(), fetchMyConnections()]);
      setProfiles(p);
      setConnections(c);

      if (currentUserId) {
        const pendingNow = c.filter(x => x.status === 'pending' && x.receiver_id === currentUserId);
        const pendingIds = new Set(pendingNow.map(x => x.id));
        const newPending = pendingNow.filter(x => !prevPendingIds.current.has(x.id));
        if (prevPendingIds.current.size > 0 && newPending.length > 0) {
          for (const np of newPending) {
            const requester = p.find(prof => prof.id === np.requester_id);
            if (requester) pushToast({ nickname: requester.nickname, avatar_url: requester.avatar_url, type: 'request' });
          }
        }
        prevPendingIds.current = pendingIds;

        const acceptedNow = c.filter(x => x.status === 'accepted' && x.requester_id === currentUserId);
        const acceptedIds = new Set(acceptedNow.map(x => x.id));
        const newAccepted = acceptedNow.filter(x => !prevAcceptedIds.current.has(x.id));
        if (prevAcceptedIds.current.size > 0 && newAccepted.length > 0) {
          for (const na of newAccepted) {
            const accepter = p.find(prof => prof.id === na.receiver_id);
            if (accepter) pushToast({ nickname: accepter.nickname, avatar_url: accepter.avatar_url, type: 'accepted' });
          }
        }
        prevAcceptedIds.current = acceptedIds;

        fetchUnreadMessageCount().then(setUnreadCount);
      }
    } catch {
      /* keep last known state */
    } finally {
      setLoading(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    loadData();

    const profileChannel = supabase
      .channel('profiles-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => loadData())
      .subscribe();

    const connChannel = supabase
      .channel('connections-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'connections' }, () => loadData())
      .subscribe();

    const msgChannel = supabase
      .channel('messages-unread-count')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => {
        if (currentUserId) fetchUnreadMessageCount().then(setUnreadCount);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(profileChannel);
      supabase.removeChannel(connChannel);
      supabase.removeChannel(msgChannel);
    };
  }, [loadData, currentUserId]);

  const connStatus = (uid: string): 'none' | 'pending_sent' | 'pending_received' | 'accepted' | 'declined' => {
    const c = connections.find(
      x => (x.requester_id === currentUserId && x.receiver_id === uid) ||
           (x.receiver_id === currentUserId && x.requester_id === uid),
    );
    if (!c) return 'none';
    if (c.status === 'accepted') return 'accepted';
    if (c.status === 'declined') return 'declined';
    if (c.requester_id === currentUserId) return 'pending_sent';
    return 'pending_received';
  };

  async function handleConnect(uid: string) {
    setActionLoading(uid);
    setActionError(null);
    const { error } = await sendConnectionRequest(uid);
    if (error) {
      setActionError(error);
    } else {
      await loadData();
    }
    setActionLoading(null);
  }

  async function handleRespond(connId: string, status: 'accepted' | 'declined') {
    setActionLoading(connId);
    setActionError(null);
    const { error } = await respondToConnection(connId, status);
    if (error) {
      setActionError(error);
    } else {
      await loadData();
    }
    setActionLoading(null);
  }

  const otherProfiles = profiles.filter(p => p.id !== currentUserId);
  const agencies = Array.from(new Set(otherProfiles.map(p => p.agency_id).filter(Boolean))) as string[];

  const filtered = otherProfiles.filter(p => {
    if (search) {
      const q = search.toLowerCase();
      if (!p.nickname.toLowerCase().includes(q) && !p.username.toLowerCase().includes(q) &&
          !(p.full_legal_name ?? '').toLowerCase().includes(q)) return false;
    }
    if (filterClearance && p.clearance_level !== filterClearance) return false;
    if (filterAgency && p.agency_id !== filterAgency) return false;
    if (filterEncryption === 'verified' && !p.key_fingerprint) return false;
    if (filterEncryption === 'unverified' && p.key_fingerprint) return false;
    return true;
  }).sort((a, b) => {
    switch (sortKey) {
      case 'name': return (a.full_legal_name || a.nickname).localeCompare(b.full_legal_name || b.nickname);
      case 'agency': return (a.agency_id ?? 'zzz').localeCompare(b.agency_id ?? 'zzz');
      case 'date': return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      case 'clearance': {
        const ac = CLEARANCE_ORDER[a.clearance_level ?? ''] ?? 0;
        const bc = CLEARANCE_ORDER[b.clearance_level ?? ''] ?? 0;
        return bc - ac;
      }
      default: return 0;
    }
  });

  const pendingReceived = connections.filter(c => c.status === 'pending' && c.receiver_id === currentUserId);
  const acceptedConns = connections.filter(c => c.status === 'accepted');
  const acceptedProfiles = acceptedConns.map(c => {
    const otherId = c.requester_id === currentUserId ? c.receiver_id : c.requester_id;
    return profiles.find(p => p.id === otherId);
  }).filter(Boolean) as Profile[];

  const activeFilterCount = (filterClearance ? 1 : 0) + (filterAgency ? 1 : 0) + (filterEncryption ? 1 : 0);
  const sessionHash = useRef(fakeHash(16)).current;

  return (
    <div className="fixed inset-0 overflow-y-auto cd-scroll relative" style={{ background: CD_BG_GRAD, fontFamily: SANS }}>
      {/* Tricolor accent line */}
      <div className="flex h-1">
        <div className="flex-1" style={{ background: CD_RED }} />
        <div className="flex-1" style={{ background: '#f5f0df' }} />
        <div className="flex-1" style={{ background: CD_BLUE }} />
      </div>

      {/* Header */}
      <header
        className="relative flex items-center justify-between px-4 sm:px-5 py-3 sticky top-0 z-30"
        style={{ background: CD_PANEL, borderBottom: `1px solid ${CD_BORDER}` }}
      >
        <button onClick={onBack}
          className="flex items-center gap-2 rounded-full px-3 py-1.5 transition-colors hover:bg-white/[0.06]"
          style={{ color: CD_TEXT }}>
          <ArrowLeft size={18} style={{ color: CD_GOLD }} />
          <span className="text-xs font-medium" style={{ fontFamily: SANS }}>Back</span>
        </button>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ background: CD_GREEN, animation: 'cc-pulse-dot 2s infinite' }} />
            <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: CD_TEXT, fontFamily: MONO }}>
              Encrypted
            </span>
          </div>
          {unreadCount > 0 && (
            <span className="flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold"
              style={{ background: 'rgba(179,25,66,0.18)', color: '#ffb2c4', fontFamily: MONO, border: '1px solid rgba(179,25,66,0.3)' }}>
              <Bell size={10} /> {unreadCount}
            </span>
          )}
        </div>
      </header>

      {/* Title block */}
      <div className="relative px-4 sm:px-5 py-6 overflow-hidden flex items-center gap-4"
        style={{ background: 'linear-gradient(135deg, #0c0c12 0%, #060608 60%, #0a0610 100%)', borderBottom: `1px solid ${CD_BORDER}` }}>
        {/* Eagle crest */}
        <div className="flex-shrink-0 w-14 h-14 rounded-2xl flex items-center justify-center relative"
          style={{ background: 'rgba(201,168,76,0.06)', border: `1px solid ${CD_BORDER_GLOW}` }}>
          <img
            src="/assets/images/eagle.jpeg"
            alt="Federal seal"
            className="object-contain rounded-xl"
            style={{ width: 40, height: 40, filter: 'brightness(0.85) contrast(1.1)', opacity: 0.85 }}
          />
        </div>

        <div className="flex flex-col items-start relative">
          <div className="flex items-center gap-2">
            <ShieldCheck size={12} style={{ color: CD_GOLD }} />
            <span className="text-[9px] font-bold uppercase tracking-[0.28em]" style={{ color: CD_GOLD, fontFamily: MONO }}>
              THE CAPITOL DISPATCH
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold leading-tight mt-1" style={{ color: '#fff8e7', fontFamily: SERIF }}>
            Find Your Friends
          </h1>
          <p className="text-[10px] mt-1" style={{ color: CD_TEXT_DIM, fontFamily: MONO }}>
            SECURE NODE: {sessionHash.slice(0, 8)} · E2EE ACTIVE
          </p>
        </div>
      </div>

      {/* Profile + Settings buttons */}
      <div className="flex gap-2 px-3 sm:px-5 py-3 max-w-3xl mx-auto">
        <button onClick={onOpenMyProfile}
          className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all"
          style={{ background: 'rgba(201,168,76,0.08)', border: '1px solid rgba(201,168,76,0.25)', color: CD_GOLD_LIGHT, fontFamily: SANS }}>
          <UserCircle size={16} /> My Profile
        </button>
        <button onClick={onOpenSettings}
          className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all"
          style={{ background: 'rgba(255,255,255,0.06)', border: `1px solid ${CD_BORDER}`, color: CD_TEXT, fontFamily: SANS }}>
          <SettingsIcon size={16} /> Settings
        </button>
      </div>

      {/* Tabs */}
      <div className="sticky top-[48px] z-20 px-3 sm:px-5 py-2"
        style={{ background: CD_PANEL, borderBottom: `1px solid ${CD_BORDER}` }}>
        <div className="flex max-w-3xl mx-auto">
          <CDTab active={tab === 'directory'} onClick={() => setTab('directory')} label="Discover" badge={otherProfiles.length} />
          <CDTab active={tab === 'requests'} onClick={() => setTab('requests')} label="Requests" badge={pendingReceived.length} alert={pendingReceived.length > 0} />
          <CDTab active={tab === 'comms'} onClick={() => setTab('comms')} label="Messages" badge={acceptedProfiles.length} />
        </div>
      </div>

      {/* Error banner */}
      {actionError && (
        <div className="fixed top-0 left-0 right-0 z-[70] flex justify-center px-4 pt-3 pointer-events-auto">
          <div className="w-full max-w-sm flex items-center gap-3 px-4 py-3 rounded-2xl" style={{ background: CD_PANEL, border: '1px solid rgba(179,25,66,0.4)', boxShadow: '0 8px 24px rgba(0,0,0,0.3)' }}>
            <AlertCircle size={16} style={{ color: '#f87171', flexShrink: 0 }} />
            <p className="flex-1 text-xs font-medium" style={{ color: CD_TEXT }}>{actionError}</p>
            <button onClick={() => setActionError(null)} className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ color: CD_TEXT_DIM }}>
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Toast notifications */}
      <div className="fixed top-0 left-0 right-0 z-[60] flex flex-col items-center pt-3 px-4 pointer-events-none">
        {toasts.map(t => (
          <ToastNotification key={t.id} toast={t} onDismiss={() => dismissToast(t.id)} onView={() => { setTab('requests'); dismissToast(t.id); }} />
        ))}
      </div>

      {/* Content */}
      <section className="px-3 sm:px-5 py-5 pb-24">
        <div className="max-w-3xl mx-auto">
          {loading ? (
            <div className="flex flex-col gap-2.5">
              {[0, 1, 2, 3, 4].map(i => (
                <div key={i} className="overflow-hidden rounded-2xl" style={{ background: 'rgba(12,12,16,0.7)', border: '1px solid rgba(201,168,76,0.08)' }}>
                  <div className="flex items-center gap-3 p-3.5">
                    <div className="skeleton" style={{ width: 46, height: 46, borderRadius: '50%' }} />
                    <div className="flex-1 space-y-2">
                      <div className="skeleton h-3.5" style={{ width: '40%' }} />
                      <div className="skeleton h-2.5" style={{ width: '25%' }} />
                      <div className="flex gap-1.5 mt-2">
                        <div className="skeleton h-4" style={{ width: 60, borderRadius: 20 }} />
                        <div className="skeleton h-4" style={{ width: 50, borderRadius: 20 }} />
                      </div>
                    </div>
                    <div className="skeleton h-8" style={{ width: 70, borderRadius: 20 }} />
                  </div>
                </div>
              ))}
            </div>
          ) : tab === 'directory' ? (
            <DirectoryTab
              profiles={filtered}
              allCount={otherProfiles.length}
              search={search}
              setSearch={setSearch}
              connStatus={connStatus}
              onConnect={handleConnect}
              actionLoading={actionLoading}
              onOpenProfile={onOpenProfile}
              onOpenChat={onOpenChat}
              showFilters={showFilters}
              setShowFilters={setShowFilters}
              filterClearance={filterClearance}
              setFilterClearance={setFilterClearance}
              filterAgency={filterAgency}
              setFilterAgency={setFilterAgency}
              filterEncryption={filterEncryption}
              setFilterEncryption={setFilterEncryption}
              sortKey={sortKey}
              setSortKey={setSortKey}
              agencies={agencies}
              activeFilterCount={activeFilterCount}
            />
          ) : tab === 'requests' ? (
            <RequestsTab
              requests={pendingReceived}
              profiles={profiles}
              onRespond={handleRespond}
              actionLoading={actionLoading}
              onOpenProfile={onOpenProfile}
            />
          ) : (
            <CommsTab connections={acceptedProfiles} onOpenChat={onOpenChat} onOpenProfile={onOpenProfile} />
          )}
        </div>
      </section>

      {/* Watermark */}
      <div className="fixed bottom-3 right-3 pointer-events-none" style={{ opacity: 0.04 }}>
        <ShieldCheck size={120} style={{ color: CD_GOLD }} />
      </div>
    </div>
  );
}

/* ── Toast ────────────────────────────────────────────── */
function ToastNotification({ toast, onDismiss, onView }: {
  toast: Toast; onDismiss: () => void; onView: () => void;
}) {
  return (
    <div
      className="pointer-events-auto w-full max-w-sm mb-2 overflow-hidden relative flex items-center gap-3 px-4 py-3 cursor-pointer rounded-2xl"
      style={{
        background: CD_PANEL,
        border: `1px solid ${CD_BORDER_GLOW}`,
        boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
        fontFamily: SANS,
      }}
      onClick={onView}
    >
      <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center"
        style={{ background: toast.type === 'request' ? 'rgba(201,168,76,0.12)' : 'rgba(52,211,153,0.12)' }}>
        {toast.type === 'request' ? <UserPlus size={15} style={{ color: CD_GOLD }} /> : <Check size={15} style={{ color: CD_GREEN }} />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: toast.type === 'request' ? CD_GOLD : CD_GREEN, fontFamily: MONO }}>
          {toast.type === 'request' ? 'NEW CONNECTION REQUEST' : 'CONNECTED'}
        </p>
        <p className="text-sm font-semibold truncate mt-0.5" style={{ color: CD_TEXT }}>{toast.nickname}</p>
      </div>
      <button onClick={(e) => { e.stopPropagation(); onDismiss(); }}
        className="flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center"
        style={{ background: 'rgba(255,255,255,0.06)', color: CD_TEXT_DIM }}>
        <X size={14} />
      </button>
    </div>
  );
}

/* ── Capitol Dispatch Tab ───────────────────────────────── */
function CDTab({ active, onClick, label, badge, alert }: {
  active: boolean; onClick: () => void; label: string; badge?: number; alert?: boolean;
}) {
  return (
    <button onClick={onClick}
      className="flex-1 py-2.5 px-2 font-bold text-xs flex items-center justify-center gap-2 transition-all relative"
      style={{
        color: active ? CD_GOLD_LIGHT : CD_TEXT_DIM,
        borderBottom: active ? `2px solid ${CD_GOLD}` : `2px solid transparent`,
        fontFamily: SANS,
      }}>
      {label}
      {badge !== undefined && badge > 0 && (
        <span className="min-w-[18px] h-[18px] px-1.5 text-[9px] font-bold flex items-center justify-center rounded-full"
          style={{
            background: alert ? 'rgba(179,25,66,0.25)' : active ? 'rgba(201,168,76,0.18)' : 'rgba(255,255,255,0.1)',
            color: alert ? '#ffb2c4' : active ? CD_GOLD_LIGHT : CD_TEXT_DIM,
            fontFamily: MONO,
            border: `1px solid ${alert ? 'rgba(179,25,66,0.4)' : 'transparent'}`,
          }}>
          {badge}
        </span>
      )}
    </button>
  );
}

/* ── Directory Tab ────────────────────────────────────── */
function DirectoryTab({
  profiles, allCount, search, setSearch, connStatus, onConnect, actionLoading, onOpenProfile, onOpenChat,
  showFilters, setShowFilters,
  filterClearance, setFilterClearance,
  filterAgency, setFilterAgency,
  filterEncryption, setFilterEncryption,
  sortKey, setSortKey,
  agencies, activeFilterCount,
}: {
  profiles: Profile[]; allCount: number;
  search: string; setSearch: (s: string) => void;
  connStatus: (uid: string) => string;
  onConnect: (uid: string) => void;
  actionLoading: string | null;
  onOpenProfile: (p: Profile) => void;
  onOpenChat: (p: Profile) => void;
  showFilters: boolean; setShowFilters: (v: boolean) => void;
  filterClearance: string; setFilterClearance: (v: string) => void;
  filterAgency: string; setFilterAgency: (v: string) => void;
  filterEncryption: string; setFilterEncryption: (v: string) => void;
  sortKey: SortKey; setSortKey: (v: SortKey) => void;
  agencies: string[]; activeFilterCount: number;
}) {
  return (
    <>
      {/* Search + filter toggle */}
      <div className="flex gap-2 mb-4">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'rgba(255,255,255,0.4)' }} />
          <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search citizens…"
            className="w-full rounded-xl pl-10 pr-4 py-3 text-sm outline-none"
            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)', color: CD_TEXT, fontFamily: SANS }} />
        </div>
        <button onClick={() => setShowFilters(!showFilters)}
          className="flex items-center gap-1.5 px-3.5 rounded-xl text-xs font-bold transition-all"
          style={{
            background: showFilters || activeFilterCount > 0 ? 'rgba(201,168,76,0.1)' : 'rgba(255,255,255,0.06)',
            border: `1px solid ${showFilters || activeFilterCount > 0 ? CD_GOLD : CD_BORDER}`,
            color: showFilters || activeFilterCount > 0 ? CD_GOLD_LIGHT : CD_TEXT_DIM,
            fontFamily: SANS,
          }}>
          <Filter size={14} />
          {activeFilterCount > 0 && (
            <span className="min-w-[16px] h-[16px] px-1 text-[9px] font-bold flex items-center justify-center rounded-full"
              style={{ background: CD_GOLD, color: CD_BG, fontFamily: MONO }}>
              {activeFilterCount}
            </span>
          )}
        </button>
      </div>

      {/* Filter panel */}
      {showFilters && (
        <div className="p-4 mb-4 rounded-2xl" style={{ background: CD_PANEL, border: `1px solid ${CD_BORDER}` }}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: CD_GOLD, fontFamily: MONO }}>
              FILTER & SORT
            </span>
            {activeFilterCount > 0 && (
              <button onClick={() => { setFilterClearance(''); setFilterAgency(''); setFilterEncryption(''); }}
                className="text-[10px] font-medium underline" style={{ color: CD_TEXT_DIM, fontFamily: SANS }}>
                Clear all
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: CD_TEXT_DIM, fontFamily: MONO }}>
                <Lock size={11} /> Clearance
              </label>
              <select value={filterClearance} onChange={e => setFilterClearance(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl text-sm outline-none"
                style={{ background: CD_PANEL_LIGHT, border: '1px solid rgba(255,255,255,0.1)', color: CD_TEXT, fontFamily: SANS }}>
                <option value="">All levels</option>
                {CLEARANCE_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: CD_TEXT_DIM, fontFamily: MONO }}>
                <Building2 size={11} /> Agency
              </label>
              <select value={filterAgency} onChange={e => setFilterAgency(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl text-sm outline-none"
                style={{ background: CD_PANEL_LIGHT, border: '1px solid rgba(255,255,255,0.1)', color: CD_TEXT, fontFamily: SANS }}>
                <option value="">All agencies</option>
                {agencies.map(a => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
            <div>
              <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: CD_TEXT_DIM, fontFamily: MONO }}>
                <Fingerprint size={11} /> Encryption
              </label>
              <select value={filterEncryption} onChange={e => setFilterEncryption(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl text-sm outline-none"
                style={{ background: CD_PANEL_LIGHT, border: '1px solid rgba(255,255,255,0.1)', color: CD_TEXT, fontFamily: SANS }}>
                <option value="">All statuses</option>
                <option value="verified">Verified (key on file)</option>
                <option value="unverified">Unverified (no key)</option>
              </select>
            </div>
            <div>
              <label className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: CD_TEXT_DIM, fontFamily: MONO }}>
                <ArrowUpDown size={11} /> Sort
              </label>
              <select value={sortKey} onChange={e => setSortKey(e.target.value as SortKey)}
                className="w-full px-3 py-2.5 rounded-xl text-sm outline-none"
                style={{ background: CD_PANEL_LIGHT, border: '1px solid rgba(255,255,255,0.1)', color: CD_TEXT, fontFamily: SANS }}>
                <option value="name">Name (A–Z)</option>
                <option value="clearance">Clearance (highest first)</option>
                <option value="agency">Agency / Department</option>
                <option value="date">Date Created (newest)</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Result count + status */}
      <div className="flex items-center justify-between mb-3">
        <p className="text-[11px]" style={{ color: CD_TEXT_DIM, fontFamily: SANS }}>
          <span style={{ color: CD_GOLD_LIGHT, fontWeight: 700 }}>{profiles.length}</span> / {allCount} citizens
        </p>
        <span className="flex items-center gap-1.5 text-[10px] font-medium" style={{ color: CD_GREEN, fontFamily: MONO }}>
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: CD_GREEN, animation: 'cc-pulse-dot 2s infinite' }} /> ONLINE
        </span>
      </div>

      {/* Directory cards */}
      {profiles.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 rounded-2xl" style={{ background: CD_PANEL, border: `1px solid ${CD_BORDER}` }}>
          <div className="w-14 h-14 rounded-full flex items-center justify-center mb-4"
            style={{ background: 'rgba(201,168,76,0.08)' }}>
            <Search size={24} style={{ color: CD_TEXT_DIM }} />
          </div>
          <p className="text-xs" style={{ color: CD_TEXT_DIM, fontFamily: SANS }}>
            {search || activeFilterCount > 0 ? 'No matches found' : 'No citizens yet'}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {profiles.map((p, i) => (
            <DirectoryCard key={p.id} profile={p} status={connStatus(p.id)} onConnect={() => onConnect(p.id)}
              loading={actionLoading === p.id} onOpenProfile={() => onOpenProfile(p)} onOpenChat={() => onOpenChat(p)} index={i} />
          ))}
        </div>
      )}
    </>
  );
}

/* ── Directory Card ───────────────────────────────────── */
function DirectoryCard({ profile, status, onConnect, loading, onOpenProfile, onOpenChat, index }: {
  profile: Profile; status: string; onConnect: () => void; loading: boolean;
  onOpenProfile: () => void; onOpenChat: () => void; index: number;
}) {
  const displayName = profile.full_legal_name || profile.nickname;
  const clearanceColor = profile.clearance_level ? CLEARANCE_COLORS[profile.clearance_level] ?? CD_CYAN : CD_TEXT_DIM;

  return (
    <div
      className="overflow-hidden rounded-2xl transition-all"
      style={{
        background: 'linear-gradient(135deg, rgba(12,12,16,0.9) 0%, rgba(6,6,8,0.8) 100%)',
        border: '1px solid rgba(201,168,76,0.08)',
        animation: `cc-fade-in 0.3s ease ${Math.min(index * 0.04, 0.4)}s both`,
        fontFamily: SANS,
      }}
    >
      <div className="flex items-stretch">
        {/* Left status bar */}
        <div style={{ width: 4, background: clearanceColor, flexShrink: 0, borderRadius: '2px 0 0 2px' }} />

        <div className="flex-1 p-3.5 flex items-center gap-3">
          {/* Avatar */}
          <button onClick={onOpenProfile} className="flex-shrink-0">
            {profile.avatar_url ? (
              <img src={profile.avatar_url} alt={displayName}
                className="rounded-full object-cover"
                style={{ width: 46, height: 46, border: `2px solid ${clearanceColor}80`, padding: 2 }} />
            ) : (
              <div className="rounded-full flex items-center justify-center font-bold text-sm"
                style={{
                  width: 46, height: 46,
                  background: 'linear-gradient(135deg, #1a1a22, #7f1836)',
                  border: `2px solid ${clearanceColor}80`,
                  color: '#fff8e7',
                  fontFamily: MONO,
                }}>
                {displayName.slice(0, 2).toUpperCase()}
              </div>
            )}
          </button>

          {/* Identity info */}
          <button onClick={onOpenProfile} className="flex-1 min-w-0 text-left">
            <p className="font-semibold text-sm truncate" style={{ color: '#fff8e7' }}>{displayName}</p>
            <p className="text-[11px]" style={{ color: CD_TEXT_DIM, fontFamily: SANS }}>@{profile.username}</p>

            {/* Tags row */}
            <div className="flex items-center gap-1.5 mt-2 flex-wrap">
              {profile.clearance_level && (
                <span className="flex items-center gap-1 text-[8px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full"
                  style={{ background: `${clearanceColor}15`, border: `1px solid ${clearanceColor}30`, color: clearanceColor, fontFamily: MONO }}>
                  <Lock size={8} /> {profile.clearance_level}
                </span>
              )}
              {profile.agency_id && (
                <span className="flex items-center gap-1 text-[8px] font-medium px-2 py-0.5 rounded-full truncate max-w-[120px]"
                  style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.08)', color: CD_TEXT_DIM, fontFamily: MONO }}>
                  <Building2 size={8} /> {profile.agency_id}
                </span>
              )}
              {profile.key_fingerprint ? (
                <span className="flex items-center gap-1 text-[8px] font-bold uppercase px-2 py-0.5 rounded-full"
                  style={{ background: 'rgba(52,211,153,0.1)', border: '1px solid rgba(52,211,153,0.25)', color: CD_GREEN, fontFamily: MONO }}>
                  <Fingerprint size={8} /> E2EE
                </span>
              ) : (
                <span className="flex items-center gap-1 text-[8px] font-medium uppercase px-2 py-0.5 rounded-full"
                  style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.06)', color: CD_TEXT_DIM, fontFamily: MONO }}>
                  <AlertCircle size={8} /> NO-KEY
                </span>
              )}
              {profile.has_voted && (
                <span className="flex items-center gap-1 text-[8px] font-medium px-2 py-0.5 rounded-full"
                  style={{ background: 'rgba(179,25,66,0.1)', border: '1px solid rgba(179,25,66,0.25)', color: '#ffb2c4', fontFamily: MONO }}>
                  <VoteIcon size={8} /> VOTED
                </span>
              )}
            </div>
          </button>

          {/* Action */}
          <div className="flex-shrink-0">
            {status === 'none' && (
              <button onClick={onConnect} disabled={loading}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition-all disabled:opacity-50"
                style={{ background: 'linear-gradient(135deg, #1a1a22, #2a2a35)', border: 'none', color: '#fff8e7', fontFamily: SANS }}>
                {loading ? <Loader2 size={13} className="animate-spin" /> : <><UserPlus size={13} /> Connect</>}
              </button>
            )}
            {status === 'pending_sent' && (
              <div className="flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-medium"
                style={{ background: 'rgba(201,168,76,0.1)', border: '1px solid rgba(201,168,76,0.25)', color: CD_GOLD_LIGHT, fontFamily: SANS }}>
                <Clock size={12} /> Pending
              </div>
            )}
            {status === 'pending_received' && (
              <div className="px-3 py-2 rounded-full text-xs font-bold"
                style={{ background: 'rgba(201,168,76,0.1)', border: '1px solid rgba(201,168,76,0.25)', color: CD_GOLD_LIGHT, fontFamily: SANS }}>
                Review
              </div>
            )}
            {status === 'accepted' && (
              <div className="flex items-center gap-1.5">
                <button onClick={onOpenChat}
                  className="w-10 h-10 rounded-full flex items-center justify-center transition-all hover:scale-105"
                  style={{ background: 'linear-gradient(135deg, #1a1a22, #2a2a35)', border: 'none' }}
                  title="Send message">
                  <MessageCircle size={17} style={{ color: '#fff8e7' }} />
                </button>
              </div>
            )}
            {status === 'declined' && (
              <button onClick={onConnect} disabled={loading}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition-all disabled:opacity-50"
                style={{ background: 'transparent', border: `1px solid ${CD_BORDER}`, color: CD_TEXT_DIM, fontFamily: SANS }}>
                {loading ? <Loader2 size={13} className="animate-spin" /> : <><UserPlus size={13} /> Retry</>}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ── Requests Tab ─────────────────────────────────────── */
function RequestsTab({ requests, profiles, onRespond, actionLoading, onOpenProfile }: {
  requests: ConnectionRow[]; profiles: Profile[];
  onRespond: (id: string, status: 'accepted' | 'declined') => void;
  actionLoading: string | null; onOpenProfile: (p: Profile) => void;
}) {
  if (requests.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 rounded-2xl" style={{ background: CD_PANEL, border: `1px solid ${CD_BORDER}` }}>
        <div className="w-14 h-14 rounded-full flex items-center justify-center mb-4" style={{ background: 'rgba(201,168,76,0.08)' }}>
          <Clock size={24} style={{ color: CD_TEXT_DIM }} />
        </div>
        <p className="text-xs" style={{ color: CD_TEXT_DIM, fontFamily: SANS }}>No pending requests</p>
      </div>
    );
  }
  return (
    <>
      <div className="flex items-center gap-2 mb-4">
        <AlertCircle size={14} style={{ color: CD_GOLD }} />
        <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: CD_GOLD_LIGHT, fontFamily: SANS }}>
          {requests.length} awaiting your review
        </p>
      </div>
      <div className="flex flex-col gap-2.5">
        {requests.map((req) => {
          const requester = profiles.find(p => p.id === req.requester_id);
          if (!requester) return null;
          const displayName = requester.full_legal_name || requester.nickname;
          const clearanceColor = requester.clearance_level ? CLEARANCE_COLORS[requester.clearance_level] ?? CD_CYAN : CD_TEXT_DIM;
          return (
            <div key={req.id} className="overflow-hidden rounded-2xl" style={{ background: 'linear-gradient(135deg, rgba(12,12,16,0.9) 0%, rgba(6,6,8,0.8) 100%)', border: '1px solid rgba(201,168,76,0.2)', fontFamily: SANS }}>
              <div className="flex items-stretch">
                <div style={{ width: 4, background: CD_GOLD, flexShrink: 0, borderRadius: '2px 0 0 2px' }} />
                <div className="flex-1 p-3.5 flex items-center gap-3">
                  <button onClick={() => onOpenProfile(requester)} className="flex-shrink-0">
                    {requester.avatar_url ? (
                      <img src={requester.avatar_url} alt={displayName} className="rounded-full object-cover" style={{ width: 44, height: 44, border: `2px solid ${clearanceColor}80`, padding: 2 }} />
                    ) : (
                      <div className="rounded-full flex items-center justify-center font-bold text-sm" style={{ width: 44, height: 44, background: 'linear-gradient(135deg, #1a1a22, #7f1836)', border: `2px solid ${clearanceColor}80`, color: '#fff8e7', fontFamily: MONO }}>
                        {displayName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </button>
                  <button onClick={() => onOpenProfile(requester)} className="flex-1 min-w-0 text-left">
                    <p className="font-semibold text-sm truncate" style={{ color: '#fff8e7' }}>{displayName}</p>
                    <p className="text-[11px] truncate" style={{ color: CD_TEXT_DIM, fontFamily: SANS }}>@{requester.username}</p>
                    {requester.clearance_level && (
                      <span className="inline-flex items-center gap-1 text-[8px] font-bold uppercase mt-1.5 px-2 py-0.5 rounded-full"
                        style={{ background: `${clearanceColor}15`, border: `1px solid ${clearanceColor}30`, color: clearanceColor, fontFamily: MONO }}>
                        <Lock size={8} /> {requester.clearance_level}
                      </span>
                    )}
                  </button>
                  <div className="flex gap-1.5 flex-shrink-0">
                    <button onClick={() => onRespond(req.id, 'accepted')} disabled={actionLoading === req.id}
                      className="flex items-center gap-1 px-3.5 py-2 rounded-full text-xs font-bold transition-all disabled:opacity-50"
                      style={{ background: 'rgba(52,211,153,0.12)', border: '1px solid rgba(52,211,153,0.3)', color: CD_GREEN, fontFamily: SANS }}>
                      {actionLoading === req.id ? <Loader2 size={13} className="animate-spin" /> : <><Check size={13} /> Accept</>}
                    </button>
                    <button onClick={() => onRespond(req.id, 'declined')} disabled={actionLoading === req.id}
                      className="w-10 h-10 rounded-full flex items-center justify-center transition-all disabled:opacity-50"
                      style={{ background: 'rgba(179,25,66,0.08)', border: '1px solid rgba(179,25,66,0.25)', color: '#ffb2c4' }}>
                      <X size={16} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ── Secure Comms Tab ─────────────────────────────────── */
function CommsTab({ connections, onOpenChat, onOpenProfile }: {
  connections: Profile[]; onOpenChat: (p: Profile) => void; onOpenProfile: (p: Profile) => void;
}) {
  const [search, setSearch] = useState('');
  const visibleConnections = connections.filter(p => {
    const name = p.full_legal_name || p.nickname;
    const query = search.trim().toLowerCase();
    return !query || name.toLowerCase().includes(query) || p.username.toLowerCase().includes(query);
  });

  if (connections.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 rounded-2xl" style={{ background: CD_PANEL, border: `1px solid ${CD_BORDER}` }}>
        <div className="w-14 h-14 rounded-full flex items-center justify-center mb-4" style={{ background: 'rgba(201,168,76,0.08)' }}>
          <MessageCircle size={24} style={{ color: CD_TEXT_DIM }} />
        </div>
        <p className="text-xs text-center px-8" style={{ color: CD_TEXT_DIM, fontFamily: SANS }}>
          No conversations yet — connect with people in Discover to start messaging
        </p>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-2xl" style={{ background: 'linear-gradient(145deg, #0c0c12 0%, #060608 58%, #0a0610 100%)', border: '1px solid rgba(201,168,76,0.25)', boxShadow: '0 18px 50px rgba(0,0,0,0.5)' }}>
      <div className="absolute inset-x-0 top-0 h-1" style={{ background: 'linear-gradient(90deg, #b31942 0 33%, #f5f0df 33% 66%, #1a1a22 66%)' }} />
      <div className="px-4 sm:px-6 pt-6 pb-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.28em]" style={{ color: CD_GOLD, fontFamily: MONO }}>THE CAPITOL DISPATCH</p>
            <h2 className="mt-1 text-2xl font-semibold" style={{ color: '#fff8e7', fontFamily: SERIF }}>Messages</h2>
            <p className="mt-1 text-[11px]" style={{ color: 'rgba(255,255,255,0.55)' }}>Private conversations across the citizen network.</p>
          </div>
          <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full" style={{ background: 'rgba(179,25,66,0.16)', border: '1px solid rgba(201,168,76,0.4)' }}>
            <MessageCircle size={19} style={{ color: CD_GOLD }} />
          </div>
        </div>
        <div className="relative mt-5">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'rgba(255,255,255,0.4)' }} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search your conversations"
            className="w-full rounded-xl py-3 pl-10 pr-4 text-sm outline-none" style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)', color: '#fff8e7', fontFamily: SANS }} />
        </div>
      </div>

      <div className="flex items-center gap-2 px-4 sm:px-6 pb-4">
        <span className="rounded-full px-3 py-1.5 text-[10px] font-bold" style={{ background: 'rgba(179,25,66,0.2)', color: '#ffb2c4', fontFamily: MONO }}>ALL MESSAGES</span>
        <span className="text-[10px]" style={{ color: 'rgba(255,255,255,0.45)', fontFamily: MONO }}>{visibleConnections.length} SECURE THREAD{visibleConnections.length === 1 ? '' : 'S'}</span>
      </div>

      <div className="border-t" style={{ borderColor: 'rgba(255,255,255,0.09)' }}>
        {visibleConnections.map((p, i) => {
          const displayName = p.full_legal_name || p.nickname;
          const clearanceColor = p.clearance_level ? CLEARANCE_COLORS[p.clearance_level] ?? CD_CYAN : CD_TEXT_DIM;
          return (
            <button key={p.id} onClick={() => onOpenChat(p)} className="group flex w-full items-center gap-3 px-4 sm:px-6 py-4 text-left transition-colors hover:bg-white/[0.06]" style={{ borderBottom: '1px solid rgba(255,255,255,0.07)', animation: `cc-fade-in 0.3s ease ${Math.min(i * 0.04, 0.3)}s both` }}>
              <div className="relative flex-shrink-0">
                {p.avatar_url ? <img src={p.avatar_url} alt={displayName} className="h-14 w-14 rounded-full object-cover" style={{ border: `2px solid ${clearanceColor}90`, padding: 2 }} /> : <div className="flex h-14 w-14 items-center justify-center rounded-full text-sm font-bold" style={{ background: 'linear-gradient(135deg, #1a1a22, #7f1836)', border: `2px solid ${clearanceColor}90`, color: '#fff8e7', fontFamily: MONO }}>{displayName.slice(0, 2).toUpperCase()}</div>}
                <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full" style={{ background: CD_GREEN, border: '3px solid #0c1728' }} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-semibold" style={{ color: '#fff8e7' }}>{displayName}</p>
                  {p.key_fingerprint && <ShieldCheck size={13} style={{ color: CD_CYAN, flexShrink: 0 }} />}
                </div>
                <p className="mt-1 truncate text-xs" style={{ color: 'rgba(255,255,255,0.58)' }}>{p.official_title || `@${p.username}`} · Secure channel ready</p>
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-[9px] font-bold uppercase tracking-wider" style={{ color: clearanceColor, fontFamily: MONO }}>{p.clearance_level || 'CITIZEN NETWORK'}</span>
                  <span className="h-1 w-1 rounded-full" style={{ background: 'rgba(255,255,255,0.3)' }} />
                  <span className="text-[9px]" style={{ color: 'rgba(255,255,255,0.4)', fontFamily: MONO }}>E2EE ACTIVE</span>
                </div>
              </div>
              <ChevronRight size={17} className="flex-shrink-0 transition-transform group-hover:translate-x-1" style={{ color: 'rgba(255,255,255,0.35)' }} />
            </button>
          );
        })}
      </div>
      {visibleConnections.length === 0 && <div className="px-6 py-14 text-center"><MessageCircle size={25} className="mx-auto mb-3" style={{ color: CD_TEXT_DIM }} /><p className="text-xs" style={{ color: CD_TEXT_DIM, fontFamily: SANS }}>No conversations match your search</p></div>}
    </div>
  );
}
