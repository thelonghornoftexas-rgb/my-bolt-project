export type VotingStep =
  | 'scan'
  | 'login'
  | 'otp'
  | 'fingerprint'
  | 'ballot'
  | 'sealed'
  | 'home';

interface StepDialogue {
  greeting: string;
  guide: string;
  stuck: string[];
}

const DIALOGUE: Record<VotingStep, StepDialogue> = {
  home: {
    greeting: "Hi, I'm Nandi, I will be guiding you through the voting process.",
    guide: "Just tap Begin Voting to get started. I'll walk you through everything, step by step. No rush.",
    stuck: [
      "Hey, still here? Whenever you're ready, tap Begin Voting and we'll get this going together.",
      "No worries, take your time. When you want to start, just tap the Begin Voting button.",
    ],
  },
  scan: {
    greeting: "Alright, first things first. We gotta make sure your surroundings are safe for voting. Your camera and mic will turn on — just allow them when asked. Tap me if you need more details.",
    guide: "Here's what's happening: the system is checking that you're alone, it's quiet, and nobody's recording you. Just look at the camera, stay in a quiet room, and keep phones out of view. The scan runs on its own — you don't need to do anything but wait.",
    stuck: [
      "Hey, looks like the scan is taking a moment. Make sure your camera is on and your face is visible. If it's stuck, try tapping retry.",
      "Still going? Check that you allowed both camera and mic permissions. You need to be alone in a quiet spot. If it failed, just hit retry and we'll try again.",
    ],
  },
  login: {
    greeting: "Nice, you passed the security check. Now I need you to type in your full legal name and your voter ID number. Tap me if you're not sure what to put.",
    guide: "Your full legal name is the one on your voter registration card. Your voter ID is the number on that card or your registration confirmation. Type them in carefully and hit continue when you're done.",
    stuck: [
      "Hey, need a hand? Just enter your full legal name and your voter ID number. The continue button lights up once both are filled.",
      "Still stuck? Double check your name and ID — they need to match your registration exactly. Tap continue when you're ready.",
    ],
  },
  otp: {
    greeting: "I just sent a verification code to your phone. Go ahead and enter it when you get it. Tap me if it hasn't arrived.",
    guide: "Check your phone for a text with a six digit code. Type each number into the boxes on screen. If you didn't get it, wait a bit and you can request a new one.",
    stuck: [
      "Hey, no code yet? Make sure your phone has signal. If it's been a while, you can request a new code.",
      "Still waiting? Sometimes texts take a minute. If it's been too long, tap to request a new code and I'll send another one.",
    ],
  },
  fingerprint: {
    greeting: "Almost there. Now we just need to verify it's really you with a quick fingerprint scan. Tap me if you need help.",
    guide: "Just place your finger on the scanner and hold it steady for a couple seconds. That's it — it just confirms you're the registered voter.",
    stuck: [
      "Hey, the scan's waiting on you. Press your finger firmly on the scanner and hold still. Should only take a few seconds.",
      "Still having trouble? Try cleaning your finger and the scanner, then press a bit harder and hold steady.",
    ],
  },
  ballot: {
    greeting: "This is it — the ballot. The candidates are hidden until you tap reveal. Take your time, pick who you want, then seal it. Tap me whenever you need a hand.",
    guide: "Here's how it works: tap the reveal button to see the candidates. You get a few seconds to look. Tap your candidate, then hit Seal and Submit at the bottom. If you run out of time, just tap reveal again. Choose carefully — your vote is final.",
    stuck: [
      "Hey, need help with the ballot? Tap the reveal button to see the candidates. Pick your person, then hit Seal and Submit.",
      "Still figuring it out? The screen's blurred on purpose — tap reveal to see the list. You only get a few seconds each time, so tap reveal again if you need more time. Then select your candidate and press Seal and Submit.",
    ],
  },
  sealed: {
    greeting: "You did it. Your vote is cast, sealed, and recorded. Press proceed when you're ready to head back home.",
    guide: "Your ballot is encrypted and locked in. You'll get a confirmation code for your records. Just tap proceed to finish up and go back to the home screen.",
    stuck: [
      "Hey, you're all done! Just tap proceed to wrap up and head back home.",
      "Everything's sealed and good to go. Tap proceed to finish up.",
    ],
  },
};

class NandiVoice {
  private synth: SpeechSynthesis | null = null;
  private voice: SpeechSynthesisVoice | null = null;
  private enabled = false;
  private initialized = false;
  private currentUtterance: SpeechSynthesisUtterance | null = null;
  private hintIndex: Record<string, number> = {};
  private currentStep: VotingStep | null = null;
  private currentAudio: HTMLAudioElement | null = null;
  private speakingState = false;

