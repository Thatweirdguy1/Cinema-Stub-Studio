import React,{useEffect,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {flushSync} from 'react-dom'
import {Star, ScanEye, ImagePlus, Search, Pipette, Expand, X} from 'lucide-react'
import {Design, Layer, Ticket, photoBounds} from './ticket'

export async function api(path:string, method='GET', data?:any) {
  const response=await fetch('/api/'+path,{method,headers:data instanceof FormData||data==null?undefined:{'Content-Type':'application/json'},
    body:data instanceof FormData?data:data==null?undefined:JSON.stringify(data)})
  if(!response.ok) {
    const error=await response.json().catch(()=>({}))
    throw new Error(error.error||'Request failed ('+response.status+').')
  }
  return response
}
export const get=async(path:string)=>(await api(path)).json()
export const put=(path:string,value:any)=>api(path,'PUT',value)
export function saveFile(data:Blob,name:string) {
  const url=URL.createObjectURL(data), link=document.createElement('a')
  link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
export const jsonFile=(value:any,name:string)=>saveFile(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}),name)
export async function upload(file:File,name:string) {
  if(/\.(woff2?|ttf|otf)$/i.test(file.name)){
    try{await new FontFace('Upload validation',await file.arrayBuffer()).load()}
    catch{throw new Error('The browser could not read this font file.')}
  }
  const data=new FormData();data.append('file',file);data.append('name',name)
  return (await api('uploads','POST',data)).json()
}
export const imageUrl=(path:string,size='original')=>path?'/api/image/'+size+path:''
const dataUrl=(blob:Blob)=>new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(blob)
})
async function embed(url:string) {
  const response=await fetch(url)
  if(!response.ok) throw new Error('An original asset could not be loaded.')
  return dataUrl(await response.blob())
}
export async function ticketSVG(design:Design, fonts:any[], dpi:number, transparent=false) {
  const dependencies=Array.from(new Set(design.layers.filter(l=>l.src&&!l.hidden).map(l=>l.src)))
  const urls=Object.fromEntries(await Promise.all(dependencies.map(async src=>[src,await embed(src)])))
  const used=fonts.filter(f=>design.layers.some(l=>l.font==='Uploaded '+f.id))
  urls.__fonts=(await Promise.all(used.map(async f=>'@font-face{font-family:"Uploaded '+f.id+'";src:url("'+await embed(f.url)+'")}'))).join('\n')
  const detached=document.createElement('div'), root=createRoot(detached)
  const final=transparent?{...design,layers:design.layers.map(l=>l.kind==='background'?{...l,hidden:true}:l)}:design
  try {
    flushSync(()=>root.render(<Ticket design={final} prefix="export" embedded={urls}/>))
    const svg=detached.querySelector('svg')!
    svg.removeAttribute('class');svg.removeAttribute('style')
    svg.setAttribute('width',String(Math.round(design.width*dpi)))
    svg.setAttribute('height',String(Math.round(design.height*dpi)))
    return new XMLSerializer().serializeToString(svg)
  } finally {root.unmount()}
}
export async function raster(svg:string,w:number,h:number) {
  if(w*h>30000000) throw new Error('Choose smaller dimensions or a lower resolution.')
  const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}))
  try {
    const image=new Image();image.src=url;await image.decode()
    const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
    canvas.getContext('2d')!.drawImage(image,0,0)
    return canvas.toDataURL('image/png')
  } finally {URL.revokeObjectURL(url)}
}
export async function extractPalette(url:string) {
  const image=new Image();image.src=url;await image.decode()
  const canvas=document.createElement('canvas');canvas.width=48;canvas.height=32
  const ctx=canvas.getContext('2d')!;ctx.drawImage(image,0,0,48,32)
  const {data}=ctx.getImageData(0,0,48,32)
  const counts=new Map<string,number>()
  for(let i=0;i<data.length;i+=4) {
    if(data[i+3]<128)continue
    const key='#'+[data[i],data[i+1],data[i+2]].map(v=>Math.min(255,Math.round(v/36)*36).toString(16).padStart(2,'0')).join('')
    counts.set(key,(counts.get(key)||0)+1)
  }
  return Array.from(counts).sort((a,b)=>b[1]-a[1]).slice(0,8).map(x=>x[0])
}
export function Color({label,value,set,recent=[],palette=[],remember}:any) {
  const color=/^#[0-9a-f]{6}$/i.test(value)?value:'#000000'
  const [hex,setHex]=useState(color)
  useEffect(()=>setHex(color),[color])
  const rgb=[1,3,5].map(i=>Number.parseInt(color.slice(i,i+2),16))
  const apply=(next:string)=>{set(next);remember?.(next)}
  const Eye=(window as any).EyeDropper
  return <fieldset className="color-field"><legend>{label}</legend><div className="color-main">
    <input type="color" aria-label={label+' picker'} value={color} onChange={e=>apply(e.target.value)}/>
    <input aria-label={label+' HEX'} value={hex} maxLength={7} onChange={e=>{setHex(e.target.value);if(/^#[\da-f]{6}$/i.test(e.target.value))apply(e.target.value)}} onBlur={()=>setHex(color)}/>
    {Eye&&<button className="icon" title="Eyedropper" aria-label={label+' eyedropper'} onClick={()=>new Eye().open().then((v:any)=>apply(v.sRGBHex)).catch(()=>{})}><Pipette size={16}/></button>}
  </div><details><summary>RGB and swatches</summary><div className="rgb">{rgb.map((v,i)=><label key={i}>{'RGB'[i]}<input type="number" min="0" max="255" value={v} onChange={e=>apply('#'+rgb.map((n,j)=>(j===i?Math.max(0,Math.min(255,Number(e.target.value)||0)):n).toString(16).padStart(2,'0')).join(''))}/></label>)}</div>
  <div className="swatches">{Array.from(new Set([...palette,...recent])).map(c=><button key={c} aria-label={'Use '+c} title={c} style={{background:c}} onClick={()=>apply(c)}/>)}</div></details></fieldset>
}
export function Dialog({title, close, children,wide=false,fullscreen=false}:any) {
  const ref=React.useRef<HTMLDialogElement>(null)
  const heading=React.useId()
  useEffect(()=>{
    const dialog=ref.current!, previous=document.activeElement
    dialog.showModal()
    return()=>{
      dialog.close()
      queueMicrotask(()=>{
        const remaining=document.querySelector('dialog:modal')
        if(previous instanceof HTMLElement&&previous.isConnected&&(!remaining||remaining.contains(previous)))previous.focus()
      })
    }
  },[])
  return <dialog ref={ref} className={fullscreen?'fullscreen':wide?'wide':''} aria-labelledby={heading} onCancel={e=>{e.preventDefault();close()}}><header><h2 id={heading}>{title}</h2><button className="icon" aria-label="Close dialog" onClick={close}><X size={20}/></button></header>{children}</dialog>
}
const clampCrop=(value:number)=>Math.max(-1,Math.min(1,value))
export function CropEditor({image,design,close,apply}:{image:Layer;design:Design;close:()=>void;apply:(patch:Partial<Layer>)=>void}) {
  const [crop,setCrop]=useState<Partial<Layer>>({fit:image.fit||'fill',imageZoom:image.imageZoom||1,cropX:image.cropX||0,cropY:image.cropY||0,photoRatio:image.photoRatio})
  const [error,setError]=useState('')
  const pointer=React.useRef<{x:number;y:number;cropX:number;cropY:number}|null>(null)
  const frameWidth=image.w*design.width/design.height/3
  const frameHeight=image.h
  useEffect(()=>{
    if(image.photoRatio)return
    let stale=false
    const source=new Image()
    source.src=image.src
    source.decode().then(()=>{
      if(stale)return
      const photoRatio=source.naturalWidth/source.naturalHeight
      if(!Number.isFinite(photoRatio)||photoRatio<=0)throw new Error()
      setCrop(old=>{
        const {travelX=0,travelY=0}=photoBounds({...image,...old,w:frameWidth,photoRatio})
        return {...old,photoRatio,
          cropX:travelX?clampCrop((image.offsetX||0)*frameWidth/image.w*(image.flipX?-1:1)/travelX):0,
          cropY:travelY?clampCrop((image.offsetY||0)*(image.flipY?-1:1)/travelY):0}
      })
    }).catch(()=>{if(!stale)setError('Could not load this image for cropping.')})
    return()=>{stale=true}
  },[image,frameWidth])
  const preview:Design={...design,width:frameWidth,height:frameHeight,layers:[{...image,...crop,x:0,y:0,w:1200,h:400,rotation:0,hidden:false,opacity:1}]}
  const {travelX=0,travelY=0}=photoBounds({...image,...crop,w:frameWidth,h:frameHeight})
  const set=(patch:Partial<Layer>)=>setCrop(old=>({...old,...patch}))
  const zoomMin=crop.fit==='fit'?.1:1
  return <Dialog title="Crop and position artwork" close={close} wide>
    <p>Drag the photo to bring faces into view. The frame keeps its size and shape.</p>
    {error?<p className="error" role="alert">{error}</p>:!crop.photoRatio&&<p role="status">Loading original image…</p>}
    <div className="crop-stage">
      <div className="crop-photo checker" style={{width:'min(100%, '+(frameWidth/frameHeight*42)+'vh)'}} onPointerDown={e=>{
        if(e.button!==0||!crop.photoRatio)return
        e.currentTarget.setPointerCapture(e.pointerId)
        pointer.current={x:e.clientX,y:e.clientY,cropX:crop.cropX||0,cropY:crop.cropY||0}
      }} onPointerMove={e=>{
        const start=pointer.current
        if(!start)return
        const box=e.currentTarget.getBoundingClientRect()
        set({cropX:travelX?clampCrop(start.cropX+(e.clientX-start.x)*frameWidth/box.width/travelX):0,
          cropY:travelY?clampCrop(start.cropY+(e.clientY-start.y)*frameHeight/box.height/travelY):0})
      }} onLostPointerCapture={()=>{pointer.current=null}}>
        <Ticket design={preview} prefix="crop-editor"/>
      </div>
    </div>
    <div className="form-grid crop-controls">
      <label>Photo fit<select value={crop.fit} onChange={e=>set({fit:e.target.value,imageZoom:1,cropX:0,cropY:0})}><option value="fill">Fill frame</option><option value="fit">Show entire photo</option></select></label>
      <label>Photo zoom ({Math.round((crop.imageZoom||1)*100)}%)<input type="range" min={Math.min(zoomMin,crop.imageZoom||1)} max="6" step=".01" value={crop.imageZoom} onChange={e=>set({imageZoom:+e.target.value})}/></label>
      <label>Horizontal position<input type="range" min="-1" max="1" step=".02" value={crop.cropX} disabled={!travelX} onChange={e=>set({cropX:+e.target.value})}/></label>
      <label>Vertical position<input type="range" min="-1" max="1" step=".02" value={crop.cropY} disabled={!travelY} onChange={e=>set({cropY:+e.target.value})}/></label>
    </div>
    <div className="dialog-actions"><button className="primary" disabled={!crop.photoRatio} onClick={()=>apply({...crop,offsetX:0,offsetY:0})}>Apply crop</button><button className="secondary" onClick={()=>set({cropX:0,cropY:0,imageZoom:1})}>Reset framing</button><button className="secondary" onClick={close}>Cancel</button></div>
  </Dialog>
}
export type Asset={id:string;name:string;url:string;thumb?:string;width?:number;height?:number;language?:string;vote?:number;count?:number;group?:string;font?:boolean}
export function Gallery({movie,uploads,favorites,recent,toggle,choose,add,linked,busy,selected,error,retry}:any) {
  const [tab,setTab]=useState('Backdrops'),[lang,setLang]=useState(''),[resolution,setResolution]=useState('0'),[sort,setSort]=useState('popularity'),[size,setSize]=useState(105),[preview,setPreview]=useState<Asset|null>(null),[picked,setPicked]=useState<Asset|null>(null)
  const tmdb=(kind:string):Asset[]=>(movie?.images?.[kind]||[]).map((im:any,i:number)=>({id:im.file_path,url:imageUrl(im.file_path),thumb:imageUrl(im.file_path,'w300'),name:kind.slice(0,-1)+' '+(i+1),width:im.width,height:im.height,language:im.iso_639_1||'',vote:im.vote_average,count:im.vote_count,group:kind}))
  const raw:Asset[]=tab==='Favourites'?favorites:tab==='Recent'?recent:tab==='Uploaded'?uploads.filter((x:Asset)=>!x.font):tmdb(tab.toLowerCase())
  const list=raw.filter(a=>(!lang||lang===(a.language||'none'))&&(!Number(resolution)||(a.width||0)>=Number(resolution))).sort((a,b)=>sort==='resolution'?(b.width||0)*(b.height||0)-(a.width||0)*(a.height||0):sort==='rating'?(b.vote||0)-(a.vote||0):(b.count||0)-(a.count||0))
  const show=!!picked && raw.some(x=>x.id===picked.id)
  return <><div className="panel-heading"><h2>Artwork</h2><button className="icon" title="Upload artwork" aria-label="Upload artwork" onClick={add}><ImagePlus size={18}/></button></div>
  <div className="gallery-tabs">{['Backdrops','Posters','Logos','Uploaded','Favourites','Recent'].map(name=><button key={name} className={tab===name?'active':''} aria-pressed={tab===name} onClick={()=>{setTab(name);setLang('');setResolution('0')}}>{name}</button>)}</div>
  <button className="secondary full" onClick={linked}><Search size={15}/>{movie?'Change linked movie':'Find movie artwork'}</button>
  {busy&&<p role="status">Loading movie artwork…</p>}
  {error&&<><p className="error" role="alert">Artwork could not load. {error}</p><button className="secondary full" onClick={retry}>Retry artwork</button></>}
  {!!raw.length&&<details className="gallery-options"><summary>Filters and thumbnail size</summary><label>Language<select value={lang} onChange={e=>setLang(e.target.value)}><option value="">All languages</option>{Array.from(new Set(raw.map(a=>a.language||'none'))).map(l=><option key={l} value={l}>{l==='none'?'Language neutral':l.toUpperCase()}</option>)}</select></label>
  <label>Resolution<select value={resolution} onChange={e=>setResolution(e.target.value)}><option value="0">Any width</option><option value="1000">1000 px and up</option><option value="1920">1920 px and up</option><option value="3000">3000 px and up</option></select></label><label>Sort by<select value={sort} onChange={e=>setSort(e.target.value)}><option value="popularity">Popularity</option><option value="resolution">Resolution</option><option value="rating">Vote average</option></select></label>
  <label>Thumbnail width<input type="range" min="72" max="220" value={size} onChange={e=>setSize(+e.target.value)}/></label></details>}
  {!list.length&&!busy&&(!error||['Uploaded','Favourites','Recent'].includes(tab))&&<p className="empty small">{raw.length?'No images match the filters.':tab==='Uploaded'?'Upload personal artwork to build your collection.':tab==='Favourites'?'Star an image to find it here.':tab==='Recent'?'Applied artwork will appear here.':movie?'TMDB has no images in this category.':'Link a movie to browse authentic artwork.'}</p>}
  {!!raw.length&&<button className="primary full" disabled={!show} onClick={()=>show&&choose(picked)}>Apply {show?picked.name:'selected artwork'}</button>}
  <div className="asset-grid" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,'+size+'px),1fr))'}}>{list.map(a=><div className={'asset '+(a.url===selected||a.id===picked?.id?'chosen':'')} key={a.id}>
    <button className={'thumb '+(a.group==='logos'||a.group==null?'checker':'')} aria-label={'Select '+a.name} aria-pressed={a.url===selected||a.id===picked?.id} draggable onDragStart={e=>{e.dataTransfer.setData('application/x-stub-art',JSON.stringify(a));e.dataTransfer.effectAllowed='copy'}} onClick={()=>setPicked(a)} onDoubleClick={()=>choose(a)}><img src={a.thumb||a.url} loading="lazy" alt={a.name} onError={e=>{if(a.thumb&&e.currentTarget.getAttribute('src')!==a.url)e.currentTarget.src=a.url}}/></button>
    <div className="asset-meta"><small>{a.width? a.width+' × '+a.height:a.name}{a.language?' · '+a.language.toUpperCase():''}</small><button className="icon" aria-label={'Preview '+a.name} onClick={()=>setPreview(a)}><Expand size={14}/></button><button className="icon" aria-label={'Favourite '+a.name} aria-pressed={favorites.some((x:Asset)=>x.id===a.id)} onClick={()=>toggle(a)}><Star size={14} fill={favorites.some((x:Asset)=>x.id===a.id)?'currentColor':'none'}/></button></div>
    </div>)}</div>
  {preview&&<Dialog wide title={preview.name} close={()=>setPreview(null)}><img className="asset-preview checker" src={preview.url} alt={preview.name}/><p>{preview.width?preview.width+' × '+preview.height+' px':''} {preview.language?.toUpperCase()}</p><button className="primary" onClick={()=>{choose(preview);setPreview(null)}}><ScanEye size={16}/> Apply to ticket</button></Dialog>}
  </>
}
