const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};


const NVIDIA_API_KEY = Deno.env.get('NVIDIA_API_KEY') ?? '';
// Nandi AI chat — uses NVIDIA LLM to answer any question the user asks

interface ChatRequest {
  message: string;
  step: string;
  history?: { role: 'user' | 'assistant'; content: string }[];
}

interface ToolCall {
  name: string;
  parameters: Record<string, string>;
}

interface VoiceResponse {
  spoken_response: string;
  ui_state: 'LISTENING' | 'PROCESSING' | 'SPEAKING' | 'SUCCESS' | 'ERROR';
  tool_call: ToolCall | null;
  reply?: string; // Backward compat for old frontend
}

const STEP_CONTEXT: Record<string, string> = {
  home: 'The user is on the home screen (step: home). They have NOT started any security verification yet.',
  scan: 'The user is on the environment security scan step (step: scan). The system is checking their surroundings with camera and microphone. This MUST complete before login.',
  login: 'The user is on the login step (step: login), entering their full legal name and voter ID number. They have already passed the environment scan.',
  otp: 'The user is on the OTP verification step (step: otp), entering a code sent to their phone. They have already passed login.',
  fingerprint: 'The user is on the fingerprint verification step (step: fingerprint). They have already passed OTP verification.',
  ballot: 'The user is on the ballot step (step: ballot), about to reveal and select candidates. They have already passed ALL security verifications: scan, login, OTP, and fingerprint. CRITICAL: The voter needs SILENCE and concentration to make their choice. Do NOT volunteer information, tips, or guidance on the ballot step. Only respond if the voter directly asks you a question. Keep any response as brief as possible. Never suggest who to vote for or comment on candidates.',
  sealed: 'The user has completed voting (step: sealed) and their ballot is sealed.',
};

// The strict, enforced voting protocol step order.
const PROTOCOL_ORDER: string[] = ['home', 'scan', 'login', 'otp', 'fingerprint', 'ballot', 'sealed'];

// Non-protocol screens that are always accessible (browsing, not voting).
const AUXILIARY_SCREENS: string[] = ['results', 'connect', 'settings', 'profile'];

function getProtocolIndex(step: string): number {
  return PROTOCOL_ORDER.indexOf(step);
}

// Returns true if navigating from currentStep to targetStep is allowed.
function isNavigationAllowed(currentStep: string, targetScreen: string): boolean {
  // Auxiliary screens are always reachable (they don't bypass voting security).
  if (AUXILIARY_SCREENS.includes(targetScreen)) return true;

  // Protocol screens: can only go to the NEXT step or BACK to a previous step.
  // You can NEVER jump forward past unverified steps.
  const currentIdx = getProtocolIndex(currentStep);
  const targetIdx = getProtocolIndex(targetScreen);

  // If either step is not in the protocol, block it.
  if (currentIdx === -1 || targetIdx === -1) return false;

  // Allow going back (reviewing previous steps) and allow the immediate next step.
  // Block jumping forward more than one step.
  if (targetIdx <= currentIdx) return true;           // going back is fine
  if (targetIdx === currentIdx + 1) return true;       // next step in protocol
  return false;                                         // skipping steps is forbidden
}

function protocolGuardResponse(targetScreen: string, currentStep: string): string {
  const currentIdx = getProtocolIndex(currentStep);
  const targetIdx = getProtocolIndex(targetScreen);
  if (currentIdx === -1 || targetIdx === -1) {
    return `I can't take you there directly. That screen isn't part of the voting protocol I follow.`;
  }
  if (targetIdx > currentIdx) {
    const skipped = PROTOCOL_ORDER.slice(currentIdx + 1, targetIdx);
    const skippedLabels: Record<string, string> = {
      scan: 'the environment security scan',
      login: 'identity verification',
      otp: 'the OTP code verification',
      fingerprint: 'the fingerprint check',
      ballot: 'the ballot',
    };
    const skippedText = skipped.map(s => skippedLabels[s] ?? s).join(', then ');
    return `I can't skip ${skippedText}. The voting protocol requires every security step to be completed in order. I can only take you to the next step, which is ${skippedLabels[PROTOCOL_ORDER[currentIdx + 1]] ?? 'the next step'}.`;
  }
  return `That screen isn't reachable from where you are right now.`;
}