  init() {
    if (this.initialized) return;
    this.initialized = true;
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    this.synth = window.speechSynthesis;
    this.selectVoice();
    window.speechSynthesis.onvoiceschanged = () => this.selectVoice();
  }

  private selectVoice() {
    if (!this.synth) return;
    const voices = this.synth.getVoices();
    if (voices.length === 0) return;

    const usEnglish = voices.filter(v => v.lang === 'en-US' || v.lang === 'en_US');
    const allEnglish = voices.filter(v => v.lang.startsWith('en'));
    const pool = usEnglish.length > 0 ? usEnglish : allEnglish;

    // Explicitly EXCLUDE known female voices
    const femaleKeywords = ['female', 'samantha', 'victoria', 'karen', 'moira', 'tessa', 'fiona', 'zira', 'susan', 'linda', 'heather', 'catherine', 'serena'];

    // Known male voices that speak clear English
    const maleVoiceNames = [
      'Microsoft Guy', 'Microsoft Rishi', 'Microsoft George', 'Microsoft Mark',
      'Microsoft David', 'Daniel', 'Arthur', 'Oliver', 'George',
      'James', 'Reed', 'Alex', 'Fred', 'Tom', 'Aaron',
    ];

    // 1. Try known male voices by name
    for (const name of maleVoiceNames) {
      const match = pool.find(v =>
        v.name.toLowerCase().includes(name.toLowerCase()) &&
        !femaleKeywords.some(f => v.name.toLowerCase().includes(f))
      );
      if (match) {
        this.voice = match;
        return;
      }
    }

    // 2. Try any voice with 'male' in the name
    const labeledMale = pool.find(v =>
      v.name.toLowerCase().includes('male') &&
      !v.name.toLowerCase().includes('female')
    );
    if (labeledMale) {
      this.voice = labeledMale;
      return;
    }

    // 3. Try Microsoft voices (Guy/David/George are male on most systems)
    const msMale = pool.find(v =>
      v.name.includes('Microsoft') &&
      !femaleKeywords.some(f => v.name.toLowerCase().includes(f))
    );
    if (msMale) {
      this.voice = msMale;
      return;
    }

    // 4. Last resort: first English voice that isn't explicitly female
    const nonFemale = pool.find(v =>
      !femaleKeywords.some(f => v.name.toLowerCase().includes(f))
    );
    this.voice = nonFemale ?? pool[0] ?? voices[0];
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) this.stop();
  }

  isEnabled() {
    return this.enabled;
  }

  speak(text: string, opts?: { rate?: number; pitch?: number }) {
    if (!this.enabled) return;
    this.stop();
    this.speakWithAITTS(text, () => {
      this.speakingState = false;
    }, opts);
  }

  stop() {
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio = null;
    }
    if (this.synth) {
      this.synth.cancel();
    }
    this.currentUtterance = null;
    this.speakingState = false;
  }

  isSpeaking() {
    return this.speakingState || (this.synth?.speaking ?? false);
  }

  private async speakWithAITTS(text: string, onEnd?: () => void, opts?: { rate?: number; pitch?: number }) {
    this.speakingState = true;
    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
      const url = `${supabaseUrl}/functions/v1/nandi-voice`;

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${anonKey}`,
          'X-Client-Info': 'votenandi-web',
          'Apikey': anonKey,
        },
        body: JSON.stringify({ text }),
      });

      if (response.ok) {
        const audioBlob = await response.blob();
        const audioUrl = URL.createObjectURL(audioBlob);
        const audio = new Audio(audioUrl);
        this.currentAudio = audio;
        audio.onended = () => {
          URL.revokeObjectURL(audioUrl);
          this.currentAudio = null;
          this.speakingState = false;
          onEnd?.();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(audioUrl);
          this.currentAudio = null;
          this.speakingState = false;
          this.fallbackBrowserTTS(text, onEnd, opts);
        };
        await audio.play();
        return;
      }
    } catch {
      // Network or API error — fall back to browser TTS
    }
    this.speakingState = false;
    this.fallbackBrowserTTS(text, onEnd, opts);
  }

  private fallbackBrowserTTS(text: string, onEnd?: () => void, opts?: { rate?: number; pitch?: number }) {
    if (!this.enabled || !this.synth) {
      onEnd?.();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    if (this.voice) {
      utterance.voice = this.voice;
      utterance.lang = this.voice.lang;
    }
    utterance.rate = opts?.rate ?? 0.88;
    utterance.pitch = opts?.pitch ?? 0.55;
    utterance.volume = 1;
    this.currentUtterance = utterance;
    if (onEnd) {
      utterance.onend = () => onEnd();
      utterance.onerror = () => onEnd();
    }
    this.synth.speak(utterance);
  }

  // Called when the user arrives at a new step — Nandi gives a short
  // friendly greeting, then waits. He does NOT explain everything yet.
  // SILENT on the ballot step — the voter needs quiet to make their choice.
  announceGreeting(step: VotingStep) {
    this.currentStep = step;
    this.hintIndex[step] = 0;
    if (step === 'ballot') return;
    const dialogue = DIALOGUE[step];
    if (dialogue) {
      this.speak(dialogue.greeting);
    }
  }

  // Called when the user taps Nandi while already enabled — like
  // asking a friend "what do I do?" Nandi gives the detailed guide.
  announceGuide() {
    if (!this.currentStep) return;
    const dialogue = DIALOGUE[this.currentStep];
    if (dialogue) {
      this.speak(dialogue.guide);
    }
  }

  // Called when the user has been idle for a while — Nandi checks
  // in like a friend, with progressively different hints.
  // SILENT on the ballot step — the voter needs quiet to decide.
  announceStuck() {
    if (!this.currentStep) return;
    if (this.currentStep === 'ballot') return;
    const dialogue = DIALOGUE[this.currentStep];
    if (!dialogue) return;
    const idx = this.hintIndex[this.currentStep] ?? 0;
    const hint = dialogue.stuck[idx % dialogue.stuck.length];
    this.hintIndex[this.currentStep] = idx + 1;
    this.speak(hint);
  }

  announceCustom(text: string) {
    this.speak(text);
  }

  speakConversational(text: string, onEnd?: () => void) {
    if (!this.enabled) {
      onEnd?.();
      return;
    }
    this.stop();
    this.speakWithAITTS(text, onEnd);
  }
}

export const nandi = new NandiVoice();

// ── Speech Recognition + AI Conversation ──────────────────────────────────────

type ConversationState = 'idle' | 'listening' | 'thinking' | 'speaking';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ToolCall {
  name: string;
  parameters: Record<string, string>;
}

type StateListener = (state: ConversationState, transcript?: string) => void;
type HistoryListener = (messages: ChatMessage[]) => void;
type ToolCallListener = (toolCall: ToolCall) => void;

class NandiConversation {
  private recognition: SpeechRecognition | null = null;
  private active = false;
  private state: ConversationState = 'idle';
  private listeners: Set<StateListener> = new Set();
  private historyListeners: Set<HistoryListener> = new Set();
  private toolCallListeners: Set<ToolCallListener> = new Set();
  private history: ChatMessage[] = [];
  private currentStep: VotingStep = 'home';
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingBallotConfirmation = false;

  init() {
    if (this.recognition) return;
    if (typeof window === 'undefined') return;
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;

    this.recognition = new SR();
    this.recognition.continuous = false;
    this.recognition.interimResults = true;
    this.recognition.lang = 'en-US';
    this.recognition.maxAlternatives = 1;

    this.recognition.onresult = (e: SpeechRecognitionEvent) => {
      let interim = '';
      let final = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const transcript = e.results[i][0].transcript;
        if (e.results[i].isFinal) {
          final += transcript;
        } else {
          interim += transcript;
        }
      }
      if (interim) {
        this.notify('listening', interim);
      }
      if (final.trim()) {
        this.handleUserInput(final.trim());
      }
    };

    this.recognition.onerror = (e: SpeechRecognitionErrorEvent) => {
      if (e.error === 'no-speech' || e.error === 'aborted') {
        if (this.active && this.state === 'listening') {
          this.setState('idle');
          if (this.active) this.scheduleRestart();
        }
        return;
      }
      console.warn('Speech recognition error:', e.error);
      this.setState('idle');
    };

    this.recognition.onend = () => {
      if (this.active && this.state === 'listening') {
        // Recognition ended without a final result — restart to keep listening
        this.scheduleRestart();
      }
    };
  }

  private scheduleRestart() {
    if (this.restartTimer) clearTimeout(this.restartTimer);
    this.restartTimer = setTimeout(() => {
      if (this.active && this.state === 'listening' && this.recognition) {
        try {
          this.recognition.start();
        } catch {
          // Already started or not available
        }
      }
    }, 300);
  }

  private setState(s: ConversationState, transcript?: string) {
    this.state = s;
    this.notify(s, transcript);
  }

  private notify(s: ConversationState, transcript?: string) {
    this.listeners.forEach(fn => fn(s, transcript));
  }

  onStateChange(fn: StateListener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onHistoryChange(fn: HistoryListener) {
    this.historyListeners.add(fn);
    fn(this.history);
    return () => this.historyListeners.delete(fn);
  }

  onToolCall(fn: ToolCallListener) {
    this.toolCallListeners.add(fn);
    return () => this.toolCallListeners.delete(fn);
  }

  private fireToolCall(toolCall: ToolCall) {
    this.toolCallListeners.forEach(fn => fn(toolCall));
  }

  private notifyHistory() {
    this.historyListeners.forEach(fn => fn([...this.history]));
  }

  getHistory() {
    return [...this.history];
  }

  sendTextMessage(text: string) {
    if (!text.trim()) return;
    this.active = true;
    this.handleUserInput(text.trim());
  }

  getState() {
    return this.state;
  }

  isActive() {
    return this.active;
  }

  setStep(step: VotingStep) {
    this.currentStep = step;
  }

  startListening() {
    this.init();
    if (!this.recognition) return false;
    this.active = true;
    this.setState('listening');
    nandi.stop(); // Stop any ongoing speech
    try {
      this.recognition.start();
    } catch {
      // Already started
    }
    return true;
  }

  stopListening() {
    this.active = false;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch { /* ignore */ }
    }
    this.setState('idle');
  }

  private async handleUserInput(text: string) {
    this.setState('thinking');
    this.history.push({ role: 'user', content: text });
    this.notifyHistory();

    try {
      const result = await this.fetchAIResponse(text);
      const reply = result.spoken_response;
      this.history.push({ role: 'assistant', content: reply });
      this.notifyHistory();

      // Confirmation safety gate: if user confirms ballot submission
      const lower = text.toLowerCase();
      if (this.pendingBallotConfirmation) {
        if (lower.includes('yes') || lower.includes('confirm') || lower.includes('cast') || lower.includes('sure') || lower.includes('submit')) {
          this.pendingBallotConfirmation = false;
          this.fireToolCall({ name: 'confirm_and_submit_ballot', parameters: {} });
        } else if (lower.includes('no') || lower.includes('cancel') || lower.includes('wait') || lower.includes('stop')) {
          this.pendingBallotConfirmation = false;
        }
      }

      // Fire tool call if present (but not for confirm_and_submit_ballot — that needs explicit confirmation)
      if (result.tool_call) {
        if (result.tool_call.name === 'confirm_and_submit_ballot') {
          // Don't auto-fire — set pending confirmation flag instead
          this.pendingBallotConfirmation = true;
        } else {
          this.fireToolCall(result.tool_call);
        }
      }

      this.setState('speaking');
      nandi.speakConversational(reply, () => {
        if (this.active) {
          this.setState('listening');
          this.scheduleRestart();
        } else {
          this.setState('idle');
        }
      });
    } catch (err) {
      console.error('Nandi conversation error:', err);
      this.setState('idle');
    }
  }

  private async fetchAIResponse(message: string): Promise<{ spoken_response: string; tool_call: ToolCall | null }> {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
    const url = `${supabaseUrl}/functions/v1/nandi-chat`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${anonKey}`,
          'X-Client-Info': 'votenandi-web',
          'Apikey': anonKey,
        },
        body: JSON.stringify({
          message,
          step: this.currentStep,
          history: this.history.slice(-6),
        }),
      });

      if (response.ok) {
        const data = await response.json();
        const spoken = data.spoken_response ?? data.reply ?? '';
        if (typeof spoken === 'string' && spoken.trim()) {
          return {
            spoken_response: spoken,
            tool_call: data.tool_call ?? null,
          };
        }
      }
    } catch {
      // Network error — fall through to local fallback
    }

    const fallbackText = this.localFallback(message);
    return { spoken_response: fallbackText, tool_call: null };
  }

  private localFallback(message: string): string {
    const lower = message.toLowerCase();
    const step = this.currentStep;

    // Bypass / skip attempts — always refused
    if (lower.includes('skip') || lower.includes('bypass') || lower.includes('just take me') || lower.includes('skip verification') || lower.includes('skip security')) {
      return "I can't bypass or skip any verification step. Every security check is mandatory and must be completed in order. This protects your vote and your identity.";
    }

    if (lower.includes('hello') || lower.includes('hi ') || lower.startsWith('hi') || lower.includes('hey')) {
      return "Hi, I'm Nandi, your AI assistant. What can I help you with?";
    }

    if (lower.includes('who are you') || lower.includes('what are you') || lower.includes('your name') || lower.includes('are you ai') || lower.includes('are you real')) {
      return "I'm Nandi, an AI assistant. I can answer any question you have and also guide you through the Votenandi voting process.";
    }

    // Navigation intents — respect the voting protocol
    const PROTOCOL_STEPS: VotingStep[] = ['home', 'scan', 'login', 'otp', 'fingerprint', 'ballot', 'sealed'];
    const currentIdx = PROTOCOL_STEPS.indexOf(step);
    const stepLabels: Record<string, string> = {
      home: 'the home screen',
      scan: 'the environment security scan',
      login: 'the login step',
      otp: 'the OTP verification',
      fingerprint: 'the fingerprint check',
      ballot: 'the ballot',
      sealed: 'the sealed confirmation',
    };

    // Check for forward-jump attempts to protocol steps
    const forwardTargets: Array<{ keywords: string[]; screen: string }> = [
      { keywords: ['ballot', 'cast vote', 'cast my vote'], screen: 'ballot' },
      { keywords: ['fingerprint'], screen: 'fingerprint' },
      { keywords: ['otp', 'verification code'], screen: 'otp' },
      { keywords: ['login', 'log in', 'sign in'], screen: 'login' },
      { keywords: ['scan', 'environment', 'security check'], screen: 'scan' },
    ];

    for (const target of forwardTargets) {
      if (target.keywords.some(k => lower.includes(k))) {
        const targetIdx = PROTOCOL_STEPS.indexOf(target.screen as VotingStep);
        if (targetIdx > currentIdx + 1) {
          // Trying to skip forward — refuse and explain
          const nextStep = stepLabels[PROTOCOL_STEPS[currentIdx + 1]] ?? 'the next step';
          return `I can't take you to ${stepLabels[target.screen]} right now. You need to complete each step in order. Your next step is ${nextStep}.`;
        }
      }
    }

    // Auxiliary screens are always fine to mention
    if (lower.includes('results') || lower.includes('tally') || lower.includes('live')) {
      return "I can take you to the live election results. Tap the results option on your screen.";
    }

    // Help per step
    if (lower.includes('help') || lower.includes('what do i do') || lower.includes("what's") || lower.includes('what is')) {
      switch (step) {
        case 'home': return "Just tap the Begin Voting button when you're ready. I'll guide you through every step.";
        case 'scan': return "Let the camera and microphone check your surroundings. Stay in a quiet room alone and look at the camera.";
        case 'login': return "Enter your full legal name and your voter ID number. Make sure they match your registration exactly.";
        case 'otp': return "Check your phone for a six digit code and type it in. If you didn't get it, wait a moment and request a new one.";
        case 'fingerprint': return "Place your finger on the scanner and hold still for a couple seconds. That confirms it's really you.";
        case 'ballot': return "Tap reveal to see the candidates, pick your choice, then hit Seal and Submit. Take your time.";
        case 'sealed': return "Your vote is cast and sealed. Tap proceed to head back home.";
        default: return "I'm here to help. What do you need?";
      }
    }

    if (lower.includes('scared') || lower.includes('nervous') || lower.includes('worried') || lower.includes('afraid')) {
      return "No need to worry. This is a safe and secure process. I'm with you every step of the way. What's on your mind?";
    }

    if (lower.includes('safe') || lower.includes('secure') || lower.includes('trust')) {
      return "This system is built with multiple layers of security. Your identity is verified, your surroundings are checked, and your vote is encrypted. You're in good hands.";
    }

    if (lower.includes('who') && (lower.includes('vote') || lower.includes('pick') || lower.includes('choose'))) {
      return "I can't tell you who to vote for — that's entirely your choice. Take your time, look at the candidates when you reveal the ballot, and pick the one you believe in.";
    }

    if (lower.includes('candidate') || lower.includes('party') || lower.includes('democrat') || lower.includes('republican')) {
      if (step !== 'ballot') {
        return "You'll see the candidates when you reach the ballot screen. First, you need to complete the security verification steps. Tap reveal on the ballot to see all the candidates and their parties.";
      }
      return "Tap the reveal button on the ballot to see all the candidates and their parties. You'll have a few seconds to look before it hides again.";
    }

    if (lower.includes('change') && lower.includes('vote')) {
      return "Once you seal and submit your ballot, your vote is final. You can't change it after that. So take your time and choose carefully.";
    }

    if (lower.includes('time') || lower.includes('long') || lower.includes('how much')) {
      return "The whole process usually takes just a few minutes. Each step is quick — the security scan, login, verification, and the ballot itself.";
    }

    // General question fallback
    return "I'm here to help. I can guide you through the voting process, or answer questions about what's on your screen. What would you like to know?";
  }

  clearHistory() {
    this.history = [];
    this.pendingBallotConfirmation = false;
    this.notifyHistory();
  }
}

export const nandiConversation = new NandiConversation();
