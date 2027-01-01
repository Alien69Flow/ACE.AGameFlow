const ALLOWED_ORIGINS = [
  'https://ace.alienflow.space',
  'https://ljasfllzyeoxvfozzple.supabase.co',
];

export function getCorsHeaders(origin: string | null): Record<string, string> {
  const allowed = origin && ALLOWED_ORIGINS.includes(origin);
  return {
    'Access-Control-Allow-Origin': allowed ? origin! : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-telegram-init-data',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  };
}

export const handleOptions = (origin: string | null) =>
  new Response(null, { headers: getCorsHeaders(origin) });
