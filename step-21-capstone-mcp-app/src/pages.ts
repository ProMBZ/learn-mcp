function html(body: string): Response {
  return new Response(
    "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>GearStock</title><style>body{font:16px system-ui;max-width:560px;margin:8vh auto;padding:0 20px;color:#17202a}main{border:1px solid #ddd;border-radius:14px;padding:28px}label{display:block;margin:14px 0 6px}input,select,button{font:inherit;width:100%;padding:11px;border:1px solid #aaa;border-radius:8px}button{margin-top:18px;background:#17202a;color:white;cursor:pointer}small{color:#58616b}#error{color:#a11;white-space:pre-wrap}</style></head><body><main>" +
      body +
      "</main></body></html>",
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
    "<h1>Sign in to GearStock</h1><p>Use your shop account to authorize this MCP connection.</p>" +
    "<form id=\"auth\"><label>Name (only for a new account)</label><input name=\"name\" autocomplete=\"name\">" +
    "<label>Email</label><input name=\"email\" type=\"email\" required autocomplete=\"email\">" +
    "<label>Password (12 characters minimum)</label><input name=\"password\" type=\"password\" minlength=\"12\" required autocomplete=\"current-password\">" +
    "<button type=\"submit\">Continue</button></form><p id=\"error\"></p><script>" +
    "const oauth_query=" + query + ";" +
    "document.getElementById('auth').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target);const name=String(f.get('name')||'').trim();const body={email:String(f.get('email')),password:String(f.get('password')),oauth_query};" +
    "if(name)body.name=name;const path=name?'sign-up/email':'sign-in/email';try{const r=await fetch('/api/auth/'+path,{method:'POST',credentials:'include',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||d.error||('HTTP '+r.status));const out=d.data||d;if(out.url)location.assign(out.url);else if(out.redirect&&out.url)location.assign(out.url);else if(oauth_query)location.reload();else location.assign('/');}catch(err){document.getElementById('error').textContent=err.message;}};" +
    "</script>",
  );
}
export function consentPage(clientName: string, clientHost: string, redirectHost: string, scopes: string, query: string): Response {
  return html(
    "<h1>Approve GearStock access?</h1><p><strong>" + esc(clientName) + "</strong> is requesting access.</p>" +
    "<p>Client metadata host: <code>" + esc(clientHost) + "</code></p><p>Redirect destination: <code>" + esc(redirectHost) + "</code></p>" +
    "<p>Requested permissions: " + esc(scopes || "basic profile") + "</p>" +
    "<p><small>Client names are self-asserted metadata, not proof of identity. Check the host before approving.</small></p>" +
    "<button id=\"approve\">Approve</button><button id=\"deny\">Deny</button><p id=\"error\"></p><script>" +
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
    "<h1>Choose your GearStock company</h1><p>This connector token will be bound to the company you select.</p>" +
    "<label>Company</label><select id=\"org\">" + options + "</select><button id=\"continue\">Continue</button><p id=\"error\"></p><script>" +
    "const oauth_query=" + JSON.stringify(query) + ";" +
    "document.getElementById('continue').onclick=async()=>{try{const h={'content-type':'application/json'};let r=await fetch('/api/auth/organization/set-active',{method:'POST',credentials:'include',headers:h,body:JSON.stringify({organizationId:document.getElementById('org').value,oauth_query})});let d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||d.error||'Could not select company.');r=await fetch('/api/auth/oauth2/continue',{method:'POST',credentials:'include',headers:h,body:JSON.stringify({postLogin:true,oauth_query})});d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||d.error||'Could not continue authorization.');const out=d.data||d;if(!out.url)throw new Error('No continuation URL returned.');location.assign(out.url);}catch(e){document.getElementById('error').textContent=e.message;}};" +
    "</script>",
  );
}
export function errorPage(message: string, status = 400): Response {
  return new Response("<h1>GearStock could not continue</h1><p>" + esc(message) + "</p>", {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}