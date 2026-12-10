import React,{useState} from 'react'
import {Design,Layer,Ticket,layer,uid} from './ticket'
import {Dialog} from './tools'

const code=/^([A-Za-z]+-?)?(\d{1,5})$/
const prefixed=/^(.*?)([A-Za-z]+-?\d{1,5}|\d{1,5})$/
const range=/^(.+?\d)\s*[-–—]\s*([A-Za-z]*-?\d{1,5})$/

export function parseSeats(text:string){
  const seats:string[]=[]
  const seen=new Set<string>()
  let prefix=''
  const append=(seat:string)=>{
    const key=seat.toUpperCase()
    if(!seen.has(key)){seen.add(key);seats.push(seat)}
  }
  for(const entry of text.split(/[,;\n]+/).map(value=>value.trim()).filter(Boolean)){
    const match=range.exec(entry)
    const start=match?.[1]||entry
    const parts=prefixed.exec(start)
    if(parts?.[1])prefix=parts[1]
    const bare=parts?.[2]
    if(!match){append(bare?prefix+bare:entry);continue}
    const first=bare&&code.exec(bare),last=code.exec(match[2])
    if(!first||!last||last[1]&&last[1].toUpperCase()!==(first[1]||'').toUpperCase()||+last[2]<+first[2]||+last[2]-+first[2]>=100)
      return {seats,error:'List the seats in “'+entry+'” individually. Ranges must run forward within one row and contain at most 100 seats.'}
    const padding=first[2].startsWith('0')?first[2].length:0
    for(let n=+first[2];n<=+last[2];n++)append(prefix+(first[1]||'')+String(n).padStart(padding,'0'))
  }
  return {seats,error:seats.length>100?'A companion set can contain up to 100 seats.':''}
}

const isSeat=(l:Layer)=>l.kind==='text'&&(l.field==='seats'||/^(seats?|seat numbers)$/i.test(l.name))
export const hasVisibleSeats=(d:Design)=>d.layers.some(l=>isSeat(l)&&!l.hidden&&l.opacity!==0)

export function companionDesign(source:Design,seat:string,id:string):Design{
  const replace=(layers:Layer[])=>layers.map(l=>isSeat(l)?{...l,text:seat}:l)
  const layers=replace(source.layers)
  if(!hasVisibleSeats(source)){
    layers.push(layer('rect','Seat label background',940,331,239,45,'#181818',{id:id+'seat-bg',radius:5}),
      layer('text','Seats',951,339,218,29,'#ffffff',{id:id+'seat',field:'seats',text:seat,size:22,align:'center',weight:700}))
  }
  return {...source,id,companionOf:source.id,companionSeat:seat,name:source.name+' · Seat '+seat,layers,backLayers:source.backLayers&&replace(source.backLayers)}
}

export function CompanionDialog({design,seats,close,apply}:{design:Design;seats:string;close:()=>void;apply:(drafts:Design[])=>void}){
  const [input,setInput]=useState(seats)
  const parsed=parseSeats(input)
  return <Dialog title="Companion stubs" close={close} wide>
    <p>Make one matching ticket for each seat. Edit the list below before adding the tickets to your print queue.</p>
    <label>Seats for companion stubs<textarea value={input} onChange={e=>setInput(e.target.value)} placeholder="J5, J6 or J5–J10"/></label>
    <p className="muted">Use commas or put one seat on each line. Ranges such as J5–J10 are supported.</p>
    {!hasVisibleSeats(design)&&<p className="muted">This design has no visible seat field. Each companion gets a small seat label in the lower-right corner.</p>}
    {parsed.error&&<p className="error" role="alert">{parsed.error}</p>}
    {!!parsed.seats.length&&!parsed.error&&<>
      <p role="status">{parsed.seats.length} {parsed.seats.length===1?'seat':'seats'}</p>
      <ul className="companion-seats" aria-label="Seat list">{parsed.seats.map(seat=><li key={seat}>{seat}</li>)}</ul>
      <Ticket design={companionDesign(design,parsed.seats[0],'companion-preview')} prefix="companion-preview"/>
    </>}
    <div className="dialog-actions"><button className="primary" disabled={!parsed.seats.length||!!parsed.error} onClick={()=>apply(parsed.seats.map(seat=>companionDesign(design,seat,uid())))}>Add seats to print queue</button><button className="secondary" onClick={close}>Cancel</button></div>
  </Dialog>
}
