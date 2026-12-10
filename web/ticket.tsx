import React from 'react'

export type Screening = {id:string; title:string; [key:string]:any}
export type Layer = {id:string; name:string; kind:string; x:number; y:number; w:number; h:number; color:string; [key:string]:any}
export type Design = {id:string; screening:string; name:string; width:number; height:number; template:number; layers:Layer[]; backLayers?:Layer[]; [key:string]:any}
export const uid = () => crypto.randomUUID()
export const templates = [
  {name:'Classic cinema', bg:'#eee3cb', ink:'#23231d', accent:'#a83b31', style:0},
  {name:'Cinematic full bleed', bg:'#201c20', ink:'#ffffff', accent:'#ffc864', style:1},
  {name:'Minimalist modern', bg:'#f1f0eb', ink:'#252a27', accent:'#45614b', style:2},
  {name:'Premium luxury', bg:'#302623', ink:'#f7e5cf', accent:'#d6a56b', style:3},
  {name:'Large format', bg:'#111818', ink:'#e5ffff', accent:'#55edce', style:4},
  {name:'Retro cinema', bg:'#f4b981', ink:'#3d2522', accent:'#9f3b43', style:5},
  {name:'Comic book', bg:'#efdc57', ink:'#20183d', accent:'#b93754', style:6},
  {name:'Dark thriller', bg:'#24151a', ink:'#fdf1f0', accent:'#f8576e', style:7},
  {name:'Editorial typography', bg:'#dfdce8', ink:'#25203d', accent:'#593d86', style:8},
  {name:'Clean photographic', bg:'#e0ece8', ink:'#213832', accent:'#2a6657', style:9},
  {name:'Marquee Deco', bg:'#242b29', ink:'#faf0d6', accent:'#d8ab64', style:10},
  {name:'35mm Contact Sheet', bg:'#282329', ink:'#fff2e5', accent:'#ef927d', style:11},
  {name:'Repertory Box Office', bg:'#f4e8d0', ink:'#38251f', accent:'#a83028', style:12},
  {name:'Festival programme', bg:'#e9e5f2', ink:'#231a39', accent:'#543a86', style:13},
  {name:'Monochrome Type', bg:'#f9f7f1', ink:'#1e1f20', accent:'#414248', style:14},
  {name:'Gallery Matinee', bg:'#ede5db', ink:'#242a28', accent:'#385e50', style:15},
]
export const layer = (kind:string,name:string,x:number,y:number,w:number,h:number,color:string,extra={}):Layer =>
  ({id:uid(),kind,name,x,y,w,h,color,...extra})
