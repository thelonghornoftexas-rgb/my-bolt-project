import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Volume2, Radio, Mic, MessageSquare,
  Loader2, Sparkles, X,
} from 'lucide-react';
import { nandi, nandiConversation, type VotingStep, type ChatMessage } from '@/lib/nandiVoice';

interface Props {
  step: VotingStep;
  stuckThresholdMs?: number;
}

interface Position { x: number; y: number; }

type ConversationState = 'idle' | 'listening' | 'thinking' | 'speaking';

const STORAGE_KEY = 'nandi-button-pos';

const CYAN = '#00F0FF';
const INDIGO = '#6366F1';

function clampPosition(pos: Position, w: number, h: number): Position {
  const m = 8;
  return {
    x: Math.max(m, Math.min(pos.x, window.innerWidth - w - m)),
    y: Math.max(m, Math.min(pos.y, window.innerHeight - h - m)),
  };
}

function loadPosition(): Position | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw);
    if (typeof p.x === 'number' && typeof p.y === 'number') return p;
  } catch { /* ignore */ }
  return null;
}

function savePosition(pos: Position) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(pos)); } catch { /* ignore */ }
}

export default function NandiVoiceGuide({ step, stuckThresholdMs = 8000 }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [showIndicator, setShowIndicator] = useState(false);
  const [pos, setPos] = useState<Position>(() => loadPosition() ?? { x: 16, y: 16 });
  const [dragging, setDragging] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [convState, setConvState] = useState<ConversationState>('idle');
  const [transcript, setTranscript] = useState('');
  const [convMode, setConvMode] = useState(false);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [textInput, setTextInput] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [supported, setSupported] = useState(true);

  const lastInteractionRef = useRef(Date.now());
  const stuckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speakingPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const prevStepRef = useRef('');
  const dragStartRef = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);
  const movedRef = useRef(false);
  const btnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    nandi.init();
    nandiConversation.init();
    const hasSR = typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);
    setSupported(!!hasSR);
  }, []);

  useEffect(() => {
    const unsub = nandiConversation.onStateChange((s, t) => {
      setConvState(s);
      if (t) setTranscript(t);
      if (s === 'idle' || s === 'listening') setTranscript('');
    });
    return () => { unsub(); };
  }, []);

  useEffect(() => {
    const unsub = nandiConversation.onHistoryChange(setChatHistory);
    return () => { unsub(); };
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [chatHistory, convState]);

  useEffect(() => {
    const onResize = () => {
      if (btnRef.current) {
        const rect = btnRef.current.getBoundingClientRect();
        setPos(prev => clampPosition(prev, rect.width, rect.height));
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const resetStuckTimer = useCallback(() => {
    lastInteractionRef.current = Date.now();
    if (stuckTimerRef.current) clearTimeout(stuckTimerRef.current);
    stuckTimerRef.current = setTimeout(() => {
      if (nandi.isEnabled() && !convMode) {
        nandi.announceStuck();
        setShowIndicator(true);
      }
    }, stuckThresholdMs);
  }, [stuckThresholdMs, convMode]);

  useEffect(() => {
    if (prevStepRef.current === step) return;
    prevStepRef.current = step;
    nandiConversation.setStep(step);
    // Nandi stays silent on the ballot step — the voter needs quiet
    // to make their choice. No greeting, no indicator popup.
    if (step === 'ballot') {
      nandi.stop();
      setShowIndicator(false);
      lastInteractionRef.current = Date.now();
      return;
    }
    if (enabled && !convMode) {
      nandi.announceGreeting(step);
      setShowIndicator(true);
    }
    lastInteractionRef.current = Date.now();
    resetStuckTimer();
  }, [step, enabled, convMode, resetStuckTimer]);

  useEffect(() => {
    const onInteraction = () => {
      lastInteractionRef.current = Date.now();
      if (stuckTimerRef.current) clearTimeout(stuckTimerRef.current);
      resetStuckTimer();
    };
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart', 'click'];
    events.forEach(e => window.addEventListener(e, onInteraction, { passive: true }));
    return () => {
      events.forEach(e => window.removeEventListener(e, onInteraction));
      if (stuckTimerRef.current) clearTimeout(stuckTimerRef.current);
    };
  }, [resetStuckTimer]);

  useEffect(() => {
    speakingPollRef.current = setInterval(() => {
      setSpeaking(nandi.isSpeaking());
      if (!nandi.isSpeaking()) setShowIndicator(false);
    }, 200);
    return () => { if (speakingPollRef.current) clearInterval(speakingPollRef.current); };
  }, []);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (!btnRef.current) return;
    e.preventDefault();
    const rect = btnRef.current.getBoundingClientRect();
    dragStartRef.current = { px: e.clientX, py: e.clientY, ox: rect.left, oy: rect.top };
    movedRef.current = false;
    setDragging(true);
    setPressed(true);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragging || !dragStartRef.current || !btnRef.current) return;
    const dx = e.clientX - dragStartRef.current.px;
    const dy = e.clientY - dragStartRef.current.py;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) movedRef.current = true;
    const rect = btnRef.current.getBoundingClientRect();
    setPos(clampPosition({ x: dragStartRef.current.ox + dx, y: dragStartRef.current.oy + dy }, rect.width, rect.height));
  }, [dragging]);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    setDragging(false);
    setPressed(false);
    dragStartRef.current = null;
    try { (e.target as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      savePosition(clampPosition(pos, rect.width, rect.height));
    }
  }, [pos]);

  const handleMainClick = useCallback(() => {
    if (movedRef.current) { movedRef.current = false; return; }

    if (convMode) {
      setConvMode(false);
      nandiConversation.stopListening();
      nandi.stop();
      setConvState('idle');
      setTranscript('');
      return;
    }

    const next = !enabled;
    setEnabled(next);
    nandi.setEnabled(next);
    if (next) {
      nandi.announceGreeting(step);
      setShowIndicator(true);
    } else {
      setShowIndicator(false);
    }
  }, [enabled, step, convMode]);

  const closeConversation = useCallback(() => {
    setConvMode(false);
    nandiConversation.stopListening();
    nandi.stop();
    setConvState('idle');
    setTranscript('');
  }, []);

  const handleTextClick = useCallback(() => {
    if (!enabled) return;
    if (convMode) {
      closeConversation();
      return;
    }
    setConvMode(true);
    nandi.stop();
    nandiConversation.setStep(step);
  }, [enabled, convMode, step, closeConversation]);

  const handleVoiceClick = useCallback(() => {
    if (!enabled || !supported) return;
    if (convState === 'thinking' || convState === 'speaking') return;

    if (convState === 'listening') {
      nandiConversation.stopListening();
      return;
    }

    if (!convMode) {
      setConvMode(true);
      nandi.stop();
    }

    nandiConversation.setStep(step);
    nandiConversation.startListening();
  }, [enabled, supported, convMode, convState, step]);

  const showConvPanel = enabled && convMode;

  // Visual state helpers
  const isListening = convState === 'listening';
  const isThinking = convState === 'thinking';
  const isSpeaking = convState === 'speaking' || speaking;
  const isBusy = isListening || isThinking || isSpeaking;

  // Dynamic scale based on interaction state
  const buttonScale = pressed ? 0.95 : hovering && !dragging ? 1.05 : 1;

  // Glow color based on state
  const glowColor = isListening ? CYAN : isSpeaking ? INDIGO : isThinking ? INDIGO : CYAN;
  const glowIntensity = isBusy ? 0.5 : 0.25;

  return (
    <>
      {/* Main draggable Votenandi Voice button */}
      <div
        ref={btnRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onMouseEnter={() => setHovering(true)}
        onMouseLeave={() => { setHovering(false); setPressed(false); }}
        onClick={handleMainClick}
        className="fixed z-[80] select-none"
        style={{
          left: pos.x,
          top: pos.y,
          cursor: dragging ? 'grabbing' : 'grab',
          touchAction: 'none',
          transition: dragging ? 'none' : 'left 0.15s ease, top 0.15s ease',
        }}
      >
        <div
          className="relative flex items-center gap-2.5 rounded-2xl transition-all duration-300 overflow-visible"
          style={{
            background: 'linear-gradient(135deg, rgba(3,7,18,0.96), rgba(8,12,28,0.96))',
            backdropFilter: 'blur(16px)',
            border: `1px solid rgba(0,240,255,0.35)`,
            boxShadow: `0 0 24px rgba(0,240,255,${glowIntensity * 0.6}), 0 0 48px rgba(99,102,241,${glowIntensity * 0.3}), 0 4px 20px rgba(0,0,0,0.5)`,
            paddingLeft: 10,
            paddingRight: 12,
            paddingTop: 8,
            paddingBottom: 8,
          }}
        >
          {/* Circular mic button with glow rings */}
          <div className="relative flex items-center justify-center" style={{ width: 40, height: 40 }}>
            {/* Outer breathing aura ring — always visible */}
          {!isBusy && (
            <span
              className="absolute inset-0 rounded-full"
              style={{
                border: `2px solid ${CYAN}40`,
                animation: 'vn-breath 2.5s ease-in-out infinite',
              }}
            />
          )}

            {/* Expanding visualizer rings — listening state */}
            {isListening && (
              <>
                <span
                  className="absolute inset-0 rounded-full"
                  style={{
                    border: `2px solid ${CYAN}80`,
                    animation: 'vn-ring-expand 1.2s ease-out infinite',
                  }}
                />
                <span
                  className="absolute inset-0 rounded-full"
                  style={{
                    border: `2px solid ${INDIGO}60`,
                    animation: 'vn-ring-expand 1.2s ease-out infinite 0.4s',
                  }}
                />
              </>
            )}

            {/* Soft pulse ring — speaking/thinking state */}
            {(isSpeaking || isThinking) && (
              <span
                className="absolute inset-0 rounded-full"
                style={{
                  border: `2px solid ${INDIGO}50`,
                  animation: 'vn-pulse-soft 1.8s ease-in-out infinite',
                }}
              />
            )}

            {/* Core circular button */}
            <div
              className="relative flex items-center justify-center rounded-full transition-all duration-200"
              style={{
                width: 36,
                height: 36,
                transform: `scale(${buttonScale})`,
                background: `radial-gradient(circle at 35% 35%, ${CYAN}25, ${INDIGO}10)`,
                border: `1.5px solid ${CYAN}80`,
                boxShadow: isBusy
                  ? `0 0 16px ${glowColor}80, inset 0 0 8px ${glowColor}20`
                  : `0 0 8px ${CYAN}40, inset 0 0 4px ${CYAN}15`,
              }}
            >
              {enabled ? (
                convMode ? (
                  isListening ? (
                    <Mic size={18} style={{ color: CYAN, filter: `drop-shadow(0 0 4px ${CYAN}80)` }} />
                  ) : isThinking ? (
                    <Loader2 size={18} style={{ color: INDIGO, animation: 'vn-spin 1s linear infinite' }} />
                  ) : isSpeaking ? (
                    <Sparkles size={18} style={{ color: INDIGO, filter: `drop-shadow(0 0 4px ${INDIGO}80)` }} />
                  ) : (
                    <Mic size={18} style={{ color: `${CYAN}99` }} />
                  )
                ) : (
                  <Volume2
                    size={18}
                    style={{
                      color: speaking ? INDIGO : `${CYAN}b3`,
                      filter: speaking ? `drop-shadow(0 0 4px ${INDIGO}80)` : `drop-shadow(0 0 3px ${CYAN}60)`,
                    }}
                  />
                )
              ) : (
                <Volume2 size={18} style={{ color: `${CYAN}80`, filter: `drop-shadow(0 0 3px ${CYAN}40)` }} />
              )}
            </div>
          </div>

          {/* Label text */}
          <div className="flex flex-col">
            <span
              className="font-cinzel text-[11px] tracking-[0.18em] font-bold leading-none"
              style={{ color: CYAN }}
            >
              {convMode ? 'CIVICPULSE' : 'CIVICPULSE'}
            </span>
            <span
              className="font-mono text-[7px] tracking-[0.12em] mt-1 leading-none"
              style={{ color: enabled ? `${CYAN}80` : `${CYAN}60` }}
            >
              {convMode
                ? isListening ? 'LISTENING...'
                : isThinking ? 'THINKING...'
                : isSpeaking ? 'SPEAKING...'
                : 'TAP AN OPTION'
                : enabled
                  ? "Tap or say 'Hey CivicPulse'"
                  : 'TAP TO ACTIVATE'}
            </span>
          </div>

          {/* Right indicator — waveform or status dot */}
          <div className="flex items-center gap-1.5 ml-1">
            {isListening ? (
              <div className="flex items-center gap-0.5 h-4">
                {[0,1,2,3,4].map(i => (
                  <span
                    key={i}
                    className="w-0.5 rounded-full"
                    style={{
                      background: CYAN,
                      animation: 'vn-wave 0.5s ease-in-out infinite',
                      animationDelay: `${i * 0.06}s`,
                      height: '100%',
                      filter: `drop-shadow(0 0 2px ${CYAN}80)`,
                    }}
                  />
                ))}
              </div>
            ) : isSpeaking ? (
              <div className="flex items-center gap-0.5 h-4">
                {[0,1,2,3].map(i => (
                  <span
                    key={i}
                    className="w-0.5 rounded-full"
                    style={{
                      background: INDIGO,
                      animation: 'vn-wave 0.4s ease-in-out infinite',
                      animationDelay: `${i * 0.08}s`,
                      height: '100%',
                      filter: `drop-shadow(0 0 2px ${INDIGO}80)`,
                    }}
                  />
                ))}
              </div>
            ) : isBusy ? (
              <span
                className="w-2 h-2 rounded-full"
                style={{ background: INDIGO, animation: 'vn-pulse-ring 1s ease infinite' }}
              />
            ) : enabled ? (
              <span
                className="w-2 h-2 rounded-full"
                style={{ background: CYAN, animation: 'vn-pulse-ring 2s ease infinite' }}
              />
            ) : (
              <span
                className="w-2 h-2 rounded-full"
                style={{ background: `${CYAN}80`, animation: 'vn-pulse-ring 3s ease infinite' }}
              />
            )}
          </div>
        </div>
      </div>

      {/* Option buttons — positioned to the right of the main button */}
      {enabled && !convMode && (
        <div
          className="fixed z-[79] flex flex-col gap-2"
          style={{
            left: pos.x + 212,
            top: pos.y,
            animation: 'fade-in-up 0.3s ease',
          }}
        >
          {/* TAP TO TALK button */}
          <button
            onClick={handleVoiceClick}
            disabled={!supported}
            className="flex items-center gap-2 px-3 py-2 rounded-xl transition-all duration-200 hover:scale-105 active:scale-95"
            style={{
              background: 'rgba(3,7,18,0.95)',
              backdropFilter: 'blur(12px)',
              border: `1px solid ${CYAN}25`,
              boxShadow: `0 0 12px ${CYAN}15`,
              opacity: supported ? 1 : 0.4,
              cursor: supported ? 'pointer' : 'not-allowed',
            }}
          >
            <Mic size={14} style={{ color: `${CYAN}b3`, filter: `drop-shadow(0 0 3px ${CYAN}60)` }} />
            <span
              className="font-cinzel text-[9px] tracking-wider font-semibold"
              style={{ color: `${CYAN}b3` }}
            >
              TAP TO TALK
            </span>
          </button>

          {/* TAP TO TEXT button */}
          <button
            onClick={handleTextClick}
            className="flex items-center gap-2 px-3 py-2 rounded-xl transition-all duration-200 hover:scale-105 active:scale-95"
            style={{
              background: 'rgba(3,7,18,0.95)',
              backdropFilter: 'blur(12px)',
              border: `1px solid ${CYAN}25`,
              boxShadow: `0 0 12px ${CYAN}15`,
            }}
          >
            <MessageSquare size={14} style={{ color: `${CYAN}b3`, filter: `drop-shadow(0 0 3px ${CYAN}60)` }} />
            <span
              className="font-cinzel text-[9px] tracking-wider font-semibold"
              style={{ color: `${CYAN}b3` }}
            >
              TAP TO TEXT
            </span>
          </button>
        </div>
      )}

      {/* Conversation panel — shows when in conversation mode */}
      {showConvPanel && (
        <div
          className="fixed z-[79]"
          style={{
            left: pos.x,
            top: pos.y + 60,
            animation: 'fade-in-up 0.3s ease',
            maxWidth: 'calc(100vw - 24px)',
            width: 320,
          }}
        >
          <div
            className="rounded-2xl overflow-hidden"
            style={{
              background: 'rgba(3,7,18,0.97)',
              backdropFilter: 'blur(16px)',
              border: `1px solid ${CYAN}30`,
              boxShadow: `0 0 24px ${CYAN}15, 0 8px 32px rgba(0,0,0,0.6)`,
            }}
          >
            {/* Header */}
            <div
              className="flex items-center justify-between px-3 py-2"
              style={{ borderBottom: `1px solid ${CYAN}15` }}
            >
              <div className="flex items-center gap-1.5">
                <Sparkles size={12} style={{ color: CYAN }} />
                <span
                  className="font-cinzel text-[9px] tracking-wider font-semibold"
                  style={{ color: `${CYAN}cc` }}
                >
                  CIVICPULSE AI ASSISTANT
                </span>
              </div>
              <button
                onClick={() => {
                  closeConversation();
                }}
                className="transition-opacity hover:opacity-100"
                style={{ opacity: 0.5 }}
              >
                <X size={14} style={{ color: 'rgba(255,255,255,0.6)' }} />
              </button>
            </div>

            {/* Chat message area */}
            <div ref={scrollRef} className="px-3 py-3 overflow-y-auto" style={{ minHeight: 100, maxHeight: 220 }}>
              {chatHistory.length === 0 && convState === 'idle' && (
                <p className="font-mono text-[10px] leading-relaxed text-center mt-3" style={{ color: 'rgba(255,255,255,0.4)' }}>
                  Hi, I'm CivicPulse. Ask me anything about voting, or tap the mic to talk.
                </p>
              )}

              {chatHistory.length === 0 && isListening && (
                <div>
                  <p className="font-mono text-[10px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.5)' }}>
                    {transcript || 'Listening... speak now'}
                  </p>
                  <div className="flex items-center justify-center gap-1 h-8 mt-3">
                    {[0,1,2,3,4,5,6,7,8,9].map(i => (
                      <span key={i} className="w-1 rounded-full" style={{
                        background: CYAN,
                        animation: 'vn-wave 0.5s ease-in-out infinite',
                        animationDelay: `${i * 0.05}s`,
                        height: '100%',
                        filter: `drop-shadow(0 0 3px ${CYAN}60)`,
                      }} />
                    ))}
                  </div>
                </div>
              )}

              {chatHistory.map((msg, i) => (
                <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} mb-2`} style={{ animation: 'fade-in-up 0.25s ease both' }}>
                  <div className="max-w-[85%] px-2.5 py-1.5 rounded-xl text-[11px] leading-relaxed"
                    style={msg.role === 'user'
                      ? { background: `${INDIGO}25`, color: 'rgba(240,244,255,0.9)', borderBottomRightRadius: 4, border: `1px solid ${INDIGO}30` }
                      : { background: `${CYAN}12`, border: `1px solid ${CYAN}25`, color: 'rgba(240,244,255,0.9)', borderBottomLeftRadius: 4 }}>
                    {msg.content}
                  </div>
                </div>
              ))}

              {isThinking && (
                <div className="flex items-center gap-2 mb-2">
                  <Loader2 size={12} style={{ color: INDIGO, animation: 'vn-spin 1s linear infinite' }} />
                  <p className="font-mono text-[9px]" style={{ color: `${INDIGO}b3` }}>Analyzing...</p>
                </div>
              )}

              {isListening && chatHistory.length > 0 && (
                <div className="mb-2">
                  <p className="font-mono text-[10px] leading-relaxed" style={{ color: 'rgba(255,255,255,0.5)' }}>
                    {transcript || 'Listening...'}
                  </p>
                  <div className="flex items-center gap-0.5 h-3 mt-1">
                    {[0,1,2,3,4,5].map(i => (
                      <span key={i} className="w-1 rounded-full" style={{
                        background: CYAN,
                        animation: 'vn-wave 0.5s ease-in-out infinite',
                        animationDelay: `${i * 0.06}s`,
                        height: '100%',
                      }} />
                    ))}
                  </div>
                </div>
              )}

              {isSpeaking && (
                <div className="flex items-center justify-center gap-1 h-4 mb-2">
                  {[0,1,2,3,4,5].map(i => (
                    <span key={i} className="w-1 rounded-full" style={{
                      background: INDIGO,
                      animation: 'vn-wave 0.4s ease-in-out infinite',
                      animationDelay: `${i * 0.08}s`,
                      height: '100%',
                      filter: `drop-shadow(0 0 2px ${INDIGO}60)`,
                    }} />
                  ))}
                </div>
              )}
            </div>

            {/* Input area — mic + text */}
            <div className="px-3 pb-3 pt-1" style={{ borderTop: `${CYAN}10` }}>
              {/* Text input row */}
              <div className="flex items-center gap-2 mb-2">
                <input
                  type="text"
                  value={textInput}
                  onChange={e => setTextInput(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && textInput.trim() && convState !== 'thinking' && convState !== 'speaking') {
                      if (!convMode) { setConvMode(true); nandi.stop(); }
                      nandiConversation.setStep(step);
                      nandiConversation.sendTextMessage(textInput);
                      setTextInput('');
                    }
                  }}
                  disabled={isThinking || isSpeaking}
                  placeholder="Type a question..."
                  className="flex-1 px-3 py-2 rounded-lg text-[11px] outline-none"
                  style={{
                    background: 'rgba(255,255,255,0.05)',
                    border: `1px solid ${CYAN}20`,
                    color: 'rgba(240,244,255,0.9)',
                    opacity: (isThinking || isSpeaking) ? 0.5 : 1,
                  }}
                />
              </div>
              {/* Voice toggle button inside conversation panel */}
              <button
                onClick={handleVoiceClick}
                disabled={isThinking || isSpeaking || !supported}
                className="w-full flex items-center justify-center gap-2 rounded-xl py-2.5 transition-all duration-200 hover:scale-[1.02] active:scale-[0.98]"
                style={{
                  background: isListening
                    ? `linear-gradient(135deg, ${CYAN}30, ${INDIGO}15)`
                    : `${CYAN}10`,
                  border: `1px solid ${isListening ? `${CYAN}60` : `${CYAN}25`}`,
                  cursor: (isThinking || isSpeaking || !supported) ? 'not-allowed' : 'pointer',
                  opacity: (isThinking || isSpeaking || !supported) ? 0.5 : 1,
                }}
              >
                {isListening ? (
                  <>
                    <Mic size={14} style={{ color: CYAN, filter: `drop-shadow(0 0 3px ${CYAN}80)` }} />
                    <span className="font-cinzel text-[9px] tracking-wider font-semibold" style={{ color: CYAN }}>
                      TAP TO STOP
                    </span>
                  </>
                ) : (
                  <>
                    <Mic size={14} style={{ color: `${CYAN}b3`, filter: `drop-shadow(0 0 3px ${CYAN}60)` }} />
                    <span className="font-cinzel text-[9px] tracking-wider font-semibold" style={{ color: `${CYAN}b3` }}>
                      TAP TO TALK
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Speaking indicator */}
      {showIndicator && speaking && !convMode && (
        <div
          className="fixed z-[79] pointer-events-none"
          style={{ left: pos.x, top: pos.y + 60, animation: 'fade-in-up 0.3s ease' }}
        >
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-xl"
            style={{
              background: 'rgba(3,7,18,0.95)',
              backdropFilter: 'blur(12px)',
              border: `1px solid ${INDIGO}30`,
              boxShadow: `0 0 16px ${INDIGO}20`,
            }}
          >
            <Radio size={12} style={{ color: INDIGO }} />
            <div className="flex items-center gap-0.5 h-4">
              {[0,1,2,3,4,5].map(i => (
                <span key={i} className="w-1 rounded-full"
                  style={{ background: INDIGO, animation: 'vn-wave 0.5s ease-in-out infinite', animationDelay: `${i * 0.08}s`, height: '100%' }}
                />
              ))}
            </div>
            <span className="font-cinzel text-[8px] tracking-wider font-semibold" style={{ color: `${INDIGO}cc` }}>
              SPEAKING
            </span>
          </div>
        </div>
      )}

      {/* Not supported message */}
      {enabled && !supported && (
        <div
          className="fixed z-[79]"
          style={{ left: pos.x, top: pos.y + 60, animation: 'fade-in-up 0.3s ease', maxWidth: 260 }}
        >
          <div
            className="px-3 py-2 rounded-xl"
            style={{
              background: 'rgba(3,7,18,0.95)',
              backdropFilter: 'blur(12px)',
              border: `1px solid ${CYAN}20`,
            }}
          >
            <span className="font-mono text-[9px]" style={{ color: 'rgba(255,255,255,0.5)' }}>
              Voice conversation needs Chrome or Edge. CivicPulse can still guide you with the on/off button.
            </span>
          </div>
        </div>
      )}

      <style>{`
        @keyframes vn-wave {
          0%, 100% { transform: scaleY(0.2); opacity: 0.4; }
          50% { transform: scaleY(1); opacity: 1; }
        }
        @keyframes vn-ring-expand {
          0% { transform: scale(1); opacity: 0.8; }
          100% { transform: scale(1.8); opacity: 0; }
        }
        @keyframes vn-breath {
          0%, 100% { transform: scale(1); opacity: 0.5; }
          50% { transform: scale(1.15); opacity: 0.15; }
        }
        @keyframes vn-pulse-soft {
          0%, 100% { transform: scale(1); opacity: 0.4; }
          50% { transform: scale(1.12); opacity: 0.15; }
        }
        @keyframes vn-pulse-ring {
          0% { transform: scale(0.9); opacity: 1; }
          100% { transform: scale(1.4); opacity: 0; }
        }
        @keyframes vn-spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </>
  );
}
