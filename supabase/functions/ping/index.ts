Deno.serve(async () => {
  return new Response(JSON.stringify({ ok: true, t: Date.now() }), {
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
  });
});
