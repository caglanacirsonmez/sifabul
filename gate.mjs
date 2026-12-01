// Şifreli yayın girişi (yalnız scripts/build-pages.mjs çıktısında kullanılır).
// data.json.enc ve memory-snapshot.json.enc dosyalarını şifreyle açar, sonra uygulamayı yükler.
// Biçim: salt(16) | iv(12) | AES-GCM(gzip(düz metin)), PBKDF2-SHA256 600000 tur.
const ITERATIONS=600000,STORE='sifabul-key';
// v2: keys.json varsa paylaşılan dosyalar içerik anahtarı C ile, sahibe özel memory-snapshot K ile şifrelidir.
// Sahip: K = PBKDF2(şifre, salt) → C'yi sahip yuvasından açar. Misafir: ad + şifre → kendi yuvasından C; özel dosyalar ona verilmez.
const keysRes=await fetch('keys.json',{cache:'no-cache'}).catch(()=>null);
const keys=keysRes?.ok?await keysRes.json():null;
const files=['data.json','memory-snapshot.json'];
const enc=Object.fromEntries(await Promise.all(files.map(async name=>{const r=await fetch(name+'.enc',{cache:'no-cache'});if(!r.ok)throw Error(name+' yüklenemedi');return [name,new Uint8Array(await r.arrayBuffer())];})));
// İsteğe bağlı şifreli dosyalar: gömülü YZ ayarı, klasik kaynak bankası, yöntem önerileri.
for(const name of ['ai.json','references.json','methods.json']){const r=await fetch(name+'.enc',{cache:'no-cache'}).catch(()=>null);if(r?.ok)enc[name]=new Uint8Array(await r.arrayBuffer());}
const b64=bytes=>btoa(String.fromCharCode(...bytes)),unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const salt=keys?unb64(keys.salt):enc['data.json'].slice(0,16);
const isPrivate=name=>keys?(keys.private||[]).includes(name):false;
// Misafire boş, salt okunur hafıza verilir: dolap ve geçmiş görünmez.
const GUEST_MEMORY=JSON.stringify({inventory:{revision:0,items:[]},sessions:{revision:0,sessions:[],preferences:{remember:false}},writable:false,guest:true});

async function rawFrom(password,s){
 const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 return new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:s,iterations:ITERATIONS,hash:'SHA-256'},base,256));
}
const aesKey=raw=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
async function unwrap(raw,slot){return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(slot.iv)},await aesKey(raw),unb64(slot.ct)));}
async function guestId(name){const h=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(keys.salt+'|'+name.trim().toLocaleLowerCase('tr')));return [...new Uint8Array(h)].map(x=>x.toString(16).padStart(2,'0')).join('');}
async function decryptAll(names,raw,plain){const key=await aesKey(raw);for(const name of names){const buf=enc[name];const gz=await crypto.subtle.decrypt({name:'AES-GCM',iv:buf.slice(16,28)},key,buf.slice(28));plain[name]=await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).text();}}
/** creds: {role:'owner',k} ya da {role:'guest',c}. Döner: düz metinler. */
async function open(creds){
 const plain={},names=Object.keys(enc);
 if(!keys){await decryptAll(names,creds.k,plain);return plain;}
 const C=creds.role==='owner'?await unwrap(creds.k,keys.owner):creds.c;
 await decryptAll(names.filter(n=>!isPrivate(n)),C,plain);
 if(creds.role==='owner')await decryptAll(names.filter(isPrivate),creds.k,plain);
 else{plain['memory-snapshot.json']=GUEST_MEMORY;document.documentElement.dataset.role='guest';}
 return plain;
}
function start(plain){
 const data=JSON.parse(plain['data.json']);
 if(plain['ai.json'])try{globalThis.SIFABUL_SITE_AI=JSON.parse(plain['ai.json']);}catch{}
 const nativeFetch=window.fetch.bind(window);
 window.fetch=(input,init)=>{
  const url=new URL(typeof input==='string'?input:input.url,location.href);
  for(const name of Object.keys(plain))if(name!=='ai.json'&&url.origin===location.origin&&url.pathname.endsWith('/'+name))return Promise.resolve(new Response(plain[name],{headers:{'Content-Type':'application/json'}}));
  return nativeFetch(input,init);
 };
 // "Markdown indir" bağlantıları açık kaynak dosyasına gider; yayında yoktur, şifresi çözülmüş metinden indirilir.
 document.addEventListener('click',event=>{
  const a=event.target.closest?.('a[href^="sources/"]');if(!a)return;
  const record=data.records.find(r=>r.download===a.getAttribute('href'));if(!record)return;
  event.preventDefault();const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([record.original],{type:'text/markdown'}));link.download=record.download.split('/').pop();link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
 },true);
 document.getElementById('gate')?.remove();
 return import('./app.mjs?v=mx4f1eaq');
}

