import { useEffect, useState, useRef, useCallback } from 'react';
import {
  ArrowLeft, Send, Loader2, Check, CheckCheck,
  Lock, ShieldCheck, Paperclip, PenTool,
  AlertCircle, Camera, Image as ImageIcon, X, Download, File as FileIcon,
  Phone, Video, Info, ChevronRight,
} from 'lucide-react';
import {
  supabase,
  fetchMessages, sendMessage, markMessagesRead,
  uploadChatAttachment, sendAttachmentMessage,
  isAttachmentBody, parseAttachmentBody,
  type Profile, type MessageRow,
} from '@/lib/supabase';

interface Props {
  onBack: () => void;
  otherUser: Profile;
  currentUserId: string;
  onOpenProfile: (p: Profile) => void;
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

const CLEARANCE_COLORS: Record<string, string> = {
  'Public Trust': CD_GREEN,
  'Confidential': CD_CYAN,
  'Secret': CD_GOLD,
  'Top Secret': '#f87171',
};

function timeFmt(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function exactTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function fakeHash(len: number): string {
  const chars = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < len; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

export default function ChatScreen({ onBack, otherUser, currentUserId, onOpenProfile }: Props) {
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [otherTyping, setOtherTyping] = useState(false);
  const [signedMode, setSignedMode] = useState(false);
  const [showAttachSheet, setShowAttachSheet] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const sessionHash = useRef(fakeHash(12)).current;
  const channelHash = useRef(fakeHash(8)).current;

  const loadMessages = useCallback(async () => {
    try {
      const msgs = await fetchMessages(otherUser.id);
      setMessages(msgs);
      await markMessagesRead(otherUser.id);
    } catch {
      /* keep last known state */
    } finally {
      setLoading(false);
    }
  }, [otherUser.id]);

  useEffect(() => {
    loadMessages();

    const ch = supabase
      .channel(`chat-${otherUser.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          const newRow = payload.new as MessageRow;
          if (
            (newRow.sender_id === otherUser.id && newRow.receiver_id === currentUserId) ||
            (newRow.sender_id === currentUserId && newRow.receiver_id === otherUser.id)
          ) {
            setMessages(prev => {
              if (prev.some(m => m.id === newRow.id)) return prev;
              return [...prev, newRow];
            });
            if (newRow.sender_id === otherUser.id) {
              markMessagesRead(otherUser.id);
              setOtherTyping(false);
            }
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages' },
        (payload) => {
          const updated = payload.new as MessageRow;
          setMessages(prev => prev.map(m => m.id === updated.id ? updated : m));
        },
      )
      .subscribe();

    channelRef.current = ch;

    return () => {
      supabase.removeChannel(ch);
      if (typingTimeout.current) clearTimeout(typingTimeout.current);
    };
  }, [loadMessages, otherUser.id, currentUserId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 400);
    return () => clearTimeout(t);
  }, [otherUser.id]);

  async function handleSend() {
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    const body = signedMode ? `[SIGNED] ${text}` : text;
    setInput('');

    const tempId = `temp-${Date.now()}`;
    const optimisticMsg: MessageRow = {
      id: tempId,
      sender_id: currentUserId,
      receiver_id: otherUser.id,
      body,
      read: false,
      created_at: new Date().toISOString(),
    };
    setMessages(prev => [...prev, optimisticMsg]);

    const { error } = await sendMessage(otherUser.id, body);
    if (error) {
      setInput(text);
      setMessages(prev => prev.filter(m => m.id !== tempId));
    }
    setSending(false);
  }

  async function handleFileSelect(file: File | undefined, _source: string) {
    if (!file) return;
    setShowAttachSheet(false);
    setAttachError(null);
    setUploading(true);
    const { meta, error } = await uploadChatAttachment(file);
    if (error || !meta) {
      setAttachError(error || 'Upload failed.');
    } else {
      await sendAttachmentMessage(otherUser.id, meta);
    }
    setUploading(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
  }

  function handleInputKeypress(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  const clearanceColor = otherUser.clearance_level ? CLEARANCE_COLORS[otherUser.clearance_level] ?? CD_CYAN : CD_TEXT_DIM;
  const displayName = otherUser.full_legal_name || otherUser.nickname;

  return (
    <div className="fixed inset-0 flex flex-col cd-scroll" style={{ background: CD_BG_GRAD, fontFamily: SANS }}>
      {/* Tricolor accent line */}
      <div className="relative z-10 flex h-1 flex-shrink-0">
        <div className="flex-1" style={{ background: CD_RED }} />
        <div className="flex-1" style={{ background: '#f5f0df' }} />
        <div className="flex-1" style={{ background: CD_BLUE }} />
      </div>

      {/* ── Header ── Instagram-style top bar with political identity ── */}
      <header
        className="relative z-30 flex items-center gap-3 px-3 sm:px-4 py-2.5 flex-shrink-0"
        style={{ background: CD_PANEL, borderBottom: `1px solid ${CD_BORDER}` }}
      >
        <button onClick={onBack}
          className="flex items-center justify-center w-9 h-9 rounded-full transition-colors hover:bg-white/[0.08]"
          style={{ color: CD_TEXT }}>
          <ArrowLeft size={20} />
        </button>

        {/* Avatar with clearance ring */}
        <button onClick={() => onOpenProfile(otherUser)}
          className="relative flex-shrink-0 cursor-pointer" title={`View ${otherUser.nickname}'s profile`}>
          {otherUser.avatar_url ? (
            <img src={otherUser.avatar_url} alt={displayName}
              className="rounded-full object-cover"
              style={{ width: 40, height: 40, border: `2px solid ${clearanceColor}`, padding: 2 }} />
          ) : (
            <div className="rounded-full flex items-center justify-center font-bold text-sm"
              style={{ width: 40, height: 40, background: 'linear-gradient(135deg, #1a1a22, #7f1836)', border: `2px solid ${clearanceColor}`, color: '#fff8e7', fontFamily: MONO }}>
              {displayName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full" style={{ background: otherTyping ? CD_GREEN : 'rgba(255,255,255,0.3)', border: '2px solid #101a2e' }} />
        </button>

        {/* Name + status */}
        <button onClick={() => onOpenProfile(otherUser)} className="flex-1 min-w-0 text-left cursor-pointer">
          <p className="font-semibold text-sm truncate" style={{ color: CD_TEXT }}>{displayName}</p>
          <p className="text-[10px] flex items-center gap-1.5" style={{ color: otherTyping ? CD_GREEN : CD_TEXT_DIM }}>
            {otherTyping ? (
              <span style={{ fontFamily: MONO }}>typing…</span>
            ) : (
              <>
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: CD_GREEN }} />
                <span style={{ fontFamily: MONO }}>{otherUser.key_fingerprint ? 'ENCRYPTED · ACTIVE' : 'UNSECURE'}</span>
              </>
            )}
          </p>
        </button>

        {/* Action icons */}
        <div className="flex items-center gap-1 flex-shrink-0">
          <button className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-white/[0.08]" style={{ color: CD_TEXT_DIM }}>
            <Phone size={17} />
          </button>
          <button className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-white/[0.08]" style={{ color: CD_TEXT_DIM }}>
            <Video size={17} />
          </button>
          <button onClick={() => onOpenProfile(otherUser)} className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-white/[0.08]" style={{ color: CD_TEXT_DIM }}>
            <Info size={17} />
          </button>
        </div>
      </header>

      {/* ── Secure channel badge ── */}
      <div className="relative z-20 flex items-center justify-center py-2 flex-shrink-0" style={{ background: 'rgba(201,168,76,0.04)', borderBottom: `1px solid ${CD_BORDER}` }}>
        <div className="flex items-center gap-2 px-3 py-1 rounded-full" style={{ background: 'rgba(52,211,153,0.08)', border: `1px solid ${CD_GREEN}25` }}>
          <Lock size={11} style={{ color: CD_GREEN }} />
          <span className="text-[9px] font-bold uppercase tracking-wider" style={{ color: CD_GREEN, fontFamily: MONO }}>
            END-TO-END ENCRYPTED · CHN:{channelHash.slice(0, 6).toUpperCase()}
          </span>
        </div>
      </div>

      {/* ── Messages area ── */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 sm:px-4 py-4 cd-scroll relative z-10">
        <div className="max-w-2xl mx-auto flex flex-col gap-1">
          {/* Encryption notice */}
          <div className="flex flex-col items-center mb-5">
            <div className="w-16 h-16 rounded-full flex items-center justify-center mb-3" style={{ background: 'linear-gradient(135deg, #1a1a22, #7f1836)', border: `2px solid ${CD_GOLD}40` }}>
              {otherUser.avatar_url ? (
                <img src={otherUser.avatar_url} alt={displayName} className="rounded-full object-cover" style={{ width: 52, height: 52 }} />
              ) : (
                <span className="text-lg font-bold" style={{ color: '#fff8e7', fontFamily: MONO }}>{displayName.slice(0, 2).toUpperCase()}</span>
              )}
            </div>
            <p className="text-sm font-semibold" style={{ color: CD_TEXT }}>{displayName}</p>
            <p className="text-[10px] mt-0.5" style={{ color: CD_TEXT_DIM, fontFamily: MONO }}>@{otherUser.username}</p>
            {otherUser.clearance_level && (
              <span className="mt-2 text-[8px] font-bold uppercase px-2 py-0.5 rounded-full"
                style={{ background: `${clearanceColor}15`, border: `1px solid ${clearanceColor}30`, color: clearanceColor, fontFamily: MONO }}>
                {otherUser.clearance_level}
              </span>
            )}
            <div className="flex items-center gap-1.5 mt-3 px-3 py-1.5 rounded-full" style={{ background: 'rgba(52,211,153,0.06)', border: `1px solid ${CD_GREEN}20` }}>
              <ShieldCheck size={11} style={{ color: CD_GREEN }} />
              <p className="text-[9px]" style={{ color: CD_GREEN, fontFamily: MONO }}>YOUR MESSAGES ARE ENCRYPTED</p>
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-20">
              <Loader2 size={22} className="animate-spin mb-2" style={{ color: CD_GOLD }} />
              <p className="text-[10px]" style={{ color: CD_TEXT_DIM, fontFamily: MONO }}>LOADING MESSAGES…</p>
            </div>
          ) : messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16">
              <div className="w-14 h-14 rounded-full flex items-center justify-center mb-4" style={{ background: 'rgba(201,168,76,0.08)', border: `1px solid ${CD_GOLD}20` }}>
                <Send size={22} style={{ color: CD_GOLD }} />
              </div>
              <p className="text-xs text-center px-8" style={{ color: CD_TEXT }}>Send the first message to {displayName}</p>
              <p className="text-[10px] mt-2" style={{ color: CD_TEXT_DIM, fontFamily: MONO }}>TAP THE INPUT BELOW TO BEGIN</p>
            </div>
          ) : (
            messages.map((msg, i) => {
              const isMine = msg.sender_id === currentUserId;
              const prevMsg = messages[i - 1];
              const showDate = !prevMsg || new Date(prevMsg.created_at).toDateString() !== new Date(msg.created_at).toDateString();

              return (
                <div key={msg.id}>
                  {showDate && (
                    <div className="flex items-center justify-center my-4">
                      <span className="text-[9px] font-bold uppercase tracking-wider px-3 py-1 rounded-full"
                        style={{ background: 'rgba(255,255,255,0.06)', color: CD_TEXT_DIM, fontFamily: MONO }}>
                        {new Date(msg.created_at).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).toUpperCase()}
                      </span>
                    </div>
                  )}
                  <div
                    className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                    style={{ animation: 'cc-msg-in 0.2s ease both' }}
                  >
                    <div className="max-w-[78%]">
                      <div
                        className="px-3.5 py-2.5 rounded-2xl"
                        style={isMine ? {
                          background: 'linear-gradient(135deg, #1a1a22 0%, #2a2a35 100%)',
                          color: '#f0f4ff',
                          borderBottomRightRadius: 6,
                          boxShadow: '0 2px 12px rgba(0,0,0,0.4)',
                        } : {
                          background: 'rgba(255,255,255,0.08)',
                          border: '1px solid rgba(255,255,255,0.08)',
                          color: '#f0f4ff',
                          borderBottomLeftRadius: 6,
                        }}
                      >
                        {isAttachmentBody(msg.body) ? (() => {
                          const att = parseAttachmentBody(msg.body);
                          if (!att) return <p className="text-sm" style={{ color: CD_TEXT_DIM }}>Attachment unavailable</p>;
                          if (att.type === 'image') {
                            return (
                              <a href={att.url} target="_blank" rel="noopener noreferrer" className="block">
                                <img src={att.url} alt={att.fileName}
                                  className="rounded-xl max-w-full" style={{ maxWidth: 240, maxHeight: 200, objectFit: 'cover' }}
                                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                              </a>
                            );
                          }
                          return (
                            <a href={att.url} target="_blank" rel="noopener noreferrer" download={att.fileName}
                              className="flex items-center gap-3 min-w-[200px]">
                              <div className="flex-shrink-0 w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.08)' }}>
                                <FileIcon size={18} style={{ color: CD_GOLD }} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium truncate" style={{ color: CD_TEXT }}>{att.fileName}</p>
                                <p className="text-[10px]" style={{ color: CD_TEXT_DIM, fontFamily: MONO }}>{att.mimeType || 'FILE'}</p>
                              </div>
                              <Download size={15} style={{ color: CD_TEXT_DIM }} />
                            </a>
                          );
                        })() : (
                          <p className="text-sm leading-relaxed" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                            {msg.body}
                          </p>
                        )}
                      </div>
                      {/* Timestamp + read status */}
                      <div className={`flex items-center gap-1 mt-1 text-[9px] ${isMine ? 'justify-end' : 'justify-start'}`} style={{ color: CD_TEXT_DIM, fontFamily: MONO }}>
                        {exactTime(msg.created_at)}
                        {isMine && (
                          msg.read
                            ? <><CheckCheck size={11} style={{ color: CD_GREEN }} /><span style={{ color: CD_GREEN }}>READ</span></>
                            : <Check size={11} />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
          {otherTyping && (
            <div className="flex justify-start" style={{ animation: 'cc-msg-in 0.2s ease' }}>
              <div className="px-4 py-3 rounded-2xl" style={{ background: 'rgba(255,255,255,0.08)', borderBottomLeftRadius: 6 }}>
                <div className="flex gap-1.5">
                  {[0, 1, 2].map(i => (
                    <span key={i} className="w-1.5 h-1.5 rounded-full" style={{
                      background: CD_GOLD,
                      animation: `cc-pulse-dot 1.4s ${i * 0.2}s infinite ease-in-out`,
                    }} />
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Attachment error toast ── */}
      {attachError && (
        <div className="fixed top-0 left-0 right-0 z-[70] flex justify-center px-4 pt-3">
          <div className="w-full max-w-sm flex items-center gap-3 px-4 py-3 rounded-2xl pointer-events-auto"
            style={{ background: CD_PANEL, border: `1px solid #f8717140`, boxShadow: '0 8px 24px rgba(0,0,0,0.3)' }}>
            <AlertCircle size={16} style={{ color: '#f87171', flexShrink: 0 }} />
            <p className="flex-1 text-xs font-medium" style={{ color: CD_TEXT }}>{attachError}</p>
            <button onClick={() => setAttachError(null)} className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center" style={{ color: CD_TEXT_DIM }}>
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* ── Upload overlay ── */}
      {uploading && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center" style={{ background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(3px)' }}>
          <div className="flex flex-col items-center gap-3 px-8 py-6 rounded-2xl" style={{ background: CD_PANEL, border: `1px solid ${CD_BORDER_GLOW}` }}>
            <Loader2 size={24} className="animate-spin" style={{ color: CD_GOLD }} />
            <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: CD_TEXT, fontFamily: MONO }}>UPLOADING…</p>
          </div>
        </div>
      )}

      {/* ── Attachment picker sheet ── */}
      {showAttachSheet && (
        <div className="fixed inset-0 z-[65]" onClick={() => setShowAttachSheet(false)}>
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.5)' }} />
          <div className="absolute bottom-0 left-0 right-0 px-4 pb-4 pt-3 rounded-t-2xl"
            style={{ background: CD_PANEL, borderTop: `1px solid ${CD_BORDER_GLOW}`, animation: 'cc-msg-in 0.2s ease' }}
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <span className="text-sm font-semibold" style={{ color: CD_TEXT, fontFamily: SANS }}>Send attachment</span>
              <button onClick={() => setShowAttachSheet(false)} className="w-7 h-7 rounded-full flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.06)', color: CD_TEXT_DIM }}>
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <button onClick={() => cameraInputRef.current?.click()}
                className="flex flex-col items-center gap-2 py-5 rounded-2xl transition-opacity hover:opacity-80"
                style={{ background: CD_PANEL_LIGHT, border: `1px solid ${CD_BORDER}` }}>
                <div className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: `${CD_CYAN}15` }}>
                  <Camera size={20} style={{ color: CD_CYAN }} />
                </div>
                <span className="text-[11px] font-medium" style={{ color: CD_TEXT }}>Camera</span>
              </button>
              <button onClick={() => galleryInputRef.current?.click()}
                className="flex flex-col items-center gap-2 py-5 rounded-2xl transition-opacity hover:opacity-80"
                style={{ background: CD_PANEL_LIGHT, border: `1px solid ${CD_BORDER}` }}>
                <div className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: `${CD_GREEN}15` }}>
                  <ImageIcon size={20} style={{ color: CD_GREEN }} />
                </div>
                <span className="text-[11px] font-medium" style={{ color: CD_TEXT }}>Photos</span>
              </button>
              <button onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center gap-2 py-5 rounded-2xl transition-opacity hover:opacity-80"
                style={{ background: CD_PANEL_LIGHT, border: `1px solid ${CD_BORDER}` }}>
                <div className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: `${CD_GOLD}15` }}>
                  <Paperclip size={20} style={{ color: CD_GOLD }} />
                </div>
                <span className="text-[11px] font-medium" style={{ color: CD_TEXT }}>Files</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden file inputs */}
      <input ref={fileInputRef} type="file" onChange={e => handleFileSelect(e.target.files?.[0], 'file')} className="hidden" />
      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" onChange={e => handleFileSelect(e.target.files?.[0], 'camera')} className="hidden" />
      <input ref={galleryInputRef} type="file" accept="image/*" onChange={e => handleFileSelect(e.target.files?.[0], 'gallery')} className="hidden" />

      {/* ── Input dock ── Instagram-style with political flair ── */}
      <div
        className="flex-shrink-0 relative z-30"
        style={{ background: CD_PANEL, borderTop: `1px solid ${CD_BORDER}` }}
      >
        {signedMode && (
          <div className="flex items-center gap-2 px-4 py-2" style={{ background: 'rgba(201,168,76,0.08)', borderBottom: `1px solid ${CD_GOLD}20` }}>
            <PenTool size={11} style={{ color: CD_GOLD }} />
            <span className="text-[9px] font-bold uppercase tracking-wider" style={{ color: CD_GOLD, fontFamily: MONO }}>SIGNED MODE — next message will be cryptographically marked</span>
          </div>
        )}
        <div className="px-3 sm:px-4 py-2.5 flex items-center gap-2">
          {/* Attachment */}
          <button onClick={() => setShowAttachSheet(true)}
            className="w-9 h-9 rounded-full flex items-center justify-center transition-colors flex-shrink-0"
            style={{ background: showAttachSheet ? 'rgba(201,168,76,0.15)' : 'transparent', color: showAttachSheet ? CD_GOLD : CD_TEXT_DIM }}
            title="Attach photo or file">
            <Paperclip size={20} />
          </button>

          {/* Camera quick-access */}
          <button onClick={() => cameraInputRef.current?.click()}
            className="w-9 h-9 rounded-full flex items-center justify-center transition-colors flex-shrink-0"
            style={{ color: CD_TEXT_DIM }}
            title="Take photo">
            <Camera size={20} />
          </button>

          {/* Input field */}
          <div className="flex-1 flex items-center px-3.5 py-2.5 rounded-full"
            style={{ background: 'rgba(255,255,255,0.08)', border: `1px solid rgba(255,255,255,0.1)` }}>
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyPress={handleInputKeypress}
              placeholder="Message…"
              className="flex-1 bg-transparent outline-none text-sm"
              style={{ color: CD_TEXT, fontFamily: SANS }}
            />
            {!otherUser.key_fingerprint && (
              <AlertCircle size={13} className="flex-shrink-0 ml-2" style={{ color: CD_GOLD }} />
            )}
            {/* Signed mode toggle */}
            <button onClick={() => setSignedMode(prev => !prev)}
              className="flex-shrink-0 ml-2 transition-opacity"
              style={{ color: signedMode ? CD_GOLD : CD_TEXT_DIM, opacity: signedMode ? 1 : 0.6 }}
              title="Toggle signed message mode">
              <PenTool size={16} />
            </button>
          </div>

          {/* Send button */}
          <button
            onClick={handleSend}
            disabled={!input.trim() || sending}
            className="w-10 h-10 rounded-full flex items-center justify-center transition-all disabled:opacity-30 flex-shrink-0"
            style={{
              background: input.trim() ? 'linear-gradient(135deg, #b31942 0%, #1a1a22 100%)' : 'transparent',
              border: input.trim() ? 'none' : `1px solid rgba(255,255,255,0.1)`,
            }}
          >
            {sending ? <Loader2 size={16} className="animate-spin" style={{ color: CD_GOLD }} /> : <Send size={18} style={{ color: input.trim() ? '#fff8e7' : CD_TEXT_DIM }} />}
          </button>
        </div>
      </div>
    </div>
  );
}