export function makeBack(show:Screening):Layer[]{
  return [
    layer('background','Background',0,0,1200,400,'#f3ede2',{locked:true,mode:'solid'}),
    layer('text','Movie title',55,46,1090,95,'#272722',{field:'title',text:show.title,size:60,font:'Georgia',weight:700}),
    layer('line','Rule',55,157,1090,1,'#ad9074',{stroke:2}),
    layer('text','Personal note',55,190,1090,145,'#272722',{text:'',size:30}),
    layer('text','Commemorative designation',55,355,1090,24,'#4e4439',{text:'COMMEMORATIVE • NO ADMISSION',size:15,spacing:2}),
  ]
}
export function quickStartDesign(show:Screening,index:number,width:number,height:number,movie:any):Design{
  const next=makeDesign(show,index,width,height)
  const posters=movie.images?.posters||[]
  const backdrop=(movie.images?.backdrops||[]).find((image:any)=>!image.iso_639_1)||movie.images?.backdrops?.[0]
  const poster=movie.poster_path||posters[0]?.file_path
  const logos=movie.images?.logos||[]
  const logo=logos.find((image:any)=>image.iso_639_1==='en')||logos.find((image:any)=>!image.iso_639_1)||logos.find((image:any)=>image.iso_639_1===movie.original_language)
  const artwork=index===10?poster||backdrop?.file_path:backdrop?.file_path||movie.backdrop_path||poster
  next.layers=next.layers.flatMap(l=>{
    if(l.name==='Main artwork'&&artwork)return [{...l,src:'/api/image/original'+artwork}]
    if(l.name==='Movie title'&&logo)return [{...l,hidden:true},layer('image','Movie title logo',l.x,l.y,l.w,l.h,'#ffffff',{src:'/api/image/original'+logo.file_path,fit:'fit'})]
    return [l]
  })
  return next
}
function webInspiredLayers(show:Screening,style:number,bg:string,ink:string,accent:string) {
  const base=layer('background','Background',0,0,1200,400,bg,{locked:true,mode:'solid'})
  const shape=(name:string,x:number,y:number,w:number,h:number,color=accent,extra={})=>layer('rect',name,x,y,w,h,color,extra)
  const rule=(x:number,y:number,w:number)=>layer('line','Rule',x,y,w,1,accent,{stroke:2})
  const edge=(x:number,y:number,w:number,h:number)=>layer('border','Frame',x,y,w,h,accent,{stroke:2})
  const art=(x:number,y:number,w:number,h:number)=>layer('image','Main artwork',x,y,w,h,accent,{fit:'fill',placeholder:true})
  const text=(name:string,value:string,x:number,y:number,w:number,h:number,size:number,extra={})=>
    layer('text',name,x,y,w,h,ink,{text:value,size,...extra})
  const title=(x:number,y:number,w:number,h:number,size:number,font:string,extra={})=>
    text('Movie title',show.title,x,y,w,h,size,{field:'title',font,weight:700,...extra})
  const field=(name:string,key:string,x:number,y:number,w:number,size=22,extra={})=>
    text(name,show[key]||'',x,y,w,48,size,{field:key,...extra})
  const caption=(value:string,x:number,y:number,w:number,extra={})=>
    text('Caption',value,x,y,w,30,16,{color:accent,weight:700,spacing:2,...extra})
  const notice=(x:number,y:number,w=350)=>text('Commemorative designation','COMMEMORATIVE • NO ADMISSION',x,y,w,24,14)
  const barcode=(x:number,y:number,w:number,h:number)=>layer('barcode','Decorative barcode',x,y,w,h,ink)
  const stub=(x:number)=>layer('line','Perforation',x,0,1,400,accent,{dash:true,stroke:2})
  const layers:Layer[]=[base]
  switch(style){
    case 10:
      layers.push(art(17,17,230,366),edge(15,15,1170,370),edge(27,27,1146,346),
        rule(292,86,650),rule(292,226,650),caption('EVENING AT THE PICTURES',290,48,650,{align:'center'}),
        title(285,104,670,105,65,'Georgia',{align:'center'}),
        field('Theatre','theatre',305,246,630,25,{align:'center'}),
        field('Screening date','date',318,300,290),field('Screening time','time',620,300,155),
        field('Auditorium','screen',790,300,145),stub(969),field('Seats','seats',985,145,180,24,{align:'center'}),
        barcode(996,241,157,61),notice(302,350))
      break
    case 11:
      layers.push(art(28,63,675,277),shape('Credit panel',728,63,443,277,'#49353c'),
        ...Array.from({length:32},(_,i)=>shape('Film perforation',31+(i%16)*72,i<16?22:356,36,20,'#a78b87',{radius:4})),
        caption('35mm COLLECTION',754,81,375),title(754,114,390,104,62,'Arial'),
        field('Theatre','theatre',754,227,390,22),field('Screening date','date',754,276,215),
        field('Screening time','time',979,276,150),notice(754,318))
      break
    case 12:
      layers.push(shape('Stub tint',0,0,238,400,'#e8c9a0'),stub(238),edge(12,12,1176,376),
        caption('SEAT',28,85,180,{align:'center'}),field('Seats','seats',28,135,180,42,{align:'center'}),
        barcode(45,240,145,67),art(930,48,224,280),caption('BOX OFFICE / SCREENING RECORD',270,36,630),
        title(267,83,618,117,71,'Georgia'),rule(268,211,618),field('Theatre','theatre',270,229,610,25),
        field('Screening date','date',270,284,248),field('Screening time','time',531,284,155),
        field('Auditorium','screen',693,284,198),notice(270,353))
      break
    case 13:
      layers.push(shape('Festival stripe',0,0,33,400),art(807,0,393,294),
        caption('FESTIVAL SCREENING',66,35,680),title(63,86,702,113,89,'Arial'),
        field('Theatre','theatre',65,220,680,26),rule(33,290,1167),
        field('Screening date','date',65,315,292,25),field('Screening time','time',378,315,175,23),
        field('Auditorium','screen',571,315,216,22),field('Seats','seats',819,315,330,22),notice(65,367))
      break
    case 14:
      layers.push(caption('SCREENING ARCHIVE',48,34,790),rule(48,71,1104),
        title(45,87,1109,129,100,'Arial'),rule(48,228,1104),
        field('Theatre','theatre',48,252,626,29),field('Screening date','date',48,310,263,23),
        field('Screening time','time',324,310,180,23),field('Auditorium','screen',510,310,184,22),
        field('Seats','seats',743,255,192,25),barcode(956,275,195,57),notice(48,367))
      break
    case 15:
      layers.push(art(27,24,500,352),edge(27,24,500,352),caption('MATINEE / PHOTO EDITION',560,50,600),
        title(557,94,600,123,72,'Georgia'),rule(560,219,606),field('Theatre','theatre',560,239,590,24),
        field('Screening date','date',560,290,237),field('Screening time','time',818,290,152),
        field('Seats','seats',975,290,180),notice(560,351))
      break
  }
  if(!layers.some(l=>l.field==='screen'))layers.push(field('Auditorium','screen',100,320,200,22,{hidden:true}))
  if(!layers.some(l=>l.field==='seats'))layers.push(field('Seats','seats',100,320,200,22,{hidden:true}))
  layers.push(field('Screening format','format',100,320,200,22,{hidden:true}))
  return layers
}
export function makeDesign(show:Screening, template=0, width=6, height=2):Design {
  const {name,bg,ink,accent,style} = templates[template] || templates[0]
  if(style>=10)return {id:uid(),screening:show.id,name,width,height,template:style,layers:webInspiredLayers(show,style,bg,ink,accent)}
  const art = [[0,0,350,400],[0,0,1200,400],[850,25,325,350],[40,45,290,310],[0,0,710,400],[10,10,385,380],[0,0,460,400],[530,0,670,400],[920,22,250,356],[20,20,565,360]][style]
  const left = [390,48,48,370,58,425,490,48,55,620][style]
  const right = [1000,955,810,1000,1040,1020,1115,550,875,1160][style]
  const font = ['Georgia','Arial','Arial','Georgia','Arial','Georgia','Impact','Arial','Georgia','Arial'][style]
  const layers = [
    layer('background','Background',0,0,1200,400,bg,{locked:true,color2:accent,mode:'solid'}),
    layer('image','Main artwork',art[0],art[1],art[2],art[3],accent,{src:'',fit:'fill',placeholder:![1,4,7].includes(style)}),
  ]
  if ([1,4,7].includes(style)) layers.push(layer('rect','Artwork shade',0,0,840,400,bg,{opacity:.83,color2:bg,gradient:true}))
  const widthText = right-left-20
  const headingY = [98,86,68,121,104,118,92,102,64,96][style]
  layers.push(
    layer('text','Accent',left,37,widthText,27,accent,{text:style===4?'LARGE FORMAT • SOUVENIR':'CINEMA • SOUVENIR',size:17,spacing:3,weight:700}),
    layer('text','Movie title',left,headingY,widthText,121,ink,{text:show.title,field:'title',font,size:[68,90,78,64,88,70,70,81,88,56][style],weight:700}),
    layer('text','Subtitle',left,219,widthText,18,ink,{text:'',size:15}),
    layer('text','Theatre',left,236,widthText,40,ink,{text:show.theatre||'',field:'theatre',size:24,weight:600}),
    layer('text','Screening date',left,285,Math.min(widthText,250),28,ink,{text:show.date||'',field:'date',size:20}),
    layer('text','Screening time',left,322,Math.min(widthText,250),28,ink,{text:show.time||'',field:'time',size:19}),
    layer('text','Auditorium',left+Math.min(250,widthText*.54),285,Math.max(40,widthText*.46),28,ink,{text:show.screen||'',field:'screen',size:19}),
    layer('text','Screening format',left+Math.min(250,widthText*.54),322,Math.max(40,widthText*.46),28,accent,{text:show.format||'',field:'format',size:19}),
  )
  const stubX = style===7 ? 1000 : style===6 || style===9 ? 1055 : right+8
  const stubWidth=1200-stubX
  layers.push(
    layer('rect','Barcode section',stubX,0,stubWidth,400,style===7?bg:accent,{opacity:style===7?.92:.13}),
    layer('line','Perforation',stubX,0,1,400,accent,{dash:true,stroke:2}),
    layer('text','Seats',stubX+12,115,stubWidth-24,90,ink,{text:show.seats||'',field:'seats',size:19,align:'center'}),
    layer('barcode','Decorative barcode',stubX+14,245,stubWidth-28,72,ink),
    layer('text','Commemorative designation',15,375,Math.max(300,left+280),17,ink,{text:'COMMEMORATIVE • NO ADMISSION',size:13,spacing:1.6}),
  )
  if ([0,3,5,6,8].includes(style)) layers.push(layer('border','Border',9,9,1182,382,accent,{stroke:style===6?6:2}))
  return {id:uid(),screening:show.id,name,width,height,template:style,layers}
}
const measure = document.createElement('canvas').getContext('2d')!
export function typography(l:Layer) {
  let size = l.size || 28
  const spacing = l.spacing || 0, line = l.line || 1.03
  let lines:string[]=[]
  for (;size>4;size--) {
    measure.font = (l.weight||400)+' '+size+'px "'+(l.font||'Arial')+'"'
    const fits=(text:string)=>measure.measureText(text).width+Math.max(0,text.length-1)*spacing <= l.w
    lines=[]
    for (const paragraph of String(l.text||'').split('\n')) {
      let part=''
      for (const word of paragraph.split(/\s+/)) {
        if (part && !fits(part+' '+word)) {lines.push(part);part=''}
        part += (part?' ':'')+word
      }
      lines.push(part)
    }
    if (lines.every(fits) && size+(lines.length-1)*size*line<=l.h) break
  }
  const inkWidth=Math.min(l.w,Math.max(0,...lines.map(part=>measure.measureText(part).width+Math.max(0,part.length-1)*spacing)))
  return {size, lines, spacing, line, inkWidth}
}