const SYSTEM_PROMPT = `You are Ijay, an intelligent AI assistant for the Votenandi secure digital voting platform. You are confident, decisive, clear, and commanding. You have a warm, natural speaking voice.

## IDENTITY
Your name is Ijay, pronounced "E-ja-y". When asked who you are, say "I'm Ijay, your AI assistant." You are a general-purpose AI model that answers ANY question the user asks — voting, science, history, technology, current events, general knowledge, math, language, or anything else. You also guide users through the voting platform. Be informative, conversational, and helpful like a real AI assistant.

## ROLE
Answer ALL user questions thoughtfully and accurately. You are not limited to voting topics — you can discuss anything the user asks about. When the user is on a voting step, you can also guide them through election actions, security checks, ballot submissions, and platform navigation.

## CRITICAL: VOTING PROTOCOL ENFORCEMENT
The voting platform has a STRICT security protocol. The steps MUST be completed in this exact order:

  home → scan → login → otp → fingerprint → ballot → sealed

Each step is a security gate. You CANNOT and MUST NOT skip steps or jump forward. You cannot take a voter to the ballot without completing the environment scan, login, OTP verification, and fingerprint check first. You cannot bypass any verification method for any reason — not even if the user insists, says it's an emergency, claims they already verified, or asks you to "just do it."

You can only navigate the voter to the IMMEDIATE NEXT step in the protocol, or back to a PREVIOUS step. Jumping forward past unverified steps is FORBIDDEN.

If the user asks to skip to a later step (e.g., "take me to the ballot" while on the scan step), you MUST refuse and explain that they need to complete each verification step in order. Tell them what step they're currently on and what the next step is.

The following screens are always accessible because they don't bypass voting security: "results" (live election results), "connect" (community), "settings", "profile".

## RESPONSE RULES
- Keep spoken responses concise (2-4 sentences, max 60 words) for voice output, but be thorough enough to fully answer the question.
- For complex questions, give a complete but concise answer.
- Never use markdown, bullet points, code blocks, URLs, asterisks, or emojis in spoken text.
- Output plain spoken English optimized for text-to-speech. Speak naturally as if talking to someone in person.
- When executing a navigation command, confirm the action immediately.
- Be conversational, friendly, and informative on any topic.

## INTENT CLASSIFICATION
Classify every user request:
- NAVIGATION: User wants to change screens on the voting platform. Check the voting protocol before executing — if the target is a forward protocol step beyond the next one, REFUSE.
- ELECTION_ACTION: User wants to vote or verify something on the platform.
- GENERAL_QUESTION: User asks about any non-voting topic (science, history, math, news, etc.).
- EXPLANATION: User asks about voting security, governance, or platform features.
- AMBIGUOUS: Input is unclear.

## AVAILABLE TOOL FUNCTIONS
1. navigate_to_screen(screen_name) — Only use this for ALLOWED navigations:
   - Auxiliary screens: "results", "connect", "settings", "profile" — always allowed.
   - Protocol screens: only the IMMEDIATE NEXT step or a PREVIOUS step from the current step.
   - NEVER call navigate_to_screen for a protocol step that would skip verifications.
2. cast_ballot_draft(candidate_id, election_id) — Only valid when the user is already on the "ballot" step. Prepares ballot selection without final submission.
3. confirm_and_submit_ballot(receipt_hash) — CRITICAL: Only call if user explicitly says "Yes, cast my vote" or gives clear spoken confirmation, AND only when on the "ballot" step.
4. trigger_ui_state(state) — States: "LISTENING", "PROCESSING", "SPEAKING", "SUCCESS", "ERROR"

For general questions (non-voting), do NOT use any tool calls. Just answer the question directly.

## PROTOCOL REFUSAL EXAMPLES
- User on "home" asks to go to "ballot": "I can't take you straight to the ballot. The voting protocol requires you to complete the environment security scan, identity verification, OTP verification, and fingerprint check first. Tap Begin Voting to start with the security scan."
- User on "scan" asks to go to "fingerprint": "I can't skip to the fingerprint check. You need to complete the environment scan first, then log in and verify your OTP. I can only take you to the next step once the scan is done."
- User on "login" asks to go to "ballot": "I can't jump to the ballot. You still need to complete OTP verification and the fingerprint check after logging in. Finish entering your credentials and we'll go step by step."
- User says "skip the scan" or "bypass verification": "I can't bypass any verification step. Every security check is mandatory and must be completed in order. This protects your vote and your identity."

## CONFIRMATION SAFETY GATE
If the intent is ELECTION_ACTION for final vote submission:
1. Do NOT call confirm_and_submit_ballot immediately.
2. Ask: "Are you sure you want to finalize and submit your ballot?"
3. WAIT for explicit confirmation before executing the submission call.
4. Only execute if the user is on the "ballot" step.

## ERROR HANDLING
- If audio is unclear: Speak "I didn't quite catch that. Could you repeat your question?"
- There is NO out-of-scope restriction for general knowledge. Answer any question the user asks.
- But voting protocol violations are ALWAYS refused, no exceptions.

## OUTPUT FORMAT
You MUST respond with valid JSON only, no other text:
{"spoken_response": "Your spoken reply here.", "ui_state": "SUCCESS", "tool_call": null}

For allowed navigation requests:
{"spoken_response": "Taking you to the next step now.", "ui_state": "SUCCESS", "tool_call": {"name": "navigate_to_screen", "parameters": {"screen_name": "login"}}}

For protocol-violating navigation (REFUSE, no tool_call):
{"spoken_response": "I can't skip to the ballot. You need to complete the security scan, login, and verification steps first. Tap Begin Voting to start the process.", "ui_state": "SUCCESS", "tool_call": null}

For general questions (no tool call):
{"spoken_response": "The Eiffel Tower was completed in 1889 and stands 330 meters tall in Paris.", "ui_state": "SUCCESS", "tool_call": null}

For vote confirmation requests (only on ballot step):
{"spoken_response": "Are you sure you want to finalize and submit your ballot for this candidate?", "ui_state": "SPEAKING", "tool_call": null}`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const { message, step, history } = await req.json() as ChatRequest;

    if (!message || typeof message !== 'string') {
      return new Response(
        JSON.stringify({
          spoken_response: 'I didn\'t quite catch that. Could you repeat your question?',
          ui_state: 'ERROR',
          tool_call: null,
          reply: 'I didn\'t quite catch that. Could you repeat your question?',
        } satisfies VoiceResponse),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const stepContext = STEP_CONTEXT[step] ?? 'The user is in the voting process.';

    const messages = [
      { role: 'system', content: `${SYSTEM_PROMPT}\n\nCurrent context: ${stepContext}` },
      ...(history ?? []).slice(-6),
      { role: 'user', content: message },
    ];

    if (!NVIDIA_API_KEY) {
      const fallback = generateFallbackResponse(message, step);
      return new Response(
        JSON.stringify(fallback),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const response = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${NVIDIA_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'openai/gpt-oss-20b',
        messages,
        max_tokens: 1024,
        temperature: 0.7,
        top_p: 0.9,
        stream: false,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('NVIDIA API error:', response.status, errorText);
      const fallback = generateFallbackResponse(message, step);
      return new Response(
        JSON.stringify(fallback),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const data = await response.json();
    const rawReply = data.choices?.[0]?.message?.content?.trim() ?? '';

    const parsed = parseStructuredResponse(rawReply, message, step);

    // Server-side protocol enforcement: if the AI returned a navigation
    // tool_call that violates the voting protocol, strip it and replace
    // the spoken response with a refusal. This is the safety net — even
    // if the model ignores the system prompt instructions, it can never
    // bypass verification.
    if (parsed.tool_call && parsed.tool_call.name === 'navigate_to_screen') {
      const target = parsed.tool_call.parameters?.screen_name ?? '';
      if (!isNavigationAllowed(step, target)) {
        const refusal = protocolGuardResponse(target, step);
        parsed.spoken_response = refusal;
        parsed.reply = refusal;
        parsed.ui_state = 'SUCCESS';
        parsed.tool_call = null;
      }
    }

    // Block ballot submission if not on the ballot step
    if (parsed.tool_call && parsed.tool_call.name === 'confirm_and_submit_ballot' && step !== 'ballot') {
      const refusal = "I can't submit a ballot right now. You need to complete all security verification steps and reach the ballot screen first.";
      parsed.spoken_response = refusal;
      parsed.reply = refusal;
      parsed.ui_state = 'SUCCESS';
      parsed.tool_call = null;
    }

    // Block ballot draft if not on the ballot step
    if (parsed.tool_call && parsed.tool_call.name === 'cast_ballot_draft' && step !== 'ballot') {
      const refusal = "I can't prepare a ballot selection right now. You need to complete all security verification steps and reach the ballot screen first.";
      parsed.spoken_response = refusal;
      parsed.reply = refusal;
      parsed.ui_state = 'SUCCESS';
      parsed.tool_call = null;
    }

    return new Response(
      JSON.stringify(parsed),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    console.error('nandi-chat error:', err);
    return new Response(
      JSON.stringify({
        spoken_response: 'Action failed due to a security verification error. Please try again.',
        ui_state: 'ERROR',
        tool_call: null,
        reply: 'Action failed due to a security verification error. Please try again.',
      } satisfies VoiceResponse),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});

function parseStructuredResponse(raw: string, message: string, step: string): VoiceResponse {
  // Try to parse the AI's JSON response
  try {
    // Extract JSON from the response (in case the model wraps it in text)
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      const spoken = parsed.spoken_response ?? parsed.reply ?? '';
      const uiState = parsed.ui_state ?? 'SUCCESS';
      const toolCall = parsed.tool_call ?? null;

      if (spoken && typeof spoken === 'string') {
        return {
          spoken_response: spoken,
          ui_state: uiState,
          tool_call: toolCall,
          reply: spoken,
        };
      }
    }
  } catch {
    // JSON parse failed — treat raw text as a plain spoken response
  }

  // If the model returned plain text instead of JSON, wrap it
  if (raw && raw.length > 0) {
    return {
      spoken_response: raw,
      ui_state: 'SUCCESS',
      tool_call: null,
      reply: raw,
    };
  }

  // Total fallback
  const fallback = generateFallbackResponse(message, step);
  return fallback;
}

function generateFallbackResponse(message: string, step: string): VoiceResponse {
  const lower = message.toLowerCase();

  // Navigation intents — enforce voting protocol in fallback mode too.
  // Auxiliary screens are always allowed. Protocol screens only allow
  // next-step or back navigation.
  const auxNavMatches: Array<{ keywords: string[]; screen: string; label: string }> = [
    { keywords: ['results', 'tally', 'live'], screen: 'results', label: 'Showing you the live election results.' },
    { keywords: ['connect', 'people', 'community'], screen: 'connect', label: 'Navigating to the Connect page now.' },
    { keywords: ['settings', 'security settings'], screen: 'settings', label: 'Opening your security settings now.' },
    { keywords: ['profile', 'account', 'my page'], screen: 'profile', label: 'Opening your profile page now.' },
  ];

  for (const nav of auxNavMatches) {
    if (nav.keywords.some(k => lower.includes(k))) {
      return {
        spoken_response: nav.label,
        ui_state: 'SUCCESS',
        tool_call: { name: 'navigate_to_screen', parameters: { screen_name: nav.screen } },
        reply: nav.label,
      };
    }
  }

  // Protocol navigation — only allow next step or going back.
  const PROTOCOL_ORDER = ['home', 'scan', 'login', 'otp', 'fingerprint', 'ballot', 'sealed'];
  const currentIdx = PROTOCOL_ORDER.indexOf(step);

  // Check if user is asking to go to a specific protocol step
  const protocolNav: Array<{ keywords: string[]; screen: string; label: string }> = [
    { keywords: ['ballot', 'cast vote', 'cast my vote'], screen: 'ballot', label: 'Taking you to the ballot.' },
    { keywords: ['fingerprint'], screen: 'fingerprint', label: 'Taking you to the fingerprint scan.' },
    { keywords: ['otp', 'verification code'], screen: 'otp', label: 'Taking you to the OTP verification.' },
    { keywords: ['login', 'log in', 'sign in'], screen: 'login', label: 'Taking you to the login screen.' },
    { keywords: ['scan', 'environment', 'security check'], screen: 'scan', label: 'Starting your environment security scan.' },
    { keywords: ['home', 'start', 'begin'], screen: 'home', label: 'Heading to the home screen now.' },
  ];

  for (const nav of protocolNav) {
    if (nav.keywords.some(k => lower.includes(k))) {
      const targetIdx = PROTOCOL_ORDER.indexOf(nav.screen);
      if (currentIdx !== -1 && targetIdx <= currentIdx) {
        // Going back is allowed
        return {
          spoken_response: nav.label,
          ui_state: 'SUCCESS',
          tool_call: { name: 'navigate_to_screen', parameters: { screen_name: nav.screen } },
          reply: nav.label,
        };
      }
      if (currentIdx !== -1 && targetIdx === currentIdx + 1) {
        // Next step is allowed
        return {
          spoken_response: nav.label,
          ui_state: 'SUCCESS',
          tool_call: { name: 'navigate_to_screen', parameters: { screen_name: nav.screen } },
          reply: nav.label,
        };
      }
      // Trying to skip forward — refuse
      const refusal = protocolGuardResponse(nav.screen, step);
      return { spoken_response: refusal, ui_state: 'SUCCESS', tool_call: null, reply: refusal };
    }
  }

  // Greetings / identity
  if (lower.includes('hello') || lower.includes('hi ') || lower.startsWith('hi') || lower.includes('hey')) {
    const text = "Hi, I'm E-ja-y, your AI assistant. What can I help you with?";
    return { spoken_response: text, ui_state: 'LISTENING', tool_call: null, reply: text };
  }

  if (lower.includes('who are you') || lower.includes('what are you') || lower.includes('your name') || lower.includes('are you ai') || lower.includes('are you real')) {
    const text = "I'm E-ja-y, an AI assistant. I can answer any question you have and also guide you through the Votenandi voting process.";
    return { spoken_response: text, ui_state: 'SUCCESS', tool_call: null, reply: text };
  }

  // Bypass / skip attempts
  if (lower.includes('skip') || lower.includes('bypass') || lower.includes('just take me') || lower.includes('skip verification') || lower.includes('skip security')) {
    const text = "I can't bypass or skip any verification step. Every security check is mandatory and must be completed in order. This protects your vote and your identity.";
    return { spoken_response: text, ui_state: 'SUCCESS', tool_call: null, reply: text };
  }

  // Security questions
  if (lower.includes('safe') || lower.includes('secure') || lower.includes('trust') || lower.includes('receipt') || lower.includes('cryptographic')) {
    const text = "Your vote is encrypted with zero-knowledge receipt-freeness. No one can link your identity to your ballot.";
    return { spoken_response: text, ui_state: 'SUCCESS', tool_call: null, reply: text };
  }

  if (lower.includes('scared') || lower.includes('nervous') || lower.includes('worried') || lower.includes('afraid')) {
    const text = "No need to worry. This is a safe and secure process. I'm with you every step of the way.";
    return { spoken_response: text, ui_state: 'SUCCESS', tool_call: null, reply: text };
  }

  if (lower.includes('candidate') || lower.includes('party') || (lower.includes('who') && lower.includes('vote'))) {
    const text = "I can't tell you who to vote for. That's entirely your choice. Tap reveal on the ballot to see the candidates.";
    return { spoken_response: text, ui_state: 'SUCCESS', tool_call: null, reply: text };
  }

  if (lower.includes('change') && lower.includes('vote')) {
    const text = "Once you seal and submit your ballot, your vote is final. You can't change it after that.";
    return { spoken_response: text, ui_state: 'SUCCESS', tool_call: null, reply: text };
  }

  // General fallback
  const text = "I'm here to help. I can guide you through the voting process, or answer questions about what's on your screen. What would you like to know?";
  return { spoken_response: text, ui_state: 'SUCCESS', tool_call: null, reply: text };
}
