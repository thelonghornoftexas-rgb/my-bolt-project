import { useEffect, useState, useCallback, useRef } from 'react';
import {
  ArrowLeft, UserPlus, Check, Clock, X,
  Search, Loader2, Vote as VoteIcon, MessageCircle, Bell, UserCircle, Settings as SettingsIcon,
  ChevronRight, AlertCircle, Sparkles,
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

/* ── Light palette (matches app-wide glassmorphic style) ── */
const PANEL = '#ffffff';
const BORDER = 'rgba(15,23,42,0.08)';
const BORDER_ACCENT = 'rgba(0,102,255,0.20)';
const TEXT = '#102a43';
const TEXT_DIM = '#64748b';
const ACCENT = '#0066ff';
const ACCENT_DARK = '#0052cc';
const ACCENT_SOFT = 'rgba(0,102,255,0.06)';
const TEXT_MUTED = '#94a3b8';
const PANEL_SOFT = '#f1f5f9';
const MONO = "'JetBrains Mono', monospace";
const SERIF = "'Playfair Display', serif";
const RED = '#b31942';
const GREEN = '#10b981';

type Tab = 'directory' | 'requests' | 'comms';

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
    // Optimistic: show the pending state immediately, roll back on failure.
    setConnections(prev => [
      ...prev,
      { id: `optimistic-${uid}`, requester_id: currentUserId ?? '', receiver_id: uid, status: 'pending', created_at: new Date().toISOString() },
    ]);
    const { error } = await sendConnectionRequest(uid);
    if (error) {
      setConnections(prev => prev.filter(c => c.id !== `optimistic-${uid}`));
      setActionError(error);
    } else {
      await loadData();
    }
    setActionLoading(null);
  }

  async function handleRespond(connId: string, status: 'accepted' | 'declined') {
    setActionLoading(connId);
    setActionError(null);
    // Optimistic: apply the status change immediately, roll back on failure.
    const prevConnections = connections;
    if (connId.startsWith('optimistic-')) {
      // Optimistic rows have no server id yet — nothing to reconcile.
      setActionLoading(null);
      return;
    }
    setConnections(prev => prev.map(c => (c.id === connId ? { ...c, status } : c)));
    const { error } = await respondToConnection(connId, status);
    if (error) {
      setConnections(prevConnections);
      setActionError(error);
    } else {
      await loadData();
    }
    setActionLoading(null);
  }

  const otherProfiles = profiles.filter(p => p.id !== currentUserId);

  const filtered = otherProfiles.filter(p => {
    if (search) {
      const q = search.toLowerCase();
      if (!p.nickname.toLowerCase().includes(q) && !p.username.toLowerCase().includes(q) &&
          !(p.full_legal_name ?? '').toLowerCase().includes(q)) return false;
    }
    return true;
  }).sort((a, b) => (a.full_legal_name || a.nickname).localeCompare(b.full_legal_name || b.nickname));

  const pendingReceived = connections.filter(c => c.status === 'pending' && c.receiver_id === currentUserId);
  const acceptedConns = connections.filter(c => c.status === 'accepted');
  const acceptedProfiles = acceptedConns.map(c => {
    const otherId = c.requester_id === currentUserId ? c.receiver_id : c.requester_id;
    return profiles.find(p => p.id === otherId);
  }).filter(Boolean) as Profile[];

  return (
    <div className="fixed inset-0 overflow-y-auto cd-scroll relative bg-gradient-to-b from-slate-50 via-white to-blue-50/60">
      {/* Header */}
      <header
        className="relative flex items-center justify-between px-4 sm:px-5 py-3 sticky top-0 z-30"
        style={{ background: 'rgba(255,255,255,0.85)', backdropFilter: 'blur(12px)', borderBottom: `1px solid ${BORDER}` }}
      >
        <button onClick={onBack}
          className="flex items-center gap-2 rounded-full px-3 py-1.5 transition-colors hover:bg-slate-100"
          style={{ color: TEXT }}>
          <ArrowLeft size={18} style={{ color: ACCENT }} />
          <span className="text-xs font-medium">Back</span>
        </button>
        <div className="flex items-center gap-3">
          {unreadCount > 0 && (
            <span className="flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold"
              style={{ background: 'rgba(0,102,255,0.08)', color: ACCENT_DARK, border: '1px solid rgba(0,102,255,0.2)' }}>
              <Bell size={10} /> {unreadCount}
            </span>
          )}
        </div>
      </header>

      {/* Title block — friendly blue gradient hero */}
      <div className="relative px-4 sm:px-6 py-7 overflow-hidden bg-gradient-to-br from-primary-600 via-primary-500 to-sky-400">
        <div className="absolute -right-8 -top-10 w-44 h-44 rounded-full bg-white/10 pointer-events-none" />
        <div className="absolute right-10 -bottom-14 w-36 h-36 rounded-full bg-white/10 pointer-events-none" />

        <div className="flex flex-col items-start relative">
          <div className="flex items-center gap-2">
            <Sparkles size={13} className="text-white/90" />
            <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/85">
              Connect
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold leading-tight mt-1 text-white">
            Find Your Friends
          </h1>
          <p className="text-xs mt-1.5 text-white/90 max-w-md leading-relaxed">
            {acceptedProfiles.length > 0
              ? `You're connected with ${acceptedProfiles.length} ${acceptedProfiles.length === 1 ? 'person' : 'people'} — say hi or start a conversation.`
              : 'Discover classmates on the voter list and send them a connection request.'}
          </p>
        </div>
      </div>

      {/* Profile + Settings buttons */}
      <div className="flex gap-2 px-3 sm:px-5 py-3 max-w-3xl mx-auto">
        <button onClick={onOpenMyProfile}
          className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all hover:shadow-md"
          style={{ background: ACCENT_SOFT, border: '1px solid rgba(0,102,255,0.18)', color: ACCENT_DARK }}>
          <UserCircle size={16} /> My Profile
        </button>
        <button onClick={onOpenSettings}
          className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all hover:shadow-md"
          style={{ background: PANEL, border: `1px solid ${BORDER}`, color: TEXT }}>
          <SettingsIcon size={16} /> Settings
        </button>
      </div>

      {/* Tabs */}
      <div className="sticky top-[49px] z-20 px-3 sm:px-5 py-2"
        style={{ background: 'rgba(255,255,255,0.85)', backdropFilter: 'blur(12px)', borderBottom: `1px solid ${BORDER}` }}>
        <div className="flex max-w-3xl mx-auto">
          <CDTab active={tab === 'directory'} onClick={() => setTab('directory')} label="Discover" badge={otherProfiles.length} />
          <CDTab active={tab === 'requests'} onClick={() => setTab('requests')} label="Requests" badge={pendingReceived.length} alert={pendingReceived.length > 0} />
          <CDTab active={tab === 'comms'} onClick={() => setTab('comms')} label="Messages" badge={acceptedProfiles.length} />
        </div>
      </div>

      {/* Error banner */}
      {actionError && (
        <div className="fixed top-0 left-0 right-0 z-[70] flex justify-center px-4 pt-3 pointer-events-auto">
          <div className="w-full max-w-sm flex items-center gap-3 px-4 py-3 rounded-2xl" style={{ background: PANEL, border: '1px solid rgba(179,25,66,0.3)', boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>
            <AlertCircle size={16} style={{ color: RED, flexShrink: 0 }} />
            <p className="flex-1 text-xs font-medium" style={{ color: TEXT }}>{actionError}</p>
            <button onClick={() => setActionError(null)} className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center hover:bg-slate-100" style={{ color: TEXT_DIM }}>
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
                <div key={i} className="overflow-hidden rounded-2xl" style={{ background: PANEL, border: `1px solid ${BORDER}` }}>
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
        background: PANEL,
        border: `1px solid ${BORDER_ACCENT}`,
        boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
      }}
      onClick={onView}
    >
      <div className="flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center"
        style={{ background: toast.type === 'request' ? ACCENT_SOFT : 'rgba(16,185,129,0.10)' }}>
        {toast.type === 'request' ? <UserPlus size={15} style={{ color: ACCENT }} /> : <Check size={15} style={{ color: GREEN }} />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: toast.type === 'request' ? ACCENT : GREEN, fontFamily: MONO }}>
          {toast.type === 'request' ? 'NEW CONNECTION REQUEST' : 'CONNECTED'}
        </p>
        <p className="text-sm font-semibold truncate mt-0.5" style={{ color: TEXT }}>{toast.nickname}</p>
      </div>
      <button onClick={(e) => { e.stopPropagation(); onDismiss(); }}
        className="flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center hover:bg-slate-100"
        style={{ color: TEXT_DIM }}>
        <X size={14} />
      </button>
    </div>
  );
}

