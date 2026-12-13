const $=id=>document.getElementById(id)
const token=location.hash.slice(1)||sessionStorage.getItem('oms')
if(token)sessionStorage.setItem('oms',token)
history.replaceState(null,'','/')
const names=['Front','Front right','Right','Back right','Back','Back left','Left','Front left']
const codes=['S','SE','E','NE','N','NW','W','SW']
let concept,draft,master,atlas,bitmap,index=0,timer,busy=false,paid=false
const say=(text,error=false)=>{$('status').textContent=text;$('status').className=error?'error':''}
async function api(path,body,cloud=false){
  const headers={Authorization:'Bearer '+token}
  if(cloud)headers['X-OMS-Paid']='confirmed'
  const r=await fetch('/v1/'+path,{headers,method:body?'POST':'GET',body})
  if(!r.ok){
    const err=await r.json().catch(()=>({}))
    throw Error(r.status===401?'Open the private link from your launcher.':err.detail||'Request failed')
  }
  return r.headers.get('content-type').startsWith('image/')?r.blob():r.json()
}
function stop(){clearInterval(timer);timer=null;$('play').textContent='▶ Play'}
function full(){return $('mode').value==='eight'}
function view(){return !master?'master':atlas&&index?codes[index]:'sheet'}
function controls(){
  const cloud=$('provider').value==='cloud', target=view(), done=master&&!full()
  const label=target==='sheet'?'4 × 2 sheet':target==='master'?'master':names[index]
  $('generate').textContent=cloud?'Generate '+label:'Copy '+label+' prompt'
  $('upload').textContent='Import '+label+' PNG'
  $('help').textContent=done?'Your master is ready. Export a frame or select 360°.':cloud?
    (paid?'Each request sends the reference and notes to OpenAI and incurs a separate API charge.':'Set OPENAI_API_KEY in the launcher environment and restart.'):
    master?'Attach your approved master to the prompt in your image agent. Import its transparent PNG.':'Attach the concept to the copied prompt in your image agent. Import the new transparent drawing.'
  $('generate').hidden=$('upload').hidden=!!done
  $('generate').disabled=busy||!concept||(cloud&&!paid)
  $('upload').disabled=busy||!concept
  $('approve').hidden=!!master
  $('approve').disabled=busy||!draft
  $('reset').hidden=!master
  $('png').disabled=busy||!master
  $('sheet').disabled=busy||!atlas||!full()
  for(const id of ['next','prev','play'])$(id).disabled=busy||!atlas||!full()
  for(const id of ['demo','mode','choose','provider','reset'])$(id).disabled=busy
  $('strip').hidden=!full()
  $('phase').textContent=atlas&&full()?'Turntable':'Master sprite'
}
async function run(fn){
  if(busy)return
  busy=true;stop();controls()
  try{await fn()}catch(e){say(e.message,true)}finally{busy=false;controls()}
}
function put(id,blob){
  URL.revokeObjectURL($(id).src);$(id).removeAttribute('src')
  if(blob)$(id).src=URL.createObjectURL(blob)
}
function reset(){
  master=atlas=draft=null;index=0;bitmap?.close();bitmap=null
  $('strip').replaceChildren();$('frame').hidden=true;$('waiting').hidden=false
  $('angle').textContent='Front';put('draft',null);$('prompt').hidden=true
}
function load(blob,name){
  if(blob.size>20971520||!['image/png','image/jpeg'].includes(blob.type))throw Error('Choose a PNG or JPEG up to 20 MiB.')
  reset();concept=blob;put('concept',blob);$('empty').hidden=true;$('source').textContent=name
  say('Concept ready. Generate a new master or import a redraw.')
}
function draw(canvas,i){
  const ctx=canvas.getContext('2d')
  ctx.clearRect(0,0,64,96);ctx.drawImage(bitmap,i*64,0,64,96,0,0,64,96)
}
function select(i){
  index=(i+8)%8;draw($('frame'),index);$('angle').textContent=names[index]
  for(const [j,b] of [...$('strip').children].entries())b.classList.toggle('active',j===index)
  controls()
}
async function display(record,isSheet){
  const next=await createImageBitmap(await api('images/'+record.id))
  bitmap?.close();bitmap=next
  $('waiting').hidden=true;put('draft',null);$('frame').hidden=false
  if(isSheet){
    atlas=record;$('strip').replaceChildren()
    names.forEach((name,i)=>{
      const b=document.createElement('button'),c=document.createElement('canvas')
      c.width=64;c.height=96;draw(c,i);b.append(c,codes[i]);b.title=name
      b.onclick=()=>{if(!busy){stop();select(i)}}
      $('strip').append(b)
    })
  }else master=record
  select(isSheet?index:0)
}
async function receive(blob){
  if(blob.type!=='image/png'||blob.size>20971520)throw Error('Use a transparent PNG under 20 MiB.')
  if(!master){
    draft=blob;put('draft',blob);$('waiting').hidden=true
    say('Review the new drawing. Approve it or import another candidate.')
  }else{
    const data=await api('turn/assemble?'+new URLSearchParams({master:master.id,view:view(),previous:atlas?.id||''}),blob)
    await display(data,true)
    say(data.warnings.join(' · ')||'Eight views ready. Select a non-front view to replace it, or select front to rebuild the set.',!!data.warnings.length)
  }
}
async function approve(){
  const data=await api('turn/approve',draft)
  await display(data,false)
  say(full()?'Master locked. Request a turntable from the approved drawing.':'Master ready for PNG export.')
}
function choose(isConcept){
  const f=$('file');f.value='';f.accept=isConcept?'image/png,image/jpeg':'image/png'
  f.onchange=()=>{const b=f.files[0];if(b)run(()=>isConcept?load(b,b.name):receive(b))}
  f.click()
}
$('choose').onclick=()=>choose(true)
$('upload').onclick=()=>choose(false)
$('approve').onclick=()=>run(approve)
$('reset').onclick=()=>run(()=>{reset();say('Choose a new master.')})
$('provider').onchange=controls
$('mode').onchange=()=>{stop();if(master)select(0);controls()}
$('generate').onclick=()=>run(async()=>{
  const q=new URLSearchParams({view:view(),notes:$('notes').value,master:master?.id||''})
  if($('provider').value==='agent'){
    const {prompt}=await api('turn/prompt?'+q)
    $('prompt').value=prompt;$('prompt').hidden=false
    try{await navigator.clipboard.writeText(prompt);say('Prompt copied. Attach the reference in your image agent.')}
    catch{say('Copy the prompt below and attach the reference in your image agent.')}
  }else if(confirm('Send '+(master?'the approved master':'the concept')+' and design notes to OpenAI for one paid image request?')){
    say('Generating artwork… Keep this tab open.')
    await receive(await api('turn/generate?'+q,master?new Blob([]):concept,true))
  }
})
$('demo').onclick=()=>run(async()=>{
  const [ref,front,sheet]=await Promise.all(['concept','master','sheet'].map(n=>api('turn/demo/'+n)))
  $('mode').value='eight';load(ref,'Local example · original concept')
  await receive(front);await approve();await receive(sheet)
  say('Pre-generated example · 8 views. Play the rotation or export the sheet.')
})
$('next').onclick=()=>{stop();select(index+1)}
$('prev').onclick=()=>{stop();select(index-1)}
$('play').onclick=()=>{if(timer)return stop();$('play').textContent='Pause';timer=setInterval(()=>select(index+1),430)}
function download(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
$('png').onclick=()=>{stop();$('frame').toBlob(blob=>download(blob,'sprite-'+codes[index]+'.png'))}
$('sheet').onclick=()=>run(async()=>download(await api('images/'+atlas.id),'turntable-64x96.png'))
run(async()=>{const opt=await api('turn/options');paid=opt.provider;$('demo').hidden=!opt.demo})
