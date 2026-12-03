// Hızlı bulma yardımcıları: serbest yazıdan semptom kaynağı eşleme ve remedi modalite profili. DOM kullanmaz; testlenebilir.
import {axes,norm,evidence} from './search.mjs?v=mx7jkgth';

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

/** Sorgu sözcüğünün kökü: "kaşıntılı", "kaşıntılar" → "kasinti". */
const root=t=>{const r=t.replace(/(lari|leri|lar|ler|li|lu)$/,'');return r.length>=4?r:t;};
/** Yazılan sözcük bir şikâyet başlığında (ya da eş anlamlısında) gerçekten geçiyor mu? */
export function titleHasQuery(record,query){
 const words=tokens(record.title);return tokens(query).every(t=>words.some(w=>inflected(t,w)||w.startsWith(root(t).slice(0,Math.max(4,root(t).length-2))))||expand([t]).some(x=>x.syn&&words.some(w=>w.startsWith(x.syn.slice(0,4))||x.syn.startsWith(w))));
}
/** Başlığında değil içinde geçenler: şikâyet kayıtlarının remedi bölümleri ve yazılar. Her sonuçta geçtiği satırlar (line, text).
 * Bütün sayfalarda yinelenen genel anlatım satırları (ör. "Semptomları Anlamak") sayılmaz. */
export function matchContent(records,query){
 const q=tokens(query).map(root);if(!q.length||q.some(t=>t.length<4))return {symptoms:[],articles:[],remedies:[]};
 const has=text=>{const w=tokens(text);return q.every(t=>w.some(x=>x.startsWith(t)));};
 const names=new Set(records.filter(r=>r.category==='remedies').map(r=>headKey(r.title)));
 const out={symptoms:[],articles:[],remedies:[]};
 for(const record of records){
  if(!out[record.category])continue;let inRemedy=false;const lines=[];
  record.original.split('\n').forEach((raw,i)=>{const l=raw.trim();const h=l.match(/^(#{1,6})\s+(.+)$/);
   if(h)inRemedy=h[1].length===3&&names.has(headKey(h[2]));
   if(record.category==='symptoms'&&!inRemedy)return;
   if(l&&has(l))lines.push({line:i+1,text:l.replace(/^[-–•*#>\s]+/,'')});});
  if(lines.length)out[record.category].push({record,lines});
 }
 for(const k in out)out[k].sort((a,b)=>b.lines.length-a.lines.length||a.record.title.localeCompare(b.record.title,'tr'));
 return out;
}
/** İçerik araması ne zaman devreye girer: tek sözcük hiçbir şikâyet başlığında geçmiyor ama metinlerde geçiyorsa. Aksi hâlde null. */
export function contentSearch(records,query){
 if(tokens(query).length!==1||matchSymptoms(records,query).some(m=>titleHasQuery(m.record,query)))return null;
 const c=matchContent(records,query);return c.symptoms.length||c.articles.length||c.remedies.length?c:null;
}
const headKey=t=>norm(t).replace(/[*_`]/g,'').replace(/\s*\(.*?\)\s*/g,' ').replace(/\s+/g,' ').trim();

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