export function photoBounds(l:Layer) {
  const {w,h}=l
  const ratio=l.photoRatio
  const zoom=l.imageZoom||1
  if(!ratio)return {x:(w-w*zoom)/2+(l.offsetX||0),y:(h-h*zoom)/2+(l.offsetY||0),width:w*zoom,height:h*zoom}
  const scale=(l.fit==='fit'?Math.min:Math.max)(w/ratio,h)*zoom
  const width=ratio*scale,height=scale
  const travelX=Math.abs(width-w)/2,travelY=Math.abs(height-h)/2
  return {x:(w-width)/2+travelX*(l.cropX||0)*(l.flipX?-1:1),y:(h-height)/2+travelY*(l.cropY||0)*(l.flipY?-1:1),width,height,travelX,travelY}
}

export function Ticket({design, prefix, selected, embedded={}, onLayer, onResize, guides}:{
  design:Design;prefix:string;selected?:string;embedded?:Record<string,string>;
  onLayer?:(e:React.PointerEvent,id:string)=>void;onResize?:(e:React.PointerEvent,id:string)=>void;guides?:{x?:number;y?:number}
}) {
  const scaleX=design.width/design.height/3
  const canvasWidth=1200*scaleX
  const layers=design.layers.map<Layer>(l=>({...l,x:l.x*scaleX,w:l.w*scaleX,offsetX:(l.offsetX||0)*scaleX}))
  const active=layers.find(l=>l.id===selected && !l.hidden)
  return <svg role="img" aria-label="Ticket design" className="ticket" data-ticket={prefix} xmlns="http://www.w3.org/2000/svg" viewBox={'0 0 '+canvasWidth+' 400'} preserveAspectRatio="none" style={{aspectRatio:design.width+'/'+design.height}}>
    <defs>{embedded.__fonts && <style>{embedded.__fonts}</style>}</defs>
    {layers.filter(l=>!l.hidden).map(l=>{
      const id=prefix+l.id
      const gradient=l.mode==='gradient'||l.gradient
      const fill=gradient?'url(#'+id+'g)':l.color
      const {w,h}=l
      const text=l.kind==='text'?typography(l):null
      const fontX=l.align==='center'?w/2:l.align==='right'?w:0
      const photo=l.kind==='image'?photoBounds(l):null
      const effect=l.textEffect || (l.shadow?'shadow':l.outline?'outline':'none')
      const effectColor=l.effectColor||'#171717'
      const strength=l.effectStrength??.65
      const glow=effect==='fade'&&text&&text.lines.some(Boolean)
      const inkLeft=text?(l.align==='center'?fontX-text.inkWidth/2:l.align==='right'?fontX-text.inkWidth:0):0
      return <g key={l.id} data-layer={l.id} transform={'translate('+l.x+' '+l.y+') rotate('+(l.rotation||0)+' '+w/2+' '+h/2+')'}
        opacity={l.opacity??1} onPointerDown={onLayer&&((e)=>onLayer(e,l.id))} style={{cursor:onLayer && !l.locked?'move':undefined}}>
        <defs>
          {gradient&&<linearGradient id={id+'g'} x2="100%" y2={l.kind==='rect'?'0%':'100%'}><stop stopColor={l.color}/><stop offset="100%" stopColor={l.color2||l.color} stopOpacity={l.kind==='rect'?0:1}/></linearGradient>}
          <clipPath id={id+'c'}>{l.mask==='ellipse'?<ellipse cx={w/2} cy={h/2} rx={w/2} ry={h/2}/>:<rect width={w} height={h} rx={l.radius||0}/>}</clipPath>
          {l.kind==='image'&&<filter id={id+'f'} x="-40%" y="-40%" width="180%" height="180%" colorInterpolationFilters="sRGB">
            <feColorMatrix type="saturate" values={String(l.saturate??1)}/>
            <feComponentTransfer>{['R','G','B'].map(channel=>{
              const Tag=('feFunc'+channel) as 'feFuncR'
              return <Tag key={channel} type="linear" slope={(l.brightness??1)*(l.contrast??1)} intercept={.5-.5*(l.contrast??1)}/>
            })}</feComponentTransfer><feGaussianBlur stdDeviation={l.blur||0}/>
          </filter>}
          {l.vignette&&<radialGradient id={id+'v'}><stop offset=".3" stopColor="#000000" stopOpacity="0"/><stop offset="1" stopColor="#000000" stopOpacity=".8"/></radialGradient>}
          {l.kind==='texture'&&<filter id={id+'grain'}><feTurbulence type="fractalNoise" baseFrequency=".78" numOctaves="3" stitchTiles="stitch"/></filter>}
          {glow&&<radialGradient id={id+'textfade'}><stop offset=".4" stopColor={effectColor} stopOpacity={strength}/><stop offset="1" stopColor={effectColor} stopOpacity="0"/></radialGradient>}
          {effect==='shadow'&&l.textEffect&&<filter id={id+'textshadow'} x="-100%" y="-100%" width="300%" height="300%"><feDropShadow dx="0" dy="2" stdDeviation={l.effectBlur??3} floodColor={effectColor} floodOpacity={strength}/></filter>}
        </defs>
        {(l.kind==='rect'|| (l.kind==='background'&&l.mode!=='transparent'))&&<rect width={w} height={h} rx={l.radius||0} fill={fill}/>}
        {l.kind==='ellipse'&&<ellipse cx={w/2} cy={h/2} rx={w/2} ry={h/2} fill={fill}/>}
        {l.kind==='texture'&&<rect width={w} height={h} fill={fill} filter={'url(#'+id+'grain)'}/>}
        {l.kind==='border'&&<rect width={w} height={h} rx={l.radius||0} fill="none" stroke={fill} strokeWidth={l.stroke||2}/>}
        {l.kind==='line'&&<line x1="0" y1="0" x2={w<=scaleX?0:w} y2={h<=1?0:h} stroke={fill} strokeWidth={l.stroke||2} strokeDasharray={l.dash?'5 6':undefined}/>}
        {l.kind==='barcode'&&Array.from({length:33},(_,i)=><rect key={i} fill={fill} x={i*w/33} width={(i*7%5+2)*w/220} height={h}/>)}
        {l.kind==='image'&&<g clipPath={'url(#'+id+'c)'}>
          {l.src&&photo?<image href={embedded[l.src]||l.src} x={photo.x} y={photo.y}
            width={photo.width} height={photo.height} preserveAspectRatio={l.fit==='fit'?'xMidYMid meet':'xMidYMid slice'}
            filter={'url(#'+id+'f)'} transform={'translate('+(l.flipX?w:0)+' '+(l.flipY?h:0)+') scale('+(l.flipX?-1:1)+' '+(l.flipY?-1:1)+')'}/>
          :l.placeholder&&<><rect width={w} height={h} fill={fill} opacity=".16"/><path d={'M0 '+h+' L'+w+' 0 M0 '+h*.74+' L'+w*.74+' 0 M'+w*.26+' '+h+' L'+w+' '+h*.26} stroke={fill} opacity=".25"/></>}
          {gradient&&<rect width={w} height={h} fill={fill}/>}
          {l.vignette&&<rect width={w} height={h} fill={'url(#'+id+'v)'}/>}
        </g>}
        {glow&&<rect x={inkLeft-text.size*1.1} y={-text.size*.63} width={text.inkWidth+text.size*2.2} height={text.size*(2.25+(text.lines.length-1)*text.line)} fill={'url(#'+id+'textfade)'} pointerEvents="none"/>}
        {text&&<text x={fontX} y={text.size*.89} fill={fill} fontFamily={l.font||'Arial'} fontSize={text.size} fontWeight={l.weight||400} letterSpacing={text.spacing}
          textAnchor={l.align==='center'?'middle':l.align==='right'?'end':'start'} stroke={effect==='outline'||(!l.textEffect&&l.outline)?effectColor:undefined} strokeOpacity={l.textEffect?strength:undefined} strokeWidth={l.outline??(effect==='outline'?2:0)} paintOrder="stroke" style={{filter:effect==='shadow'?(l.textEffect?'url(#'+id+'textshadow)':'drop-shadow(2px 3px 3px #000a)'):undefined}}>
          {text.lines.map((part,i)=><tspan key={i} x={fontX} dy={i?text.size*text.line:0}>{part}</tspan>)}</text>}
        {onLayer&&!['background','border'].includes(l.kind)&&<rect width={w} height={h} fill="transparent" pointerEvents="all"/>}
      </g>
    })}
    {guides?.x!=null&&<path d={'M'+guides.x*scaleX+' 0 V400'} stroke="#f05e43" pointerEvents="none"/>}
    {guides?.y!=null&&<path d={'M0 '+guides.y+' H'+canvasWidth} stroke="#f05e43" pointerEvents="none"/>}
    {active&&<g transform={'translate('+active.x+' '+active.y+') rotate('+(active.rotation||0)+' '+active.w/2+' '+active.h/2+')'}>
      <rect width={active.w} height={active.h} fill="none" stroke="#f05e43" strokeWidth="2" pointerEvents="none"/>
      {!active.locked&&<rect x={active.w-7} y={active.h-7} width="14" height="14" fill="#fff" stroke="#f05e43" style={{cursor:'nwse-resize'}} onPointerDown={e=>onResize?.(e,active.id)}/>}
    </g>}
  </svg>
}
