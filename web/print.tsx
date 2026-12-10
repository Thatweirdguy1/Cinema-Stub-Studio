import React,{useEffect,useState} from 'react'
import {Design,Layer,Screening,photoBounds,typography} from './ticket'

export type PrintIssue={design:Design;layer?:Layer;message:string}
const sizes:Record<string,[number,number]>={A4:[595.2756/72,841.8898/72],A3:[841.8898/72,1190.5512/72]}
export function fitsSheet(d:Design,sheet:string,margin:number,bleed:number) {
  const size=sizes[sheet]
  return !size||d.width+2*(margin+bleed)<=size[0]&&d.height+2*(margin+bleed)<=size[1]
}
function crossesEdge(l:Layer,width:number,height:number) {
  const angle=(l.rotation||0)*Math.PI/180
  const stroke=['line','border'].includes(l.kind)?(l.stroke||2):0
  const w=l.w+stroke,h=l.h+stroke
  const x=l.x+l.w/2,y=l.y+l.h/2
  const rx=(Math.abs(w*Math.cos(angle))+Math.abs(h*Math.sin(angle)))/2
  const ry=(Math.abs(w*Math.sin(angle))+Math.abs(h*Math.cos(angle)))/2
  const tolerance=1
  return x-rx < -tolerance||y-ry < -tolerance||x+rx > width+tolerance||y+ry > height+tolerance
}
export function PrintPreflight({queue,dpi,sheet,margin,bleed,label,jump}:{
  queue:Design[];dpi:number;sheet:string;margin:number;bleed:number;
  label:(d:Design)=>string;jump:(d:Design,l:Layer)=>void
}) {
  const [expanded,setExpanded]=useState(false),[dimensions,setDimensions]=useState<Record<string,[number,number]|null>>({})
  const artwork=JSON.stringify(Array.from(new Set(queue.flatMap(d=>d.layers.filter(l=>!l.hidden&&l.kind==='image'&&l.src&&!/\.svg$/i.test(l.src)).map(l=>l.src)))))
  useEffect(()=>{
    if(!expanded)return
    let active=true
    for(const src of JSON.parse(artwork) as string[]){
      const image=new Image()
      image.src=src
      image.decode().then(()=>active&&setDimensions(old=>({...old,[src]:[image.naturalWidth,image.naturalHeight]}))).catch(()=>active&&setDimensions(old=>({...old,[src]:null})))
    }
    return()=>{active=false}
  },[expanded,artwork])
  const issues:PrintIssue[]=[]
  let loading=false
  if(expanded)for(const design of queue){
    if(!fitsSheet(design,sheet,margin,bleed))issues.push({design,message:'Ticket does not fit the selected paper, margins, and bleed.'})
    const scaleX=design.width/design.height/3
    for(const layer of design.layers){
      if(layer.hidden||layer.opacity===0||layer.kind==='background'||layer.kind==='text'&&!String(layer.text||'').trim())continue
      const w=layer.w*scaleX
      const adjusted={...layer,x:layer.x*scaleX,w} as Layer
      if(crossesEdge(adjusted,1200*scaleX,400))issues.push({design,layer,message:'Crosses the cut line. Check whether the clipping is intentional.'})
      if(layer.kind==='text'){
        const points=typography(adjusted).size*design.height*72/400
        if(points<7)issues.push({design,layer,message:'Text prints at '+points.toFixed(1)+' pt. Check readability on a proof.'})
      }
      if(layer.kind==='image'&&layer.src&&!/\.svg$/i.test(layer.src)){
        const size=dimensions[layer.src]
        if(size===undefined){loading=true;continue}
        if(!size){issues.push({design,layer,message:'Artwork could not load.'});continue}
        const box=photoBounds(adjusted)
        const inchesPerPixel=(layer.fit==='fit'?Math.min:Math.max)(box.width/size[0],box.height/size[1])*design.height/400
        const effective=Math.floor(1/inchesPerPixel)
        if(effective<dpi)issues.push({design,layer,message:'Artwork is about '+effective+' DPI at this size. The export is '+dpi+' DPI.'})
      }
    }
  }
  return <details onToggle={e=>setExpanded(e.currentTarget.open)}><summary>Print preflight{expanded&&issues.length>0?' · '+issues.length+' alerts':''}</summary>
    {expanded&&<><p className="muted">Checks visible layers at the selected print size.</p>
      {loading&&<p role="status">Checking artwork resolution…</p>}
      {!issues.length&&!loading&&<p>No issues found.</p>}
      {!!issues.length&&<ul className="print-issues">{issues.map((issue,i)=><li key={i}>
        {issue.layer?<button className="text-button" onClick={()=>jump(issue.design,issue.layer!)}>{label(issue.design)} · {issue.layer.name}</button>:<strong>{label(issue.design)}</strong>}
        <span>{issue.message}</span>
      </li>)}</ul>}
    </>}
  </details>
}
export function PrintQueue({queue,preflightQueue=queue,available,screenings,copies,changeCopies,change,jump,dpi,sheet,margin,bleed,huge}:{
  queue:Design[];available:Design[];screenings:Screening[];copies:Record<string,number>;
  preflightQueue?:Design[];
  changeCopies:(id:string,count:number)=>void;change:(queue:Design[])=>void;jump:(d:Design,l:Layer)=>void;
  dpi:number;sheet:string;margin:number;bleed:number;huge:boolean;
}){
  const [choice,setChoice]=useState('')
  const label=(d:Design)=>{
    const screening=screenings.find(s=>s.id===d.screening)
    return [screening?.title,screening?.date,d.name].filter(Boolean).join(' · ')
  }
  const move=(from:number,to:number)=>{
    const next=[...queue]
    next.splice(to,0,...next.splice(from,1))
    change(next)
  }
  const options=available.filter(d=>!queue.some(q=>q.id===d.id))
  return <section className="print-queue" aria-label="Print queue">
    <div className="inline"><label>Add a saved design<select value={choice} onChange={e=>setChoice(e.target.value)}><option value="">{options.length?'Choose a design':'All available designs are queued'}</option>{options.map(d=><option value={d.id} key={d.id}>{label(d)}</option>)}</select></label>
    <button className="secondary" disabled={!choice} onClick={()=>{const d=options.find(d=>d.id===choice);if(d)change([...queue,d]);setChoice('')}}>Add to queue</button></div>
    <ol className="print-rows">{queue.map((d,i)=><li key={d.id}>
      <span>{label(d)}</span>
      <label>Copies<input aria-label={'Copies for '+label(d)} type="number" min="1" max="100" value={copies[d.id]||1} onChange={e=>changeCopies(d.id,Math.max(1,Math.min(100,Math.trunc(+e.target.value)||1)))}/></label>
      <button className="icon" aria-label={'Move '+label(d)+' earlier'} disabled={i===0} onClick={()=>move(i,i-1)}>↑</button>
      <button className="icon" aria-label={'Move '+label(d)+' later'} disabled={i===queue.length-1} onClick={()=>move(i,i+1)}>↓</button>
      <button className="icon" aria-label={'Remove '+label(d)} onClick={()=>change(queue.filter(item=>item.id!==d.id))}>×</button>
    </li>)}</ol>
    {!queue.length&&<p className="muted">Add a design to start the print queue.</p>}
    {huge&&<p className="error" role="alert">A print job can contain up to 100 tickets.</p>}
    <PrintPreflight queue={preflightQueue} {...{dpi,sheet,margin,bleed,label,jump}}/>
  </section>
}
