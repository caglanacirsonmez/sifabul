// Hızlı bulma yardımcıları: serbest yazıdan semptom kaynağı eşleme ve remedi modalite profili. DOM kullanmaz; testlenebilir.
import {axes,norm,evidence} from './search.mjs?v=mx7ku167';

const tokens=s=>norm(s).replace(/[^a-z0-9çğıöşü\s]/g,' ').split(/\s+/).filter(t=>t.length>=2);
const stem=t=>t.slice(0,Math.max(3,Math.min(4,t.length)));
const SUFFIX=/^(l[ae]r)?(im|in|um|un|i|u|si|su)?(d[ae]n?|t[ae]n?|n[ae]|[ae])?$/;
const inflected=(t,w)=>t.startsWith(w)&&SUFFIX.test(t.slice(w.length));
// Gündelik ifadeleri kaynak başlıklarına bağlayan küçük eş anlamlılar listesi.
const synonyms={grip:'influenza',viral:'soguk alginligi influenza',virus:'soguk alginligi influenza',nezle:'soguk alginligi',alerji:'saman nezlesi',bulanti:'kusma',regl:'adet',stres:'anksiyete',kaygi:'anksiyete',endise:'anksiyete',uyuyamama:'uykusuzluk',bocek:'isiriklar sokmalar',ari:'sokmalar',donme:'vertigo',sersemlik:'vertigo',yanik:'yaniklari',burkulma:'burkulma',morarma:'darbe carpma',dusme:'darbe dusme',kirik:'kemik kiriklari',aft:'agiz ici yaralar aftlar',bademcik:'tonsiller',tonsil:'tonsiller',gaz:'kolik',karin:'mide agrisi kolik',sanci:'kolik',kramp:'kolik',ates:'ates',corona:'covid',korona:'covid',yorgunluk:'tukenmislik zihinsel yorgunluk',halsizlik:'tukenmislik',hemoroid:'hemoroidler',basur:'hemoroidler',idrar:'sistit',mesane:'sistit',sinus:'sinuzit',akinti:'geniz akintisi',kanama:'kanamasi',kalp:'carpinti',ishal:'ishal'};
// Eş anlamlısı tam eşleşen sözcüğün kendi önek eşleşmesi zayıflatılır ("stres" → Streptokok değil Anksiyete).
const expand=q=>{const out=[];for(const t of q){const exact=synonyms[t],s=exact||Object.entries(synonyms).find(([k])=>t.startsWith(k)&&k.length>=4)?.[1];out.push(exact&&exact!==t?{weak:t}:t);if(s&&s!==t)out.push(...tokens(s).map(x=>({syn:x})));}return out;};
const word=t=>typeof t==='string'?t:t.syn||t.weak;
const factor=t=>typeof t==='string'?10:t.syn?8:2;

/** Yazılan şikâyeti semptom kaynak başlıklarıyla eşler. "baş ağrısı" → "Baş Ağrıları" gibi ek farklarını tolere eder; nadir sözcükler daha ağırdır. */
export function matchSymptoms(records,query){
 const q=tokens(query);if(!q.length)return [];
 const symptoms=records.filter(r=>r.category==='symptoms').map(record=>({record,title:tokens(record.title)}));
 // Üç harfli başlık sözcüğü ("kas") yalnız çekim ekiyle eşleşir; "kaşıntı" → "kas" sayılmaz.
 const hits=(t,title)=>{const s=stem(t);return title.some(w=>w.startsWith(s)||(w.length<=3?inflected(t,w):s.startsWith(stem(w))));};
 const terms=expand(q);
 const weight=new Map(terms.map(t=>{const w=word(t);return [w,1/Math.max(1,symptoms.filter(x=>hits(w,x.title)).length)];}));
 const phrase=norm(query).trim();
 return symptoms.map(({record,title})=>{
  let hit=0,score=0;
  for(const t of terms){const w=word(t);if(hits(w,title)){if(typeof t==='string'||t.weak)hit++;score+=weight.get(w)*factor(t);}}
  if(!score)return null;
  score+=(norm(record.title).includes(phrase)?6:0)+(hit===q.length?3:0)-title.length*.1;
  return {record,score,complete:hit===q.length};
 }).filter(Boolean).sort((a,b)=>b.score-a.score||a.record.title.localeCompare(b.record.title,'tr'));
}

