// Relayer proxy: forwards the browser's relayer calls to Zama's testnet relayer and adds the
// API key server-side, so the key never ships in the frontend bundle.
// Deploy: supabase secrets set ZAMA_API_KEY=... && supabase functions deploy relayer --no-verify-jwt
const UPSTREAM = "https://relayer.testnet.zama.org";
const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "*").split(",");

function cors(origin: string | null, requested?: string | null) {
  const allow = ALLOWED_ORIGINS.includes("*") ? "*" : origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "access-control-allow-origin": allow,
    "access-control-allow-methods": "GET,POST,OPTIONS",
    // Allow whatever the SDK asks to send; only content-type is forwarded upstream.
    "access-control-allow-headers": requested ?? "content-type",
  };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { headers: cors(origin, req.headers.get("access-control-request-headers")) });
  const url = new URL(req.url);
  // Strip the function prefix: /relayer/<rest> -> /<rest>
  const rest = url.pathname.replace(/^.*?\/relayer/, "") || "/";
  const upstream = await fetch(UPSTREAM + rest + url.search, {
    method: req.method,
    headers: {
      "content-type": req.headers.get("content-type") ?? "application/json",
      // The Sepolia relayer is open; a key is only needed for mainnet.
      ...(Deno.env.get("ZAMA_API_KEY") ? { "x-api-key": Deno.env.get("ZAMA_API_KEY")! } : {}),
    },
    body: req.method === "GET" ? undefined : await req.arrayBuffer(),
  });
  const headers = new Headers(cors(origin));
  headers.set("content-type", upstream.headers.get("content-type") ?? "application/json");
  return new Response(upstream.body, { status: upstream.status, headers });
});
