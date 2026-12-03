// Remedi bul: şikâyeti yaz, kaynakta adı geçen remediler hemen sıralansın; modalitelerle daralt veya grupla.
// Kayıt/eşitleme kodu önceki sürümle aynıdır.
import {loadMemory,getMemory,subscribeMemory,saveSessions} from './memory-client.mjs?v=mx7ku167';
import {buildCandidates} from './assistant-engine.mjs?v=mx7ku167';
import {axes,norm,evidence} from './search.mjs?v=mx7ku167';
import {setView} from './shell.mjs?v=mx7ku167';
import {iconNode,axisIcons} from './icons.mjs?v=mx7ku167';
import {buildClusters} from './symptom-map.mjs?v=mx7ku167';
import {favoriteButton} from './favorites.mjs?v=mx7ku167';
import {handDrawing} from './sujok-hand.mjs?v=mx7ku167';
import {initConstitution} from './constitution-ui.mjs?v=mx7ku167';
import {matchSymptoms,matchRemedies,matchTissueSalt,tissueSaltCandidates,contentSearch,highlightParts,symptomsForRemedy,remedyProfile,axisSummary} from './find.mjs?v=mx7ku167';
const $=id=>document.getElementById(id);
const e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(label,fn,cls='chip')=>{const b=e('button',label,cls);b.type='button';b.onclick=fn;return b;};
const withIcon=(node,name,cls)=>{node.prepend(iconNode(name,cls||'icon'));return node;};
const ARROW={worse:'↑',better:'↓',both:'↕'};
const WORD={worse:'artıyor',better:'azalıyor',both:'iki yönlü'};