/** Sorgu sözcüğünün kökü: "kaşıntılı", "kaşıntılar" → "kasinti"; "dönmesi" → "donme"; "vajinal" → "vajina". */
const root=t=>{let r=t.replace(/(lari|leri|lar|ler|si|su|li|lu)$/,'');if(r.length<4)r=t;if(/^.{3,}g[iu]$/.test(r))r=r.slice(0,-2)+'k';return /[aei]nal$/.test(r)&&r.length>=6?r.slice(0,-1):r;};
const STOP=new Set('ve ile icin bir bu su da de mi mu ya gibi cok daha en ne var yok olan olarak'.split(' '));
/** Sözcük eşleyici: kök sözcük başında aranır; "ayak→ayağı", "burun→burnu" değişimleri tanınır, üç harfliler yalnız çekim ekiyle ("süt" → "sütü"). */
function matcher(t){
 const r=root(t);if(r.length<=3)return {probe:r,test:w=>inflected(w,r)};
 const alts=[r];if(/[kpt]$/.test(r))alts.push(new RegExp('^'+r.slice(0,-1)+{k:'g',p:'b',t:'d'}[r.at(-1)]+'[aeiou]'));
 const drop=r.match(/^(.{2,}[bcdfghjklmnprstvyz])[iu]([lmnrsz])$/);if(drop)alts.push(new RegExp('^'+drop[1]+drop[2]+'[aeiou]'));
 return {probe:r.slice(0,3),test:w=>alts.some(a=>typeof a==='string'?w.startsWith(a):a.test(w))};
}
const queryMatchers=query=>tokens(query).filter(t=>!STOP.has(t)&&t.length>=3).map(matcher);
const testLine=(ms,normed)=>{if(!ms.every(m=>normed.includes(m.probe)))return false;const w=tokens(normed);return ms.every(m=>w.some(m.test));};
/** Metni eşleşen ve eşleşmeyen parçalara ayırır (vurgulamak için). */
export function highlightParts(text,query){
 const ms=queryMatchers(query);return String(text).split(/([\p{L}\p{N}]+)/u).filter(Boolean).map(s=>({text:s,hit:/[\p{L}\p{N}]/u.test(s)&&ms.some(m=>m.test(norm(s)))}));
}
// Şikâyetin kendisi değil niteleyicisi: "çocukta ateş" → Ateş, "gece öksürüğü" → Öksürük.
const QUALIFIER=/^(cocu[kg]|bebe[kg]|yetiskin|gece|gunduz|sabah|aksam|siddetli|inatci|surekli|hafif|kronik|akut|ani$|aniden)/;
/** Yazılan sözcük bir şikâyet başlığında (ya da eş anlamlısında) gerçekten geçiyor mu? */
export function titleHasQuery(record,query){
 const words=tokens(record.title),all=tokens(query).filter(t=>!STOP.has(t)),core=all.filter(t=>!QUALIFIER.test(t)),q=core.length?core:all;return q.length>0&&q.every(t=>words.some(w=>inflected(t,w)||w.startsWith(root(t).slice(0,Math.max(4,root(t).length-2))))||expand([t]).some(x=>x.syn&&words.some(w=>w.startsWith(x.syn.slice(0,4))||x.syn.startsWith(w))));
}
const headKey=t=>norm(t).replace(/[*_`]/g,'').replace(/\s*\(.*?\)\s*/g,' ').replace(/\s+/g,' ').trim();
// Kayıt dizisi başına bir kez: normalize satırlar; şikâyet sayfalarında yinelenen genel anlatım (5+ sayfada aynı satır) dışarıda.
const indexes=new WeakMap();
function lineIndex(records){
 if(indexes.has(records))return indexes.get(records);
 const names=new Set(records.filter(r=>r.category==='remedies').map(r=>headKey(r.title))),freq=new Map();
 const list=records.filter(r=>['symptoms','articles','remedies'].includes(r.category)).map(record=>{
  let section='',remedy=false;const lines=[];
  record.original.split('\n').forEach((raw,i)=>{const l=raw.trim();if(!l||/^!\[/.test(l))return;const h=l.match(/^(#{1,6})\s+(.+)$/);
   if(h){section=h[2].replace(/\*\*/g,'');remedy=h[1].length===3&&names.has(headKey(h[2]));}
   const text=l.replace(/^[-–•*#>\s]+/,'').replace(/\*\*/g,''),n=norm(text).replace(/\]\([^)]*\)/g,'] ');
   lines.push({line:i+1,text,n,section:h?'':section,generic:record.category==='symptoms'&&!remedy});
   if(record.category==='symptoms'&&!remedy)freq.set(n,(freq.get(n)||0)+1);});
  return {record,lines};});
 for(const x of list)x.lines=x.lines.filter(l=>!l.generic||freq.get(l.n)<5);
 indexes.set(records,list);return list;
}
/** Sözcük(ler)in aynı satırda geçtiği şikâyet, remedi ve yazılar; her sonuçta satırlar (line, text, section). */
export function matchContent(records,query){
 const out={symptoms:[],articles:[],remedies:[]},ms=queryMatchers(query);if(!ms.length)return out;
 for(const {record,lines} of lineIndex(records)){const found=lines.filter(l=>testLine(ms,l.n));if(found.length)out[record.category].push({record,lines:found.map(({line,text,section})=>({line,text,section}))});}
 for(const k in out)out[k].sort((a,b)=>b.lines.length-a.lines.length||a.record.title.localeCompare(b.record.title,'tr'));
 return out;
}
/** Yöntem kartlarında (yağ, bitki, tuz, mental sebep…) geçenler: yöntem + şikâyet başına metinler. */
export function matchMethods(methods,records,query){
 const ms=queryMatchers(query);if(!methods||!ms.length)return [];
 const titles=new Map(records.map(r=>[r.id,r.title])),out=new Map();
 const add=(mid,sid,item,fields)=>{const hit=fields.filter(f=>typeof f==='string'&&testLine(ms,norm(f)));if(!hit.length||!titles.has(sid))return;const k=mid+'|'+sid;
  if(!out.has(k))out.set(k,{method:mid,label:methods.methods.find(m=>m.id===mid)?.label||mid,symptomId:sid,symptom:titles.get(sid),lines:[]});out.get(k).lines.push({section:item,text:hit.find(f=>f!==item)||hit[0]});};
 for(const [sid,per] of Object.entries(methods.bySymptom||{}))for(const [mid,items] of Object.entries(per))for(const x of items)add(mid,sid,x.item,[x.item,x.quote,x.text,x.note]);
 for(const [sid,per] of Object.entries(methods.docs?.bySymptom||{}))for(const [mid,items] of Object.entries(per))for(const x of items)add(mid,sid,x.item,[x.item,x.text,x.cause,x.from,x.to,x.do,x.say,x.warn]);
 for(const [sid,cards] of Object.entries(methods.docs?.sujok?.bySymptom||{}))for(const x of cards)add('sujok',sid,x.seed,[x.seed,x.where,x.note]);
 return [...out.values()].sort((a,b)=>b.lines.length-a.lines.length||a.symptom.localeCompare(b.symptom,'tr'));
}
/** Klasik kitaplarda (Boericke, Kent) geçen remediler: Türkçe terimin karşılığı klasik-terimler.json'dadır. Terim yoksa boş. */
export function matchClassics(methods,records,query){
 const q=tokens(query).filter(t=>!STOP.has(t)),ms=queryMatchers(query);if(!q.length||ms.length!==q.length)return [];
 const fits=name=>{const w=tokens(name);return w.length===ms.length&&ms.every((m,i)=>m.test(w[i])||inflected(q[i],w[i])||(w[i].length>=5&&q[i].startsWith(w[i])));};
 const term=(methods?.classics||[]).find(t=>t.names.some(n=>norm(n)===norm(query).trim()))||(methods?.classics||[]).find(t=>t.names.some(fits));if(!term)return [];
 const byId=new Map(records.map(r=>[r.id,r]));
 return term.hits.filter(h=>byId.has(h.id)).map(h=>({record:byId.get(h.id),lines:h.lines.map(l=>({...l,classic:true,section:(l.book==='kent'?'Kent':'Boericke')+(l.section?' · '+l.section:'')}))}));
}
/** Yazılanın tamamı bir şikâyet başlığında yoksa arama metin içinden yürür (primary); varsa metin sonuçları ek liste olur. Hiç geçmiyorsa null. */
export function contentSearch(records,query,methods=null){
 const c=matchContent(records,query);c.methods=matchMethods(methods,records,query);
 // Çok yaygın terimlerde Holirem'de geçmeyen klasik remedilerin yalnız ilk 15'i (iki kitapta birden geçenler önce).
 const own=new Set(c.remedies.map(x=>x.record.id));let extra=0;c.classic=matchClassics(methods,records,query).filter(x=>own.has(x.record.id)||extra++<15);
 if(!c.classic.length&&!c.symptoms.length&&!c.articles.length&&!c.remedies.length&&!c.methods.length)return null;
 c.titles=matchSymptoms(records,query).map(m=>m.record).filter(r=>tokens(query).some(t=>!STOP.has(t)&&titleHasQuery(r,t))).slice(0,6);
 c.primary=!matchSymptoms(records,query).some(m=>titleHasQuery(m.record,query));
 return c;
}

/** Bir remedinin seçilen semptom bağlamında her eksendeki yönü: worse (artıyor), better (azalıyor), both (iki yönlü). */
export function remedyProfile(record,contextSources=[]){
 const profile=new Map();
 for(const axis of axes){const ev=evidence(record,axis,contextSources);if(!ev.length)continue;const effects=new Set(ev.map(x=>x.effect));profile.set(axis.id,{axis,effect:effects.size>1?'both':[...effects][0],evidence:ev});}
 return profile;
}

/** Listedeki remediler için eksen başına artıyor/azalıyor sayıları. Ayrıştırma gücüne göre sıralanır. */
export function axisSummary(profiles){
 const rows=new Map();
 for(const profile of profiles)for(const [id,p] of profile){const row=rows.get(id)||{axis:p.axis,worse:0,better:0};if(p.effect!=='better')row.worse++;if(p.effect!=='worse')row.better++;rows.set(id,row);}
 return [...rows.values()].sort((a,b)=>Math.min(b.worse,b.better)-Math.min(a.worse,a.better)||(b.worse+b.better)-(a.worse+a.better));
}

/** Remedi adıyla arama: "puls", "nux vom", "arnica", "kali" → başlığı bu sözcüklerle başlayan remediler.
 * Her sorgu sözcüğü (en az 3 harf) başlıktaki bir sözcüğün başı olmalıdır; başlık sorguyla başlıyorsa öne alınır. */
export function matchRemedies(records,query){
 const q=tokens(query);if(!q.length||q.some(t=>t.length<3))return [];
 const phrase=norm(query).replace(/[^a-z0-9çğıöşü\s]/g,' ').replace(/\s+/g,' ').trim();
 const out=[];
 for(const record of records.filter(r=>r.category==='remedies')){
  const words=tokens(record.title);
  if(!q.every(t=>words.some(w=>w.startsWith(t))))continue;
  const title=norm(record.title).replace(/[^a-z0-9çğıöşü\s]/g,' ').replace(/\s+/g,' ').trim();
  out.push({record,score:(title.startsWith(phrase)?10:0)+(title===phrase?5:0)+q.length*3-words.length*.1});
 }
 return out.sort((a,b)=>b.score-a.score||a.record.title.localeCompare(b.record.title,'tr'));
}

/** Bir remedinin adının geçtiği şikâyet kayıtları (Holirem "### Remedi" başlığı veya kaynağı belirtilmiş ek bağlantı). */
export function symptomsForRemedy(records,remedy){
 const key=t=>norm(t).replace(/[*_`]/g,'').replace(/\s*\(.*?\)\s*/g,' ').replace(/\s+/g,' ').trim();
 const k=key(remedy.title);
 return records.filter(r=>r.category==='symptoms'&&([...r.original.matchAll(/^###\s+(.+)$/gm)].some(m=>key(m[1])===k)||(r.extraRemedies||[]).some(x=>key(x.title)===k)));
}

// Schüssler doku tuzları: Almanca/Latince adı, homeopatik remedi adı ve kısaltması aynı tuza çıkar.
// Bilgi kartı "No. N …" kaynak yazısından birebir alınır; metin değiştirilmez.
const SALTS=[
 [1,'Calcium fluoratum',['calcium fluoratum','calcarea fluorica','calc fluor','calc fluorica','calcium fluoride'],null],
 [2,'Calcium phosphoricum',['calcium phosphoricum','calcarea phosphorica','calc phos','calcium phosphate'],'remedies/calcarea-phosphorica'],
 [3,'Ferrum phosphoricum',['ferrum phosphoricum','ferrum phos','ferr phos','ferrum phosphate'],'remedies/ferrum-phosphoricum'],
 [4,'Kalium chloratum',['kalium chloratum','kali muriaticum','kali mur','kalium muriaticum','kali chloratum'],'remedies/kali-muriaticum'],
 [5,'Kalium phosphoricum',['kalium phosphoricum','kali phosphoricum','kali phos'],'remedies/kali-phosphoricum'],
 [6,'Kalium sulfuricum',['kalium sulfuricum','kalium sulphuricum','kali sulphuricum','kali sulfuricum','kali sulph','kali sulf'],null],
 [7,'Magnesium phosphoricum',['magnesium phosphoricum','magnesia phosphorica','mag phos','magnesium phos'],'remedies/magnesia-phosphorica'],
 [8,'Natrium chloratum',['natrium chloratum','natrum muriaticum','natrium muriaticum','nat mur','natrum mur'],'remedies/natrum-muriaticum'],
 [9,'Natrium phosphoricum',['natrium phosphoricum','natrum phosphoricum','nat phos'],null],
 [10,'Natrium sulfuricum',['natrium sulfuricum','natrium sulphuricum','natrum sulphuricum','natrum sulfuricum','nat sulph','nat sulf'],null],
 [11,'Silicea',['silicea','silica','acidum silicicum'],'remedies/silicea'],
 [12,'Calcium sulfuricum',['calcium sulfuricum','calcium sulphuricum','calcarea sulphurica','calcarea sulfurica','calc sulph','calc sulf'],'remedies/calcarea-sulphurica']
];
const plain=s=>norm(s).replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim();

/** Kaynak yazısından kart bilgisi: formül satırı, giriş paragrafı, genel etki alanları ve anahtar kelime (hepsi birebir). */
function saltInfo(article){
 const lines=(article?.original||'').split('\n');const out={formula:'',intro:'',areas:[],keyword:'',note:''};let section='';
 for(const raw of lines){const t=raw.trim();if(!t||t==='---')continue;
  const h=t.match(/^(#{1,6})\s+(.+)$/);if(h){const key=norm(h[2]);if(h[1].length<=2||key==='onemli bilgilendirme')section=h[1].length===1?'title':key;continue;}
  const k=t.match(/^\*\*Anahtar kelime:\s*(.+?)\*\*$/i);if(k){out.keyword=k[1].trim();continue;}
  if(section==='title'){if(!out.formula&&t.includes('='))out.formula=t.replace(/\*\*/g,'');else if(!out.intro)out.intro=t.replace(/\*\*/g,'');}
  else if(section==='genel etki alanlari'&&/^[•\-*]\s*/.test(t))out.areas.push(t.replace(/^[•\-*]\s*/,'').trim());
  else if(section==='onemli bilgilendirme'&&!out.note&&!t.startsWith('['))out.note=t.replace(/\*\*/g,'');
 }
 return out;
}

/** Kısmi ad ("calcium", "kali", "natrium phos") için olası doku tuzları: her yazılan kelime, bir ad kelimesinin başı olmalı (ilk kelime en az 3 harf). */
export function tissueSaltCandidates(query){
 const q=plain(query);if(q.length<3)return [];const words=q.split(' ');
 return SALTS.filter(([,,aliases])=>aliases.some(a=>{const aw=a.split(' ');return words.length<=aw.length&&words.every((w,i)=>w.length>=(i?2:3)&&aw[i].startsWith(w));})).map(([number,name])=>({number,name}));
}

/** Yazılan ad bir doku tuzuysa tuz kartı bilgisini döndürür: "calcium phosphoricum", "calc phos", "doku tuzu 2", "no 2". */
export function matchTissueSalt(records,query){
 const q=plain(query);if(q.length<3)return null;
 const num=q.match(/^(?:no|numara|doku tuzu|schussler|tuz)\s*(\d{1,2})$|^(\d{1,2})\s*(?:no|numara|nolu|numarali)?\s*(?:doku tuzu|schussler)$/);
 const n=num?Number(num[1]||num[2]):0;
 const words=q.split(' ');
 const salt=SALTS.find(([no,,aliases])=>no===n||aliases.some(a=>a===q||(words.length>=2&&a.split(' ').length===words.length&&a.split(' ').every((w,i)=>w.startsWith(words[i])&&words[i].length>=3))));
 if(!salt)return null;
 const [no,name,,remedyId]=salt;
 const prefix='articles/no-'+no+'-';
 const article=records.find(r=>r.category==='articles'&&r.id.startsWith(prefix));
 const deep=records.find(r=>r.category==='articles'&&new RegExp('-'+no+'$').test(r.id)&&plain(r.title).startsWith(plain(name).split(' ')[0]));
 return {number:no,name,article:article||null,deepArticle:deep||null,remedy:records.find(r=>r.id===remedyId)||null,...saltInfo(article)};
}