/* ── Tab Button ───────────────────────────────────────── */
function CDTab({ active, onClick, label, badge, alert }: {
  active: boolean; onClick: () => void; label: string; badge?: number; alert?: boolean;
}) {
  return (
    <button onClick={onClick}
      className="flex-1 py-2.5 px-2 font-bold text-xs flex items-center justify-center gap-2 transition-all relative"
      style={{
        color: active ? ACCENT_DARK : TEXT_DIM,
        borderBottom: active ? `2px solid ${ACCENT}` : `2px solid transparent`,
      }}>
      {label}
      {badge !== undefined && badge > 0 && (
        <span className="min-w-[18px] h-[18px] px-1.5 text-[9px] font-bold flex items-center justify-center rounded-full"
          style={{
            background: alert ? 'rgba(179,25,66,0.12)' : active ? ACCENT_SOFT : 'rgba(15,23,42,0.06)',
            color: alert ? RED : active ? ACCENT_DARK : TEXT_DIM,
            fontFamily: MONO,
            border: `1px solid ${alert ? 'rgba(179,25,66,0.25)' : 'transparent'}`,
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
}: {
  profiles: Profile[]; allCount: number;
  search: string; setSearch: (s: string) => void;
  connStatus: (uid: string) => string;
  onConnect: (uid: string) => void;
  actionLoading: string | null;
  onOpenProfile: (p: Profile) => void;
  onOpenChat: (p: Profile) => void;
}) {
  return (
    <>
      {/* Search */}
      <div className="flex gap-2 mb-4">
        <div className="relative flex-1">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: TEXT_MUTED }} />
          <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search people…"
            aria-label="Search people"
            className="w-full rounded-xl pl-10 pr-4 py-3 text-sm outline-none transition-shadow focus:shadow-md"
            style={{ background: PANEL, border: `1px solid ${BORDER}`, color: TEXT }} />
        </div>
      </div>

      {/* Result count + status */}
      <div className="flex items-center justify-between mb-3">
        <p className="text-[11px]" style={{ color: TEXT_DIM }}>
          <span style={{ color: ACCENT_DARK, fontWeight: 700 }}>{profiles.length}</span> / {allCount} people
        </p>
      </div>

      {/* Directory cards */}
      {profiles.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 rounded-2xl" style={{ background: PANEL, border: `1px solid ${BORDER}` }}>
          <div className="w-14 h-14 rounded-full flex items-center justify-center mb-4"
            style={{ background: ACCENT_SOFT }}>
            <Search size={24} style={{ color: TEXT_DIM }} />
          </div>
          <p className="text-xs" style={{ color: TEXT_DIM }}>
            {search ? 'No matches found' : 'No people here yet'}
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
/* ── Directory Card ── glassmorphic with hover lift ───── */
function DirectoryCard({ profile, status, onConnect, loading, onOpenProfile, onOpenChat, index }: {
  profile: Profile; status: string; onConnect: () => void; loading: boolean;
  onOpenProfile: () => void; onOpenChat: () => void; index: number;
}) {
  const displayName = profile.full_legal_name || profile.nickname;

  return (
    <div
      className="overflow-hidden rounded-2xl transition-all hover:shadow-lg hover:-translate-y-0.5"
      style={{
        background: PANEL,
        border: '1px solid rgba(15,23,42,0.08)',
        boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
        animation: `cc-fade-in 0.3s ease ${Math.min(index * 0.04, 0.4)}s both`,
      }}
    >
      <div className="flex items-stretch">
        {/* Left accent bar */}
        <div style={{ width: 4, background: ACCENT, flexShrink: 0 }} />

        <div className="flex-1 p-3.5 flex items-center gap-3">
          {/* Avatar */}
          <button onClick={onOpenProfile} className="flex-shrink-0 transition-transform hover:scale-105">
            {profile.avatar_url ? (
              <img src={profile.avatar_url} alt={displayName}
                loading="lazy" decoding="async"
                className="rounded-full object-cover"
                style={{ width: 46, height: 46, border: '2px solid rgba(0,102,255,0.35)', padding: 2 }} />
            ) : (
              <div className="rounded-full flex items-center justify-center font-bold text-sm"
                style={{
                  width: 46, height: 46,
                  background: 'linear-gradient(135deg, #102a43, #0066ff)',
                  border: '2px solid rgba(0,102,255,0.35)',
                  color: '#ffffff',
                  fontFamily: MONO,
                }}>
                {displayName.slice(0, 2).toUpperCase()}
              </div>
            )}
          </button>

          {/* Identity info */}
          <button onClick={onOpenProfile} className="flex-1 min-w-0 text-left">
            <p className="font-semibold text-sm truncate" style={{ color: TEXT }}>{displayName}</p>
            <p className="text-[11px]" style={{ color: TEXT_DIM }}>@{profile.username}</p>

            {/* Tags row */}
            <div className="flex items-center gap-1.5 mt-2 flex-wrap">
              {profile.has_voted && (
                <span className="flex items-center gap-1 text-[8px] font-medium px-2 py-0.5 rounded-full"
                  style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.2)', color: GREEN, fontFamily: MONO }}>
                  <VoteIcon size={8} /> VOTED
                </span>
              )}
            </div>
          </button>

          {/* Action */}
          <div className="flex-shrink-0">
            {status === 'none' && (
              <button onClick={onConnect} disabled={loading}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition-all hover:shadow-md disabled:opacity-50"
                style={{ background: 'linear-gradient(135deg, #0066ff, #0052cc)', color: '#ffffff' }}>
                {loading ? <Loader2 size={13} className="animate-spin" /> : <><UserPlus size={13} /> Connect</>}
              </button>
            )}
            {status === 'pending_sent' && (
              <div className="flex items-center gap-1.5 px-3 py-2 rounded-full text-xs font-medium"
                style={{ background: ACCENT_SOFT, border: '1px solid rgba(0,102,255,0.18)', color: ACCENT_DARK }}>
                <Clock size={12} /> Pending
              </div>
            )}
            {status === 'pending_received' && (
              <div className="px-3 py-2 rounded-full text-xs font-bold"
                style={{ background: ACCENT_SOFT, border: '1px solid rgba(0,102,255,0.18)', color: ACCENT_DARK }}>
                Review
              </div>
            )}
            {status === 'accepted' && (
              <button onClick={onOpenChat}
                className="w-10 h-10 rounded-full flex items-center justify-center transition-all hover:scale-110 hover:shadow-lg"
                style={{ background: 'linear-gradient(135deg, #0066ff, #0052cc)' }}
                title="Send message">
                <MessageCircle size={17} style={{ color: '#ffffff' }} />
              </button>
            )}
            {status === 'declined' && (
              <button onClick={onConnect} disabled={loading}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition-all hover:shadow-md disabled:opacity-50"
                style={{ background: 'transparent', border: `1px solid ${BORDER}`, color: TEXT_DIM }}>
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
      <div className="flex flex-col items-center justify-center py-20 rounded-2xl" style={{ background: PANEL, border: `1px solid ${BORDER}` }}>
        <div className="w-14 h-14 rounded-full flex items-center justify-center mb-4" style={{ background: ACCENT_SOFT }}>
          <Clock size={24} style={{ color: TEXT_DIM }} />
        </div>
        <p className="text-xs" style={{ color: TEXT_DIM }}>No pending requests</p>
      </div>
    );
  }
  return (
    <>
      <div className="flex items-center gap-2 mb-4">
        <AlertCircle size={14} style={{ color: ACCENT }} />
        <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: ACCENT_DARK }}>
          {requests.length} awaiting your review
        </p>
      </div>
      <div className="flex flex-col gap-2.5">
        {requests.map((req, i) => {
          const requester = profiles.find(p => p.id === req.requester_id);
          if (!requester) return null;
          const displayName = requester.full_legal_name || requester.nickname;
          return (
            <div key={req.id} className="overflow-hidden rounded-2xl transition-all hover:shadow-lg"
              style={{ background: PANEL, border: '1px solid rgba(0,102,255,0.15)', boxShadow: '0 2px 8px rgba(15,23,42,0.04)', animation: `cc-fade-in 0.3s ease ${Math.min(i * 0.04, 0.3)}s both` }}>
              <div className="flex items-stretch">
                <div style={{ width: 4, background: ACCENT, flexShrink: 0 }} />
                <div className="flex-1 p-3.5 flex items-center gap-3">
                  <button onClick={() => onOpenProfile(requester)} className="flex-shrink-0 transition-transform hover:scale-105">
                    {requester.avatar_url ? (
                      <img src={requester.avatar_url} alt={displayName} loading="lazy" decoding="async" className="rounded-full object-cover" style={{ width: 44, height: 44, border: '2px solid rgba(0,102,255,0.35)', padding: 2 }} />
                    ) : (
                      <div className="rounded-full flex items-center justify-center font-bold text-sm" style={{ width: 44, height: 44, background: 'linear-gradient(135deg, #102a43, #0066ff)', border: '2px solid rgba(0,102,255,0.35)', color: '#ffffff', fontFamily: MONO }}>
                        {displayName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </button>
                  <button onClick={() => onOpenProfile(requester)} className="flex-1 min-w-0 text-left">
                    <p className="font-semibold text-sm truncate" style={{ color: TEXT }}>{displayName}</p>
                    <p className="text-[11px] truncate" style={{ color: TEXT_DIM }}>@{requester.username}</p>
                  </button>
                  <div className="flex gap-1.5 flex-shrink-0">
                    <button onClick={() => onRespond(req.id, 'accepted')} disabled={actionLoading === req.id}
                      className="flex items-center gap-1 px-3.5 py-2 rounded-full text-xs font-bold transition-all hover:shadow-md disabled:opacity-50"
                      style={{ background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.25)', color: GREEN }}>
                      {actionLoading === req.id ? <Loader2 size={13} className="animate-spin" /> : <><Check size={13} /> Accept</>}
                    </button>
                    <button onClick={() => onRespond(req.id, 'declined')} disabled={actionLoading === req.id}
                      className="w-10 h-10 rounded-full flex items-center justify-center transition-all hover:shadow-md disabled:opacity-50"
                      style={{ background: 'rgba(179,25,66,0.06)', border: '1px solid rgba(179,25,66,0.2)', color: RED }}>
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

/* ── Secure Comms Tab ── premium conversation list ────── */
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
      <div className="flex flex-col items-center justify-center py-20 rounded-2xl" style={{ background: PANEL, border: `1px solid ${BORDER}` }}>
        <div className="w-14 h-14 rounded-full flex items-center justify-center mb-4" style={{ background: ACCENT_SOFT }}>
          <MessageCircle size={24} style={{ color: TEXT_DIM }} />
        </div>
        <p className="text-xs text-center px-8" style={{ color: TEXT_DIM }}>
          No conversations yet — connect with people in Discover to start messaging
        </p>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-2xl" style={{ background: PANEL, border: `1px solid ${BORDER}`, boxShadow: '0 8px 32px rgba(15,23,42,0.08)' }}>
      {/* Top accent */}
      <div className="absolute inset-x-0 top-0 h-1" style={{ background: 'linear-gradient(90deg, #0066ff, #3385ff)' }} />
      <div className="px-4 sm:px-6 pt-6 pb-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em]" style={{ color: ACCENT }}>Messages</p>
            <h2 className="mt-1 text-2xl font-semibold text-slate-800">Your conversations</h2>
            <p className="mt-1 text-[11px] text-slate-400">Private chats with people you're connected with.</p>
          </div>
          <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full" style={{ background: ACCENT_SOFT, border: '1px solid rgba(0,102,255,0.18)' }}>
            <MessageCircle size={19} style={{ color: ACCENT }} />
          </div>
        </div>
        <div className="relative mt-5">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: TEXT_MUTED }} />
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search your conversations"
            className="w-full rounded-xl py-3 pl-10 pr-4 text-sm outline-none transition-shadow focus:shadow-md"
            style={{ background: PANEL_SOFT, border: '1px solid rgba(15,23,42,0.10)', color: TEXT }} />
        </div>
      </div>

      <div className="flex items-center gap-2 px-4 sm:px-6 pb-4">
        <span className="rounded-full px-3 py-1.5 text-[10px] font-bold" style={{ background: ACCENT_SOFT, color: ACCENT_DARK, fontFamily: MONO }}>ALL MESSAGES</span>
        <span className="text-[10px] text-slate-400">{visibleConnections.length} conversation{visibleConnections.length === 1 ? '' : 's'}</span>
      </div>

      <div className="border-t" style={{ borderColor: BORDER }}>
        {visibleConnections.map((p, i) => {
          const displayName = p.full_legal_name || p.nickname;
          return (
            <button key={p.id} onClick={() => onOpenChat(p)} className="group flex w-full items-center gap-3 px-4 sm:px-6 py-4 text-left transition-colors hover:bg-slate-50"
              style={{ borderBottom: `1px solid ${BORDER}`, animation: `cc-fade-in 0.3s ease ${Math.min(i * 0.04, 0.3)}s both` }}>
              <div className="relative flex-shrink-0">
                {p.avatar_url ? <img src={p.avatar_url} alt={displayName} loading="lazy" decoding="async" className="h-14 w-14 rounded-full object-cover" style={{ border: '2px solid rgba(0,102,255,0.35)', padding: 2 }} /> : <div className="flex h-14 w-14 items-center justify-center rounded-full text-sm font-bold" style={{ background: 'linear-gradient(135deg, #102a43, #0066ff)', border: '2px solid rgba(0,102,255,0.35)', color: '#ffffff', fontFamily: MONO }}>{displayName.slice(0, 2).toUpperCase()}</div>}
                <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full" style={{ background: GREEN, border: '3px solid #ffffff' }} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold" style={{ color: TEXT }}>{displayName}</p>
                <p className="mt-1 truncate text-xs text-slate-400">{p.official_title || `@${p.username}`}</p>
              </div>
              <ChevronRight size={17} className="flex-shrink-0 transition-transform group-hover:translate-x-1" style={{ color: TEXT_MUTED }} />
            </button>
          );
        })}
      </div>
      {visibleConnections.length === 0 && <div className="px-6 py-14 text-center"><MessageCircle size={25} className="mx-auto mb-3" style={{ color: TEXT_DIM }} /><p className="text-xs" style={{ color: TEXT_DIM }}>No conversations match your search</p></div>}
    </div>
  );
}
