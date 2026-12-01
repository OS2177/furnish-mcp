// The two pages a person sees during sign-in. Plain HTML, no scripts beyond showing the gallery picker.
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

const STYLE = `:root{color-scheme:light dark;--bg:light-dark(#f6f4f0,#111317);--card:light-dark(#fff,#191c22);--ink:light-dark(#17191d,#eef0f3);--muted:light-dark(#6b7280,#9aa3af);--edge:light-dark(#e4e0d8,#2b3038)}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--ink);font:16px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px}
main{width:100%;max-width:440px;background:var(--card);border:1px solid var(--edge);border-radius:20px;padding:28px}
.mark{font-weight:800;letter-spacing:-.02em;font-size:20px;display:flex;align-items:center;gap:10px}
.mark i{width:26px;height:18px;border-radius:4px 4px 2px 2px;background:linear-gradient(#6b4430,#6b4430) 3px 14px/3px 4px no-repeat,linear-gradient(#6b4430,#6b4430) 20px 14px/3px 4px no-repeat,linear-gradient(#8a5a3c,#6b4430) 0 0/26px 14px no-repeat}
h1{font-size:22px;line-height:1.25;margin:18px 0 6px;font-weight:750;letter-spacing:-.01em}
p{margin:0 0 12px;color:var(--muted)}
ul{margin:4px 0 18px;padding-left:20px}li{margin:3px 0}
label{display:block;font-weight:600;font-size:14px;margin:14px 0 6px}
input,select{width:100%;font:inherit;padding:11px 12px;border-radius:11px;border:1px solid var(--edge);background:transparent;color:var(--ink)}
.roles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.roles label{margin:0;border:1px solid var(--edge);border-radius:11px;padding:10px;text-align:center;cursor:pointer;font-size:14px}
.roles input{display:none}.roles label:has(input:checked){border-color:var(--ink);outline:1px solid var(--ink)}
.check{display:flex;gap:8px;align-items:center;font-weight:500;color:var(--muted)}.check input{width:auto}
.btns{display:flex;gap:10px;margin-top:22px}
button{flex:1;font:inherit;font-weight:700;padding:12px;border-radius:12px;border:1px solid var(--edge);background:transparent;color:var(--ink);cursor:pointer}
button.go{background:var(--ink);color:var(--card);border-color:var(--ink)}
.who{border:1px solid var(--edge);border-radius:12px;padding:12px 14px;margin:10px 0}
.who b{display:block}.small{font-size:13px;color:var(--muted);margin-top:16px}
details summary{cursor:pointer;color:var(--muted);font-size:14px;margin-top:10px}`

export function signInPage(o: { client: string; scopes: string[]; request: string; session: { nm: string; role: string } | null; sellers: { id: string; label: string }[] }) {
  const canWrite = o.scopes.includes('projects:write')
  const fresh = `
    <label for="name">Your name</label><input id="name" name="name" maxlength="60" placeholder="e.g. Alex Moreau" ${o.session ? '' : 'required autofocus'}>
    <label>You are</label>
    <div class="roles">
      <label><input type="radio" name="role" value="designer" checked>Designer</label>
      <label><input type="radio" name="role" value="homeowner">Homeowner</label>
      <label><input type="radio" name="role" value="seller">Seller</label>
    </div>
    <div id="sel" hidden><label for="seller_id">Your gallery or studio</label><select id="seller_id" name="seller_id">${o.sellers.map((s) => `<option value="${esc(s.id)}">${esc(s.label)}</option>`).join('')}</select></div>`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sign in to Furnish</title><style>${STYLE}</style></head><body><main>
  <div class="mark"><i></i>Furnish</div>
  <h1>${esc(o.client)} wants to use your Furnish account</h1>
  <p>It will be able to:</p>
  <ul><li>search the catalogue for you</li>${o.scopes.includes('projects:read') ? '<li>see your projects</li>' : ''}${canWrite ? '<li>save, swap and remove pieces in your projects</li>' : ''}</ul>
  <form method="post" action="/oauth/authorize">
    <input type="hidden" name="request" value="${esc(o.request)}">
    ${o.session ? `<div class="who"><b>${esc(o.session.nm)}</b>${esc(o.session.role)} account on this browser</div><input type="hidden" name="mode" value="continue"><details><summary>Use a different account</summary>${fresh}</details>` : `<input type="hidden" name="mode" value="new">${fresh}`}
    ${canWrite ? '<label class="check"><input type="checkbox" name="allow_write" value="no"> Only let it look, not save</label>' : ''}
    <div class="btns"><button name="decision" value="deny">Cancel</button><button class="go" name="decision" value="allow">Allow</button></div>
  </form>
  <p class="small">Demo sign-in: no password. Each new name gets its own account, kept on this browser for 30 days. The catalogue is a demonstration and every gallery, maker and piece in it is fictional.</p>
  </main><script>
  const f=document.querySelector('form'),s=document.getElementById('sel'),d=document.querySelector('details');
  f.addEventListener('change',()=>{const r=f.querySelector('input[name=role]:checked');if(s)s.hidden=!r||r.value!=='seller'});
  if(d){d.addEventListener('toggle',()=>{f.querySelector('input[name=mode]').value=d.open?'new':'continue';const n=document.getElementById('name');n.required=d.open})}
  </script></body></html>`
}

export function donePage(message: string) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Furnish</title><style>${STYLE}</style></head><body><main><div class="mark"><i></i>Furnish</div><h1>Sign-in stopped</h1><p>${esc(message)}</p></main></body></html>`
}
