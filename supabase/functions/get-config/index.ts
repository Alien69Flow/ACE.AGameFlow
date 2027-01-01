import { getCorsHeaders, handleOptions } from "../_shared/cors.ts";

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') return handleOptions(origin);
  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers: { ...getCorsHeaders(origin), 'Content-Type': 'application/json' } });
  }
  return new Response(
    JSON.stringify({
      url: Deno.env.get('SUPABASE_URL') ?? null,
      anonKey: Deno.env.get('SUPABASE_ANON_KEY') ?? null,
    }),
    { headers: { ...getCorsHeaders(origin), 'Content-Type': 'application/json' } }
  );
});