async function tryStored(){
 try{const raw=localStorage.getItem(STORE);if(!raw)return false;
  // Eski kayıt: yalnız sahip anahtarı (düz base64). Yeni kayıt: {r:'o',k} ya da {r:'g',c}.
  const v=raw.startsWith('{')?JSON.parse(raw):{r:'o',k:raw};
  const creds=v.r==='g'?{role:'guest',c:unb64(v.c)}:{role:'owner',k:unb64(v.k)};
  await start(await open(creds));return true;}
 catch{try{localStorage.removeItem(STORE);}catch{}return false;}
}

function showGate(){
 const style=document.createElement('style');
 style.textContent=`#gate{position:fixed;inset:0;z-index:10000;display:grid;place-items:center;padding:16px;background:radial-gradient(circle at 30% 20%,rgba(198,243,109,.12),transparent 55%),#07110d;color:#e8f4ec;font-family:system-ui,sans-serif}
#gate form{width:min(360px,100%);display:grid;gap:14px;padding:28px;border-radius:24px;background:rgba(206,255,224,.05);border:1px solid rgba(206,255,224,.14)}
#gate h1{margin:0;font:700 26px ui-rounded,system-ui}#gate p{margin:0;color:#b7cbbf;font-size:14px}
#gate input[type=password],#gate input[type=text]{padding:14px 18px;border-radius:999px;border:1px solid rgba(206,255,224,.2);background:rgba(0,0,0,.3);color:inherit;font-size:16px}
#gate input[type=password]:focus,#gate input[type=text]:focus{outline:2px solid #c6f36d;outline-offset:2px}
#gate label{display:flex;gap:8px;align-items:center;font-size:14px;color:#b7cbbf}
#gate button{padding:14px;border:0;border-radius:999px;background:#c6f36d;color:#11200a;font-weight:700;font-size:15px;cursor:pointer}
#gate button:disabled{opacity:.6}#gate .err{color:#ff9a85;min-height:1.2em}`;
 document.head.append(style);
 const gate=document.createElement('div');gate.id='gate';
 gate.innerHTML=`<form><h1>Şifa Bul</h1><p>Devam etmek için şifreyi girin.</p><input type="text" name="user" autocomplete="username" aria-label="Kullanıcı adı" placeholder="Kullanıcı adı (yalnız misafirler)" autocapitalize="none" spellcheck="false"><input type="password" autocomplete="current-password" aria-label="Şifre" placeholder="Şifre" required autofocus><label><input type="checkbox" checked> Bu cihazda hatırla</label><button type="submit">Aç</button><p class="err" role="alert"></p></form>`;
 document.body.append(gate);
 const form=gate.querySelector('form'),user=form.querySelector('input[name=user]'),input=form.querySelector('input[type=password]'),remember=form.querySelector('input[type=checkbox]'),button=form.querySelector('button'),err=form.querySelector('.err');
 input.focus();
 form.onsubmit=async event=>{
  event.preventDefault();button.disabled=true;button.textContent='Açılıyor…';err.textContent='';
  try{
   const name=user.value.trim();let creds,plain;
   if(name){
    if(!keys)throw Error('Bu sitede misafir girişi yok.');
    const id=await guestId(name),slot=(keys.guests||[]).find(g=>g.id===id);
    if(!slot)throw Error('Kullanıcı adı ya da şifre yanlış.');
    try{creds={role:'guest',c:await unwrap(await rawFrom(input.value,unb64(slot.salt)),slot)};}catch{throw Error('Kullanıcı adı ya da şifre yanlış.');}
   }else creds={role:'owner',k:await rawFrom(input.value,salt)};
   try{plain=await open(creds);}catch{throw Error(name?'Kullanıcı adı ya da şifre yanlış.':'Şifre yanlış.');}
   if(remember.checked){try{localStorage.setItem(STORE,JSON.stringify(creds.role==='guest'?{r:'g',c:b64(creds.c)}:{r:'o',k:b64(creds.k)}));}catch{}}
   await start(plain);
  }catch(e){err.textContent=e.message;button.disabled=false;button.textContent='Aç';input.select();}
 };
}

if(!(await tryStored()))showGate();