export async function initAssistant(hooks){
 const {records}=hooks;const initial=await loadMemory();let saved={sessions:JSON.parse(JSON.stringify(initial.sessions.sessions)),inventory:initial.inventory.items.map(x=>x.recordId).filter(Boolean),memory:initial.sessions.preferences.remember};let inventoryCount=initial.inventory.items.length;
 let session=null,onlyOwned=false,summarySignature='';
 let persistenceQueue=Promise.resolve(),persistenceEpoch=0,persistenceBlocked=false,pendingWrites=0,pendingPreferences=0,rememberDesired=saved.memory;
 let epoch=0;
 const clusters=buildClusters(records);
 // Arama durumu
 let query='',selected=[],filters={},groupAxis=null,expanded=new Set(),showAllAxes=false,boardOpen=false;
 // Yöntem sekmeleri (Homeopati, Aromaterapi, Su-Jok, Doku tuzları, Bach): scripts/build-methods.py çıktısı.
 const methods=await fetch('methods.json').then(r=>r.ok?r.json():null).catch(()=>null);
 let methodTab='homeopati';
 // Arama bir remedi adıysa (ör. "puls", "nux vomica") remedinin kendisi gösterilir.
 let remedyHits=[];
 // Arama bir doku tuzu adıysa (ör. "calcium phosphoricum", "calc phos", "doku tuzu 2") tuz kartı da gösterilir.
 let saltHit=null;
 const root=$('assistantView');root.innerHTML=`
 <header class="view-head find-head">
  <div><span class="kicker">REMEDİ BUL</span><h1>Şikâyeti yaz, remediler sıralansın.</h1></div>
  <div class="view-tools">
   <span id="memorySaveState" class="status-pill" role="status"></span>
   <label class="switch" title="Aramaları Belgeler/Hafiza/gorusmeler.json dosyasında sakla"><input id="rememberSession" type="checkbox"><span class="switch-track"></span><span>Geçmişe kaydet</span></label>
  </div>
 </header>
 <form id="findForm" class="find-bar" role="search" autocomplete="off"><span class="find-icon" data-icon="search"></span><label class="sr-only" for="findInput">Şikâyet</label><input id="findInput" type="search" placeholder="Şikâyet ya da remedi adı · ör. burun tıkanıklığı, Pulsatilla" enterkeyhint="search"><button id="clearFind" class="icon-button" type="button" aria-label="Aramayı temizle" data-icon="close" hidden></button></form>
 <div id="symptomChips" class="symptom-chips" aria-live="polite"></div>
 <div id="methodTabs" class="method-tabs" role="tablist" aria-label="Yöntem" hidden></div>
 <div class="find-grid">
  <section class="results-col" aria-label="Remedi listesi">
   <div id="resultsHead" class="results-head"></div>
   <div id="methodPanel" class="method-panel" role="tabpanel" hidden></div>
   <div id="activeFilters" class="active-filters"></div>
   <div id="remedyList" class="remedy-list"></div>
   <div id="excludedBox"></div>
   <div id="assistantSummary" aria-live="polite"></div>
  </section>
  <aside id="tipsBox" class="tips-side" aria-label="İpuçları" hidden></aside>
  <aside id="board" class="board" aria-label="Modaliteye göre ayrıştır">
   <button id="boardToggle" class="board-toggle" type="button" aria-expanded="false" aria-controls="axisBoard"><span data-icon="filter"></span><span>Ayrıştır</span><small id="boardBadge"></small></button>
   <div class="board-body"><div class="board-head"><h2>Ayrıştır</h2><p>Şikâyet hangi durumda artıyor, hangisinde azalıyor? Dokun, liste daralsın. Grupla ile listeyi o modaliteye göre böl.</p></div><div id="axisBoard" class="axis-board"></div><label class="switch board-switch"><input type="checkbox" id="onlyOwned"><span class="switch-track"></span><span>Yalnız dolabımdakiler <small id="ownedCount"></small></span></label></div>
  </aside>
 </div>
 <dialog id="historyDialog" class="sheet"><button class="close" id="closeHistory" type="button" aria-label="Geçmişi kapat" data-icon="close"></button><span class="kicker">PROJE HAFIZASINDA</span><h2>Geçmiş aramalar</h2><p class="muted">Bir aramaya dokunun; seçtiğiniz modalitelerle birlikte açılır.</p><div id="historyList" class="history-list"></div><button id="clearHistory" class="danger-button" type="button">Geçmişi sil</button></dialog>`;
 for(const n of root.querySelectorAll('[data-icon]')){n.prepend(iconNode(n.dataset.icon));n.dataset.iconReady='1';}
 // Akut | Yapısal anahtarı ve yapısal anket (constitution-ui.mjs).
 const constitution=initConstitution({root,records,openSource:hooks.openSource});
 {const pill=$('memorySaveState');new MutationObserver(()=>{const t=pill.textContent;pill.title=t;pill.classList.toggle('long',t.length>60);}).observe(pill,{childList:true,characterData:true,subtree:true});}
 const clone=value=>JSON.parse(JSON.stringify(value));
 const conflictHelp='Güvenli kayıt için bekleyen işlemler durduruldu. Güncel bir görüşmeyi Geçmiş’ten açın veya Yeni görüşme ile başlayın; mevcut taslak otomatik yazılmayacak.';
 function updateMemoryControls(){const writable=getMemory()?.writable===true;$('rememberSession').disabled=!writable||persistenceBlocked;$('clearHistory').disabled=!writable||persistenceBlocked;$('rememberSession').checked=rememberDesired;}
 function resetPersistence(){
  if(!persistenceBlocked)return;
  persistenceEpoch++;persistenceBlocked=false;rememberDesired=getMemory().sessions.preferences.remember;
  $('memorySaveState').textContent='Güncel kayıtlarla devam ediliyor.';updateMemoryControls();
 }
 function queuePersistence(operation){
  if(persistenceBlocked){$('memorySaveState').textContent=conflictHelp;return Promise.resolve(false);}
  if(!getMemory()?.writable){$('memorySaveState').textContent='Kayıt için yerel sürümü açın.';return Promise.resolve(false);}
  const job=clone(operation),jobEpoch=persistenceEpoch;pendingWrites++;if(job.kind==='preference')pendingPreferences++;
  $('memorySaveState').textContent='Proje dosyasına kaydediliyor…';
  const result=persistenceQueue.then(async()=>{
   if(persistenceBlocked||jobEpoch!==persistenceEpoch)return false;
   // Her iş sunucunun son onayladığı listeye yalnız kendi değişikliğini uygular.
   const current=getMemory(),base=current.sessions;let next=clone(base.sessions);const preferences={...base.preferences};
   const upsert=draft=>{next=[draft,...next.filter(item=>item.id!==draft.id)].slice(0,20);};
   if(job.kind==='upsert'){if(!preferences.remember){$('memorySaveState').textContent='Görüşme kaydı kapalı; bu taslak dosyaya yazılmadı.';return true;}upsert(job.session);}
   else if(job.kind==='preference'){
    preferences.remember=job.remember;
    if(!job.remember&&job.sessionId)next=next.filter(item=>item.id!==job.sessionId);
    else if(job.remember&&job.session)upsert(job.session);
   }else if(job.kind==='clear')next=[];
   else throw Error('Desteklenmeyen görüşme kayıt işlemi.');
   const value=await saveSessions(next,preferences,base.revision);
   if(jobEpoch===persistenceEpoch&&!persistenceBlocked)$('memorySaveState').textContent=pendingWrites>1?'Son değişiklikler kaydediliyor…':value.sync?.pending?'Proje dosyasına kaydedildi · yayın güncellemesi bekliyor':'Proje dosyası güncel.';
   return true;
  }).catch(err=>{
   if(jobEpoch===persistenceEpoch){
    // Belirsiz/başarısız kayıt da otomatik tekrar edilmez; eski işler yeni veriyi ezemez.
    persistenceBlocked=true;persistenceEpoch++;rememberDesired=getMemory().sessions.preferences.remember;
    $('memorySaveState').textContent=err.message+' '+conflictHelp;updateMemoryControls();
   }
   return false;
  }).finally(()=>{
   pendingWrites--;if(job.kind==='preference')pendingPreferences--;
   if(!pendingPreferences)rememberDesired=getMemory().sessions.preferences.remember;
   updateMemoryControls();
  });
  persistenceQueue=result.then(()=>{});return result;
 }
 function save(){
  if(!session||!rememberDesired)return;
  session.updatedAt=new Date().toISOString();
  queuePersistence({kind:'upsert',session:clone(session)});
 }
 function view(which){if($('cabinetView'))$('cabinetView').hidden=true;document.body.classList.remove('cabinet-open');history.replaceState(null,'',which==='library'?'#kutuphane':'#asistan');root.hidden=which!=='assistant';$('libraryView').hidden=which!=='library';setView(which);}
 document.addEventListener('sifabul:open-library',()=>view('library'));
 $('assistantNav').onclick=()=>{view('assistant');$('findInput').focus();};
 // Favoriler sayfasından "Bul'da aç": remedi ya da şikâyet adıyla arama yapılır.
 document.addEventListener('sifabul:find',ev=>{const q=String(ev.detail||'');constitution.setMode('acute');view('assistant');input.value=q;runQuery(q);window.scrollTo({top:0,behavior:'instant'});});document.querySelectorAll('[data-open-library]').forEach(n=>n.onclick=()=>view('library'));
 $('rememberSession').checked=rememberDesired;$('rememberSession').onchange=()=>{rememberDesired=$('rememberSession').checked;if(session&&rememberDesired)session.updatedAt=new Date().toISOString();queuePersistence({kind:'preference',remember:rememberDesired,sessionId:session?.id||null,session:rememberDesired&&session?clone(session):null});};
 $('onlyOwned').onchange=()=>{onlyOwned=$('onlyOwned').checked;render();};
 $('boardToggle').onclick=()=>{boardOpen=!boardOpen;render();};

 // ---------- Arama ----------
 const input=$('findInput');let typingTimer=null;
 // Sözcük hiçbir şikâyet başlığında yoksa (ör. "kaşıntı") içinde geçtiği başlıklar listelenir.
 let contentCache=['',null,null];
 function contentOf(text){if(contentCache[0]!==text||contentCache[2]!==methods)contentCache=[text,text?contentSearch(records,text,methods):null,methods];return contentCache[1];}
 const inTextMode=text=>{const c=contentOf(text);return c?.primary?c:null;};
 function runQuery(text,{keepSelection=false}={}){query=text;$('clearFind').hidden=!text;if(!keepSelection){const best=matchSymptoms(records,text)[0];const hits=text?matchRemedies(records,text):[];
  // Şikâyet adıyla tam eşleşme yoksa ve yazılan bir remedi adıysa remedi gösterilir.
  saltHit=text?matchTissueSalt(records,text):null;const inText=text&&!saltHit&&!(hits.length&&!(best&&best.complete))?inTextMode(text):null;
  remedyHits=saltHit?(saltHit.remedy?[{record:saltHit.remedy}]:[]):hits.length&&!(best&&best.complete)?hits.slice(0,8):[];selected=remedyHits.length||saltHit||inText?[]:(best?[best.record.id]:[]);filters={};groupAxis=null;expanded=new Set(remedyHits.length===1?[remedyHits[0].record.id]:[]);resetPersistence();epoch++;session=null;}render();scheduleSave();}
 input.addEventListener('input',()=>{clearTimeout(typingTimer);typingTimer=setTimeout(()=>runQuery(input.value.trim()),160);});
 $('findForm').onsubmit=ev=>{ev.preventDefault();clearTimeout(typingTimer);runQuery(input.value.trim());const first=$('remedyList').querySelector('.row-main');if(first&&matchMedia('(max-width: 760px)').matches)input.blur();};
 $('clearFind').onclick=()=>{input.value='';runQuery('');input.focus();};
 function toggleSymptom(id){remedyHits=[];saltHit=null;selected=selected.includes(id)?selected.filter(x=>x!==id):[...selected,id];filters={};groupAxis=null;expanded=new Set();render();scheduleSave();}

 // Bir arama, hafıza şemasına uyan bir görüşme kaydı olarak saklanır (yalnız "Geçmişe kaydet" açıksa).
 let saveTimer=null;
 function scheduleSave(){clearTimeout(saveTimer);saveTimer=setTimeout(()=>{if(!selected.length&&!query)return;const names=selected.map(id=>records.find(r=>r.id===id)?.title).filter(Boolean);
  const message='Arama · '+(query||names.join(', '))+(names.length?' → '+names.join(', '):'');
  session={id:session?.id||crypto.randomUUID(),message:message.slice(0,5000),analysis:{summary:'',keywords:query?[query.slice(0,80)]:[],symptomIds:[...selected],facts:[],answers:{},safety:{level:'none',message:''},patient:'unknown',ageYears:null},answers:{...filters},safetyAnswers:{},confirmed:true,createdAt:session?.createdAt||new Date().toISOString()};
  save();},700);}

 function analysis(){return {symptomIds:selected,keywords:selected.length?[]:(query?[query]:[]),answers:{},safety:{level:'none'}};}
 function contextSources(){return records.filter(r=>selected.includes(r.id));}
 const profileCache=new Map();
 function profileOf(record){const key=record.id+'|'+selected.join(',');if(!profileCache.has(key))profileCache.set(key,remedyProfile(record,contextSources()));return profileCache.get(key);}

 // ---------- Görünüm ----------
 const marked=(text,cls)=>{const n=e('span',undefined,cls);for(const p of highlightParts(text,query))n.append(p.hit?e('mark',p.text):document.createTextNode(p.text));return n;};
 // Klasik kitap cümlesi birebir (İngilizce); kitap adına dokununca kaynağı açılır.
 function classicLine(l){const p=e('p',undefined,'classic-line');const a=e('a',l.section+': ');a.href=l.url;a.target='_blank';a.rel='noopener';p.append(a);const i=l.text.indexOf(l.match);const q=e('q');q.lang='en';if(i<0)q.append(l.text);else q.append(l.text.slice(0,i),e('mark',l.match),l.text.slice(i+l.match.length));p.append(q);return p;}
 function contentChip(label,lines,act,icon){const b=button('',act,'symptom-chip');b.append(iconNode(icon),e('span',label));if(lines.length)b.append(e('small',String(lines.length),'mono'));b.title=lines.slice(0,4).map(l=>l.text).join('\n');return b;}
 // Uzun paragrafta eşleşen sözcüğün çevresi.
 function around(text){const parts=highlightParts(text,query);let at=0;for(const p of parts){if(p.hit)break;at+=p.text.length;}if(text.length<=180)return text;const from=at<110?0:text.lastIndexOf(' ',at-80)+1;const cut=text.indexOf(' ',from+170);return (from?'… ':'')+text.slice(from,cut<0?undefined:cut)+(cut<0?'':' …');}
 function hitLines(title,lines,open){const s=e('section',undefined,'hit-lines');const hd=e('div',undefined,'diff-head');hd.append(e('h4',title+' · “'+query+'” geçen yerler'));const b=button('',open,'info-btn');b.append(iconNode('info'));b.title='Kaynağı aç';b.setAttribute('aria-label',title+' kaynağını aç');hd.append(b);s.append(hd);
  const ul=e('ul');lines.slice(0,8).forEach(l=>{const li=e('li');if(l.section)li.append(e('b',l.section+': '));li.append(marked(around(l.text)));ul.append(li);});s.append(ul);if(lines.length>8)s.append(e('p','+'+(lines.length-8)+' satır daha kaynakta','muted small'));return s;}
 /** Yöntem, (isteğe bağlı) remedi ve yazı düğmeleri. Çoksa ilk 12 görünür. */
 function contentRows(box,c,withRemedies){
  const group=(label,items)=>{if(!items.length)return;box.append(e('span',label,'kicker muted content-head'));items.slice(0,12).forEach(n=>box.append(n()));if(items.length>12){const more=button('+'+(items.length-12)+' daha',()=>{items.slice(12).forEach(n=>more.before(n()));more.remove();},'chip');box.append(more);}};
  group('Yöntemler',c.methods.map(x=>()=>contentChip(x.label+' · '+x.symptom,x.lines,()=>{remedyHits=[];saltHit=null;selected=[x.symptomId];methodTab=x.method;filters={};groupAxis=null;render();scheduleSave();$('methodTabs').scrollIntoView({block:'start',behavior:'smooth'});},'plus')));
  if(withRemedies)group('Remediler',c.remedies.map(x=>()=>contentChip(x.record.title,x.lines,()=>hooks.openSource(x.record),'book')));
  if(withRemedies)group('Klasik kaynaklarda (Boericke, Kent)',(c.classic||[]).map(x=>()=>contentChip(x.record.title,x.lines,()=>hooks.openSource(x.record),'book')));
  group('Yazılar',c.articles.map(x=>()=>contentChip(x.record.title,x.lines,()=>hooks.openSource(x.record),'book')));}
 let moreOpen=false;
 /** Başlıkla eşleşen aramada: sözcüğün başka kayıtlarda geçtiği yerler, açılır liste. */
 function contentMore(box){const c=contentOf(query);if(!c||c.primary&&!remedyHits.length&&!saltHit)return;
  const symptoms=c.symptoms.filter(x=>!selected.includes(x.record.id)),articles=c.articles,remedies=c.remedies.filter(x=>!remedyHits.some(h=>h.record.id===x.record.id)),ms=c.methods.filter(x=>!selected.includes(x.symptomId)),classic=c.classic.filter(x=>!c.remedies.some(y=>y.record.id===x.record.id));
  const n=symptoms.length+articles.length+remedies.length+ms.length+classic.length;if(!n)return;
  const d=e('details',undefined,'content-more');d.open=moreOpen;d.ontoggle=()=>{moreOpen=d.open;};d.append(e('summary','İçinde “'+query+'” geçen diğer sonuçlar · '+n));const row=e('div',undefined,'symptom-chips');
  if(symptoms.length){row.append(e('span','Şikâyetler','kicker muted content-head'));for(const x of symptoms)row.append(contentChip(x.record.title,x.lines,()=>toggleSymptom(x.record.id),'plus'));}
  contentRows(row,{methods:ms,remedies,classic,articles},true);d.append(row);box.append(d);}
 function renderChips(){const box=$('symptomChips');box.replaceChildren();
  if(!query&&!selected.length){box.append(e('span','Ya da bir alandan seç','kicker muted'));const wrap=e('div',undefined,'browse');for(const c of clusters){const d=e('details',undefined,'browse-group');const s=e('summary');s.append(iconNode(c.icon),e('span',c.label),e('small',String(c.items.length),'mono'));d.append(s);const row=e('div',undefined,'chip-row');for(const item of c.items)row.append(button(item.record.title,()=>{remedyHits=[];saltHit=null;input.value=item.record.title;query=item.record.title;$('clearFind').hidden=false;selected=[item.record.id];filters={};groupAxis=null;render();scheduleSave();},'chip'));d.append(row);wrap.append(d);}box.append(wrap);return;}
  // Kısmi doku tuzu adı (ör. "calcium"): olası tuzlar düğme olarak; tıklayınca tuz kartı açılır.
  const saltChoices=query&&!saltHit&&!selected.length?tissueSaltCandidates(query):[];
  if(saltChoices.length){const row=e('div',undefined,'chip-row salt-choices');row.append(e('span','Doku tuzu:','kicker muted'));for(const s of saltChoices)row.append(button('No. '+s.number+' · '+s.name,()=>{input.value=s.name;runQuery(s.name);},'chip'));box.append(row);}
  if(saltHit&&!selected.length){box.append(e('span','“'+query+'” bir doku tuzu (No. '+saltHit.number+'). Kartta ne için kullanıldığını'+(saltHit.remedy?', aşağıda aynı maddenin homeopatik remedisini':'')+' görebilirsiniz.','muted small'));contentMore(box);return;}
  if(remedyHits.length&&!selected.length){box.append(e('span','“'+query+'” bir remedi adı. Kartta remedinin özelliklerini ve geçtiği şikâyetleri görebilirsiniz.','muted small'));contentMore(box);return;}
  const inText=inTextMode(query);
  if(inText){const listed=inText.symptoms.map(x=>x.record.id);
   const extra=[...new Set([...selected,...inText.titles.map(r=>r.id)])].filter(id=>!listed.includes(id)).map(id=>({record:records.find(r=>r.id===id),lines:[]}));
   box.append(e('span','İçinde “'+query+'” geçen başlıklar','kicker muted content-head'));
   if(!listed.length)box.append(e('span','Şikâyet kayıtlarında geçmiyor.','muted small'));
   for(const x of [...inText.symptoms,...extra]){const on=selected.includes(x.record.id);const b=contentChip(x.record.title,x.lines,()=>toggleSymptom(x.record.id),on?'check':'plus');if(on)b.classList.add('on');b.setAttribute('aria-pressed',String(on));box.append(b);}
   contentRows(box,inText,false);
   for(const x of inText.symptoms)if(selected.includes(x.record.id))box.append(hitLines(x.record.title,x.lines,()=>hooks.openSource(x.record)));
   if(selected.length>1)box.append(e('span',selected.length+' semptom birlikte: listede hepsinin remedileri','muted small'));
   return;}
  const all=query?matchSymptoms(records,query):[],top=all[0]?.score||0,matches=all.filter(m=>m.score>=top*.45).slice(0,8);
  const ids=[...new Set([...selected,...matches.map(m=>m.record.id)])];
  if(!ids.length){box.append(e('span','“'+query+'” hiçbir kayıtta geçmiyor. Yazımı değiştirip deneyin.','muted small'));return;}
  for(const id of ids){const r=records.find(x=>x.id===id);const on=selected.includes(id);const b=button('',()=>toggleSymptom(id),'symptom-chip'+(on?' on':''));b.setAttribute('aria-pressed',String(on));b.append(iconNode(on?'check':'plus'),e('span',r.title));box.append(b);}
  if(selected.length>1)box.append(e('span',selected.length+' semptom birlikte: listede hepsinin remedileri','muted small'));
  contentMore(box);
 }

 function tag(p,active){const t=e('span',undefined,'mod-tag '+p.effect+(active?' active':''));t.append(iconNode(axisIcons[p.axis.id]||'leaf'),e('span',p.axis.label),e('b',ARROW[p.effect]));t.title=p.axis.label+': '+WORD[p.effect];return t;}

 function differential(record){
  const key=t=>norm(t).replace(/[*_`]/g,'').replace(/\s*\(.*?\)\s*/g,' ').replace(/\s+/g,' ').trim();
  const bulletsFrom=(text,startLine)=>{const lines=text.split('\n'),out=[];for(let i=startLine;i<lines.length;i++){const l=lines[i].trim();if(/^#{1,3}\s/.test(l)||l==='---')break;if(!l)continue;out.push({text:l.replace(/^[-–•*]\s*/,'').replace(/\s+$/,''),line:i+1});}return out;};
  const out=[];
  for(const id of selected){const s=records.find(r=>r.id===id);if(!s)continue;const lines=s.original.split('\n');
   const i=lines.findIndex(l=>/^###\s+/.test(l)&&key(l.replace(/^###\s+/,''))===key(record.title));
   if(i>=0){const bullets=bulletsFrom(s.original,i+1);if(bullets.length)out.push({heading:s.title+' için ayırıcı özellikler',source:s,line:i+1,bullets});continue;}
   const extra=(s.extraRemedies||[]).find(x=>key(x.title)===key(record.title));
   // Eğitim sunumundan gelen bağlantının gerekçesi aşağıdaki sunum notu kutusunda zaten görünür.
   if(extra&&!extra.fromNote&&!extra.reason.startsWith('Eğitim sunumu: '))out.push({heading:s.title+' ile ilişkisi',source:record,line:1,bullets:[{text:extra.reason,line:0}],note:extra.origin});}
  if(!out.length||record.origin){const lines=record.original.split('\n');const i=lines.findIndex(l=>/^##\s+Anahtar Belirtiler/.test(l));
   if(i>=0){const bullets=bulletsFrom(record.original,i+1);if(bullets.length)out.push({heading:'Anahtar belirtiler',source:record,line:i+1,bullets});}
   // Holirem'in kısa remedi sayfalarında (ör. yeni eklenenler) yalnız tanıtım paragrafı vardır.
   if(!out.length){const j=lines.findIndex((l,n)=>n>0&&l.trim()&&!/^(#|!\[|>|---)/.test(l.trim()));if(j>=0)out.push({heading:'Genel bakış',source:record,line:j+1,bullets:[{text:lines[j].trim(),line:j+1}]});}}
  // Holirem eğitim sunumlarından ayırıcı notlar (Belgeler/Ek/ayirici-notlar.json): seçili şikâyete ait olanlar ve genel notlar.
  const picked=selected.map(id=>records.find(r=>r.id===id)?.title).filter(Boolean),groups=new Map();
  for(const n of record.deckNotes||[])if(!picked.length||!n.symptoms.length||n.symptoms.some(t=>picked.includes(t))){if(!groups.has(n.sourceId))groups.set(n.sourceId,[]);groups.get(n.sourceId).push(n);}
  for(const [sid,ns] of groups){const src=records.find(r=>r.id===sid);if(src)out.push({heading:ns[0].slide?'Eğitim sunumu · ayırıcı not':src.title,source:src,line:ns[0].line,bullets:ns.map(n=>({text:(n.slide?'Slayt '+n.slide+': ':'')+n.text,line:0})),deck:true});}
  return out;
 }
 function remedyRow(row,index){const {record}=row;const profile=profileOf(record),owned=saved.inventory.includes(record.id),open=expanded.has(record.id);
  const card=e('article',undefined,'remedy-row'+(open?' open':'')+(owned?' owned':''));card.dataset.id=record.id;
  // Liste yeniden çizilince sayfa kaymasın: tıklanan kart ekranda aynı yerde kalır, odak yeni karta geçer.
  const main=button('',()=>{const before=card.getBoundingClientRect().top;open?expanded.delete(record.id):expanded.add(record.id);render();
   const again=[...document.querySelectorAll('.remedy-row')].find(n=>n.dataset.id===record.id);
   if(again){const d=again.getBoundingClientRect().top-before;if(Math.abs(d)>1)window.scrollBy({top:d,behavior:'instant'});again.querySelector('.row-main')?.focus({preventScroll:true});}},'row-main');main.setAttribute('aria-expanded',String(open));
  const name=e('div',undefined,'row-name');name.append(e('span',String(index+1).padStart(2,'0'),'row-rank mono'));const title=e('h3',record.title);name.append(title);if(owned)name.append(withIcon(e('span','Dolabımda','badge owned'),'cabinet'));if(row.matches)name.append(e('span',row.matches+' eşleşme','badge match'));if(record.origin){const o=e('span','Holirem dışı','badge origin');o.title=record.origin;name.append(o);}main.append(name);
  const tags=e('div',undefined,'row-tags');const list=[...profile.values()].sort((a,b)=>(b.axis.id in filters)-(a.axis.id in filters)||(b.axis.id===groupAxis)-(a.axis.id===groupAxis));
  for(const p of list.slice(0,open?99:6))tags.append(tag(p,p.axis.id in filters||p.axis.id===groupAxis));if(!open&&list.length>6)tags.append(e('span','+'+(list.length-6),'mod-tag more'));if(!list.length)tags.append(e('span','Bu şikâyet için modalite bilgisi yok','muted small'));
  main.append(tags,iconNode('chevron','icon row-chevron'));card.append(main);
  if(!selected.length){const c=inTextMode(query),hit=c?.remedies.find(x=>x.record.id===record.id),cl=c?.classic.find(x=>x.record.id===record.id);
   if(hit||cl){const p=e('div',undefined,'row-hits'),max=open?8:2,mine=hit?.lines||[],old=cl?.lines||[];
    for(const l of mine.slice(0,max)){const q=e('p');if(l.section)q.append(e('b',l.section+': '));q.append(marked(around(l.text)));p.append(q);}
    for(const l of old.slice(0,open?8:mine.length?1:2))p.append(classicLine(l));
    const rest=mine.length-Math.min(mine.length,max);if(!open&&rest>0)p.append(e('p','+'+rest+' satır daha','muted'));card.append(p);}}
  const tools=e('div',undefined,'row-tools');tools.append(favoriteButton(record));const read=button('',()=>hooks.openSource(record),'icon-button');read.append(iconNode('book'));read.setAttribute('aria-label',record.title+' kaynağını oku');read.title='Kaynağı oku';tools.append(read);card.append(tools);
  if(open){const detail=e('div',undefined,'row-detail');
   // Holirem şikâyet sayfasındaki "### Remedi" bölümü: ayırıcı cümleler birebir; modalite eşleşen cümlede etiket olarak gösterilir.
   const diffs=differential(record);
   for(const d of diffs){const box=e('section',undefined,'diff-box'+(d.deck?' deck':''));const hd=e('div',undefined,'diff-head');hd.append(e('h4',d.heading));
    const src=button('',()=>hooks.openSource(d.source),'info-btn');src.append(iconNode('info'));src.title=d.source.title+' · satır '+d.line;src.setAttribute('aria-label',d.source.title+' kaynağını aç (satır '+d.line+')');hd.append(src);box.append(hd);
    const ul=e('ul',undefined,'diff-list');for(const b of d.bullets){const li=e('li');li.append(e('span',b.text));
     for(const p of list)for(const ev of p.evidence)if((ev.sourceId||record.id)===d.source.id&&ev.line===b.line){const t=e('span',ARROW[ev.effect]+' '+p.axis.label,'diff-tag '+ev.effect+(p.axis.id in filters?' on':''));li.append(t);break;}
     ul.append(li);}box.append(ul);if(d.note)box.append(e('p',d.note,'muted small'));detail.append(box);}
   if(!selected.length){const syms=symptomsForRemedy(records,record);const box=e('section',undefined,'diff-box');const hd=e('div',undefined,'diff-head');hd.append(e('h4','Geçtiği şikâyetler ('+syms.length+')'));box.append(hd);
    if(syms.length){box.append(e('p','Bir şikâyete dokunun: o şikâyetteki ayırıcı cümleler ve diğer remedilerle birlikte açılır.','muted small'));const row=e('div',undefined,'chip-row');
     for(const sy of syms)row.append(button(sy.title,()=>{remedyHits=[];saltHit=null;input.value=sy.title;query=sy.title;$('clearFind').hidden=false;selected=[sy.id];filters={};groupAxis=null;methodTab='homeopati';expanded=new Set([record.id]);render();scheduleSave();
      const again=[...document.querySelectorAll('.remedy-row')].find(n=>n.dataset.id===record.id);again?.scrollIntoView({block:'start',behavior:'instant'});},'chip'));box.append(row);}
    else box.append(e('p','Holirem şikâyet sayfalarında bu remedi henüz ayırıcı remedi olarak geçmiyor.','muted small'));detail.append(box);}
   const modWrap=diffs.length?e('details',undefined,'mod-details'):detail;if(diffs.length){modWrap.append(e('summary','Modalite kanıtları (satır satır)'));detail.append(modWrap);}
   for(const p of list){const g=e('div',undefined,'evidence-group');const side=e('div',undefined,'group-axis');const nm=e('span',undefined,'group-name');nm.append(iconNode(axisIcons[p.axis.id]||'leaf'),e('span',p.axis.label));side.append(nm,e('span',ARROW[p.effect]+' '+WORD[p.effect],'effect-word '+p.effect));
    const quotes=e('ul',undefined,'group-quotes');for(const ev of p.evidence){const li=e('li',undefined,ev.effect);li.append(e('span',(ev.effect==='worse'?'↑ ':'↓ ')+ev.text.replace(/^[-–•]\s*/,''),'quote'));const src=records.find(x=>x.id===(ev.sourceId||record.id))||record;const b=button('',()=>hooks.openSource(src),'line-link');b.append(e('span',(src.id!==record.id?src.title+' · ':'')+'satır '+ev.line),iconNode('book'));b.setAttribute('aria-label',src.title+' satır '+ev.line+' kaynağını aç');li.append(b);quotes.append(li);}
    g.append(side,quotes);modWrap.append(g);}
   const ai=e('div',undefined,'row-ai');const ask=withIcon(button('YZ ile açıkla',()=>hooks.synthesize([record.id],ai,ask,false,('Bu remediyi şu şikâyet bağlamında kaynağa dayanarak kısaca açıkla: '+(query||selected.map(id=>records.find(r=>r.id===id)?.title).join(', '))+'. Seçilen modaliteler: '+JSON.stringify(filters)+'. Tedavi veya doz önerme.').slice(0,2500)),'ghost-button'),'sparkle');detail.append(ask,ai);card.append(detail);}
  return card;}

function methodsFor(ids){
  if(!methods||!ids.length)return null;
  const out={};
  for(const m of methods.methods){if(m.id==='homeopati')continue;const seen=new Map();
   for(const id of ids)for(const item of methods.bySymptom[id]?.[m.id]||[]){const key=norm(item.item);const symptom=records.find(r=>r.id===id)?.title;
    if(seen.has(key)){const prev=seen.get(key);if(symptom&&!prev.symptoms.includes(symptom))prev.symptoms.push(symptom);}else seen.set(key,{...item,symptoms:symptom?[symptom]:[]});}
   out[m.id]=[...seen.values()];
   // Kullanıcının yüklediği belgelerden (Belgeler/Yontemler/belgeler.json) gelen öneriler ayrı listelenir.
   const dseen=new Map();
   for(const id of ids)for(const item of methods.docs?.bySymptom?.[id]?.[m.id]||[]){const key=norm(item.item+'|'+(item.value||''));const symptom=records.find(r=>r.id===id)?.title;
    if(dseen.has(key)){const prev=dseen.get(key);if(symptom&&!prev.symptoms.includes(symptom))prev.symptoms.push(symptom);}else dseen.set(key,{...item,symptoms:symptom?[symptom]:[]});}
   out[m.id].docs=[...dseen.values()];}
  return out;
 }
 function renderMethodTabs(data,homeoCount){
  const bar=$('methodTabs');bar.replaceChildren();bar.hidden=!data;if(!data){methodTab='homeopati';return;}
  for(const m of methods.methods){const sjn=m.id==='sujok'?new Set(selected.flatMap(id=>(methods.docs?.sujok?.bySymptom?.[id]||[]).map(c=>c.spot+'|'+c.seed))).size:0;
   const n=m.id==='homeopati'?homeoCount:(sjn||data[m.id].length+(data[m.id].docs?.length||0)),on=methodTab===m.id;
   const b=button('',()=>{methodTab=m.id;render();},'method-tab'+(on?' on':'')+(n?'':' empty'));b.setAttribute('role','tab');b.setAttribute('aria-selected',String(on));
   b.append(e('span',m.label),e('small',String(n),'mono'));bar.append(b);}
  const on=bar.querySelector('.on');if(on&&bar.scrollWidth>bar.clientWidth)bar.scrollLeft=Math.max(0,on.offsetLeft-bar.clientWidth/2+on.offsetWidth/2);
 }
 function docLabel(x){const src=methods.docs?.sources?.[x.source];return (src?src.title:x.source)+(x.page?', s. '+x.page:'');}
 // ⓘ düğmesi: kaynak ve ayrıntı yalnız istenince açılır.
 function infoToggle(host,build,label='Kaynak'){const b=e('button',undefined,'info-btn');b.type='button';b.append(iconNode('info'));b.setAttribute('aria-label',label);b.title=label;b.setAttribute('aria-expanded','false');let box=null;
  b.onclick=ev=>{ev.stopPropagation();if(box){box.remove();box=null;b.setAttribute('aria-expanded','false');return;}box=e('div',undefined,'info-pop');build(box);host.append(box);b.setAttribute('aria-expanded','true');};return b;}
 // Çakışma uyarısı tek satır; dayanak alıntılar ⓘ ile.
 function conflictBox(rule){
  const box=e('div',undefined,'conflict-line');box.append(iconNode('alert'),e('span',rule.short||rule.title));
  box.append(infoToggle(box,pop=>{pop.append(e('p',rule.message,'small'));for(const src of rule.sources||[]){const q=e('p',undefined,'small');q.append(e('span','“'+src.quote+'” '));const rec=src.record&&records.find(r=>r.id===src.record);q.append(rec?button(src.label,()=>hooks.openSource(rec),'text-button cite'):e('cite',src.label));pop.append(q);}},'Neden?'));
  return box;
 }
 function docLabel(x){const src=methods.docs?.sources?.[x.source];return (src?src.title:x.source)+(x.page?', s. '+x.page:'');}
 // Uzun alıntının ilk cümlesi; devamı istenirse.
 function shortText(text,max=170){const t=String(text).trim();if(t.length<=max)return [t,''];const cut=t.slice(0,max);const i=Math.max(cut.lastIndexOf('. '),cut.lastIndexOf('; '));const at=i>60?i+1:cut.lastIndexOf(' ');return [t.slice(0,at).trim(),t.slice(at).trim()];}
 function textWithMore(text){const [a,b]=shortText(text);const p=e('p',a,'method-text');if(b){const more=button('devamı',()=>{p.textContent=a+' '+b;},'text-button more-link');p.append(' ',more);}return p;}
 // İpuçları kutusu: seçili şikâyetler için kaynaktaki kısa ipuçları (Belgeler/Yontemler/ipuclari.json).
 // İpuçları: sağ sütunda (telefonda listenin üstünde, açılır). Şikâyete özel ipuçları + her durumda geçerli kısa notlar.
 function renderTips(){
  const box=$('tipsBox');const seen=new Set(),tips=[];
  for(const id of selected)for(const t of methods?.tips?.bySymptom?.[id]||[]){const k=(t.source||t.doc)+'|'+t.title;if(!seen.has(k)){seen.add(k);tips.push(t);}}
  for(const t of methods?.tips?.general||[])tips.push(t);
  box.hidden=!selected.length||!tips.length;if(box.hidden){box.replaceChildren();return;}
  const prev=box.querySelector('details');const desktop=matchMedia('(min-width: 981px)').matches;
  const d=e('details');d.open=desktop||!!prev?.open;const sum=e('summary');sum.append(e('span','💡','tips-icon'),e('span','İpuçları'));d.append(sum);
  const groups=new Map();for(const t of tips){if(!groups.has(t.group))groups.set(t.group,[]);groups.get(t.group).push(t);}
  for(const [g,list] of groups){d.append(e('h4',g));const ul=e('ul');
   for(const t of list){const li=e('li');const row=e('div',undefined,'tip-head');row.append(e('b',t.title));
    row.append(infoToggle(li,pop=>{if(t.doc){pop.append(e('p',docLabel({source:t.doc,page:t.page}),'muted small'));return;}if(t.source==='kullanici'){pop.append(e('p','Sizin notunuz'+(t.addedAt?' · '+t.addedAt.split('-').reverse().join('.'):''),'muted small'));return;}const rec=records.find(r=>r.id===t.source);for(const r of t.refs)pop.append(e('p','“'+r.quote+'” (satır '+r.line+')','small'));pop.append(e('p',rec?.title||t.source,'muted small'));if(rec)pop.append(button('Kaynağı aç',()=>hooks.openSource(rec),'text-button cite'));}));
    li.append(row,e('p',t.short,'small'));if(t.warn)li.append(e('p',t.warn,'small tip-warn'));ul.append(li);}
   d.append(ul);}
  box.replaceChildren(d);
 }
 function renderMethodPanel(data){
  const panel=$('methodPanel'),head=$('resultsHead');panel.replaceChildren();head.replaceChildren();
  const m=methods.methods.find(x=>x.id===methodTab),items=data[methodTab]||[],docs=items.docs||[];
  // Su-Jok: şikâyete özel uygulama kartı varsa yalnız o gösterilir (yer + tohum + nasıl + çizim).
  const seen=new Set(),sj=[];
  if(methodTab==='sujok')for(const id of selected)for(const c of methods.docs?.sujok?.bySymptom?.[id]||[]){const k=c.spot+'|'+c.seed;if(!seen.has(k)){seen.add(k);sj.push({...c,symptom:records.find(r=>r.id===id)?.title});}}
  const total=sj.length||items.length+docs.length;
  const h=e('div',undefined,'count-line');h.append(e('strong',String(total),'big-count'),e('span',' '+m.label.toLocaleLowerCase('tr')+' önerisi'));head.append(h);
  if(!total){panel.append(e('p','Bu şikâyet için '+m.label.toLocaleLowerCase('tr')+' bilgisi yok.','empty-note'));return;}
  const rules=(methods.conflicts||[]).filter(r=>r.method===methodTab);
  if(sj.length){const how=methods.docs.sujok.how;
   for(const c of sj){const card=e('article',undefined,'method-card sujok-card');card.append(handDrawing(c.spot,c.where));
    const body=e('div',undefined,'sujok-body');const top=e('div',undefined,'method-card-head');top.append(e('h3',c.seed));
    top.append(infoToggle(card,pop=>{for(const s of c.sources)pop.append(e('p',docLabel(s),'small'));for(const s of methods.docs.sujok.howSources||[])pop.append(e('p','Uygulama: '+docLabel(s),'small muted'));}));
    body.append(top);const dl=e('dl',undefined,'sujok-steps');dl.append(e('dt','Nereye'),e('dd',c.where),e('dt','Nasıl'),e('dd',how));body.append(dl);
    if(c.note)body.append(e('p',c.note,'small method-note'));if(selected.length>1&&c.symptom)body.append(e('p',c.symptom,'muted small'));
    card.append(body);panel.append(card);}
   return;}
  for(const item of items){const card=e('article',undefined,'method-card');const top=e('div',undefined,'method-card-head');top.append(e('h3',item.item));
   const rec=records.find(r=>r.id===item.source);
   top.append(infoToggle(card,pop=>{pop.append(e('p','Holirem · '+item.sourceTitle+(item.section?' · '+item.section.replace(/:$/,''):''),'small'));if(rec)pop.append(button('Kaynağı aç',()=>hooks.openSource(rec),'text-button cite'));}));
   card.append(top);card.append(textWithMore(item.quote));
   if(item.how){const d=e('details',undefined,'method-more');d.append(e('summary','Nasıl kullanılır?'),e('p',item.how.quote));card.append(d);}
   if(item.safety?.length){const d=e('details',undefined,'method-more safety');d.append(e('summary','Güvenlik ve çocuklar'));for(const s of item.safety){const p=e('p');p.append(e('b',s.label+': '),e('span',s.quote));d.append(p);}card.append(d);}
   if(selected.length>1&&item.symptoms.length>1)card.append(e('p','İlgili: '+item.symptoms.join(', '),'muted small'));
   const key=norm(item.item);for(const rule of rules)if(rule.match.some(k=>key.includes(k))){card.append(conflictBox(rule));break;}
   panel.append(card);}
  for(const item of docs){const card=e('article',undefined,'method-card doc');const top=e('div',undefined,'method-card-head');top.append(e('h3',item.item));
   top.append(infoToggle(card,pop=>{pop.append(e('p',docLabel(item),'small'));for(const a of item.also||[])pop.append(e('p',docLabel({source:a.source||item.source,page:a.page}),'small muted'));}));card.append(top);
   if(item.value)card.append(e('p',item.value,'doc-value mono'));
   // Mental sebep kartı: sebep · bırakılacak → yeni düşünce · yapılacak · söylenecek cümle.
   if(item.cause){const dl=e('dl',undefined,'mental-steps');dl.append(e('dt','Sebep'),e('dd',item.cause),e('dt','Bırak'),e('dd','“'+item.from+'”','mental-from'),e('dt','Yerine'),e('dd','“'+item.to+'”'),e('dt','Yap'),e('dd',item.do));card.append(dl);
    const say=e('p',undefined,'mental-say');say.append(e('span','Söyle','kicker'),e('q',item.say));card.append(say);}
   if(item.text)card.append(textWithMore(item.text));
   if(item.warn)card.append(e('p',item.warn,'small tip-warn'));
   if(selected.length>1&&item.symptoms.length>1)card.append(e('p','İlgili: '+item.symptoms.join(', '),'muted small'));
   const key=norm(item.item);for(const rule of rules)if(rule.match.some(k=>key.includes(k))){card.append(conflictBox(rule));break;}
   panel.append(card);}
  for(const g of methods.docs?.general?.[methodTab]||[]){const d=e('details',undefined,'method-more doc-general');d.append(e('summary',g.title));for(const t of g.text.split('\n'))d.append(e('p',t,'small'));d.append(e('p','Kaynak: '+docLabel(g),'muted small'));panel.append(d);}
 }
 // Liste yeniden çizilirken bir anlığına boşalır; sayfa kısalınca tarayıcı en üste atlıyordu. Çizim sırasında yükseklik korunur.
 function renderRemedyHits(){
  const head=$('resultsHead'),list=$('remedyList');$('board').hidden=true;$('methodTabs').hidden=true;$('methodPanel').hidden=true;root.classList.remove('method-mode');root.classList.add('remedy-mode');
  for(const id of ['activeFilters','remedyList','excludedBox'])$(id).hidden=false;
  if(saltHit){list.append(saltCard(saltHit));if(remedyHits.length)list.append(e('h4','Aynı maddenin homeopatik remedisi','salt-remedy-head'));}
  else{const h=e('div',undefined,'count-line');h.append(e('strong',String(remedyHits.length),'big-count'),e('span',' remedi'));head.append(h);head.append(e('span','Remedi adında “'+query+'”','muted small'));}
  remedyHits.forEach((x,i)=>list.append(remedyRow({record:x.record,matches:0},i)));
 }
 // Doku tuzu kartı: "No. N" kaynak yazısından birebir formül, genel etki alanları, anahtar kelime ve uyarı.
 function saltCard(s){const box=e('section',undefined,'diff-box salt-card');const hd=e('div',undefined,'diff-head');const t=e('h4','Doku tuzu No. '+s.number+' · '+s.name);hd.append(t);
  if(s.article){const src=button('',()=>hooks.openSource(s.article),'info-btn');src.append(iconNode('info'));src.title=s.article.title;src.setAttribute('aria-label',s.article.title+' kaynağını aç');hd.append(src);}box.append(hd);
  if(!s.article){box.append(e('p','Bu doku tuzu için kaynak yazısı bulunamadı.','muted small'));return box;}
  if(s.formula)box.append(e('p',s.formula,'salt-formula'));
  if(s.intro)box.append(e('p',s.intro,'small'));
  if(s.areas.length){box.append(e('h5','Ne için kullanılır','salt-sub'));const ul=e('ul',undefined,'salt-areas');for(const a of s.areas)ul.append(e('li',a));box.append(ul);}
  if(s.keyword){const k=e('p',undefined,'small');k.append(e('span','Anahtar kelime: ','muted'),e('strong',s.keyword));box.append(k);}
  if(s.note)box.append(e('p',s.note,'muted small'));
  const links=e('div',undefined,'chip-row');for(const r of [s.article,s.deepArticle].filter(Boolean)){const b=button('',()=>hooks.openSource(r),'chip');b.append(iconNode('book'),e('span',r.title));links.append(b);}box.append(links);
  return box;}
 function render(){const keep=root.offsetHeight;root.style.minHeight=keep+'px';root.classList.remove('remedy-mode');try{renderList();}finally{root.style.minHeight='';}}
 function renderList(){const signature=JSON.stringify([selected,query,filters,onlyOwned]);if(signature!==summarySignature){const fresh=e('div');fresh.id='assistantSummary';fresh.setAttribute('aria-live','polite');$('assistantSummary').replaceWith(fresh);summarySignature=signature;}
  renderChips();renderTips();$('ownedCount').textContent='('+inventoryCount+' şişe)';
  const head=$('resultsHead'),list=$('remedyList'),excludedBox=$('excludedBox'),board=$('axisBoard'),active=$('activeFilters');[head,list,excludedBox,board,active].forEach(n=>n.replaceChildren());
  root.classList.toggle('has-results',!!(query||selected.length));
  if(!query&&!selected.length){$('board').hidden=true;$('methodTabs').hidden=true;$('methodPanel').hidden=true;root.classList.remove('method-mode');return;}
  if((remedyHits.length||saltHit)&&!selected.length){renderRemedyHits();return;}
  const textMode=!selected.length&&inTextMode(query);
  const result=buildCandidates(records,textMode?{...analysis(),remedyIds:[...textMode.remedies,...textMode.classic].map(x=>x.record.id)}:analysis(),filters,saved.inventory,onlyOwned);
  const rows=[...result.candidates].sort((a,b)=>b.matches-a.matches||(saved.inventory.includes(b.record.id)-saved.inventory.includes(a.record.id))||a.record.title.localeCompare(b.record.title,'tr'));
  // İçerik aramasında remedi listesi de yalnız sözcüğün gerçekten geçtiği kayıtlar; en çok geçen önce.
  // Metin içi aramada en çok geçen remedi önce; kartın altında geçtiği satır.
  const inText=textMode;
  if(inText&&!Object.keys(filters).length){const n=new Map();for(const [k,w] of [['remedies',100],['classic',1]])for(const x of inText[k])n.set(x.record.id,(n.get(x.record.id)||0)+x.lines.length*w);rows.sort((a,b)=>n.get(b.record.id)-n.get(a.record.id)||a.record.title.localeCompare(b.record.title,'tr'));}
  const methodData=methodsFor(selected);renderMethodTabs(methodData,rows.length);
  const methodMode=!!methodData&&methodTab!=='homeopati';
  for(const id of ['activeFilters','remedyList','excludedBox'])$(id).hidden=methodMode;root.classList.toggle('method-mode',methodMode);$('methodPanel').hidden=!methodMode;
  if(methodMode){$('board').hidden=true;renderMethodPanel(methodData);return;}
  // Başlık
  const h=e('div',undefined,'count-line');h.append(e('strong',String(rows.length),'big-count'),e('span',rows.length===result.initialCount?' remedi':' / '+result.initialCount+' remedi'));head.append(h);
  const ctx=e('span',selected.length?'Kaynak: '+selected.map(id=>records.find(r=>r.id===id)?.title).join(' + '):(query?'Remedi metinlerinde “'+query+'”':''),'muted small');head.append(ctx);
  if(rows.length>1){const cmp=withIcon(button('YZ ile karşılaştır',()=>hooks.synthesize(rows.slice(0,5).map(r=>r.record.id),$('assistantSummary'),cmp,false,('Şikâyet: '+(query||'')+'. Seçilen modaliteler (worse=artıyor, better=azalıyor): '+JSON.stringify(filters)+'. Bu remedileri kaynaklara dayanarak karşılaştır; ayırt edici modaliteleri belirt. Tedavi veya doz önerme.').slice(0,2500)),'ghost-button small-button'),'sparkle');cmp.title='İlk 5 remediyi karşılaştırır';head.append(cmp);}
  // Etkin süzgeçler
  for(const [id,value] of Object.entries(filters)){const axis=axes.find(a=>a.id===id);const c=button('',()=>{delete filters[id];render();scheduleSave();},'filter-chip '+value);c.append(iconNode(axisIcons[id]||'leaf'),e('span',axis.label+' '+ARROW[value]+' '+WORD[value]),iconNode('close','icon dim'));c.setAttribute('aria-label',axis.label+' '+WORD[value]+' süzgecini kaldır');active.append(c);}
  if(Object.keys(filters).length>1)active.append(button('Tümünü temizle',()=>{filters={};render();scheduleSave();},'text-button'));
  // Liste
  if(!rows.length){list.append(e('p',inText&&!inText.remedies.length&&!inText.classic.length?'Remedi metinlerinde “'+query+'” geçmiyor; yukarıdaki başlıklardan seçin.':result.reason,'empty-note'));}
  else if(groupAxis){const axis=axes.find(a=>a.id===groupAxis);const buckets={worse:[],better:[],both:[],none:[]};for(const r of rows){const p=profileOf(r.record).get(groupAxis);buckets[p?p.effect:'none'].push(r);}
   const gh=e('div',undefined,'group-banner');gh.append(iconNode(axisIcons[groupAxis]||'leaf'),e('span','Gruplandı: '+axis.label),button('Gruplamayı kaldır',()=>{groupAxis=null;render();},'text-button'));list.append(gh);
   let n=0;for(const [key,label] of [['worse',axis.label+' ile ↑ artanlar'],['better',axis.label+' ile ↓ azalanlar'],['both','İki yönlü'],['none','Kaynakta '+axis.label.toLocaleLowerCase('tr')+' bilgisi yok']]){if(!buckets[key].length)continue;const sec=e('section',undefined,'group-section '+key);sec.append(e('h4',label+' · '+buckets[key].length));for(const r of buckets[key])sec.append(remedyRow(r,n++));list.append(sec);}}
  else rows.forEach((r,i)=>list.append(remedyRow(r,i)));
  if(result.excluded?.length){const d=e('details',undefined,'excluded');d.append(withIcon(e('summary',result.excluded.length+' remedi seçtiğin modaliteyle çelişti'),'filter'));const row=e('div',undefined,'chip-row');for(const x of result.excluded)row.append(button(x.record.title,()=>hooks.openSource(x.record),'chip dim-chip'));d.append(row);excludedBox.append(d);}
  if(methodData)for(const rule of (methods.conflicts||[]).filter(r=>r.method==='homeopati'))excludedBox.append(conflictBox(rule));
  // Ayrıştırma panosu
  $('board').hidden=false;$('board').classList.toggle('open',boardOpen);$('boardToggle').setAttribute('aria-expanded',String(boardOpen));
  const summary=axisSummary(rows.map(r=>profileOf(r.record)));const activeIds=Object.keys(filters);
  for(const id of activeIds)if(!summary.some(s=>s.axis.id===id))summary.unshift({axis:axes.find(a=>a.id===id),worse:0,better:0});
  summary.sort((a,b)=>(activeIds.includes(b.axis.id)-activeIds.includes(a.axis.id)));
  $('boardBadge').textContent=activeIds.length?activeIds.length+' seçili':summary.length+' modalite';
  if(!summary.length)board.append(e('p','Bu listede ayırt edici modalite bilgisi yok.','muted small'));
  summary.forEach((s,i)=>{const row=e('div',undefined,'axis-row'+(i>=10&&!showAllAxes&&!activeIds.includes(s.axis.id)?' extra':''));const label=e('span',undefined,'axis-label');label.append(iconNode(axisIcons[s.axis.id]||'leaf'),e('span',s.axis.label));row.append(label);
   for(const value of ['worse','better']){const n=s[value],on=filters[s.axis.id]===value;const b=button('',()=>{if(on)delete filters[s.axis.id];else filters[s.axis.id]=value;expanded=new Set();render();scheduleSave();},'dir-button '+value+(on?' on':''));b.disabled=!n&&!on;b.append(e('b',ARROW[value]),e('span',value==='worse'?'Artıyor':'Azalıyor'),e('small',String(n),'mono'));b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',s.axis.label+' ile '+WORD[value]+': '+n+' remedi');row.append(b);}
   const g=button('',()=>{groupAxis=groupAxis===s.axis.id?null:s.axis.id;render();},'group-button'+(groupAxis===s.axis.id?' on':''));g.append(iconNode('all'));g.setAttribute('aria-pressed',String(groupAxis===s.axis.id));g.setAttribute('aria-label',s.axis.label+' modalitesine göre grupla');g.title='Bu modaliteye göre grupla';row.append(g);board.append(row);});
  if(summary.length>10&&!showAllAxes)board.append(button('Tüm modaliteler ('+summary.length+')',()=>{showAllAxes=true;render();},'text-button'));
 }

 // ---------- Geçmiş ----------
 function restore(item){remedyHits=[];saltHit=null;resetPersistence();epoch++;session=clone(item);const a=item.analysis||{};selected=(a.symptomIds||[]).filter(id=>records.some(r=>r.id===id));filters={...(a.answers||{}),...(item.answers||{})};for(const k of Object.keys(filters))if(filters[k]==='unknown')delete filters[k];
  query=item.message.startsWith('Arama · ')?item.message.slice(8).split(' → ')[0]:(selected.length?'':(a.keywords||[])[0]||'');input.value=query||selected.map(id=>records.find(r=>r.id===id)?.title).join(', ');$('clearFind').hidden=!input.value;groupAxis=null;expanded=new Set();render();}
 function renderHistory(){const box=$('historyList');box.replaceChildren();if(!saved.sessions.length)box.append(e('p','Henüz kaydedilmiş arama yok.','empty-note'));for(const item of saved.sessions){const row=button('',()=>{$('historyDialog').close();view('assistant');restore(item);},'history-item');const n=Object.values({...item.analysis?.answers,...item.answers}).filter(v=>v!=='unknown').length;row.append(iconNode('search','icon history-icon'));const text=e('span',undefined,'history-text');text.append(e('strong',item.message.replace(/^Arama · /,'').replace(/^Dokunarak seçildi · /,'').slice(0,110)),e('small',new Date(item.updatedAt||item.createdAt).toLocaleString('tr-TR')+(n?' · '+n+' modalite':''),'mono'));row.append(text,iconNode('next','icon dim'));box.append(row);}}
 function openHistory(){view('assistant');renderHistory();$('historyDialog').showModal();}
 $('historyNav').onclick=openHistory;$('closeHistory').onclick=()=>$('historyDialog').close();$('clearHistory').onclick=async()=>{if(await queuePersistence({kind:'clear'})){renderHistory();if(!saved.sessions.length)$('historyList').replaceChildren(e('p','Geçmiş dosyadan temizlendi.','empty-note'));}};
 const requestedHash=location.hash;view('assistant');if(requestedHash==='#dolabim'||requestedHash==='#favoriler')history.replaceState(null,'',requestedHash);if(requestedHash==='#kutuphane')view('library');subscribeMemory(value=>{
  saved.sessions=clone(value.sessions.sessions);saved.memory=value.sessions.preferences.remember;
  if(!pendingPreferences)rememberDesired=saved.memory;
  inventoryCount=value.inventory.items.length;saved.inventory=value.inventory.items.map(x=>x.recordId).filter(Boolean);
  updateMemoryControls();if($('historyDialog').open)renderHistory();render();
 });updateMemoryControls();render();
 if(!requestedHash||requestedHash==='#asistan')requestAnimationFrame(()=>input.focus({preventScroll:true}));
}
