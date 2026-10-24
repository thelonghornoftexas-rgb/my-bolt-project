const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Client-Info, Apikey',
};

const NVIDIA_API_KEY = Deno.env.get('NVIDIA_API_KEY') ?? '';

// Nandi AI voice synthesis — converts text to natural speech via NVIDIA Magpie TTS

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const { text } = await req.json() as { text: string };

    if (!text || typeof text !== 'string') {
      return new Response(
        JSON.stringify({ error: 'Missing text field' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    if (!NVIDIA_API_KEY) {
      return new Response(
        JSON.stringify({ error: 'TTS API key not configured' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const truncated = text.slice(0, 500);

    const response = await fetch('https://integrate.api.nvidia.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${NVIDIA_API_KEY}`,
        'Accept': 'audio/wav',
      },
      body: JSON.stringify({
        model: 'magpie-tts-multilingual',
        input: truncated,
        voice: 'Magpie-Multilingual.EN-US.Aria',
        format: 'wav',
        sample_rate_hz: 22050,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('NVIDIA TTS error:', response.status, errorText);
      return new Response(
        JSON.stringify({ error: `TTS synthesis failed: ${response.status}` }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const audioBuffer = await response.arrayBuffer();

    return new Response(audioBuffer, {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'audio/wav',
        'Cache-Control': 'no-cache',
      },
    });
  } catch (err) {
    console.error('nandi-voice error:', err);
    return new Response(
      JSON.stringify({ error: 'Voice synthesis failed' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
