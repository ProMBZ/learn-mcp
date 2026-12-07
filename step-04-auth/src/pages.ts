function html(body: string): Response {
  return new Response(
    "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>GearStock access</title><style>:root{color-scheme:light;--ink:#17212b;--muted:#66727f;--line:#dfe5ea;--brand:#176b67;--brand2:#0f4f4c;--wash:#eef7f5}*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(circle at 8% 0%,#dff3ee 0,transparent 34%),linear-gradient(135deg,#f8fafb 0%,#edf3f1 100%);font:15px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif;color:var(--ink)}.shell{width:min(100% - 32px,760px);margin:6vh auto}.brand{display:flex;align-items:center;gap:12px;margin:0 0 18px}.mark{display:grid;place-items:center;width:42px;height:42px;border-radius:13px;background:var(--ink);color:#b9f2e4;font-weight:800;letter-spacing:-.06em;box-shadow:0 10px 24px #17212b22}.brand strong{font-size:18px;letter-spacing:-.02em}.brand span{display:block;color:var(--muted);font-size:12px}.card{background:#fffffff2;border:1px solid #fff;border-radius:24px;padding:clamp(24px,5vw,48px);box-shadow:0 24px 70px #173b3a18}.eyebrow{color:var(--brand);font-size:12px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}h1{font-size:clamp(28px,5vw,42px);line-height:1.05;letter-spacing:-.045em;margin:8px 0 12px}h2{font-size:20px;margin:0 0 8px}p{color:var(--muted);margin:10px 0}.notice{background:var(--wash);border:1px solid #cae8df;border-radius:16px;padding:14px 16px;margin:24px 0;color:#28534e}.grid{display:grid;gap:16px;grid-template-columns:repeat(2,minmax(0,1fr))}@media(max-width:620px){.grid{grid-template-columns:1fr}}label{display:block;color:var(--ink);font-weight:650;margin:16px 0 7px}input,select{display:block;width:100%;padding:13px 14px;border:1px solid var(--line);border-radius:12px;background:#fff;color:var(--ink);font:inherit;outline:none}input:focus,select:focus{border-color:var(--brand);box-shadow:0 0 0 4px #176b671c}button{width:100%;padding:13px 16px;border:0;border-radius:12px;background:var(--brand);color:#fff;font:700 15px inherit;cursor:pointer;transition:transform .15s,background .15s;margin-top:20px}button:hover{background:var(--brand2);transform:translateY(-1px)}button.secondary{background:#fff;color:var(--ink);border:1px solid var(--line)}.actions{display:grid;grid-template-columns:1fr 1fr;gap:12px}.meta{display:grid;gap:9px;margin:24px 0}.meta div{display:flex;justify-content:space-between;gap:18px;padding:12px 0;border-bottom:1px solid #edf0f2}.meta b{font-size:13px}.meta span{color:var(--muted);font-size:13px;text-align:right;overflow-wrap:anywhere}small{color:var(--muted)}#error{color:#a33;white-space:pre-wrap;margin-top:14px;font-weight:600}.foot{margin-top:16px;color:var(--muted);font-size:12px;text-align:center}</style></head><body><div class=\"shell\"><div class=\"brand\"><div class=\"mark\">GS</div><div><strong>GearStock</strong><span>Inventory, without the spreadsheet maze.</span></div></div><main class=\"card\">" +
      body +
      "</main><div class=\"foot\">Secure access for your selected shop · GearStock MCP</div></div></body></html>",
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } },
  );
}
function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}
function signedQuery(url: URL): string {
  const keys = new Set(["sig", "ba_param", ...url.searchParams.getAll("ba_param")]);
  return new URLSearchParams([...url.searchParams].filter(([key]) => keys.has(key))).toString();
}
export function signInPage(url: URL): Response {
  const query = JSON.stringify(signedQuery(url));
  return html(
    "<div class=\"eyebrow\">Connect your workspace</div><h1>Sign in to continue</h1><p>Use your GearStock account to securely connect this AI client to your shop workspace.</p>" +
    "<div class=\"notice\"><b>New here?</b> Add your name below and we’ll create your account and personal shop workspace.</div>" +
    "<form id=\"auth\"><div class=\"grid\"><div><label>Name <small>(new accounts)</small></label><input name=\"name\" autocomplete=\"name\" placeholder=\"Alex Morgan\"></div><div><label>Email</label><input name=\"email\" type=\"email\" required autocomplete=\"email\" placeholder=\"you@shop.com\"></div></div>" +
    "<label>Password <small>(12 characters minimum)</small></label><input name=\"password\" type=\"password\" minlength=\"12\" required autocomplete=\"current-password\" placeholder=\"Your secure password\">" +
    "<button type=\"submit\">Continue securely →</button></form><p id=\"error\"></p><script>" +
    "const oauth_query=" + query + ";" +
    "document.getElementById('auth').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const name=String(f.get('name')||'').trim();const body={email:String(f.get('email')),password:String(f.get('password')),oauth_query};" +
    "if(name)body.name=name;const path=name?'sign-up/email':'sign-in/email';try{const r=await fetch('/api/auth/'+path,{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||d.error||('HTTP '+r.status));const out=d.data||d;if(out.url)location.assign(out.url);else if(out.redirect&&out.url)location.assign(out.url);else if(oauth_query)location.reload();else location.assign('/');}catch(err){document.getElementById('error').textContent=err.message;}};" +
    "</script>",
  );
}
export function consentPage(clientName: string, clientHost: string, redirectHost: string, scopes: string, query: string): Response {
  return html(
    "<div class=\"eyebrow\">Authorization request</div><h1>Connect GearStock?</h1><p><strong>" + esc(clientName) + "</strong> is asking to connect to your selected shop workspace.</p>" +
    "<div class=\"meta\"><div><b>Client host</b><span>" + esc(clientHost) + "</span></div><div><b>Redirect destination</b><span>" + esc(redirectHost) + "</span></div><div><b>Permissions</b><span>" + esc(scopes || "basic profile") + "</span></div></div>" +
    "<div class=\"notice\"><b>Before you approve:</b> confirm the host and redirect destination belong to the app you intended to connect. The client name is self-asserted.</div>" +
    "<div class=\"actions\"><button class=\"secondary\" id=\"deny\">Cancel</button><button id=\"approve\">Approve connection</button></div><p id=\"error\"></p><script>" +
    "const oauth_query=" + JSON.stringify(query) + ";" +
    "async function decide(accept){const r=await fetch('/api/auth/oauth2/consent',{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify({accept,oauth_query})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||d.error||('HTTP '+r.status));const out=d.data||d;if(!out.url)throw new Error('No authorization continuation URL returned.');location.assign(out.url);}" +
    "document.getElementById('approve').onclick=()=>decide(true).catch(e=>document.getElementById('error').textContent=e.message);" +
    "document.getElementById('deny').onclick=()=>decide(false).catch(e=>document.getElementById('error').textContent=e.message);" +
    "</script>",
  );
}
export function organizationPickerPage(organizations: Array<{ id: string; name: string }>, query: string): Response {
  const options = organizations.map((org) => "<option value=\"" + esc(org.id) + "\">" + esc(org.name) + "</option>").join("");
  return html(
    "<div class=\"eyebrow\">Workspace selection</div><h1>Choose your shop</h1><p>Your connector token will be bound to exactly one workspace. You can change this later by reconnecting.</p>" +
    "<div class=\"notice\"><b>Why this matters:</b> GearStock uses this selection to keep inventory data isolated between companies.</div>" +
    "<label>Workspace</label><select id=\"org\">" + options + "</select><button id=\"continue\">Continue to GearStock →</button><p id=\"error\"></p><script>" +
    "const oauth_query=" + JSON.stringify(query) + ";" +
    "document.getElementById('continue').onclick=async()=>{try{const h={'content-type':'application/json'};let r=await fetch('/api/auth/organization/set-active',{method:'POST',credentials:'include',headers:h,body:JSON.stringify({organizationId:document.getElementById('org').value,oauth_query})});let d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||d.error||'Could not select company.');r=await fetch('/api/auth/oauth2/continue',{method:'POST',credentials:'include',headers:h,body:JSON.stringify({postLogin:true,oauth_query})});d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||d.error||'Could not continue authorization.');const out=d.data||d;if(!out.url)throw new Error('No continuation URL returned.');location.assign(out.url);}catch(e){document.getElementById('error').textContent=e.message;}};" +
    "</script>",
  );
}
export function errorPage(message: string, status = 400): Response {
  return new Response(html("<div class=\"eyebrow\">Something needs attention</div><h1>We couldn’t continue</h1><p>" + esc(message) + "</p><button onclick=\"history.back()\">Go back</button>").body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
