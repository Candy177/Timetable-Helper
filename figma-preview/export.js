const pages = ['requests','accounts','profile']
const devices = [['laptop',1440,900],['phone',390,844]]
const status = document.querySelector('#status')
const xml = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')

function vectorize(win, width, viewportHeight) {
  const doc = win.document
  const height = Math.max(viewportHeight, doc.documentElement.scrollHeight, doc.body.scrollHeight)
  const ctx = doc.createElement('canvas').getContext('2d', {willReadFrequently:true})
  const colors = new Map()
  function color(c) {
    if (!c || c === 'transparent' || c === 'rgba(0, 0, 0, 0)') return 'none'
    if (!colors.has(c)) {
      ctx.canvas.width=1; ctx.canvas.height=1
      ctx.fillStyle=c; ctx.fillRect(0,0,1,1)
      const [r,g,b,a]=ctx.getImageData(0,0,1,1).data
      colors.set(c,a ? `rgba(${r},${g},${b},${(a/255).toFixed(3)})` : 'none')
    }
    return colors.get(c)
  }
  const out = []
  const rect = (x,y,w,h,fill,r=0,stroke='none',sw=0) => {
    if(w>0 && h>0 && (fill!=='none' || sw)) out.push(`<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" rx="${Math.max(0,r).toFixed(2)}" fill="${xml(fill)}" stroke="${xml(stroke)}" stroke-width="${sw}"/>`)
  }
  function icon(el, b, s) {
    const size = parseFloat(s.fontSize)
    const text = el.textContent.trim()
    const scale=2, pad=2
    ctx.canvas.width=Math.ceil((b.width+pad*2)*scale)
    ctx.canvas.height=Math.ceil((b.height+pad*2)*scale)
    ctx.scale(scale,scale)
    ctx.font=`${s.fontWeight} ${size}px ${s.fontFamily}`
    ctx.textBaseline='middle'; ctx.fillStyle=color(s.color)
    ctx.fillText(text,pad,b.height/2+pad)
    const {data}=ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height)
    const cw=ctx.canvas.width, ch=ctx.canvas.height
    let d=''
    for(let y=0;y<ch;y++) {
      let start=-1
      for(let x=0;x<=cw;x++) {
        const on=x<cw && data[(y*cw+x)*4+3]>110
        if(on && start<0) start=x
        if(!on && start>=0) {
          d+=`M${(b.x-pad+start/scale).toFixed(1)} ${(b.y-pad+y/scale).toFixed(1)}h${((x-start)/scale).toFixed(1)}v0.5h-${((x-start)/scale).toFixed(1)}z`
          start=-1
        }
      }
    }
    if(d) out.push(`<path d="${d}" fill="${xml(color(s.color))}"/>`)
  }
  function textNode(n, s) {
    if(!n.textContent.trim()) return
    const range=doc.createRange(), text=n.textContent
    let lines=[], line=null
    for(let i=0;i<text.length;i++) {
      range.setStart(n,i); range.setEnd(n,i+1)
      const b=range.getBoundingClientRect()
      if(!b.width || !b.height) continue
      if(!line || Math.abs(line.y-b.y)>2) {
        line={x:b.x,y:b.y,w:b.width,h:b.height,text:''}; lines.push(line)
      }
      line.x=Math.min(line.x,b.x)
      line.right=Math.max(line.right ?? 0,b.right)
      line.text+=text[i]
    }
    const size=parseFloat(s.fontSize)
    ctx.font=`${s.fontWeight} ${size}px ${s.fontFamily}`
    const m=ctx.measureText('Hg')
    const ascent=m.fontBoundingBoxAscent || size*.8
    const descent=m.fontBoundingBoxDescent || size*.2
    for(const l of lines) {
      if(l.x>width || l.y>height || l.y+l.h<0) continue
      let str=l.text
      if(s.textTransform==='uppercase') str=str.toUpperCase()
      const baseline=l.y+(l.h-ascent-descent)/2+ascent
      out.push(`<text x="${l.x.toFixed(2)}" y="${baseline.toFixed(2)}" font-family="${xml(s.fontFamily.replaceAll('"',''))}" font-size="${size}" font-weight="${s.fontWeight}" fill="${xml(color(s.color))}" xml:space="preserve">${xml(str)}</text>`)
    }
  }
  function visit(el) {
    if(el.nodeType!==1) return
    const s=win.getComputedStyle(el), b=el.getBoundingClientRect()
    if(s.display==='none' || s.visibility==='hidden' || Number(s.opacity)===0 || ['SCRIPT','STYLE','LINK'].includes(el.tagName)) return
    if(b.width && b.height && b.x<width && b.right>0 && b.y<height && b.bottom>0) {
      const fill=color(s.backgroundColor), r=parseFloat(s.borderTopLeftRadius)||0
      rect(b.x,b.y,b.width,b.height,fill,Math.min(r,b.width/2,b.height/2))
      const sw=parseFloat(s.borderTopWidth)||0
      if(sw && s.borderTopStyle!=='none') rect(b.x+sw/2,b.y+sw/2,b.width-sw,b.height-sw,'none',Math.min(r,b.width/2,b.height/2),color(s.borderTopColor),sw)
      else {
        const bottom=parseFloat(s.borderBottomWidth)||0, end=parseFloat(s.borderRightWidth)||0
        if(bottom) rect(b.x,b.bottom-bottom,b.width,bottom,color(s.borderBottomColor))
        if(end) rect(b.right-end,b.y,end,b.height,color(s.borderRightColor))
      }
      if(el.classList.contains('material-symbols-outlined')) { icon(el,b,s); return }
      if(el.tagName==='INPUT' || el.tagName==='SELECT' || el.tagName==='TEXTAREA') {
        const val=el.value || el.placeholder
        if(val) out.push(`<text x="${(b.x+(parseFloat(s.paddingLeft)||0)).toFixed(2)}" y="${(b.y+b.height/2+parseFloat(s.fontSize)*.34).toFixed(2)}" font-family="Arial" font-size="${parseFloat(s.fontSize)}" fill="${xml(color(el.value?s.color:win.getComputedStyle(el,'::placeholder').color))}">${xml(val)}</text>`)
        return
      }
      if(el.tagName.toLowerCase()==='svg') { out.push(`<g transform="translate(${b.x},${b.y})">${el.outerHTML}</g>`); return }
    }
    for(const child of el.childNodes) {
      if(child.nodeType===3) textNode(child,s)
      else if(child.nodeType===1) visit(child)
    }
  }
  rect(0,0,width,height,color(win.getComputedStyle(doc.body).backgroundColor))
  visit(doc.body)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${out.join('')}</svg>`
}

async function run() {
  const files=[]
  for(const [device,w,h] of devices) for(const page of pages) {
    status.textContent=`Rendering ${page} · ${device}`
    const frame=document.createElement('iframe')
    frame.style.cssText=`position:absolute;left:-20000px;top:0;width:${w}px;height:${h}px;border:0`
    frame.src=`./?page=${page}`
    const loaded=new Promise((resolve,reject)=>{frame.onload=resolve;frame.onerror=reject})
    document.body.append(frame); await loaded
    await frame.contentDocument.fonts.ready
    await new Promise(r=>setTimeout(r,500))
    if(!frame.contentDocument.querySelector('#root')?.children.length) throw Error('Empty page '+page)
    const svg=vectorize(frame.contentWindow,w,h)
    files.push({name:`${page.toLowerCase()}-${device}.svg`, content:svg})
    frame.remove()
  }
  const link=document.createElement('a')
  link.textContent='Download UniSchedule Figma boards'
  link.href=URL.createObjectURL(makeZip(files))
  link.download='UniSchedule-figma-boards.zip'
  document.body.append(link)
  status.textContent='Finished: '+files.length+' boards ready.'
}
function makeZip(files) {
  const enc=new TextEncoder(), chunks=[], central=[]
  let offset=0, centralSize=0
  const table=Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++) n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0})
  const crc=b=>{let c=0xffffffff;for(const x of b)c=table[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0}
  function header(size,signature) {
    const b=new Uint8Array(size), v=new DataView(b.buffer)
    v.setUint32(0,signature,true)
    return [b,v]
  }
  for(const f of files) {
    const name=enc.encode(f.name), data=enc.encode(f.content), sum=crc(data)
    const [local,l]=header(30,0x04034b50)
    l.setUint16(4,20,true); l.setUint32(14,sum,true); l.setUint32(18,data.length,true); l.setUint32(22,data.length,true); l.setUint16(26,name.length,true)
    const [entry,c]=header(46,0x02014b50)
    c.setUint16(4,20,true); c.setUint16(6,20,true); c.setUint32(16,sum,true); c.setUint32(20,data.length,true); c.setUint32(24,data.length,true); c.setUint16(28,name.length,true); c.setUint32(42,offset,true)
    chunks.push(local,name,data); central.push(entry,name)
    offset+=local.length+name.length+data.length; centralSize+=entry.length+name.length
  }
  const [end,e]=header(22,0x06054b50)
  e.setUint16(8,files.length,true); e.setUint16(10,files.length,true); e.setUint32(12,centralSize,true); e.setUint32(16,offset,true)
  return new Blob([...chunks,...central,end],{type:'application/zip'})
}
run().catch(e=>{status.textContent=String(e)})
