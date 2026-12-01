// The catalogue's front page for people: browse the mock listings in a browser.
// Machines keep using /v1; this page calls the same public API.
export const HOME_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Furnish catalogue · mock listings</title><meta name="robots" content="noindex">
<style>
:root{color-scheme:light dark;--bg:light-dark(#f6f4f0,#111317);--card:light-dark(#fff,#191c22);--ink:light-dark(#17191d,#eef0f3);--muted:light-dark(#6b7280,#9aa3af);--edge:light-dark(#e4e0d8,#2b3038)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
header{padding:28px max(4vw,16px) 8px;max-width:1280px;margin:0 auto}h1{margin:0;font-size:30px;letter-spacing:-.02em}header p{color:var(--muted);margin:6px 0 0;max-width:70ch}
form{display:flex;flex-wrap:wrap;gap:8px;padding:14px max(4vw,16px);max-width:1280px;margin:0 auto;position:sticky;top:0;background:var(--bg);z-index:2}
input,select,button{font:inherit;padding:9px 11px;border-radius:10px;border:1px solid var(--edge);background:var(--card);color:var(--ink)}input[type=number]{width:150px}button{font-weight:700;cursor:pointer;background:var(--ink);color:var(--card);border-color:var(--ink)}
.meta{max-width:1280px;margin:0 auto;padding:0 max(4vw,16px);color:var(--muted);font-size:14px}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px;padding:14px max(4vw,16px) 30px;max-width:1280px;margin:0 auto}
.c{background:var(--card);border:1px solid var(--edge);border-radius:14px;overflow:hidden;display:flex;flex-direction:column}.c img{width:100%;aspect-ratio:4/3;object-fit:cover;background:#f3f1ec;cursor:zoom-in}
.c div{padding:10px 12px 12px;display:grid;gap:2px}.c b{font-size:15px}.c span{color:var(--muted);font-size:13px}.c .p{font-weight:800;font-size:16px;color:var(--ink);margin-top:4px}
.more{text-align:center;padding:0 0 40px}footer{color:var(--muted);font-size:13px;text-align:center;padding:0 16px 30px}a{color:inherit}
dialog{border:0;border-radius:16px;padding:0;max-width:min(980px,94vw);background:var(--card);color:var(--ink)}dialog img{width:100%;display:block}dialog p{padding:10px 16px;margin:0}
</style></head><body>
<header><h1>Furnish catalogue</h1><p>The mock backend behind the Furnish MCP server: 526 fictional pieces from 64 fictional galleries, studios and makers. Every name is invented and the pictures are drawn to each piece's true proportions. Machines use <a href="/v1">/v1</a>; the MCP server and its guide live at <a href="https://iaos21-furnish.vercel.app/">iaos21-furnish.vercel.app</a>.</p></header>
<form id="f">
<input name="q" placeholder="Words: walnut, fluted, a maker…" aria-label="Words">
<select name="category" aria-label="Category"><option value="">Any kind</option></select>
<input name="width_max" type="number" placeholder="Max width cm" aria-label="Max width in cm">
<input name="price_max" type="number" placeholder="Max price $" aria-label="Max price in dollars">
<select name="availability" aria-label="Availability"><option value="in_stock,made_to_order">Available</option><option value="in_stock">In stock</option><option value="">Any status</option></select>
<select name="sort" aria-label="Sort"><option value="relevance">Best match</option><option value="price_asc">Price, low first</option><option value="price_desc">Price, high first</option><option value="newest">Newest</option></select>
<button>Search</button></form>
<div class="meta" id="meta"></div><main id="grid"></main><div class="more"><button id="more" hidden>Show more</button></div>
<dialog id="d"><img id="di" alt=""><p id="dp"></p></dialog>
<footer>Prices are shown in each seller's currency, with dollars for comparison at fixed demo rates.</footer>
<script>
const $=(s)=>document.querySelector(s),esc=(s)=>String(s??'').replace(/[&<>"]/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c])
let fx={},offset=0,params=new URLSearchParams()
const money=(a,c)=>new Intl.NumberFormat('en-US',{style:'currency',currency:c,maximumFractionDigits:0}).format(a)
fetch('/v1/categories').then(r=>r.json()).then(cs=>{$('[name=category]').innerHTML+=cs.map(c=>'<option value="'+c.id+'">'+c.id.replace('_',' ')+' ('+c.count+')</option>').join('')})
fetch('/v1/fx').then(r=>r.json()).then(r=>{fx=r.rates;run()})
function run(add){
  if(!add){offset=0;params=new URLSearchParams();for(const[k,v]of new FormData($('#f')))if(v)params.set(k,v);if(!params.has('availability')&&$('[name=availability]').value)params.set('availability',$('[name=availability]').value)}
  params.set('limit','24');params.set('offset',offset);params.set('currency','USD')
  fetch('/v1/pieces?'+params).then(r=>r.json()).then(d=>{
    const html=d.items.map(p=>{const m=p.materials[0],usd=p.price.amount*(fx[p.price.currency]||1)
      return '<article class="c"><img loading="lazy" src="'+p.images[0].url+'" data-room="'+p.images[2].url+'" alt="'+esc(p.title)+'"><div><b>'+esc(p.title)+'</b><span>'+p.dimensions_cm.width+' × '+p.dimensions_cm.depth+' × '+p.dimensions_cm.height+' cm · '+esc((m.construction==='veneer'?m.name+' veneer':m.name)+(m.finish&&m.finish!=='natural'?', '+m.finish:''))+'</span><span>'+esc(p.period==='contemporary'?'contemporary':p.period+' ('+p.year+')')+' · '+esc(p.designer)+'</span><span>'+esc(p.seller.name+', '+p.seller.city)+' · '+esc(p.availability.replace(/_/g,' '))+'</span><span class="p">'+(p.price.price_on_request?'Price on request':money(p.price.amount,p.price.currency)+(p.price.currency!=='USD'?' <span>≈ '+money(usd,'USD')+'</span>':''))+'</span><span>'+p.id+'</span></div></article>'}).join('')
    $('#grid').innerHTML=add?$('#grid').innerHTML+html:html
    $('#meta').textContent=d.total+' piece'+(d.total===1?'':'s')+' match'
    $('#more').hidden=d.next_offset==null;offset=d.next_offset??offset})
}
$('#f').onsubmit=(e)=>{e.preventDefault();run()};$('#more').onclick=()=>run(true)
$('#grid').onclick=(e)=>{const i=e.target.closest('img');if(!i)return;$('#di').src=i.dataset.room;$('#dp').textContent=i.alt+' in a room';$('#d').showModal()};$('#d').onclick=()=>$('#d').close()
</script></body></html>`
