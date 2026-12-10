import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {Clapperboard,Ticket as TicketIcon, LibraryBig, Settings2, Plus, Search, LayoutGrid, List, ArrowUpRight, CalendarDays, MapPin, Moon, Sun, ArrowLeft, Undo2, Redo2, Save, Download, RotateCcw, Maximize, Layers, Image as ImageIcon, Type, Shapes, Lock, Unlock, Eye, EyeOff, Copy, Trash2, GripVertical, Keyboard, FolderOpen, Check, Film, SlidersHorizontal} from 'lucide-react'
import {Design,Layer,Screening,Ticket,layer,makeBack,makeDesign,quickStartDesign,templates,uid} from './ticket'
import {api,get,put,Dialog,Gallery,Color,CropEditor,Asset,imageUrl,upload,saveFile,jsonFile,ticketSVG,raster,extractPalette} from './tools'
import {PrintQueue,fitsSheet} from './print'
import {CompanionDialog,companionDesign} from './companions'
import './style.css'

const statuses=['Watched','Upcoming','Details incomplete']
const fields=[['title','Movie title'],['year','Release year'],['tmdb','TMDB ID'],['date','Screening date'],['time','Screening time'],['theatre','Theatre'],['city','City'],['screen','Auditorium'],['format','Screening format'],['language','Language'],['seats','Seat numbers'],['count','Number of tickets'],['notes','Notes']]
const valid=(value:any,min:number,max:number,fallback:number)=>Number.isFinite(+value)&&+value>=min&&+value<=max?+value:fallback
const when=(s:Screening)=>Date.parse((s.date||'')+' '+(s.time||''))||Date.parse(s.date)||0
function downloadCSV(rows:Screening[]){
  const keys=Array.from(new Set(rows.flatMap(Object.keys)))
  const quote=(v:any)=>'"'+String(v??'').replaceAll('"','""')+'"'
  saveFile(new Blob([keys.join(',')+'\r\n'+rows.map(r=>keys.map(k=>quote(r[k])).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'screenings.csv')
}
function parseCSV(source:string) {
  const all:string[][]=[];let row:string[]=[],cell='',quoted=false
  for(let i=0;i<source.length;i++){
    const c=source[i]
    if(c==='"'){if(quoted&&source[i+1]==='"'){cell+='"';i++}else quoted=!quoted}
    else if(!quoted&&c===','){row.push(cell);cell=''}
    else if(!quoted&&(c==='\n'||c==='\r')){if(c==='\r'&&source[i+1]==='\n')i++;all.push([...row,cell]);row=[];cell=''}
    else cell+=c
  }
  if(quoted)throw new Error('A CSV field has an unclosed quote.')
  if(row.length||cell)all.push([...row,cell])
  const headers=all.shift()||[]
  return all.filter(r=>r.some(Boolean)).map(r=>Object.fromEntries(headers.map((k,i)=>[k.trim(),r[i]||''])))
}
function App(){
  const [page,setPage]=useState('library'),[screenings,setScreenings]=useState<Screening[]>([]),[designs,setDesigns]=useState<Design[]>([]),[uploads,setUploads]=useState<Asset[]>([]),[prefs,setPrefs]=useState<any>({}),[connected,setConnected]=useState(false),[ready,setReady]=useState(false)
  const [query,setQuery]=useState(''),[status,setStatus]=useState('All screenings'),[sort,setSort]=useState('oldest'),[view,setView]=useState('grid'),[checked,setChecked]=useState<string[]>([]),[screeningId,setScreeningId]=useState('')
  const [modal,setModal]=useState(''),[editing,setEditing]=useState<Screening|null>(null),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const [design,setDesign]=useState<Design|null>(null),[selection,setSelection]=useState(''),[left,setLeft]=useState('Artwork'),[zoom,setZoom]=useState(100),[pan,setPan]=useState({x:0,y:0}),[guides,setGuides]=useState<{x?:number;y?:number}>({}),[snapping,setSnapping]=useState(true)
  const [movie,setMovie]=useState<any>(null),[movieBusy,setMovieBusy]=useState(false),[movieQuery,setMovieQuery]=useState(''),[movieYear,setMovieYear]=useState(''),[tmdbId,setTmdbId]=useState(''),[results,setResults]=useState<any[]>([]),[candidate,setCandidate]=useState<any>(null),[searched,setSearched]=useState(false)
  const [artworkError,setArtworkError]=useState(''),[artworkAttempt,setArtworkAttempt]=useState(0)
  const [credential,setCredential]=useState(''),[suggested,setSuggested]=useState<string[]>([]),[exportFormat,setExportFormat]=useState('png'),[dpi,setDpi]=useState(300),[sheet,setSheet]=useState('Single ticket'),[margin,setMargin]=useState(.25),[bleed,setBleed]=useState(0),[cut,setCut]=useState(false),[printUrl,setPrintUrl]=useState(''),[queue,setQueue]=useState<Design[]>([])
  const [uploadFile,setUploadFile]=useState<File|null>(null),[uploadName,setUploadName]=useState(''),[destination,setDestination]=useState(''),[paletteName,setPaletteName]=useState('')
  const [copies,setCopies]=useState<Record<string,number>>({})
  const [side,setSide]=useState<'front'|'back'>('front')
  const [printSide,setPrintSide]=useState('front'),[flipEdge,setFlipEdge]=useState('long')
  const [queueStarted,setQueueStarted]=useState(false)
  const scene=useRef<HTMLDivElement>(null),undo=useRef<Design[]>([]),redo=useRef<Design[]>([]),current=useRef<Design|null>(null),timers=useRef(new Map<string,number>()),pending=useRef(new Map<string,Design>()),writes=useRef(new Map<string,Promise<any>>()),prefRef=useRef<any>({}),drag=useRef<any>(null),space=useRef(false)
  const layersOn=(d:Design)=>side==='back'?d.backLayers||[]:d.layers
  const withLayers=(d:Design,layers:Layer[]):Design=>side==='back'?{...d,backLayers:layers}:{...d,layers}
  const show=screenings.find(s=>s.id===screeningId), faceDesign=design?{...design,layers:layersOn(design)}:null
  const active=faceDesign?.layers.find(l=>l.id===selection)
  const fonts=uploads.filter(a=>a.font)
  const notify=(text:string)=>{setMessage(text);setError('')}
  const fail=(e:any)=>setError(e instanceof Error?e.message:String(e))
  const close=()=>{setModal('');setError('')}
  const open=(name:string)=>{setModal(name);setError('')}
  function templateDesign(screening:Screening,index:number,source:Design){
    const next=makeDesign(screening,index,source.width,source.height)
    const artwork=source.layers.find(l=>l.name==='Main artwork'&&!l.hidden)?.src
    if(artwork)next.layers=next.layers.map(l=>l.name==='Main artwork'?{...l,src:artwork}:l)
    return next
  }
  async function refresh(){
    try{const data=await get('state');setScreenings(data.screenings);setDesigns(data.designs);setUploads(data.uploads);setPrefs(data.settings);prefRef.current=data.settings;setConnected(data.connected);setReady(true)}
    catch(e){fail(e)}
  }
  useEffect(()=>{refresh()},[])
  useEffect(()=>{document.documentElement.dataset.theme=prefs.theme||'light'},[prefs.theme])
  useEffect(()=>{if(!message)return;const t=setTimeout(()=>setMessage(''),3200);return()=>clearTimeout(t)},[message])
  useEffect(()=>{const f=(e:BeforeUnloadEvent)=>{if(pending.current.size)e.preventDefault()};window.addEventListener('beforeunload',f);return()=>window.removeEventListener('beforeunload',f)},[])
  useEffect(()=>{
    let stale=false
    setMovie(null)
    setArtworkError('')
    if(page==='designer'&&show?.tmdb){setMovieBusy(true);get('tmdb/movie/'+show.tmdb).then(m=>{if(!stale)setMovie(m)}).catch(e=>{if(!stale)setArtworkError(e.message)}).finally(()=>{if(!stale)setMovieBusy(false)})}
    else setMovieBusy(false)
    return()=>{stale=true}
  },[page,show?.id,show?.tmdb,artworkAttempt])
  useEffect(()=>{
    fonts.forEach(f=>{
      if(Array.from(document.fonts).some(x=>x.family==='Uploaded '+f.id))return
      const font=new FontFace('Uploaded '+f.id,'url('+f.url+')')
      font.load().then(loaded=>{document.fonts.add(loaded);setUploads(list=>[...list])}).catch(()=>{})
    })
  },[fonts.map(f=>f.id).join(',')])
  function write(key:string,value:any){
    const next=(writes.current.get(key)||Promise.resolve()).catch(()=>{}).then(()=>put(key,value))
    writes.current.set(key,next)
    const clear=()=>{if(writes.current.get(key)===next)writes.current.delete(key)}
    next.then(clear,clear)
    return next
  }
  const changePrefs=(patch:any)=>{
    const next={...prefRef.current,...patch};prefRef.current=next;setPrefs(next)
    write('preferences',next).catch(fail)
  }
  async function persistShow(value:Screening){
    await write('screenings/'+encodeURIComponent(value.id),value)
    setScreenings(old=>old.some(s=>s.id===value.id)?old.map(s=>s.id===value.id?value:s):[...old,value])
  }
  async function persistDesign(value:Design,announce=false) {
    window.clearTimeout(timers.current.get(value.id));timers.current.delete(value.id)
    try{
      await write('designs/'+value.id,value)
      if(pending.current.get(value.id)===value)pending.current.delete(value.id)
      setDesigns(old=>old.some(d=>d.id===value.id)?old.map(d=>d.id===value.id?value:d):[...old,value])
      if(announce)notify('Design saved.')
    }catch(e){fail(e)}
  }
  function schedule(value:Design){
    pending.current.set(value.id,value)
    window.clearTimeout(timers.current.get(value.id))
    timers.current.set(value.id,window.setTimeout(()=>persistDesign(value),400))
  }
  function update(next:Design,record=true,save=true){
    if(record&&current.current){undo.current=[...undo.current.slice(-79),current.current];redo.current=[]}
    current.current=next;setDesign(next)
    if(save)schedule(next)
  }
  function history(direction:'undo'|'redo'){
    const [from,to]=direction==='undo'?[undo,redo]:[redo,undo]
    const value=from.current.pop()
    if(value&&current.current){to.current.push(current.current);if(side==='back'&&!value.backLayers)setSide('front');update(value,false)}
  }
  function openDesign(s:Screening, chosen?:Design){
    const previous=current.current
    if(previous&&pending.current.has(previous.id))void persistDesign(previous)
    const existing=chosen||[...pending.current.values(),...designs].find(d=>d.screening===s.id)
    const next=existing||makeDesign(s,0,prefs.width||6,prefs.height||2)
    setScreeningId(s.id);setPage('designer');setSelection('');setZoom(100);setPan({x:0,y:0});setSuggested([]);undo.current=[];redo.current=[]
    setSide('front')
    if(!existing&&s.tmdb)open('quickstart')
    update(next,false,false)
  }
  function showSide(next:'front'|'back'){
    if(next==='back'&&current.current&&show&&!current.current.backLayers){
      const created={...current.current,backLayers:makeBack(show)}
      update(created)
      setSelection(created.backLayers[3].id);setLeft('Layers')
    }else setSelection('')
    setSide(next);setPan({x:0,y:0})
  }
  const switchPage=(next:string)=>{if(current.current&&pending.current.has(current.current.id))void persistDesign(current.current);setPage(next);setError('')}
  function patchLayer(id:string,patch:any){
    const live=current.current
    if(live)update(withLayers(live,layersOn(live).map(l=>l.id===id?{...l,...patch}:l)))
  }
  function addLayer(value:Layer){
    const live=current.current
    if(live){update(withLayers(live,[...layersOn(live),value]));setSelection(value.id)}
  }
  function removeLayer(id:string){
    const live=current.current
    if(live&&layersOn(live).find(l=>l.id===id)?.kind!=='background'){update(withLayers(live,layersOn(live).filter(l=>l.id!==id)));setSelection('')}
  }
  function duplicateLayer(id:string){
    const source=current.current&&layersOn(current.current).find(l=>l.id===id)
    if(source&&source.kind!=='background')addLayer({...source,id:uid(),name:source.name+' copy',x:source.x+18,y:source.y+18,locked:false})
  }
  function applyAsset(asset:Asset) {
    const live=current.current
    if(!live)return
    const logo=asset.group==='logos',selected=layersOn(live).find(l=>l.id===selection&&l.kind==='image'&&!l.locked&&(!logo||l.name==='Movie title logo'))
    const target=selected||layersOn(live).find(l=>l.name===(logo?'Movie title logo':'Main artwork')&&!l.locked)
    const title=layersOn(live).find(l=>l.name==='Movie title')
    const created=target||layer('image',logo?'Movie title logo':'Secondary artwork',logo?(title?.x??380):210,logo?(title?.y??100):75,logo?(title?.w??500):480,logo?(title?.h??130):250,'#ffffff',{fit:logo?'fit':'fill'})
    const next={...created,...(created.src===asset.url?{}:{photoRatio:undefined,cropX:0,cropY:0,imageZoom:1,offsetX:0,offsetY:0}),src:asset.url,hidden:false}
    const layers=layersOn(live).map(l=>l.id===target?.id?next:logo&&l.id===title?.id?{...l,hidden:true}:l)
    if(!target)layers.push(next)
    update(withLayers(live,layers));setSelection(next.id)
    changePrefs({recentArt:[asset,...(prefRef.current.recentArt||[]).filter((a:Asset)=>a.id!==asset.id)].slice(0,24)})
    extractPalette(asset.thumb||asset.url).then(setSuggested).catch(()=>{})
    notify('Artwork applied.')
  }
  function beginDrag(e:React.PointerEvent,id:string,resize=false){
    if(space.current||e.button!==0)return
    e.stopPropagation()
    const base=current.current,l=base&&layersOn(base).find(x=>x.id===id),svg=scene.current?.querySelector('svg')
    setSelection(id)
    if(!base||!l||l.locked||!svg)return
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    drag.current={base,layers:layersOn(base),l,resize,rect:svg.getBoundingClientRect(),x:e.clientX,y:e.clientY}
  }
  function move(e:React.PointerEvent){
    const d=drag.current
    if(!d)return
    if(d.pan){setPan({x:d.pan.x+e.clientX-d.x,y:d.pan.y+e.clientY-d.y});return}
    const dx=(e.clientX-d.x)*1200/d.rect.width,dy=(e.clientY-d.y)*400/d.rect.height
    const next={...d.l}
    if(d.resize){
      const angle=(d.l.rotation||0)*Math.PI/180
      next.w=Math.max(8,d.l.w+dx*Math.cos(angle)+dy*Math.sin(angle));next.h=Math.max(8,d.l.h-dx*Math.sin(angle)+dy*Math.cos(angle))
      if(next.kind==='image'&&!e.shiftKey)next.h=next.w*d.l.h/d.l.w
    }else{
      next.x=d.l.x+dx;next.y=d.l.y+dy
      if(snapping&&!e.altKey){
        const axes={x:[0,600,1200],y:[0,200,400]}
        d.layers.filter((l:Layer)=>l.id!==d.l.id&&!l.hidden&&l.kind!=='background').forEach((l:Layer)=>{axes.x.push(l.x,l.x+l.w/2,l.x+l.w);axes.y.push(l.y,l.y+l.h/2,l.y+l.h)})
        const matches:{x?:number;y?:number}={}
        for(const axis of ['x','y'] as const){
          const size=axis==='x'?next.w:next.h
          for(const offset of [0,size/2,size]){
            const match=axes[axis].find(v=>Math.abs(v-next[axis]-offset)<8)
            if(match!==undefined){next[axis]=match-offset;matches[axis]=match;break}
          }
        }
        setGuides(matches)
      }
    }
    d.moved=true;update(withLayers(d.base,d.layers.map((l:Layer)=>l.id===next.id?next:l)),false,false)
  }
  function endDrag(){
    const d=drag.current;drag.current=null;setGuides({})
    if(d?.moved&&current.current){undo.current=[...undo.current.slice(-79),d.base];redo.current=[];schedule(current.current);setDesign({...current.current})}
  }
  useEffect(()=>{
    const down=(e:KeyboardEvent)=>{
      if(modal||page!=='designer'||!current.current||e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement||e.target instanceof HTMLSelectElement)return
      if(e.code==='Space'&&!(e.target instanceof HTMLButtonElement)){space.current=true;e.preventDefault()}
      const modifier=e.ctrlKey||e.metaKey,l=layersOn(current.current).find(x=>x.id===selection)
      if(modifier&&['s','z','y','d'].includes(e.key.toLowerCase())){
        e.preventDefault()
        switch(e.key.toLowerCase()){
          case 's':void persistDesign(current.current,true);break
          case 'z':history(e.shiftKey?'redo':'undo');break
          case 'y':history('redo');break
          case 'd':if(l)duplicateLayer(l.id);break
        }
      }else if(l&&!l.locked&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Delete'].includes(e.key)){
        e.preventDefault()
        if(e.key==='Delete'){removeLayer(l.id);return}
        const n=e.shiftKey?10:1
        patchLayer(l.id,{x:l.x+(e.key==='ArrowRight'?n:e.key==='ArrowLeft'?-n:0),y:l.y+(e.key==='ArrowDown'?n:e.key==='ArrowUp'?-n:0)})
      }
    }
    const up=(e:KeyboardEvent)=>{if(e.code==='Space')space.current=false}
    const blur=()=>{space.current=false}
    window.addEventListener('keydown',down);window.addEventListener('keyup',up);window.addEventListener('blur',blur)
    return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur)}
  },[page,modal,selection,side])

  function openMovie(s=show){
    if(!s)return
    setScreeningId(s.id);setMovieQuery(s.title);setMovieYear(String(s.year||''));setTmdbId(String(s.tmdb||''));setCandidate(null);setResults([]);setSearched(false);open('movie')
  }
  async function findMovie(id?:string){
    setBusy(true);setError('');setSearched(false);setCandidate(null)
    try{
      if(id){if(!/^\d+$/.test(id))throw new Error('TMDB ID must be numeric.');setCandidate(await get('tmdb/movie/'+id+'?details=1'))}
      else {const data=await get('tmdb/search?'+new URLSearchParams({query:movieQuery,year:movieYear}));setResults(data.results||[]);setSearched(true)}
    }catch(e){fail(e)}finally{setBusy(false)}
  }
  function beginExport(batch?:Design[]){
    setQueue(batch||(design?[design]:[]));setCopies({});setQueueStarted(true);setDpi(prefs.dpi||300);setSheet(prefs.sheet||'Single ticket');setMargin(prefs.margin??.25);setBleed(0);setCut(Boolean(prefs.cut));setPrintSide(batch?'front':side);setExportFormat(batch?.length?'zip':'png');open('export')
  }
  function openPrintQueue(){
    if(!queueStarted){
      beginExport(page==='designer'&&design?[design]:[])
      setSheet('A4');setCut(true)
      if(prefs.a4Preset)loadA4Preset()
    }
    setExportFormat('pdf');open('export')
  }
  function loadA4Preset(){
    const preset=prefs.a4Preset
    setSheet('A4');setDpi(preset.dpi);setMargin(preset.margin);setBleed(preset.bleed);setCut(preset.cut)
  }
  const findPrintSource=(id:string)=>design?.id===id?design:pending.current.get(id)||designs.find(saved=>saved.id===id)
  const printItems=queue.map(item=>{
    if(!item.companionOf)return findPrintSource(item.id)||item
    const source=findPrintSource(item.companionOf)
    return source?companionDesign(source,item.companionSeat,item.id):item
  })
  const printDesignCount=new Set(printItems.map(item=>item.companionOf||item.id)).size
  function queueCompanions(drafts:Design[]){
    const source=drafts[0].companionOf
    const replace=(item:Design)=>item.id===source||item.companionOf===source
    const first=queue.findIndex(replace)
    const next=queue.filter(item=>!replace(item))
    next.splice(first===-1?next.length:first,0,...drafts)
    if(!queueStarted){
      setSheet('A4');setCut(true);setDpi(prefs.dpi||300);setMargin(prefs.margin??.25);setBleed(0)
      setPrintSide(drafts[0].backLayers?'duplex':'front')
      if(prefs.a4Preset)loadA4Preset()
    }
    setQueue(next);setQueueStarted(true);setExportFormat('pdf');open('export')
  }
  const copyTotal=printItems.reduce((total,item)=>total+(copies[item.id]||1),0)
  const sheetOverflow=printItems.some(item=>!fitsSheet(item,sheet,margin,bleed))
  async function exportTickets(print=false) {
    setBusy(true);setError('')
    const items=printItems
    const name=(items[0]?.name||'cinema-stub').replace(/[^a-z0-9-]/gi,'-').toLowerCase()
    try{
      if(exportFormat==='json'&&!print){const projects=items.map(({companionOf,companionSeat,...project})=>project);jsonFile(projects.length===1?projects[0]:projects,name+'.json');return}
      const face=(d:Design)=>printSide==='back'?{...d,layers:d.backLayers||[]}:d
      if(exportFormat==='svg'&&!print){if(items.length!==1)throw new Error('Choose one design for an SVG export.');saveFile(new Blob([await ticketSVG(face(items[0]),fonts,dpi)],{type:'image/svg+xml'}),name+'.svg');return}
      const transparent=exportFormat==='transparent'&&!print
      const render=async(d:Design)=>raster(await ticketSVG(d,fonts,dpi,transparent),Math.round(d.width*dpi),Math.round(d.height*dpi))
      const tickets=[]
      for(const item of items){
        const back=printSide==='duplex'&&item.backLayers?await render({...item,layers:item.backLayers}):undefined
        tickets.push({width:item.width,height:item.height,copies:copies[item.id]||1,image:await render(face(item)),back})
      }
      const format=print?'pdf':exportFormat==='transparent'?'png':exportFormat
      const res=await api('export','POST',{format,dpi,sheet,margin,bleed,guides:cut,tickets,duplex:printSide==='duplex'?flipEdge:undefined})
      const file=await res.blob()
      if(print){if(printUrl)URL.revokeObjectURL(printUrl);setPrintUrl(URL.createObjectURL(file));open('print')}
      else {const filename=/filename="?([^";]+)/.exec(res.headers.get('Content-Disposition')||'')?.[1];saveFile(file,filename||name+'.'+format);notify('Export ready.')}
    }catch(e){fail(e)}finally{setBusy(false)}
  }
  async function importLibrary(file:File){
    try{
      const source=(await file.text()).replace(/^\uFEFF/,'')
      const records=file.name.toLowerCase().endsWith('.csv')?parseCSV(source):JSON.parse(source)
      if(!Array.isArray(records)||!records.length||records.some(r=>!r||typeof r.title!=='string'||!r.title.trim()))throw new Error('Choose an exported screening list with movie titles.')
      const existing=new Set(screenings.map(s=>String(s.id)))
      let count=0
      for(const r of records){if(r.id&&existing.has(String(r.id)))continue;const id=String(r.id||uid());await persistShow({...r,id,deleted:r.deleted===true||r.deleted==='true'});existing.add(id);count++}
      notify(count+' screenings imported.')
    }catch(e){fail(e)}
  }
  async function importDesign(file:File){
    try{
      const records=JSON.parse(await file.text())
      const values=Array.isArray(records)?records:[records]
      const validLayers=(layers:any)=>Array.isArray(layers)&&layers.length>0&&layers.every(l=>l&&['background','text','image','rect','ellipse','line','barcode','border','texture'].includes(l.kind)&&['x','y','w','h'].every(k=>Number.isFinite(l[k]))&&(!l.src||/^\/api\/(?:assets|image)\//.test(l.src)))
      if(!show||!values.length||values.some(x=>!validLayers(x?.layers)||x.backLayers!=null&&!validLayers(x.backLayers)||typeof x.name!=='string'||!valid(x.width,.5,24,0)||!valid(x.height,.5,24,0)))throw new Error('Choose a valid Studio project JSON.')
      const rekey=(l:Layer)=>({...l,id:uid()})
      for(const value of values){const next={...value,id:uid(),screening:show.id,layers:value.layers.map(rekey),backLayers:value.backLayers?.map(rekey)};update(next,false);await persistDesign(next)}
      setSide('front');setSelection('')
      notify('Design imported.')
    }catch(e){fail(e)}
  }
  const filtered=screenings.filter(s=>(status==='Trash'?Boolean(s.deleted):!s.deleted&&(status==='All screenings'||s.status===status))&&[s.title,s.theatre,s.city,s.date,s.seats].some(v=>String(v||'').toLowerCase().includes(query.toLowerCase())))
    .sort((a,b)=>sort==='title'?a.title.localeCompare(b.title):(!when(a)?1:0)-(!when(b)?1:0)||(sort==='newest'?-1:1)*(when(a)-when(b)))
  const available=screenings.filter(s=>!s.deleted)
  const dialogError=error&&<p className="error" role="alert">{error}</p>
  const setDesignField=(patch:any)=>{if(current.current)update({...current.current,...patch})}
  const remember=(color:string)=>changePrefs({recentColors:[color,...(prefRef.current.recentColors||[]).filter((x:string)=>x!==color)].slice(0,12)})
  const patch=(value:any)=>active&&patchLayer(active.id,value)
  const num=(label:string,key:string,min:number,max:number,step=1,fallback=0)=>active&&<label>{label}<input key={active.id+key+String(active[key]??fallback)} type="number" min={min} max={max} step={step} defaultValue={active[key]??fallback} onBlur={e=>{const value=valid(e.target.value,min,max,active[key]??fallback);if(value!==(active[key]??fallback))patch({[key]:value});else e.target.value=String(value)}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>
  return <div className={'app '+(page==='designer'?'editing':'')}>
    <header className="mast"><button className="brand" onClick={()=>switchPage('library')}><span><Clapperboard size={20}/></span><div>Cinema Stub<small>STUDIO</small></div></button>
      <nav aria-label="Main navigation">
        <button className={page==='library'?'current':''} aria-current={page==='library'?'page':undefined} onClick={()=>switchPage('library')}><LibraryBig size={16}/> <span>Library</span></button>
        <button className={page==='designer'?'current':''} aria-current={page==='designer'?'page':undefined} onClick={()=>{if(design&&show)switchPage('designer');else if(available[0])openDesign(available[0]);else notify('Add a screening to start designing.')}}><TicketIcon size={17}/> <span>Designer</span></button>
        <button className={page==='settings'?'current':''} aria-current={page==='settings'?'page':undefined} onClick={()=>switchPage('settings')}><Settings2 size={16}/> <span>Settings</span></button>
      </nav>
      <div className="mast-end"><span className="local"><i/> Local workspace</span><button className="icon" title="Toggle colour theme" aria-label="Toggle colour theme" onClick={()=>changePrefs({theme:prefs.theme==='dark'?'light':'dark'})}>{prefs.theme==='dark'?<Sun size={18}/>:<Moon size={17}/>}</button></div>
    </header>
    {!modal&&error&&<div className="global-error error" role="alert">{error}<button className="secondary" onClick={()=>setError('')}>Dismiss</button></div>}
    {message&&<div className="toast" role="status"><Check size={17}/>{message}</div>}
    {!ready?<main className="library"><p role="status">Opening your local workspace…</p></main>:page==='library'?<main className="library">
      <div className="intro"><div><div className="eyebrow"><Film size={15}/> YOUR CINEMA ARCHIVE</div><h1>Screening library<span>.</span></h1><p>Keep the films you saw and turn your favourite screenings into souvenir tickets.</p></div>
      <button className="primary" onClick={()=>{setEditing({id:uid(),title:'',status:statuses[2]});open('screening')}}><Plus size={19}/> Add screening</button></div>
      <div className="overview">{[['Screenings',available.length],['Watched',available.filter(s=>s.status==='Watched').length],['Upcoming',available.filter(s=>s.status==='Upcoming').length],['Ticket designs',designs.length]].map(([name,count])=><div key={name}><strong>{count}</strong><span>{name}</span></div>)}</div>
      <div className="library-bar"><label className="search"><Search size={17}/><input aria-label="Search screenings" placeholder="Search films, cinemas, dates…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <label className="filter"><SlidersHorizontal size={16}/><select aria-label="Screening status" value={status} onChange={e=>setStatus(e.target.value)}>{['All screenings',...statuses,'Trash'].map(s=><option key={s}>{s}</option>)}</select></label>
      <select aria-label="Sort screenings" value={sort} onChange={e=>setSort(e.target.value)}><option value="oldest">Oldest first</option><option value="newest">Newest first</option><option value="title">Movie title</option></select>
      <div className="segmented"><button aria-label="Poster grid" aria-pressed={view==='grid'} onClick={()=>setView('grid')}><LayoutGrid size={17}/></button><button aria-label="Screening table" aria-pressed={view==='table'} onClick={()=>setView('table')}><List size={18}/></button></div></div>
      <div className="library-sub"><span>{filtered.length} {filtered.length===1?'screening':'screenings'}</span><div><button className="text-button" onClick={()=>open('libraryFiles')}><FolderOpen size={14}/> Import / export</button><button className="secondary" onClick={openPrintQueue}>Print queue</button>{checked.length>0&&<button className="secondary" onClick={()=>{const batch=designs.filter(d=>checked.includes(d.screening));if(batch.length)beginExport(batch);else notify('Save a design for a selected screening first.')}}><Download size={15}/> Export selected ({checked.length})</button>}</div></div>
      {!filtered.length&&<p className="empty">{status==='Trash'?'Deleted screenings will appear here.':'No screenings match your search.'}</p>}
      <div className={view==='grid'?'screening-grid':'screening-table'}>{filtered.map(s=>{
        const count=designs.filter(d=>d.screening===s.id).length
        return <article className="screening-card" key={s.id}>
          <button className={'poster poster-'+(Number(s.id)||s.title.length)%6} aria-label={(s.deleted?'View deleted screening ':'Design ticket for ')+s.title} onClick={()=>s.deleted?(setEditing(s),open('screening')):openDesign(s)}>
            <TicketIcon size={34} strokeWidth={1.15}/><span>{s.title}</span>{s.poster&&<img loading="lazy" src={imageUrl(s.poster,'w500')} alt={s.title+' poster'} onError={e=>{e.currentTarget.hidden=true}}/>}
          </button>
          <div className="card-body"><div className="card-flags"><span className={'status '+(s.status==='Watched'?'watched':s.status==='Upcoming'?'upcoming':'incomplete')}>{s.status||'Details incomplete'}</span><label className="select-show"><input type="checkbox" checked={checked.includes(s.id)} disabled={s.deleted} aria-label={'Select '+s.title+' '+(s.date||'')} onChange={e=>setChecked(old=>e.target.checked?[...old,s.id]:old.filter(id=>id!==s.id))}/></label></div>
          <h2>{s.title}</h2><div className="card-detail"><span><CalendarDays size={14}/>{s.date||'Date to be confirmed'}</span><span><MapPin size={14}/>{s.theatre||'Cinema to be confirmed'}</span></div>
          <footer><button className="text-button" onClick={()=>{setEditing({...s});open('screening')}}>{s.deleted?'View details':'Edit details'}</button>{s.deleted?<button className="primary" onClick={()=>persistShow({...s,deleted:false}).then(()=>notify('Screening restored.')).catch(fail)}>Restore</button>:<button className="card-action" aria-label={'Open '+s.title+' ticket designer'} onClick={()=>openDesign(s)}>{count?count+' '+(count===1?'design':'designs'):'Design ticket'} <ArrowUpRight size={15}/></button>}</footer></div>
        </article>
      })}</div>
    </main>:page==='settings'?<main className="settings-page"><div className="eyebrow"><Settings2 size={15}/> WORKSPACE</div><h1>Settings<span>.</span></h1>
      <section><h2>TMDB connection</h2><p>Connect The Movie Database to browse posters, backdrops and title logos. {connected?'A credential is configured.':'Add your existing key or read access token.'}</p><form className="inline" onSubmit={async e=>{e.preventDefault();try{await put('credential',{credential});const data=await get('state');setConnected(data.connected);setCredential('');notify('TMDB settings saved.')}catch(e){fail(e)}}}>
        <label>TMDB API key or read token<input type="password" value={credential} autoComplete="off" onChange={e=>setCredential(e.target.value)} placeholder={connected?'Credential configured':'Enter credential'}/></label><button className="primary" disabled={!credential}>Save credential</button>{connected&&<button type="button" className="secondary" onClick={()=>put('credential',{credential:''}).then(()=>get('state')).then(data=>{setConnected(data.connected);notify(data.connected?'Stored credential cleared. An environment credential is still configured.':'Credential cleared.')}).catch(fail)}>Clear stored key</button>}</form>
        </section>
      <section><h2>Design defaults</h2><div className="form-grid">
        <label>Appearance<select value={prefs.theme||'light'} onChange={e=>changePrefs({theme:e.target.value})}><option value="light">Light</option><option value="dark">Dark</option></select></label>
        <label>Width (inches)<input type="number" min=".5" max="24" step=".1" defaultValue={prefs.width||6} onBlur={e=>changePrefs({width:valid(e.target.value,.5,24,6)})}/></label>
        <label>Height (inches)<input type="number" min=".5" max="24" step=".1" defaultValue={prefs.height||2} onBlur={e=>changePrefs({height:valid(e.target.value,.5,24,2)})}/></label>
        <label>Export resolution<select value={prefs.dpi||300} onChange={e=>changePrefs({dpi:+e.target.value})}><option value="300">300 DPI</option><option value="600">600 DPI</option></select></label>
        <label>Print sheet<select value={prefs.sheet||'Single ticket'} onChange={e=>changePrefs({sheet:e.target.value})}><option>Single ticket</option><option>A4</option><option>A3</option></select></label><label>Print margin (inches)<input type="number" min="0" max="1" step=".05" defaultValue={prefs.margin??.25} onBlur={e=>changePrefs({margin:valid(e.target.value,0,1,.25)})}/></label>
        <label className="check"><input type="checkbox" checked={!!prefs.cut} onChange={e=>changePrefs({cut:e.target.checked})}/> Cutting guides</label></div></section>
      <section><h2>Local storage and backups</h2><p>The local SQLite library stores screenings and designs. Backups include uploads, cached artwork, palettes and preferences. Credentials stay on this computer.</p><div className="inline"><a className="primary" href="/api/backup"><Download size={16}/> Download backup</a><label className="file-button secondary">Restore backup<input type="file" accept=".zip" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file){setUploadFile(file);open('restore')}}}/></label></div></section>
      <section><h2>Credits</h2><a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer"><img className="tmdb-credit" src="/tmdb-logo.svg" alt="The Movie Database"/></a><p className="muted">This product uses the TMDB API but is not endorsed or certified by TMDB.</p></section>
    </main>:design&&faceDesign&&show?<main className="designer">

      <div className="designer-bar"><div className="design-identity"><button className="icon" title="Back to library" aria-label="Back to library" onClick={()=>switchPage('library')}><ArrowLeft size={19}/></button><div><h1>{show.title}</h1><span>{show.date||'Undated screening'} {show.screen?'· '+show.screen:''}</span></div></div>
        <div className="toolbar"><button className="icon" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!undo.current.length} onClick={()=>history('undo')}><Undo2 size={18}/></button><button className="icon" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!redo.current.length} onClick={()=>history('redo')}><Redo2 size={18}/></button>
        <select aria-label="Canvas zoom" value={zoom} onChange={e=>{setZoom(+e.target.value);setPan({x:0,y:0})}}>{[25,50,75,100,125,150,200].map(v=><option value={v} key={v}>{v}%</option>)}</select><button className="icon" title="Reset design" aria-label="Reset design" onClick={()=>open('reset')}><RotateCcw size={17}/></button><button className="icon" title="Full-screen preview" aria-label="Full-screen preview" onClick={()=>open('preview')}><Maximize size={17}/></button><button className="icon" title="Keyboard shortcuts" aria-label="Keyboard shortcuts" onClick={()=>open('shortcuts')}><Keyboard size={18}/></button></div>
        <div className="design-actions"><button className="secondary" onClick={()=>open('quickstart')}>Quick start</button><button className="secondary" onClick={()=>{setLeft('Templates');showSide('front')}}>Browse templates</button><button className="secondary" onClick={()=>open('designs')}><Layers size={16}/> Designs</button><button className="secondary" onClick={()=>persistDesign(design,true)}><Save size={16}/> Save</button><button className="primary" onClick={()=>beginExport()}><Download size={16}/> Export</button><button className="secondary" onClick={()=>open('companions')}>Companion stubs</button><button className="secondary" onClick={openPrintQueue}>Print queue</button></div></div>
      <div className="workspace"><aside className="rail" aria-label="Design tools">{[['Artwork',ImageIcon],['Templates',LayoutGrid],['Text',Type],['Elements',Shapes],['Layers',Layers]].map(([name,Icon]:any)=><button key={name} className={left===name?'selected':''} aria-pressed={left===name} onClick={()=>setLeft(name)}><Icon size={21}/><span>{name}</span></button>)}</aside>
      <aside className="left-panel" aria-label={left}>
        {left==='Artwork'?<Gallery movie={movie} busy={movieBusy} error={artworkError} retry={()=>setArtworkAttempt(n=>n+1)} uploads={uploads} favorites={prefs.favorites||[]} recent={prefs.recentArt||[]} selected={active?.src} choose={applyAsset} linked={()=>openMovie()} add={()=>{setUploadFile(null);setUploadName('');open('upload')}} toggle={(a:Asset)=>{const list=prefRef.current.favorites||[];changePrefs({favorites:list.some((v:Asset)=>v.id===a.id)?list.filter((v:Asset)=>v.id!==a.id):[...list,a]})}}/>:
        left==='Templates'?<><div className="panel-heading"><h2>Templates</h2></div><p className="muted">{templates.length} editable layouts. Choose one to preview it.</p><div className="template-list">{[...templates.slice(10),...templates.slice(0,10)].map(t=><div key={t.name} className="template-tile"><button className={t.style===design.template?'chosen':''} aria-label={'Preview '+t.name} onClick={()=>{setDestination(String(t.style));open('template')}}><Ticket design={templateDesign(show,t.style,design)} prefix={'template'+t.style}/><span>{t.name}</span></button><button className="icon star" aria-label={'Favourite '+t.name} aria-pressed={(prefs.favTemplates||[]).includes(t.style)} onClick={()=>{const list=prefs.favTemplates||[];changePrefs({favTemplates:list.includes(t.style)?list.filter((n:number)=>n!==t.style):[...list,t.style]})}}>{(prefs.favTemplates||[]).includes(t.style)?'★':'☆'}</button></div>)}</div></>:
        left==='Text'?<><div className="panel-heading"><h2>Text</h2></div><button className="primary full" onClick={()=>addLayer(layer('text','Custom text',150,150,360,70,'#ffffff',{text:'New text',size:42}))}><Plus size={16}/> Add text</button><button className="secondary full" onClick={()=>{const layers=faceDesign.layers.map(l=>l.name==='Movie title'?{...l,hidden:false}:l.name==='Movie title logo'?{...l,hidden:true}:l);const title=layers.find(l=>l.name==='Movie title');if(title){update(withLayers(design,layers));setSelection(title.id)}else addLayer(layer('text','Movie title',80,100,680,110,'#ffffff',{text:show.title,size:62,field:'title'}))}}>Use editable movie title</button>
        <button className="secondary full" onClick={()=>{setUploadFile(null);setUploadName('');open('upload')}}>Upload a font</button>{fields.filter(([key])=>['date','time','theatre','screen','format','seats','language'].includes(key)).map(([key,label])=><button key={key} className="secondary full" onClick={()=>addLayer(layer('text',label,150,220,420,40,'#ffffff',{text:show[key]||'',field:key,size:26}))}>{label}</button>)}</>:
        left==='Elements'?<><div className="panel-heading"><h2>Elements</h2></div>{[['rect','Rectangle'],['ellipse','Ellipse'],['line','Line'],['line','Perforation'],['border','Border'],['barcode','Decorative barcode'],['rect','Gradient overlay'],['image','Secondary artwork'],['texture','Paper grain']].map(([kind,name])=><button className="secondary full" key={name} onClick={()=>addLayer(layer(kind,name,kind==='texture'?0:185,kind==='texture'?0:115,kind==='texture'?1200:kind==='line'?1:300,kind==='texture'?400:kind==='line'?200:120,'#dc755f',{gradient:name==='Gradient overlay',dash:name==='Perforation',fit:'fill',placeholder:kind==='image',opacity:kind==='texture'?.18:1}))}>{name}</button>)}</>:
        <><div className="panel-heading"><h2>Layers</h2></div><p className="muted">Drag layers to reorder. Keyboard reordering is available in Properties.</p><div className="layer-list">{[...faceDesign.layers].reverse().map(l=><div className={'layer-row '+(l.id===selection?'selected':'')} key={l.id} draggable={l.kind!=='background'} onDragStart={e=>e.dataTransfer.setData('application/x-stub-layer',l.id)} onDragOver={e=>e.preventDefault()} onDrop={e=>{
          e.preventDefault();const id=e.dataTransfer.getData('application/x-stub-layer');const from=faceDesign.layers.findIndex(x=>x.id===id),to=faceDesign.layers.findIndex(x=>x.id===l.id)
          if(from<1||to<1||from===to)return
          const copy=[...faceDesign.layers];copy.splice(to,0,...copy.splice(from,1));update(withLayers(design,copy))
        }}><GripVertical size={14}/><button className="layer-name" onClick={()=>setSelection(l.id)} aria-pressed={l.id===selection}>{l.name}</button><button className="icon" aria-label={(l.hidden?'Show ':'Hide ')+l.name} onClick={()=>patchLayer(l.id,{hidden:!l.hidden})}>{l.hidden?<EyeOff size={15}/>:<Eye size={15}/>}</button><button className="icon" aria-label={(l.locked?'Unlock ':'Lock ')+l.name} onClick={()=>patchLayer(l.id,{locked:!l.locked})}>{l.locked?<Lock size={14}/>:<Unlock size={14}/>}</button></div>)}</div></>}
      </aside>
      <section className="stage" aria-label="Interactive ticket canvas" onPointerMove={move} onPointerUp={endDrag} onPointerCancel={endDrag} onPointerDown={e=>{
        if(e.button===1||space.current){e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId);drag.current={pan,x:e.clientX,y:e.clientY}}else if(e.target===e.currentTarget)setSelection('')
      }} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const raw=e.dataTransfer.getData('application/x-stub-art');if(raw)try{applyAsset(JSON.parse(raw))}catch(e){fail(e)}}}>
        <div className="stage-label"><div className="side-picker" role="group" aria-label="Ticket side"><button className="secondary" aria-pressed={side==='front'} onClick={()=>showSide('front')}>Front</button><button className="secondary" aria-pressed={side==='back'} onClick={()=>showSide('back')}>Back</button></div><span>{design.width} × {design.height} in</span></div>
        <div className="canvas-area"><div ref={scene} className="canvas-ticket checker" style={{transform:'translate('+pan.x+'px,'+pan.y+'px) scale('+zoom/100+')'}}><Ticket design={faceDesign} prefix="canvas" selected={selection} guides={guides} onLayer={beginDrag} onResize={(e,id)=>beginDrag(e,id,true)}/></div></div>
        <div className="stage-foot"><span>{active?.name||'Select a layer to customize it'}</span><label className="check"><input type="checkbox" checked={snapping} onChange={e=>setSnapping(e.target.checked)}/> Snap to guides</label></div>
      </section>
      <aside className="properties" aria-label="Ticket properties"><div className="panel-heading"><h2>Properties</h2><SlidersHorizontal size={16}/></div>
      {!active?<><p className="muted">Select a layer on the ticket or in the Layers panel to change its properties.</p><button className="secondary full" onClick={()=>setSelection(faceDesign.layers[0]?.id)}>Edit ticket background</button><label>Design name<input value={design.name} onChange={e=>setDesignField({name:e.target.value})}/></label><div className="form-grid compact"><label>Width (in)<input key={design.id+'w'} type="number" min=".5" max="24" step=".1" defaultValue={design.width} onBlur={e=>setDesignField({width:valid(e.target.value,.5,24,design.width)})}/></label><label>Height (in)<input key={design.id+'h'} type="number" min=".5" max="24" step=".1" defaultValue={design.height} onBlur={e=>setDesignField({height:valid(e.target.value,.5,24,design.height)})}/></label></div></>:
      <><div className="property-name"><strong>{active.name}</strong><button className="text-button" onClick={()=>setSelection('')}>Done</button></div>
      {active.kind==='background'&&<label>Background mode<select value={active.mode||'solid'} onChange={e=>{
        const mode=e.target.value
        if(mode!=='artwork'){patch({mode});return}
        const main=faceDesign.layers.find(l=>l.name==='Main artwork')
        update(withLayers(design,faceDesign.layers.map(l=>l.id===active.id?{...l,mode}:l.id===main?.id?{...l,x:0,y:0,w:1200,h:400,fit:'fill',hidden:false}:l)))
        setLeft('Artwork');if(main)setSelection(main.id)
      }}><option value="solid">Solid colour</option><option value="transparent">Transparent</option><option value="gradient">Gradient</option><option value="artwork">Full-bleed artwork</option></select></label>}
      <Color label={active.name+' colour'} value={active.color} set={(c:string)=>patch({color:c})} remember={remember} recent={prefs.recentColors} palette={[...suggested,...(prefs.palette||[])]}/>
      {(active.mode==='gradient'||active.gradient)&&<Color label="Gradient end colour" value={active.color2||active.color} set={(c:string)=>patch({color2:c})} remember={remember} recent={prefs.recentColors} palette={[...suggested,...(prefs.palette||[])]}/>}
      {suggested.length>0&&<button className="secondary full" onClick={()=>{changePrefs({palette:suggested});notify('Artwork palette saved.')}}>Save artwork palette</button>}
      <details><summary>Palette and contrast</summary><button className="secondary full" onClick={()=>{changePrefs({palette:Array.from(new Set([...(prefs.palette||[]),active.color])).slice(-16)});notify('Colour added to working palette.')}}>Save this colour</button>
        <form onSubmit={e=>{e.preventDefault();const name=paletteName.trim();if(!name)return;const colors=prefs.palette?.length?prefs.palette:suggested.length?suggested:[active.color];changePrefs({palettes:[...(prefs.palettes||[]).filter((p:any)=>p.name!==name),{name,colors}]});setPaletteName('');notify('Palette saved.')}}>
          <label>New palette name<input value={paletteName} onChange={e=>setPaletteName(e.target.value)} maxLength={60}/></label><button className="secondary full" disabled={!paletteName.trim()}>Save named palette</button></form>
        {!!prefs.palettes?.length&&<label>Saved palettes<select value="" onChange={e=>{const saved=prefs.palettes.find((p:any)=>p.name===e.target.value);if(saved){changePrefs({palette:saved.colors});notify('Palette loaded.')}}}><option value="">Choose palette</option>{prefs.palettes.map((p:any)=><option key={p.name}>{p.name}</option>)}</select></label>}
        {active.kind==='text'&&<button className="secondary full" onClick={()=>{const hex=faceDesign.layers.find(l=>l.kind==='background')?.color||'#ffffff';const values=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);patch({color:.2126*values[0]+.7152*values[1]+.0722*values[2]>.179?'#151515':'#ffffff'})}}>Suggest high-contrast text</button>}</details>
      {active.kind==='text'&&<><label>Text<textarea value={active.text||''} onChange={e=>patch({text:e.target.value,field:undefined})}/></label>
        <label>Font family<select value={active.font||'Arial'} onChange={e=>patch({font:e.target.value})}>{['Arial','Georgia','Impact','Verdana','Tahoma','Segoe UI','Times New Roman','Courier New','Trebuchet MS'].map(f=><option key={f}>{f}</option>)}{fonts.map(f=><option key={f.id} value={'Uploaded '+f.id}>{f.name}</option>)}</select></label>
        <div className="form-grid compact">{num('Font size','size',5,250,1,28)}{num('Weight','weight',100,900,100,400)}{num('Letter spacing','spacing',-5,40,.25)}{num('Line spacing','line',.6,3,.05,1.03)}</div>
        <label>Alignment<select value={active.align||'left'} onChange={e=>patch({align:e.target.value})}><option>left</option><option>center</option><option>right</option></select></label>
        <details><summary>Text contrast</summary>
          <label>Contrast effect<select value={active.textEffect||(active.shadow?'shadow':active.outline?'outline':'none')} onChange={e=>patch({textEffect:e.target.value})}>
            <option value="none">None</option><option value="shadow">Soft shadow</option><option value="outline">Thin outline</option><option value="fade">Fading backdrop</option>
          </select></label>
          {active.textEffect&&active.textEffect!=='none'&&<><Color label="Effect colour" value={active.effectColor||'#171717'} set={(color:string)=>patch({effectColor:color})} recent={prefs.recentColors}/>
          {num('Effect strength','effectStrength',0,1,.05,.65)}
          {active.textEffect==='shadow'&&num('Shadow softness','effectBlur',0,12,.25,3)}
          {active.textEffect==='outline'&&num('Outline thickness','outline',0,12,.25,2)}</>}
        </details></>}
      {active.kind==='image'&&<details open><summary>Image editing</summary>
        <button className="primary full" disabled={!active.src||active.locked} onClick={()=>open('crop')}>Crop and position</button>
        <div className="form-grid compact">{num('Corner radius','radius',0,300,1)}{num('Brightness','brightness',0,4,.05,1)}{num('Contrast','contrast',0,4,.05,1)}{num('Saturation','saturate',0,4,.05,1)}{num('Blur','blur',0,30,.25)}</div>
        <label>Image mask<select value={active.mask||'rectangle'} onChange={e=>patch({mask:e.target.value})}><option value="rectangle">Rectangle</option><option value="ellipse">Ellipse</option></select></label>
        {[['flipX','Flip horizontally'],['flipY','Flip vertically'],['vignette','Vignette'],['gradient','Gradient overlay']].map(([k,label])=><label key={k} className="check"><input type="checkbox" checked={!!active[k]} onChange={e=>patch({[k]:e.target.checked})}/>{label}</label>)}</details>}
      {['border','line'].includes(active.kind)&&num('Stroke width','stroke',.25,30,.25,2)}
      <details><summary>Position and size</summary><div className="form-grid compact">{num('X position','x',-2400,2400)}{num('Y position','y',-1200,1200)}{num('Width','w',1,2400)}{num('Height','h',1,1200)}{num('Rotation','rotation',-360,360)}{num('Opacity','opacity',0,1,.05,1)}</div></details>
      <div className="layer-actions"><button className="icon" aria-label="Move layer backward" title="Move layer backward" disabled={faceDesign.layers.indexOf(active)<2} onClick={()=>{const l=[...faceDesign.layers],i=l.indexOf(active);[l[i-1],l[i]]=[l[i],l[i-1]];update(withLayers(design,l))}}>↓</button><button className="icon" aria-label="Move layer forward" title="Move layer forward" disabled={faceDesign.layers.indexOf(active)===0||faceDesign.layers.at(-1)===active} onClick={()=>{const l=[...faceDesign.layers],i=l.indexOf(active);[l[i+1],l[i]]=[l[i],l[i+1]];update(withLayers(design,l))}}>↑</button><button className="icon" title="Duplicate layer" aria-label="Duplicate layer" disabled={active.kind==='background'} onClick={()=>duplicateLayer(active.id)}><Copy size={16}/></button><button className="icon" title="Delete layer" aria-label="Delete layer" disabled={active.kind==='background'||active.locked} onClick={()=>removeLayer(active.id)}><Trash2 size={16}/></button></div>
      <button className="secondary full" onClick={()=>{const source=(side==='back'?makeBack(show):makeDesign(show,design.template).layers).find(l=>l.name===active.name);const crop={cropX:0,cropY:0,offsetX:0,offsetY:0,imageZoom:1};if(source){patch({...source,...crop,id:active.id,src:active.src});notify('Layer settings reset.')}else{patch({rotation:0,opacity:1,brightness:1,contrast:1,saturate:1,blur:0,...crop,flipX:false,flipY:false,vignette:false});notify('Layer effects reset.')}}}>Reset layer settings</button></>}
      </aside></div>
    </main>:null}

    {modal==='screening'&&editing&&<Dialog title={screenings.some(s=>s.id===editing.id)?'Screening details':'Add screening'} close={close} wide>
      <form onSubmit={async e=>{e.preventDefault();setBusy(true);try{
        const value:Screening={...editing,title:editing.title.trim()}
        if(value.tmdb&&!/^\d+$/.test(value.tmdb))throw new Error('TMDB ID must be numeric.')
        if(value.tmdb!==screenings.find(s=>s.id===editing.id)?.tmdb)delete value.poster
        await persistShow(value)
        for(const item of designs.filter(d=>d.screening===value.id)){
          const base=pending.current.get(item.id)||item
          const fill=(l:Layer)=>l.field?{...l,text:value[l.field]||''}:l
          const next={...base,layers:base.layers.map(fill),backLayers:base.backLayers?.map(fill)}
          if(current.current?.id===next.id)update(next,false,false)
          await persistDesign(next)
        }
        close();notify('Screening saved.')
      }catch(e){fail(e)}finally{setBusy(false)}}}>
      <div className="form-grid">{fields.map(([key,label])=><label key={key}>{label}{key==='notes'?<textarea value={editing[key]||''} onChange={e=>setEditing({...editing,[key]:e.target.value})}/>:<input required={key==='title'} type={['year','count'].includes(key)?'number':'text'} min={key==='count'?1:undefined} placeholder={key==='date'?'e.g. 30 July 2026':key==='time'?'e.g. 2:00 PM':undefined} value={editing[key]??''} onChange={e=>setEditing({...editing,[key]:e.target.value})}/>}</label>)}
      <label>Status<select value={editing.status||statuses[2]} onChange={e=>setEditing({...editing,status:e.target.value})}>{statuses.map(s=><option key={s}>{s}</option>)}</select></label></div>
      {dialogError}<div className="dialog-actions"><button className="primary" disabled={busy} type="submit">Save screening</button>
        {screenings.some(s=>s.id===editing.id)&&!editing.deleted&&<><button type="button" className="secondary" onClick={()=>openMovie(editing)}>Link TMDB movie</button><button type="button" className="secondary" onClick={()=>persistShow({...editing,id:uid(),deleted:false}).then(()=>{close();notify('Screening duplicated.')}).catch(fail)}>Duplicate</button><button type="button" className="danger" onClick={()=>open('delete')}>Move to trash</button></>}
        {editing.deleted&&<button type="button" className="secondary" onClick={()=>persistShow({...editing,deleted:false}).then(()=>{close();notify('Screening restored.')}).catch(fail)}>Restore</button>}</div></form></Dialog>}
    {modal==='delete'&&editing&&<Dialog title="Move screening to trash?" close={close}><p>{editing.title} can be restored from Trash.</p>{dialogError}<div className="dialog-actions"><button className="danger" onClick={()=>persistShow({...editing,deleted:true}).then(()=>{setChecked(ids=>ids.filter(id=>id!==editing.id));close();notify('Screening moved to trash.')}).catch(fail)}>Move to trash</button><button className="secondary" onClick={()=>open('screening')}>Cancel</button></div></Dialog>}
    {modal==='movie'&&show&&<Dialog title="Find movie artwork" close={close} wide>
      {!connected&&<p className="error">Add a TMDB credential in Settings to search. <button className="text-button" onClick={()=>{close();switchPage('settings')}}>Open Settings</button></p>}
      <form className="inline" onSubmit={e=>{e.preventDefault();void findMovie()}}><label>Movie title<input required value={movieQuery} onChange={e=>setMovieQuery(e.target.value)}/></label><label>Release year<input type="number" value={movieYear} onChange={e=>setMovieYear(e.target.value)}/></label><button className="primary" disabled={busy||!connected}><Search size={16}/> Search TMDB</button></form>
      <form className="inline" onSubmit={e=>{e.preventDefault();void findMovie(tmdbId)}}><label>Manual TMDB ID<input inputMode="numeric" required value={tmdbId} onChange={e=>setTmdbId(e.target.value)}/></label><button className="secondary" disabled={busy||!connected}>Look up ID</button></form>
      {busy&&<p role="status">Contacting TMDB…</p>}{dialogError}
      {searched&&!results.length&&<p className="empty">TMDB returned no matches.</p>}
      {!candidate&&results.length>0&&<div className="movie-results">{results.map(m=><button key={m.id} className="secondary movie-result" disabled={busy} onClick={()=>findMovie(String(m.id))}>{m.poster_path?<img src={imageUrl(m.poster_path,'w185')} alt="" loading="lazy"/>:<Film size={25}/>}<span><strong>{m.title}</strong><small>{m.release_date||'Release date unknown'} · {m.original_language?.toUpperCase()}</small></span></button>)}</div>}
      {candidate&&<div className="movie-candidate">{candidate.poster_path&&<img src={imageUrl(candidate.poster_path,'w185')} alt={candidate.title+' poster'}/>}<div><h3>{candidate.title} {candidate.release_date?.slice(0,4)}</h3><p>{candidate.overview}</p><p className="muted">TMDB ID {candidate.id} · Original language {candidate.original_language?.toUpperCase()}</p><button className="primary" disabled={busy} onClick={async()=>{setBusy(true);try{await persistShow({...show,tmdb:String(candidate.id),year:candidate.release_date?.slice(0,4)||show.year,poster:candidate.poster_path||''});close();notify('Movie linked to screening.')}catch(e){fail(e)}finally{setBusy(false)}}}>Confirm movie match</button></div></div>}
      <p className="muted">This product uses the TMDB API but is not endorsed or certified by TMDB.</p></Dialog>}
    {modal==='upload'&&<Dialog title="Upload artwork or font" close={close}><form onSubmit={async e=>{
      e.preventDefault();if(!uploadFile)return
      setBusy(true);try{const a=await upload(uploadFile,uploadName);setUploads(list=>[...list.filter(x=>x.id!==a.id),a]);setLeft(a.font?'Text':'Artwork');close();notify(a.font?'Font uploaded.':'Artwork uploaded. Open the Uploaded tab to apply it.')}catch(e){fail(e)}finally{setBusy(false)}
    }}><label>Display name<input required value={uploadName} onChange={e=>setUploadName(e.target.value)} placeholder="e.g. Festival title treatment"/></label>
      <label>Artwork or font file<input required type="file" accept=".png,.jpg,.jpeg,.webp,.svg,.woff,.woff2,.ttf,.otf" onChange={e=>setUploadFile(e.target.files?.[0]||null)}/></label>
      <p className="muted">PNG, JPEG, WebP, SVG, WOFF, WOFF2, TTF and OTF. Up to 20 MB.</p>{dialogError}<button className="primary" disabled={busy}>Upload file</button></form></Dialog>}
    {modal==='libraryFiles'&&<Dialog title="Import or export screenings" close={close}><p>Import merges new screening IDs into this library.</p>{dialogError}<div className="dialog-actions"><label className="file-button primary">Import JSON or CSV<input type="file" accept=".json,.csv" onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void importLibrary(file)}}/></label>
      <button className="secondary" onClick={()=>jsonFile(screenings,'screenings.json')}>Export JSON</button><button className="secondary" onClick={()=>downloadCSV(screenings)}>Export CSV</button></div></Dialog>}
    {modal==='restore'&&uploadFile&&<Dialog title="Restore Studio backup?" close={close}><p>Restore replaces matching records and preferences with their backed-up versions. Studio saves a recovery copy of the current workspace first.</p>{dialogError}<button className="primary" disabled={busy} onClick={async()=>{
      setBusy(true);try{await Promise.all(writes.current.values());const data=new FormData();data.append('file',uploadFile);await api('restore','POST',data);await refresh();current.current=null;setDesign(null);close();notify('Backup restored.')}catch(e){fail(e)}finally{setBusy(false)}
    }}>Restore workspace</button></Dialog>}
    {modal==='designs'&&design&&show&&<Dialog title="Saved designs" close={close} wide>
      <div className="saved-list">{designs.filter(d=>d.screening===show.id).map(d=><button key={d.id} className="secondary" onClick={()=>{openDesign(show,pending.current.get(d.id)||d);close()}}><TicketIcon size={16}/>{d.name}</button>)}</div>
      {!designs.some(d=>d.screening===show.id)&&<p className="empty">Save this ticket to start your design collection.</p>}
      <div className="dialog-actions"><button className="primary" onClick={()=>{setLeft('Templates');close()}}>New design from template</button>
        <button className="secondary" onClick={()=>{const next={...design,id:uid(),name:design.name+' copy',versions:[]};openDesign(show,next);schedule(next);close()}}>Duplicate design</button>
        <button className="secondary" onClick={()=>{const snapshot={...design,versions:undefined};const next={...design,versions:[...(design.versions||[]),{date:new Date().toISOString(),design:snapshot}].slice(-20)};update(next,false);notify('Version saved.')}}>Save version</button>
        <label className="file-button secondary">Import project<input type="file" accept=".json" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void importDesign(f)}}/></label></div>
      {!!design.versions?.length&&<><h3>Version history</h3><div className="saved-list">{[...design.versions].reverse().map((v:any)=><button key={v.date} className="secondary" onClick={()=>{update({...v.design,id:design.id,versions:design.versions});close();notify('Version restored.')}}>{new Date(v.date).toLocaleString()}</button>)}</div></>}
      <form className="inline" onSubmit={e=>{e.preventDefault();const target=available.find(s=>s.id===destination);if(!target)return
        const fill=(l:Layer)=>l.field?{...l,text:target[l.field]||''}:l
        const next={...design,id:uid(),screening:target.id,name:design.name+' copy',versions:[],layers:design.layers.map(fill),backLayers:design.backLayers?.map(fill)}
        openDesign(target,next);schedule(next);close();notify('Design copied to screening.')
      }}><label>Copy to another screening<select required value={available.some(s=>s.id===destination&&s.id!==show.id)?destination:''} onChange={e=>setDestination(e.target.value)}><option value="">Choose screening</option>{available.filter(s=>s.id!==show.id).map(s=><option key={s.id} value={s.id}>{s.title} · {s.date||'Undated'}</option>)}</select></label><button className="secondary">Copy design</button></form>{dialogError}
      </Dialog>}
    {modal==='companions'&&design&&show&&<CompanionDialog design={design} seats={show.seats||design.layers.find(l=>l.kind==='text'&&(l.field==='seats'||l.name==='Seats'))?.text||''} close={close} apply={queueCompanions}/>}
    {modal==='quickstart'&&design&&show&&<Dialog title="Quick-start designs" close={close} wide>
      {!show.tmdb?<><p>Link this screening to a movie to use its real artwork and title logo.</p><button className="primary" onClick={()=>openMovie()}>Find movie artwork</button></>:
      movieBusy?<p role="status">Loading artwork for {show.title}…</p>:
      artworkError?<><p className="error" role="alert">{artworkError}</p><button className="secondary" onClick={()=>setArtworkAttempt(n=>n+1)}>Retry artwork</button></>:
      movie&&String(movie.id)===String(show.tmdb)?<div className="quick-layouts">{[1,10,15].map(index=>{
        const candidate=quickStartDesign(show,index,design.width,design.height,movie)
        return <button key={index} className="secondary" aria-label={'Create '+candidate.name+' quick-start design'} onClick={()=>{openDesign(show,candidate);schedule(candidate);close()}}>
          <Ticket design={candidate} prefix={'quick'+index}/><strong>{candidate.name}</strong>
          <small>{candidate.layers.some(l=>l.name==='Movie title logo')?'Movie logo':'Editable title'} {candidate.layers.some(l=>l.name==='Main artwork'&&l.src)?'· TMDB artwork':''}</small>
        </button>
      })}</div>:<p>Artwork is unavailable for this linked movie.</p>}
      <div className="dialog-actions"><button className="secondary" onClick={close}>Continue to editor</button></div>
    </Dialog>}
    {modal==='template'&&design&&show&&<Dialog title={templates[+destination]?.name} close={close} wide>
      <Ticket design={templateDesign(show,+destination,design)} prefix="template-preview"/>
      <div className="dialog-actions"><button className="primary" onClick={()=>{const next=templateDesign(show,+destination,design);openDesign(show,next);schedule(next);close()}}>Create new design</button>
        <button className="secondary" onClick={()=>{const next=templateDesign(show,+destination,design);update({...next,id:design.id,backLayers:design.backLayers,versions:design.versions});setSide('front');setSelection('');close()}}>Replace front layout</button>
        <button className="secondary" onClick={close}>Cancel</button></div></Dialog>}
    {modal==='reset'&&design&&show&&<Dialog title="Reset this design?" close={close}>
      <p>This resets the {side} layout. Undo restores the previous layout.</p><div className="dialog-actions"><button className="primary" onClick={()=>{const next=side==='back'?makeBack(show):makeDesign(show,design.template,design.width,design.height).layers;update(withLayers(design,next));setSelection('');close()}}>Reset design</button><button className="secondary" onClick={close}>Cancel</button></div></Dialog>}
    {modal==='crop'&&design&&active?.src&&<CropEditor design={design} image={active} close={close} apply={value=>{patch(value);close();notify('Photo framing saved.')}}/>}
    {modal==='preview'&&design&&<Dialog title="Ticket preview" close={close} fullscreen><div className="preview-stage"><div className="checker" style={{width:'min(100%, '+design.width/design.height*70+'vh)'}}><Ticket design={faceDesign!} prefix="preview"/></div></div><div className="dialog-actions"><button className="primary" onClick={()=>beginExport()}><Download size={16}/> Export</button></div></Dialog>}
    {modal==='shortcuts'&&<Dialog title="Keyboard shortcuts" close={close}><dl className="shortcuts"><dt>Save</dt><dd>Ctrl + S</dd><dt>Undo / redo</dt><dd>Ctrl + Z / Ctrl + Shift + Z</dd><dt>Duplicate layer</dt><dd>Ctrl + D</dd><dt>Move layer</dt><dd>Arrow keys. Hold Shift for larger steps.</dd><dt>Remove selected layer</dt><dd>Delete</dd><dt>Pan canvas</dt><dd>Hold Space and drag, or drag with the middle mouse button.</dd><dt>Temporarily bypass snapping</dt><dd>Hold Alt while moving</dd></dl></Dialog>}
    {modal==='export'&&<Dialog title="Export tickets" close={close} wide><p>{copyTotal} {copyTotal===1?'ticket':'tickets'} from {printDesignCount} {printDesignCount===1?'design':'designs'} {busy?'· Rendering…':''}</p>
      <div className="form-grid">
      <label>File format<select value={exportFormat} onChange={e=>{setExportFormat(e.target.value);if(e.target.value!=='pdf'&&printSide==='duplex')setPrintSide('front')}}>{[['png','PNG'],['transparent','Transparent PNG'],['jpg','JPEG'],['pdf','PDF'],['zip','ZIP of PNGs'],['json','Editable project JSON'],['svg','SVG']].map(([value,title])=><option key={value} value={value} disabled={value==='svg'&&queue.length>1}>{title}</option>)}</select></label>
      <label>Ticket sides<select value={printSide} onChange={e=>{setPrintSide(e.target.value);if(e.target.value==='duplex')setExportFormat('pdf')}}><option value="front">Front only</option><option value="back">Back only</option><option value="duplex">Front and back (duplex PDF)</option></select></label>
      {printSide==='duplex'&&<label>Printer flip edge<select value={flipEdge} onChange={e=>setFlipEdge(e.target.value)}><option value="long">Long edge</option><option value="short">Short edge</option></select></label>}
      <label>Resolution<select value={dpi} onChange={e=>setDpi(+e.target.value)}><option value="300">300 DPI</option><option value="600">600 DPI</option></select></label>
      <label>Print sheet<select value={sheet} onChange={e=>setSheet(e.target.value)}><option>Single ticket</option><option>A4</option><option>A3</option></select></label>
      <label>Print margins (inches)<input type="number" min="0" max="1" step=".05" value={margin} onChange={e=>setMargin(+e.target.value)}/></label>
      <label>Bleed (inches)<input type="number" min="0" max=".25" step=".025" value={bleed} onChange={e=>setBleed(+e.target.value)}/></label><label className="check"><input type="checkbox" checked={cut} onChange={e=>setCut(e.target.checked)}/> Cutting guides</label></div>
      <div className="dialog-actions">{prefs.a4Preset&&<button className="secondary" onClick={loadA4Preset}>Apply my A4 preset</button>}
      {sheet==='A4'&&<button className="secondary" onClick={()=>{changePrefs({a4Preset:{dpi,margin,bleed,cut}});notify('A4 preset saved.')}}>Save as my A4 preset</button>}</div>
      <PrintQueue queue={printItems} available={designs.filter(d=>available.some(s=>s.id===d.screening))} screenings={screenings} copies={copies}
        changeCopies={(id,count)=>setCopies(old=>({...old,[id]:count}))} change={setQueue} dpi={dpi} sheet={sheet} margin={margin} bleed={bleed} huge={copyTotal>100}
        preflightQueue={printItems.flatMap(d=>[...(printSide==='back'?[]:[d]),...(printSide==='front'||!d.backLayers?[]:[{...d,name:d.name+' (back)',layers:d.backLayers}])])}
        jump={(item,l)=>{const queued=printItems.find(d=>d.id===item.id)||item;const original=queued.companionOf?findPrintSource(queued.companionOf):queued;const screening=screenings.find(s=>s.id===item.screening);if(!screening||!original)return;openDesign(screening,original);setSide(original.backLayers?.some(layer=>layer.id===l.id)?'back':'front');setSelection(l.id);setLeft('Layers');close()}}/>
      {sheetOverflow&&<p className="error" role="alert">A ticket exceeds the available sheet area. Check preflight for details.</p>}
      {dialogError}<div className="dialog-actions"><button className="primary" disabled={busy||!copyTotal||copyTotal>100||exportFormat==='pdf'&&sheetOverflow} onClick={()=>exportTickets()}><Download size={16}/> Download export</button><button className="secondary" disabled={busy||!copyTotal||copyTotal>100||sheetOverflow} onClick={()=>exportTickets(true)}>Print preview</button></div></Dialog>}
    {modal==='print'&&printUrl&&<Dialog title="Print preview" close={()=>{URL.revokeObjectURL(printUrl);setPrintUrl('');close()}} wide><iframe className="print-frame" title="PDF print preview" src={printUrl}/><p>Print at Actual size or 100% to preserve ticket dimensions.{printSide==='duplex'&&' Enable two-sided printing and choose '+flipEdge+'-edge flip.'}</p><div className="dialog-actions"><a className="secondary" href={printUrl} download="cinema-stubs.pdf">Download PDF</a><button className="secondary" onClick={()=>{URL.revokeObjectURL(printUrl);setPrintUrl('');open('export')}}>Back to print queue</button></div></Dialog>}
  </div>
}
createRoot(document.getElementById('root')!).render(<App/>)
