const $ = id => document.getElementById(id)
const token = location.hash.slice(1) || sessionStorage.getItem('oms')
if (token) sessionStorage.setItem('oms',token)
history.replaceState(null,'','/convert')
let file, asset, current, pinned, sourceBlob, sourceName, busy=false
const settings=$('settings')
function message(text,error=false){
  $('status').textContent=text
  $('status').dataset.error=error
}
async function api(path,options={}){
  const r=await fetch('/v1/'+path,{...options,headers:{Authorization:'Bearer '+token}})
  if(r.status===401) throw Error('Reopen the private link from your terminal.')
  if(!r.ok){
    const info=await r.json().catch(()=>({}))
    throw Error(typeof info.detail==='string'?info.detail:'Check your source and settings.')
  }
  return path.startsWith('images/')?r.blob():r.json()
}
function display(id,blob){
  const el=$(id)
  URL.revokeObjectURL(el.src)
  el.src=URL.createObjectURL(blob)
}
function zoom(){
  const img=$('output'), panel=$('preview')
  if(!img.naturalWidth)return
  const fit=Math.min((panel.clientWidth-24)/img.naturalWidth,(panel.clientHeight-24)/img.naturalHeight)
  const ratio=Number($('zoom').value)||(fit>=1?Math.floor(fit):fit)
  img.style.width=img.naturalWidth*ratio+'px'
}
$('output').onload=zoom
$('zoom').onchange=zoom
window.onresize=zoom
$('bg').onchange=()=>{$('preview').className='stage '+$('bg').value}
$('source').onload=()=>{$('dims').textContent=$('source').naturalWidth+' × '+$('source').naturalHeight}
function input(blob){
  if(busy||!blob)return
  if(blob.size>20971520||!['image/jpeg','image/png'].includes(blob.type))return message('Choose a PNG or JPEG up to 20 MiB.',true)
  file=blob; asset=current=null
  setSource(file,file.name)
  $('hint').hidden=true

  URL.revokeObjectURL($('output').src)
  $('output').removeAttribute('src')
  $('stats').textContent='Ready to convert'
  settings.elements.crop.value=''
  $('convert').disabled=false
  $('save').disabled=true
  message('Adjust settings, then convert to save a version.')
}
$('choose').onclick=()=>$('file').click()
$('file').onchange=e=>{input(e.target.files[0]); e.target.value=''}
window.ondragover=e=>{e.preventDefault();$('drop').classList.add('drop')}
window.ondragleave=()=>$('drop').classList.remove('drop')
window.ondrop=e=>{e.preventDefault();window.ondragleave();input(e.dataTransfer.files[0])}
async function run(action){
  if(busy)return
  busy=true
  $('convert').disabled=$('save').disabled=true
  try{await action()}catch(e){message(e.message,true)}
  finally{busy=false;$('convert').disabled=!(file||asset);$('save').disabled=!current}
}
async function show(v){
  const [source,result]=await Promise.all([api('images/'+v.asset_id+'?original=true'),api('images/'+v.id)])
  file=null;asset=v.asset_id;current=v
  $('hint').hidden=true
  setSource(source,v.name);display('output',result)

  $('stats').textContent=v.width+' × '+v.height+' px · '+v.visible_colors+' colors · PNG'
  for(const field of settings.elements)if(field.name)field.value=v[field.name]??''
  message(v.opaque_source?'Saved locally. The opaque background was retained.':'Saved locally. Export or adjust settings for another version.')
  for(const b of $('history').children)b.setAttribute('aria-current',b.dataset.id===v.id)
}
async function refresh(){
  const versions=await api('versions')
  for(const img of $('history').querySelectorAll('img'))URL.revokeObjectURL(img.src)
  $('history').replaceChildren()
  for(const v of versions){
    const b=document.createElement('button'), img=new Image(), label=document.createElement('span')
    b.dataset.id=v.id;b.setAttribute('aria-current',current?.id===v.id)
    label.textContent=v.name
    const meta=document.createElement('small')
    meta.textContent=v.width+'×'+v.height+' · '+v.visible_colors+' colors'
    label.append(document.createElement('br'),meta)
    b.append(img,label);b.onclick=()=>run(()=>show(v))
    $('history').append(b)
    api('images/'+v.id).then(blob=>{if(b.isConnected)img.src=URL.createObjectURL(blob)}).catch(()=>img.alt='Unavailable')
  }
  if(!versions.length)$('history').textContent='Your saved sprites will appear here.'
}
$('refresh').onclick=()=>run(refresh)
settings.onsubmit=e=>{
  e.preventDefault()
  run(async()=>{
    message('Converting…')
    const query=new URLSearchParams(new FormData(settings))
    if(file)query.set('name',file.name)
    else query.set('asset_id',asset)
    const v=await api('render?'+query,{method:'POST',body:file})
    await show(v);await refresh()
  })
}
$('save').onclick=()=>{
  const a=document.createElement('a')
  a.href=$('output').src;a.download='sprite-'+current.id.slice(0,8)+'.png';a.click()
}
$('sample').onclick=()=>{
  const rows=['     dd     ','    dggd    ','  ddgwwgdd  ',' dggggggggd ','dggggggggggd','dgbbbbbbbbgd','dbbwwbbwwbbd','dbbwwbbwwbbd',' dbbbbbbbbd ','  dggggggd  ',' ddgoooogdd ','dggdoooogggd',' ddggggggdd ','  dbbddbbd  ',' dggd  dggd ',' dddd  dddd ']
  const palette={d:'#201f39',g:'#69dfbb',w:'#fff6d2',b:'#393954',o:'#ff9455'}
  const c=document.createElement('canvas');c.width=192;c.height=256
  const ctx=c.getContext('2d')
  rows.forEach((row,y)=>[...row].forEach((p,x)=>{
    if(palette[p]){ctx.fillStyle=palette[p];ctx.fillRect(x*16,y*16,16,16)}
  }))
  c.toBlob(blob=>input(new File([blob],'Mint bot.png',{type:'image/png'})))
}
run(refresh)
function setSource(blob,name){
  sourceBlob=blob
  sourceName=name
  $('pin').disabled=false
  display('source',pinned?.blob||blob)
  $('name').textContent=pinned?pinned.name+' | Converting: '+name:name
}
$('pin').onclick=()=>{
  pinned=pinned?null:{blob:sourceBlob,name:sourceName}
  $('pin').textContent=pinned?'Unpin concept':'Pin concept'
  $('sourceLabel').textContent=pinned?'Concept':'Source'
  setSource(sourceBlob,sourceName)
}
$('prompt').onclick=async()=>{
  const {width,height,colors}=Object.fromEntries(new FormData(settings))
  const prompt='Redraw the attached character as a single game-ready pixel art sprite for a '+width+' x '+height+' pixel canvas with up to '+colors+' visible colors. Keep the signature silhouette, pose, costume, accessories and colors recognizable. Simplify details into crisp pixel clusters with readable outlines. Fit the entire figure inside the frame, centered, with transparent background. No text, grid, shadow or scenery. Return a transparent PNG.'
  try{
    await navigator.clipboard.writeText(prompt)
    $('agentNote').textContent='Prompt copied. Attach the concept in your image agent.'
  }catch{
    $('agentNote').textContent=prompt
  }
}
