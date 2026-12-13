const config={apiKey:'AIzaSyAEsP_gIHzvL_IlalGgobI6PrMS-DHB__g',authDomain:'learning-lab-sync.firebaseapp.com',projectId:'learning-lab-sync',appId:'1:540438162675:web:46781e2b6226ddcde7db86'};
const OWNER='mSfrjoVothZeXox5dvUahlMR5Q42', SCOPE='kokucho', LIMIT=3*1024*1024, BASE='https://www.gstatic.com/firebasejs/12.11.0/';

const stores=['topics','questions','assets','reviews','settings'],prefKey='kokucho-cloud-v1';
const bytes=s=>new TextEncoder().encode(s).length;
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const hash=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(v))))).map(n=>n.toString(16).padStart(2,'0')).join('');
function split(s){let parts=[];for(let i=0;i<s.length;){let end=Math.min(i+100000,s.length);if(end<s.length&&/[\uD800-\uDBFF]/.test(s[end-1]))end--;parts.push(s.slice(i,end));i=end}return parts}
export function decision(local,remote,base){if(!remote)return base?'missing':'first';if(local===remote.hash)return 'same';if(!base)return 'initial';if(local===base.hash)return 'pull';if(remote.hash===base.hash)return 'push';return 'conflict'}
export function valid(v){if(v?.format!=='kokucho-cloud-v1'||v.version!==1)throw Error('クラウド形式が不正です');for(const k of stores.slice(0,4)){if(!Array.isArray(v[k])||v[k].some(x=>!x||typeof x.id!=='string'||!x.id)||new Set(v[k].map(x=>x.id)).size!==v[k].length)throw Error('不正なデータ: '+k)}if(v.assets.some(x=>typeof x.blob!=='string'||!/^data:image\/[\w+.-]+;base64,/.test(x.blob)))throw Error('画像形式が不正です');if(!v.settings||typeof v.settings!=='object'||Array.isArray(v.settings)||v.settings.id!=='main')throw Error('設定形式が不正です');return v}
export function mount(adapter){
 let pref={};try{pref=JSON.parse(localStorage.getItem(prefKey)||'{}')||{}}catch{}
 const savePref=v=>{localStorage.setItem(prefKey,JSON.stringify(v));pref=v};
 let sdk,auth,db,user,loading,busy=false,pending=null,unsubscribe,observed=null,retryAfter=0;
 const header=document.getElementById('kokuchoCloudCheck'),root=document.createElement('details');root.id='kokucho-cloud-panel';root.className='panel panel-pad';
 const add=(tag,t,parent=root)=>{const x=document.createElement(tag);x.textContent=t||'';parent.append(x);return x};
 add('summary','端末同期・クラウドバックアップ');
 const status=add('p','未接続：端末内保存を継続');status.setAttribute('role','status');
 add('p','理論・問題・復習記録・画像・設定を同期します。上限3MiB。初回や競合時は自動上書きしません。');
 const email=add('input');email.type='email';email.placeholder='Firebaseメールアドレス';email.autocomplete='username';
 const password=add('input');password.type='password';password.placeholder='パスワード';password.autocomplete='current-password';
 const actions=add('div');actions.className='cloud-actions';
 const btn=(label,fn)=>{const b=add('button',label,actions);b.type='button';b.className='btn btn-line';b.onclick=()=>Promise.resolve().then(fn).catch(fail);return b};
 const login=btn('接続・ログイン',async()=>{if(busy)return;busy=true;draw();try{await init();await sdk.setPersistence(auth,sdk.browserLocalPersistence);const c=await sdk.signInWithEmailAndPassword(auth,email.value,password.value);password.value='';if(c.user.uid!==OWNER){await sdk.signOut(auth);throw Error('許可されたアカウントではありません')}user=c.user;watch();message('接続済み。初回同期を確認してください。')}finally{busy=false;draw()}});
 const check=btn('今すぐ同期',()=>sync(true));
 const enable=btn('自動同期を有効にする',async()=>{if(!pref.base){message('先に初回同期を完了してください');return}savePref({...pref,enabled:true});draw();await sync(false)});
 const pause=btn('自動同期を停止',()=>{if(busy)return;savePref({...pref,enabled:false});message('自動同期を停止しました')});
 const pull=btn('クラウド側を採用',()=>resolve('pull'));
 const push=btn('端末側を採用',()=>resolve('push'));
 const backup=btn('同期前の端末控えをJSON保存',()=>exportSafety('local'));
 const backupCloud=btn('同期前のクラウド控えをJSON保存',()=>exportSafety('remote'));
 const logout=btn('ログアウト',async()=>{if(busy)return;savePref({...pref,enabled:false});unsubscribe?.();unsubscribe=null;await sdk.signOut(auth);user=null;pending=null;observed=null;message('ログアウト済み。端末データ保持')});
 document.getElementById('view').before(root);
 function show(){adapter.openSettings();root.hidden=false;root.open=true;root.scrollIntoView({block:'start',behavior:'smooth'})}
 header.onclick=()=>{if(busy)return;if(!adapter.safe()){message('入力・演習を終了してから更新してください');alert(status.textContent);return}show();if(user&&!pending)sync(true).catch(fail)};
 new MutationObserver(()=>{root.hidden=!adapter.isSettings()}).observe(document.getElementById('view'),{childList:true});root.hidden=!adapter.isSettings();
 function draw(){const changed=!!pending||!!observed&&observed!==pref.base?.revision;header.textContent=busy?'同期中…':pending?.kind==='conflict'?'同期の競合を確認':changed?'クラウド更新あり':'クラウド確認';header.dataset.changed=String(changed);header.disabled=busy;header.title=status.textContent;login.hidden=email.hidden=password.hidden=!!user;check.hidden=enable.hidden=pause.hidden=logout.hidden=!user;pull.hidden=!pending;push.hidden=!pending||pending.kind==='pull';for(const b of [login,check,enable,pause,pull,push,logout,backup,backupCloud])b.disabled=busy;enable.disabled=busy||!!pref.enabled;pause.disabled=busy||!pref.enabled}
 function message(t){status.textContent=t;draw()}
 function fail(e){if(e?.code==='resource-exhausted')retryAfter=Date.now()+3600000;message('同期停止・端末保存を継続：'+(e?.code==='permission-denied'?'Firebaseで本人アカウントの kokucho スコープのアクセス許可が必要です。':e.message||String(e)))}
 async function init(){if(!loading)loading=(async()=>{const [a,b,c]=await Promise.all([import(BASE+'firebase-app.js'),import(BASE+'firebase-auth.js'),import(BASE+'firebase-firestore.js')]);const app=a.initializeApp(config,'kokucho-knowledge-lab');sdk={...b,...c};auth=b.getAuth(app);db=c.getFirestore(app);await auth.authStateReady()})().catch(e=>{loading=null;throw e});return loading}
 function refs(){if(auth.currentUser?.uid!==OWNER)throw Error('本人アカウントでログインしてください');return {meta:sdk.doc(db,'users',OWNER,'learningApps',SCOPE),part:i=>sdk.doc(db,'users',OWNER,'learningApps',SCOPE,'chunks',String(i))}}
 function watch(){unsubscribe?.();const {meta}=refs();unsubscribe=sdk.onSnapshot(meta,{includeMetadataChanges:true},snap=>{if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;const rev=snap.exists()?snap.data().revision:null;if(rev===observed)return;observed=rev;draw();tick()},fail)}
 function readRaw(){return new Promise((resolve,reject)=>{const tx=adapter.db.transaction(stores,'readonly'),out={};for(const k of stores){const q=tx.objectStore(k).getAll();q.onsuccess=()=>out[k]=q.result}tx.oncomplete=()=>resolve(out);tx.onabort=tx.onerror=()=>reject(tx.error)})}
 async function local(){const raw=await readRaw();const token=raw.settings.find(x=>x.id==='_cloudRevision')?.token||null;const v={format:'kokucho-cloud-v1',version:1,topics:raw.topics,questions:raw.questions,assets:[],reviews:raw.reviews,settings:raw.settings.find(x=>x.id==='main')||{id:'main'}};for(const x of raw.assets){v.assets.push({...x,blob:await adapter.encode(x.blob)})}const normalized=valid(JSON.parse(JSON.stringify(v))),text=JSON.stringify(normalized);if(bytes(text)>LIMIT)throw Error('画像を含む同期データが3MiBを超えました。端末の全データバックアップを利用してください。');return {value:normalized,text,hash:await hash(normalized),token}}
 function getSafety(){return new Promise((resolve,reject)=>{const tx=adapter.db.transaction('settings','readonly'),q=tx.objectStore('settings').get('_cloudSafety');q.onsuccess=()=>resolve(q.result?.records);q.onerror=()=>reject(q.error)})}
 async function saveSafety(l,r){const history=await getSafety()||[];return new Promise((resolve,reject)=>{const tx=adapter.db.transaction('settings','readwrite');tx.objectStore('settings').put({id:'_cloudSafety',records:[{at:new Date().toISOString(),local:l.value,remote:r?.value??null},...history].slice(0,3)});tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error)})}
 async function exportSafety(side){const history=await getSafety(),v=history?.find(x=>x[side])?.[side];if(!v)throw Error('控えはまだありません');const blob=new Blob([JSON.stringify({...v,format:'kokucho-lab-backup',exportedAt:new Date().toISOString()},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='kokucho-'+side+'-before-sync.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000)}
 async function apply(l,r){if(!adapter.safe())throw Error('編集中のため取り込みを中止しました');const v=valid(r.value),assets=v.assets.map(x=>({...x,blob:adapter.decode(x.blob)}));await saveSafety(l,r);if(!adapter.safe())throw Error('編集中のため取り込みを中止しました');
 await new Promise((resolve,reject)=>{const tx=adapter.db.transaction(stores,'readwrite'),settings=tx.objectStore('settings'),q=settings.get('_cloudRevision');let stale=false;q.onsuccess=()=>{if((q.result?.token||null)!==l.token){stale=true;tx.abort();return}for(const k of stores.slice(0,4)){const st=tx.objectStore(k);st.clear();for(const x of k==='assets'?assets:v[k])st.put(x)}settings.put(v.settings);settings.put({id:'_cloudRevision',token:crypto.randomUUID()})};tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(stale?Error('端末データが変更されたため再同期してください'):tx.error||Error('取り込み失敗'))});
 await adapter.refresh()}
 async function readRemote(tx,meta,part){const snap=await tx.get(meta);if(!snap.exists())return null;const h=snap.data();if(h.schema!==1||typeof h.revision!=='string'||!Number.isInteger(h.parts)||h.parts<1||h.parts>40||!Number.isInteger(h.bytes)||h.bytes<0||h.bytes>LIMIT)throw Error('クラウド形式が不正です');const docs=await Promise.all(Array.from({length:h.parts},(_,i)=>tx.get(part(i))));const pieces=docs.map(x=>{if(!x.exists()||typeof x.data().text!=='string')throw Error('クラウドデータが欠損しています');return x.data().text});const text=pieces.join('');if(bytes(text)!==h.bytes)throw Error('容量情報が一致しません');const value=valid(JSON.parse(text));return {revision:h.revision,hash:await hash(value),value,pieces}}
 async function remote(){const {meta,part}=refs();return sdk.runTransaction(db,tx=>readRemote(tx,meta,part))}
 async function pushLocal(l,r){const currentLocal=await local();if(currentLocal.hash!==l.hash||currentLocal.token!==l.token)throw Error('端末データが変更されました。再確認してください');const {meta,part}=refs();return sdk.runTransaction(db,async tx=>{const current=await readRemote(tx,meta,part);if((current?.revision??null)!==(r?.revision??null))throw Error('クラウドが変更されました。再確認してください');const chunks=split(l.text);if(chunks.length>40)throw Error('分割上限超過');chunks.forEach((x,i)=>{if(x!==current?.pieces[i])tx.set(part(i),{text:x})});for(let i=chunks.length;i<(current?.pieces.length||0);i++)tx.delete(part(i));const revision=crypto.randomUUID();tx.set(meta,{schema:1,revision,parts:chunks.length,bytes:bytes(l.text),updatedAt:sdk.serverTimestamp()});return {revision,hash:l.hash}})}
 function finish(b){savePref({...pref,base:{revision:b.revision,hash:b.hash}});observed=b.revision;pending=null;message('同期済み '+new Date().toLocaleString('ja-JP')+(pref.enabled?'':'（自動同期停止中）'))}
 async function sync(manual){if(busy||!user||!navigator.onLine||(!manual&&(!pref.enabled||pending||Date.now()<retryAfter))||!adapter.safe())return;busy=true;message('同期中…');try{const l=await local(),r=await remote(),kind=decision(l.hash,r,pref.base);
 if(kind==='same'){finish(r);return}
 if(kind==='missing')throw Error('以前のクラウド記録が見つかりません。上書きを停止しました');
 if(kind==='first'){if(!manual||!confirm('この端末のデータを初回クラウド登録しますか？'))return message('初回同期は未実施です');await saveSafety(l,null);finish(await pushLocal(l,null));return}
 if(kind==='push'){finish(await pushLocal(l,r));return}
 if(kind==='pull'&&pref.enabled&&!manual){const current=await remote();if(current?.revision!==r.revision)throw Error('クラウドが更新されました');await apply(l,r);finish(r);return}
 pending={kind,l,r};root.open=true;message(kind==='conflict'?'両端末に変更があります。採用するデータを選んでください。両方の控えを保存します。':'クラウドに更新があります。内容を確認して取り込んでください。');
 }finally{busy=false;draw()}}
 async function resolve(mode){if(busy||!pending||!user||!adapter.safe())return;const p=pending;busy=true;draw();try{const l=await local(),r=await remote();if(l.hash!==p.l.hash||r?.revision!==p.r.revision){pending=null;throw Error('データが変更されました。再度確認してください')}if(!confirm((mode==='pull'?'クラウド側':'端末側')+'を採用しますか？両方の控えを保存します。'))return;if(mode==='pull'){await apply(l,r);finish(r)}else{await saveSafety(l,r);finish(await pushLocal(l,r))}}finally{busy=false;draw()}}
 let lastRun=0;function tick(){if(document.visibilityState==='visible'&&pref.enabled&&user&&!busy&&!pending&&adapter.safe()&&Date.now()>=retryAfter&&(Date.now()-lastRun>=60000||observed&&observed!==pref.base?.revision)){lastRun=Date.now();sync(false).catch(fail)}}
 window.addEventListener('online',tick);window.addEventListener('focus',tick);document.addEventListener('visibilitychange',tick);setInterval(tick,60000);
 draw();if(navigator.onLine)init().then(()=>{if(auth.currentUser?.uid===OWNER){user=auth.currentUser;watch();message('接続済み');tick()}}).catch(fail);
}
