function createTrackRoll(onSeek,onEdit){
  const root=document.getElementById('tr-roll');
  const get=selector=>root.querySelector(selector);
  const canvas=get('#tr-grid'), ctx=canvas.getContext('2d',{alpha:false});
  const rail=get('#tr-rail'), ruler=get('#tr-ruler'), tip=get('#tr-tip');
  const barText=get('#tr-bar'), beatText=get('#tr-beat');
  const dots=root.querySelectorAll('.tr-count i'), zooms=root.querySelectorAll('[data-bars]');
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const names={
    archug:'Bass fill',arcoil:'Opening 303',arclank:'Metal',arroll:'Low roll',arreply:'Double hit',arinhale:'Inhale',
    aracid:'303 lead',arbite:'Answer',arvoice:'Speech',archoir:'Choir',
    arstack:'Brass',arveil:'Pad',arbase:'Drop bass',arhold:'Drone',
    arkick:'Kick',arhat:'Hat',arsnap:'Snare',arsky:'Wash',arrise:'Riser',arimpact:'Impact'
  };
  const tracks=[
    ['303','#ff653d'],['Reply','#ffa465'],['Voices','#ec9bad'],['Chords','#cbb2ee'],
    ['Bass','#71daca'],['Kick','#ffeece'],['Drums','#ffbe55'],['FX','#86c8eb']
  ].map(([name,color])=>{
    const row=document.createElement('div');
    row.className='tr-label';
    row.style.setProperty('--tr-ink',color);
    row.textContent=name;
    row.appendChild(document.createElement('i'));
    rail.appendChild(row);
    return {row,color,notes:[],level:-1};
  });
  let bar=240/145,pickup=0,duration=0,bars=4,time=0,lastBeat=null;
  let w=0,h=0,top=0,rh=0,scale=0,head=0,dpr=1,left=0,mouse=null;
  let fade,glow,tipW=0,tipH=0,hovered=null;
  const noteNames=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
  function lane(key){
    switch(key){
      case 'arcoil':case 'aracid':return 0;
      case 'arreply':case 'arbite':return 1;
      case 'arinhale':case 'arvoice':case 'archoir':return 2;
      case 'arveil':case 'arstack':return 3;
      case 'archug':case 'arroll':case 'arbase':case 'arhold':return 4;
      case 'arkick':return 5;
      case 'arclank':case 'arhat':case 'arsnap':return 6;
      default:return 7;
    }
  }
  function load(score){
    bar=Number(score.bar)>0?Number(score.bar):240/145;
    pickup=Math.max(0,Number(score.pickup)||0);
    duration=Math.max(0,Number(score.duration)||0);
    for(const tr of tracks){
      tr.notes=[];tr.low=Infinity;tr.high=-Infinity;tr.max=.001;
    }
    for(let i=0;i<score.events.length;i++){
      const e=score.events[i],start=+e[0],key=e[2];
      if(e[1]!=='/s_new'||key==='ar_mix'||!Number.isFinite(start))continue;
      let amp=.2,freq=0,gate=0,attack=0;
      for(let j=6;j<e.length-1;j+=2){
        if(e[j]==='freq')freq=+e[j+1]||0;
        if(e[j]==='amp')amp=Math.abs(+e[j+1])||0;
        if(e[j]==='dur')gate=+e[j+1]||0;
        if(e[j]==='atk')attack=+e[j+1]||0;
      }
      const len=Math.max(.001,Number(score.lengths?.[i]??(gate+attack||bar/(key==='arkick'?4:16)))||.001);
      const idx=lane(key),tr=tracks[idx];
      const pitch=freq>0?69+12*Math.log2(freq/440):null;
      if(pitch!==null){
        tr.low=Math.min(tr.low,pitch);
        tr.high=Math.max(tr.high,pitch);
      }
      tr.max=Math.max(amp,tr.max);
      tr.notes.push({start,end:start+len,key,pitch,amp});
    }
    tracks.forEach((tr,i)=>{
      tr.notes.sort((a,b)=>a.start-b.start||b.end-a.end);
      const middle=(tr.high+tr.low)*.5,span=Math.max(10,tr.high-tr.low);
      let bound=-Infinity;
      for(const n of tr.notes){
        // Prefix end times keep sustained notes in view even after many shorter onsets.
        n.bound=bound=Math.max(bound,n.end);
        n.power=Math.sqrt(n.amp/tr.max);
        n.y=.5;
        if(i<5&&n.pitch!==null)n.y=.5-(n.pitch-middle)/span;
        if(i===2)n.y=n.key==='arvoice'?.92:n.y*.62;
        if(i===6)n.y=n.key==='arhat'?.22:.78;
        if(i===7)n.y=({arrise:.08,arsky:.5,arimpact:.92})[n.key]??.5;
      }
    });
    lastBeat=null;
    canvas.setAttribute('aria-valuemax',String(duration));
    time=clamp(time,0,duration);
    paint();
  }
  function resize(){
    const rect=canvas.getBoundingClientRect();
    w=rect.width;h=rect.height;
    if(!w||!h)return;
    dpr=window.devicePixelRatio||1;
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
    top=ruler.getBoundingClientRect().height;rh=(h-top)/tracks.length;
    head=Math.round(w*.25*dpr)/dpr;
    fade=ctx.createLinearGradient(0,0,head,0);
    fade.addColorStop(0,'#151414c2');fade.addColorStop(1,'#15141424');
    glow=ctx.createLinearGradient(head-12,0,head+12,0);
    glow.addColorStop(0,'#ff623800');glow.addColorStop(.5,'#ff62381e');glow.addColorStop(1,'#ff623800');
    paint();
  }
  function position(){
    const beat=Math.floor(4*(time-pickup+.000001)/bar);
    canvas.setAttribute('aria-valuenow',String(+time.toFixed(3)));
    if(beat===lastBeat)return;
    lastBeat=beat;
    const number=Math.floor(beat/4)+1,slot=(beat%4+4)%4;
    barText.parentNode.firstChild.nodeValue=beat<0?'':'Bar ';
    barText.textContent=beat<0?'Pickup':String(number).padStart(3,'0');
    beatText.textContent=String(slot+1);
    dots.forEach((d,i)=>d.classList.toggle('tr-now',i===slot));
    canvas.setAttribute('aria-valuetext',(beat<0?'Pickup':'Bar '+number)+', beat '+(slot+1));
  }
  function grid(){
    ctx.fillStyle='#151414';ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#191717';
    for(let i=1;i<tracks.length;i+=2)ctx.fillRect(0,top+i*rh,w,rh);
    ctx.fillStyle='#262220';ctx.fillRect(0,0,w,top);
    ctx.fillStyle='#ffffff0f';
    for(let i=0;i<tracks.length;i++)ctx.fillRect(0,top+i*rh,w,1);
    const bw=bar*scale,sub=bw>=240?16:bw>=118?8:bw>=47?4:1;
    const first=Math.max(Math.ceil(-pickup*sub/bar-1e-5),Math.floor((left-pickup)*sub/bar));
    const last=Math.min(Math.ceil(((left-pickup)/bar+bars)*sub),Math.floor((duration-pickup)*sub/bar));
    ctx.font='500 10px "SFMono-Regular",Consolas,monospace';
    ctx.textBaseline='middle';
    for(let i=first;i<=last;i++){
      const x=Math.round((pickup+i*bar/sub-left)*scale*dpr)/dpr;
      const isBar=i%sub===0,isBeat=i*4%sub===0;
      ctx.fillStyle=isBar?'#d1ac924c':isBeat?'#c8b19927':'#c3a99313';
      ctx.fillRect(x,isBar?0:top,1,h);
      if(isBar){
        const number=1+i/sub;
        ctx.fillStyle=number===Math.floor(lastBeat/4)+1?'#ffeece':'#bcb0a2';
        if(bw>=34||number%2)ctx.fillText(String(number),x+5,top*.49);
      }else if(isBeat){
        ctx.fillStyle='#d5bb9d6e';ctx.fillRect(x,top-5,1,5);
      }
    }
    ctx.fillStyle='#0c090972';
    if(left<0)ctx.fillRect(0,0,-left*scale,h);
    if(left+bars*bar>duration)ctx.fillRect((duration-left)*scale,0,w,h);
  }
  function notes(){
    let hit=null,best=Infinity;
    const right=left+bars*bar;
    for(let i=0;i<tracks.length;i++){
      const tr=tracks[i],list=tr.notes;
      const y0=top+i*rh,thick=i===5?9:i===4?6:i===0||i===6?5:4;
      let lo=0,hi=list.length,power=0;
      while(lo<hi){
        const mid=(lo+hi)>>1;
        if(list[mid].bound<left)lo=mid+1;else hi=mid;
      }
      ctx.fillStyle=tr.color;
      for(let j=lo;j<list.length;j++){
        const n=list[j];
        if(n.start>right)break;
        if(n.end<left)continue;
        const x=(n.start-left)*scale,end=(n.end-left)*scale;
        const width=Math.max(2,end-x-Math.min(1.7,(end-x)*.12));
        const y=y0+6+n.y*(rh-12);
        const active=n.start<=time+1e-8&&time<n.end-1e-8;
        if(active)power=Math.max(power,n.power);
        if(mouse&&mouse.y>y0&&mouse.y<y0+rh){
          const dx=Math.max(0,x-mouse.x,mouse.x-x-width),dy=Math.abs(mouse.y-y);
          const distance=dx*dx+dy*dy;
          if(distance<best&&dx<=4&&dy<=6){best=distance;hit=n}
        }
        if(active){
          ctx.globalAlpha=.16;ctx.fillRect(x-1,y-thick*.5-2,width+2,thick+4);
        }
        ctx.globalAlpha=active?1:.27+.65*n.power;
        ctx.fillRect(x,y-thick*.5,width,thick);
        if(width>=5){
          ctx.globalAlpha=active?.9:.2+.27*n.power;ctx.fillStyle='#fff';
          ctx.fillRect(x,y-thick*.5,active?2:1,thick);
          if(active)ctx.fillRect(x,y-thick*.5,width,1);
          ctx.fillStyle=tr.color;
        }
      }
      ctx.globalAlpha=1;
      const level=Math.ceil(power*4);
      if(tr.level!==level){
        tr.level=level;
        tr.row.classList.toggle('tr-active',level>0);
        tr.row.style.setProperty('--tr-level',level*25+'%');
      }
    }
    return hit;
  }
  function hover(hit){
    const t=hit?hit.start:clamp(left+mouse.x/scale,0,duration);
    const seconds=Math.round(t*10)/10;
    const timeLabel=Math.floor(seconds/60)+':'+(seconds%60).toFixed(1).padStart(4,'0');
    let desc='Seek';
    if(hit){
      const midi=Math.round(hit.pitch);
      desc=names[hit.key]||hit.key;
      if(hit.pitch!==null&&hit.key!=='arvoice')desc+=' '+noteNames[(midi%12+12)%12]+(Math.floor(midi/12)-1);
    }
    const label=desc+' · '+timeLabel+(hit&&w>440?' · Shift-click to edit':'');
    if(tip.hidden||tip.textContent!==label){
      tip.hidden=false;tip.textContent=label;tipW=tip.offsetWidth;tipH=tip.offsetHeight;
    }
    const tx=clamp(mouse.x+12,0,w-tipW);
    const ty=mouse.y>tipH+14?mouse.y-tipH-10:mouse.y+12;
    tip.style.transform='translate('+Math.round(tx)+'px,'+Math.round(ty)+'px)';
    ctx.fillStyle='#ffe6c666';ctx.fillRect(mouse.x,0,1,h);
  }
  function paint(){
    if(!w||!h)return;
    position();
    scale=w/(bar*bars);left=time-head/scale;
    grid();
    const hit=notes();hovered=hit;
    ctx.fillStyle=fade;ctx.fillRect(0,top,head,h-top);
    ctx.fillStyle=glow;ctx.fillRect(head-12,top,24,h-top);
    ctx.fillStyle='#ff6238';ctx.fillRect(head,top,1.5,h-top);
    ctx.beginPath();ctx.moveTo(head-4,top-6);ctx.lineTo(head+5.5,top-6);
    ctx.lineTo(head+.75,top+1);ctx.closePath();ctx.fill();
    if(mouse)hover(hit);
  }
  function draw(seconds){
    const t=clamp(+seconds||0,0,duration);
    if(time===t)return;
    time=t;paint();
  }
  function seek(t){if(duration)onSeek(clamp(t,0,duration))}
  zooms.forEach(button=>button.addEventListener('click',()=>{
    bars=+button.dataset.bars;
    zooms.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
    paint();
  }));
  canvas.addEventListener('click',e=>{
    if(!scale)return;
    const rect=canvas.getBoundingClientRect();
    mouse={x:e.clientX-rect.left,y:e.clientY-rect.top};paint();
    if(e.shiftKey && hovered && onEdit){
      const key=hovered.key;hide();onEdit(key);return;
    }
    const jump=hovered?hovered.start:left+mouse.x/scale;
    hide();seek(jump);
  });
  canvas.addEventListener('keydown',e=>{
    const delta=e.shiftKey?bar:bar/4;
    const keys={ArrowLeft:time-delta,ArrowRight:time+delta,ArrowUp:time+delta,ArrowDown:time-delta,Home:0,End:duration};
    if(Object.hasOwn(keys,e.key)){e.preventDefault();seek(keys[e.key])}
  });
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerType==='touch')return;
    mouse={x:e.offsetX,y:e.offsetY};paint();
  });
  function hide(){if(mouse){mouse=null;tip.hidden=true;paint()}}
  canvas.addEventListener('pointerleave',hide);
  canvas.addEventListener('pointercancel',hide);
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(resize).observe(canvas);
  window.addEventListener('resize',resize);
  resize();
  return {load,draw};
};

function createSynthEditor({sources,onApply,onHear,splitBank}) {
  const panel=document.getElementById('synth-editor')
  const el=id=>panel.querySelector('#sx-'+id)
  const code=el('code'), voice=el('voice'), nums=el('numbers'), ink=el('highlight')
  const apply=el('apply'), hear=el('hear'), revert=el('revert'), reset=el('reset')
  const load=el('load'), file=el('file'), save=el('save')
  const phase=el('state'), status=el('status'), bank=el('import'), counter=el('count')
  const families=[
    ['Opening',[
      ['arcoil','Opening 303','Try reducing p.sweep for a flatter filter movement, or scale p.cut to change the brightness.'],
      ['arroll','Low roll','Listen for the two low pulses under each offbeat. Set the grit level with p.bite.'],
      ['arclank','Metal hit','The short high G on the second offbeat comes from a saturated square wave.'],
      ['archug','Bass fills','These low accents answer the metallic hit. Change the cutoff to move the resonant peak.'],
      ['arreply','Double hit','Two short filtered replies follow beat three. Move the vowel filter with p.cut.'],
      ['arinhale','Choir pickup','Listen for the voices swelling into the next downbeat.']
    ]],
    ['Acid',[
      ['aracid','303 lead','Listen for the filter opening on the drop. Scale p.cut down for a darker tone, or change rq to adjust the resonance.'],
      ['arbite','Acid answer','The shorter synth phrases answer the lead. Listen for them in the second half of the drop.']
    ]],
    ['Drums & bass',[
      ['arkick','Kick','Try changing 330 to 210 in the pitch envelope for a softer attack.'],
      ['arbase','Drop bass','The drop uses the same low roll as the opening. Edits here affect only the drop.'],
      ['arhat','Hi-hat','An offbeat hat cuts through the kick and bass. Try lowering the filter cutoff.'],
      ['arsnap','Snare','Follow the snare roll as it builds behind the chords.'],
      ['arhold','Sub drone','Listen under the pad for a sustained low tone in the break.']
    ]],
    ['Voices & chords',[
      ['arvoice','Speech','Listen to the spoken line in the break. A small change in playback speed shifts its pitch and timing.'],
      ['archoir','Choir','Short vowel sounds cut through the break. Try moving a filter frequency to change the vowel.'],
      ['arstack','Brass chords','Layered saw waves spread the chords across the stereo field.'],
      ['arveil','Shadow pad','Listen for the long, hazy notes behind the spoken line.']
    ]],
    ['Transitions & mix',[
      ['arsky','Noise wash','Listen for a wash of filtered noise leading into the break.'],
      ['arrise','Pitch riser','A rising pitch leads into the drop. Try slowing the initial bend.'],
      ['arimpact','Impact','The cymbal and low boom mark the start of the break.'],
      ['ar_mix','Master mix','This affects the whole track. Keep the final limiter and start with small changes.']
    ]]
  ]
  const owns=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k)
  const original={...sources}, applied={...sources}, drafts={...sources}
  const items=new Map(), feedback=new Map(), positions=new Map()
  let selected, busy=false, escapeTab=false
  function group(label,rows){
    const block=document.createElement('optgroup')
    block.label=label
    for(const [name,title,hint] of rows){
      if(!owns(original,name))continue
      const option=document.createElement('option')
      option.value=name
      block.append(option)
      items.set(name,{option,title,hint})
    }
    if(block.children.length)voice.append(block)
  }
  for(const [label,rows] of families)group(label,rows)
  group('Other',Object.keys(original).filter(name=>!items.has(name)).map(name=>[name,name,'Keep the control names and output routing.']))
  const names=[...items.keys()]
  const dirty=name=>drafts[name]!==applied[name]
  function report(target,info={}){
    if(target.textContent!==(info.text||''))target.textContent=info.text||''
    target.toggleAttribute('data-error',!!info.error)
  }
  function update(){
    let n=0
    for(const [name,{option,title}] of items){
      const changed=dirty(name)
      const label=title+'  ·  '+name+(changed?'  •':'')
      if(option.textContent!==label)option.textContent=label
      if(changed)n++
    }
    counter.textContent=n?n+' draft'+(n>1?'s':''):names.length+' synths'
    counter.toggleAttribute('data-dirty',n>0)
    const changed=dirty(selected)
    const current=changed?'Draft':'Applied'
    if(phase.textContent!==current)phase.textContent=current
    phase.toggleAttribute('data-dirty',changed)
    revert.disabled=busy||!changed
    reset.disabled=busy||drafts[selected]===original[selected]
    apply.disabled=busy||!changed
    hear.disabled=save.disabled=load.disabled=busy
    report(status,feedback.get(selected)||{text:changed?'Apply to hear your changes.':'Edit the source below to shape the sound.'})
  }
  // The text area owns editing, selection and scrolling. A read-only copy paints the tokens.
  const tokens=/\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|\x60(?:\\.|[^\x60\\])*\x60?|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_$][\w$]*/g
  function sync(){
    nums.style.transform='translateY('+(-code.scrollTop)+'px)'
    ink.style.transform='translate('+(-code.scrollLeft)+'px,'+(-code.scrollTop)+'px)'
  }
  function paint(){
    const text=code.value
    const lines=text.split('\n').length
    nums.textContent=Array.from({length:lines},(_,i)=>i+1).join('\n')
    code.classList.remove('sx-painted')
    ink.replaceChildren()
    if(text.length<80000){
      const fragment=document.createDocumentFragment()
      let last=0
      for(const token of text.matchAll(tokens)){
        const word=token[0]
        const kind=word[0]==='/'?'c':/^["'\x60]/.test(word)?'s':
          /^[.\d]/.test(word)?'n':/^(const|let|var|true|false|if|else|function|return|for|of|new|null)$/.test(word)?'k':
          /^\s*\(/.test(text.slice(token.index+word.length,token.index+word.length+16))?'f':''
        if(!kind)continue
        const part=document.createElement('span')
        part.className='sx-'+kind
        part.textContent=word
        fragment.append(text.slice(last,token.index),part)
        last=token.index+word.length
      }
      fragment.append(text.slice(last))
      ink.append(fragment)
      code.classList.add('sx-painted')
    }
    sync()
  }
  function selectDraft(name){
    if(!items.has(name))return false
    if(selected===name)return true
    if(selected)positions.set(selected,[code.selectionStart,code.selectionEnd,code.scrollTop,code.scrollLeft])
    selected=name
    voice.value=name
    const {title,hint}=items.get(name)
    el('hint').textContent=hint
    code.setAttribute('aria-label',title+' JavaScript source')
    code.value=drafts[name]
    const [start,end,top,left]=positions.get(name)||[0,0,0,0]
    code.setSelectionRange(start,end)
    code.scrollTop=top
    code.scrollLeft=left
    paint()
    update()
    return true
  }
  function select(name){
    if(!items.has(name))return false
    panel.open=true
    selectDraft(name)
    panel.scrollIntoView({block:'start',behavior:'instant'})
    return true
  }
  voice.onchange=()=>selectDraft(voice.value)
  code.onscroll=sync
  function edit(){
    drafts[selected]=code.value
    feedback.delete(selected)
    paint()
    update()
  }
  code.oninput=edit
  function replace(text){
    code.value=text
    code.setSelectionRange(0,0)
    code.scrollTop=code.scrollLeft=0
    edit()
  }
  revert.onclick=()=>replace(applied[selected])
  reset.onclick=()=>replace(original[selected])
  code.onblur=()=>{escapeTab=false}
  code.onkeydown=e=>{
    if(e.isComposing)return
    if(e.key==='Escape'){escapeTab=true;return}
    const leave=escapeTab
    if(e.key!=='Shift')escapeTab=false
    if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){
      e.preventDefault();e.stopPropagation();apply.click()
      return
    }
    if(e.key!=='Tab'||leave||e.altKey||e.ctrlKey||e.metaKey)return
    e.preventDefault()
    const text=code.value,a=code.selectionStart,b=code.selectionEnd
    if(!e.shiftKey&&!text.slice(a,b).includes('\n')){
      code.setRangeText('  ',a,b,'end')
    }else{
      const start=a?text.lastIndexOf('\n',a-1)+1:0
      const end=b>a&&text[b-1]==='\n'?b-1:b
      const next=text.indexOf('\n',end)
      const stop=next<0?text.length:next
      const originalBlock=text.slice(start,stop)
      const lines=originalBlock.split('\n')
      const first=lines[0].length
      const edited=lines.map(line=>e.shiftKey?line.replace(/^(?: {1,2}|\t)/,''):'  '+line)
      const block=edited.join('\n')
      code.setRangeText(block,start,stop,'start')
      const pos=Math.max(start,a+edited[0].length-first)
      code.setSelectionRange(pos,Math.max(pos,b+block.length-originalBlock.length))
    }
    edit()
  }
  async function run(write){
    if(busy)return
    const name=selected,text=drafts[name]
    if(write&&!dirty(name))return
    busy=true
    feedback.set(name,{text:write?'Applying synth…':'Starting playback…'})
    update()
    try{
      const message=write?await onApply(name,text):await onHear(name)
      if(write)applied[name]=text
      if(drafts[name]===text){
        if(write)feedback.set(name,{text:message||'Synth applied.'})
        else feedback.delete(name)
      }
    }catch(error){
      if(drafts[name]===text)feedback.set(name,{text:error.message||String(error),error:true})
    }finally{
      busy=false
      update()
    }
  }
  apply.onclick=()=>run(true)
  hear.onclick=()=>run(false)
  save.onclick=()=>{
    const blob=new Blob([Object.values(applied).join('\n\n')+'\n'],{type:'text/javascript;charset=utf-8'})
    const link=document.createElement('a')
    link.href=URL.createObjectURL(blob)
    link.download='bleed-the-303-synths.js'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),3000)
    report(bank,{text:'Saved '+names.length+' applied synths. Drafts stay in this editor.'})
  }
  load.onclick=()=>file.click()
  file.onchange=async()=>{
    const input=file.files[0]
    file.value=''
    if(!input||busy)return
    busy=true
    report(bank,{text:'Reading bank…'})
    update()
    try{
      const parsed=await splitBank(await input.text())
      const keys=Object.keys(parsed)
      if(!keys.length)throw Error('No synths found. Choose a JavaScript synth bank.')
      for(const name of keys){
        if(!items.has(name))throw Error('Unknown synth “'+name+'”. Check the bank and try again.')
        if(typeof parsed[name]!=='string'||!parsed[name].trim())throw Error('Missing source for '+name+'.')
      }
      const conflicts=keys.filter(name=>dirty(name)&&drafts[name]!==parsed[name])
      if(conflicts.length&&!window.confirm('Replace '+conflicts.length+' unsaved draft'+(conflicts.length>1?'s':'')+' with this bank? Your applied sounds will stay the same.')){
        report(bank,{text:'Import cancelled. Your drafts are unchanged.'})
        return
      }
      for(const name of keys){
        drafts[name]=parsed[name]
        positions.delete(name)
        feedback.delete(name)
      }
      const changed=keys.filter(dirty)
      const target=changed.includes(selected)?selected:changed[0]||selected
      if(target===selected&&keys.includes(selected))replace(drafts[selected])
      else selectDraft(target)
      report(bank,{text:changed.length?
        'Loaded '+changed.length+' draft'+(changed.length>1?'s':'')+'. Select each marked synth (•) and choose Apply synth to hear it.':
        'Loaded bank. These sounds match the applied synths.'})
    }catch(error){
      report(bank,{text:error.message||String(error),error:true})
    }finally{
      busy=false
      update()
    }
  }
  selectDraft(names[0])
  // Reconcile a rejected load when an edit was made during pause.
  function rejectPatch(name,prior,error){
    applied[name]=prior
    feedback.set(name,{text:'The previous sound is still active. '+error.message,error:true})
    if(selected===name&&!panel.open)panel.open=true
    update()
  }
  function loaded(name){
    if(dirty(name))return
    feedback.set(name,{text:'Applied. This synth is loaded in the live engine.'})
    if(selected===name)update()
  }
  return {select,rejectPatch,loaded}
}

;
(() => {
  const el=id=>document.getElementById(id)
  const play=el('play'), path=el('timeline'), code=el('code'), original=code.value
  const markers=Array.from(document.querySelectorAll('nav button'))
  const params={...Acid303.defaults}
  const buffered = new URLSearchParams(location.search).get('engine') === 'buffered'
  if(location.protocol==='file:' || buffered)el('status').textContent='Ready · buffered'
  let source=original, engine, score, busy=false, playing=false, paused=false, seeking=false
  let cursor=0,lastPart=-1
  const mix=[
    ['kick','Kick',1.45,'Volume of the kick, including its initial click'],
    ['bass','Bass',1.5,'The descending pulse between kicks and the sub drone in the break'],
    ['layers','Unison',1.55,'Level of the layered saw voices'],
    ['drift','Detune',1.85,'Pitch spread between the stacked voices'],
    ['duck','Ducking',1,'How much the instruments and effects dip under each kick'],
    ['glue','Compression',1,'Linked stereo compression and soft saturation'],
    ['space','Delay + reverb',1.7,'Tempo-synced stereo repeats and reverb'],
    ['level','Output',1,'Master level before limiting']
  ]
  function status(s){el('status').textContent=s}
  function update(id,n){
    params[id]=n
    const input=el('c-'+id)
    input.value=n
    input.style.setProperty('--at',n/Number(input.max)*100+'%')
    el('v-'+id).value=Math.round(n*100)+'%'
    if (engine && engine.playing)engine.set(900,{[id]:n})
  }
  for(const [id,label,top,hint] of mix){
    const row=document.createElement('label')
    row.className='fader'
    row.title=hint
    row.innerHTML='<span class="row"><span>'+label+'</span><output id="v-'+id+'"></output></span><input aria-label="'+label+'" id="c-'+id+'" type="range" min="0" max="'+top+'" step=".01">'
    el('faders').append(row)
    update(id,params[id])
    el('c-'+id).oninput=e=>update(id,Number(e.target.value))
  }
  el('reset').onclick=()=>Object.entries(Acid303.defaults).forEach(([id,v])=>update(id,v))
  const format=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
  const bar=()=>score?.bar||preview.bar
  const barTime=(data,n)=>(data.pickup||0)+n*data.bar
  const chapterTime=(data,button)=>+button.dataset.bar?barTime(data,+button.dataset.bar):0
  function retime(t,from,to){
    // Keep a position inside the pickup distinct from beat one of bar one.
    const before=from.pickup||0
    if(t===0)return 0
    if(t<before)return t/before*(to.pickup||0)
    return barTime(to,(t-before)/from.bar)
  }
  const pending=new Map(), installed={...synthBank.sources}
  const masterParams=()=>({beat:bar()/4,...params})
  async function flushChanges(){
    for(const [name,{bytes,sourceText}] of pending){
      try{
        await engine.replaceSynth(name,bytes,masterParams())
        definitions[name]=bytes
        installed[name]=sourceText
        synthEditor.loaded(name)
      }catch(e){synthEditor.rejectPatch(name,installed[name],e)}
      finally{pending.delete(name)}
    }
  }
  async function patchVoice(name,sourceText){
    const patch=await synthBank.compile(name,sourceText)
    if(busy)throw Error('The transport is changing. Apply again when it settles.')
    const bytes=patch.bytes
    if(!engine){
      definitions[name]=bytes
      installed[name]=sourceText
      return 'Applied. Use Hear in song to jump to this sound.'
    }
    if(engine.audioContext.state!=='running'){
      pending.set(name,{bytes,sourceText})
      return 'Applied. The change will load when you resume playback.'
    }
    // Never call begin(), stop() or makeScore() for a live graph change.
    lock(true)
    try{
      await engine.replaceSynth(name,bytes,masterParams())
      pending.delete(name)
      definitions[name]=bytes
      installed[name]=sourceText
      if(name==='ar_mix')engine.set(900,params)
    }finally{lock(false)}
    if(!playing)return 'Applied. This synth is loaded in the live engine.'
    if(name==='ar_mix')return 'Master updated. The effect tails have restarted.'
    const t=engine.time()
    const next=score.events.find(e=>e[0]>t+.17&&e[2]===name)
    if(!next||next[0]>t+4)return 'Applied. Choose Hear in song to jump to this sound.'
    return 'Live · New notes use this version. Held notes finish naturally.'
  }
  const cue={archug:0,arcoil:16,arreply:1,arclank:1,arroll:1,arinhale:3,aracid:80,arbite:88,arkick:0,arbase:80,arhat:4,arsnap:58,
    archoir:40,arstack:52,arveil:35,arhold:34,arvoice:36,
    arsky:28,arrise:72,arimpact:32,ar_mix:80}
  async function hear(name){
    if(busy)throw Error('Wait for the song to start.')
    const current=score||preview, preferred=barTime(current,cue[name])
    const hits=current.events.filter(e=>e[2]===name)
    if(name!=='ar_mix'&&!hits.length)throw Error('No events for this synth in the current score.')
    const e=hits.find(e=>e[0]>=preferred-.00001)||hits[0]
    const start=name==='ar_mix'?preferred:Math.max(0,
      barTime(current,Math.floor((e[0]-(current.pickup||0)+.000001)/current.bar)))
    await begin(start)
    if(!playing)throw Error(el('issue').textContent||'Unable to play the current score.')
  }
  const synthEditor=createSynthEditor({
    sources:synthBank.sources,onApply:patchVoice,onHear:hear,splitBank:PatchTools.splitBank
  })
  const sxPlay=el('sx-play'),sxTime=el('sx-time'),sxVoice=el('sx-voice')
  sxPlay.onclick=()=>play.click()
  el('open-synths').onclick=()=>synthEditor.select(sxVoice.value)
  function showVoice(t){
    if(!el('synth-editor').open)return
    const label=format(t)
    if(sxTime.textContent!==label)sxTime.textContent=label
    const patch=sxVoice.value
    let on=patch==='ar_mix'&&playing
    if(playing&&score&&!on){
      const events=score.events
      let lo=2,hi=events.length
      while(lo<hi){
        const mid=(lo+hi)>>1
        if(events[mid][0]<=t)lo=mid+1
        else hi=mid
      }
      for(let i=lo-1;i>=2&&t-events[i][0]<24;i--){
        if(events[i][2]===patch&&events[i][0]+Math.max(.085,score.lengths[i])>=t){on=true;break}
      }
    }
    el('sx-lamp').classList.toggle('on',on)
  }
  el('synth-editor').addEventListener('toggle',()=>showVoice(cursor))
  const roll=createTrackRoll(seekTrack,name=>synthEditor.select(name))
  const [previewTime,previewBar,rows,pickup=0]=JSON.parse(el('trackPreview').textContent)
  const preview={duration:previewTime,bar:previewBar,pickup,setupCount:0,
    lengths:rows.map(r=>r[2]),
    events:rows.map(([t,name,d,freq,amp],i)=>[t,'/s_new',name,i+1101,0,101,'amp',amp,...(freq?['freq',freq]:[])])}
  roll.load(preview)
  displayTiming(preview)
  function show(t){
    roll.draw(t)
    showVoice(t)
    const pos=Math.min(1,Math.max(0,t/Number(path.max)))
    path.value=t
    path.setAttribute('aria-valuetext',format(t))
    el('clock').textContent=format(t)
    el('crop').setAttribute('width',pos*900)
    el('pin').style.left=pos*100+'%'
    const current=score||preview
    const section=markers.filter(b=>t+.000001>=chapterTime(current,b)).length-1
    if(section!==lastPart){
      lastPart=section
      markers.forEach((b,i)=>i===section?b.setAttribute('aria-current','true'):b.removeAttribute('aria-current'))
    }
  }
  function configure(data){
    score=data
    roll.load(data)
    displayTiming(data)
  }
  function displayTiming(data){
    path.max=data.duration
    el('total').textContent=format(Math.round(data.duration))
    el('tempo').textContent=Math.round(240/data.bar*10)/10+' BPM'
    markers.forEach(b=>b.querySelector('time').textContent=format(Math.round(chapterTime(data,b))))
  }
  function live(state){
    playing=state
    sxPlay.textContent=state?'Pause':'Play'
    sxPlay.setAttribute('aria-label',state?'Pause song':'Play song')
    showVoice(cursor)
    document.body.classList.toggle('live',state)
    play.setAttribute('aria-label',state?'Pause':'Play')
    status(state?'SuperSonic live':paused?'Paused':'Ready')
    if (engine) {
      el('status').dataset.engine=engine.mode
      el('status').title=engine.mode==='buffered'?'SuperSonic WASM · live buffered synthesis':'SuperSonic WASM · AudioWorklet'
    }
  }
  function lock(state){
    busy=state
    for(const button of [play,sxPlay,el('apply'),path,...markers])button.disabled=state
  }
  function report(e){
    el('warning').hidden=false
    el('issue').textContent='Live engine unavailable. '+(e.message||String(e)).slice(0,250)
    paused=false
    live(false)
    status('Playback error')
    const failed=engine
    engine=undefined
    failed?.dispose().catch(()=>{})
  }
  function ended(){cursor=0;paused=false;live(false);show(0);status('Finished')}
  async function begin(t,refresh=false){
    if(busy)return
    lock(true)
    try{
      el('warning').hidden=true
      el('issue').textContent=''
      const startEngine=engine ? engine.audioContext.resume().then(()=>engine) :
        makeSonic({defs:definitions, buffered, onStatus:status, onEnded:ended, onError:report,
          scsynthOptions:{randomSeed:32174,maxWireBufs:512}})
      engine=await startEngine
      await flushChanges()
      if(!score||refresh){
        const text=refresh?code.value:source
        try{
          const data=await Acid303.makeScore(text,params)
          if(data.events.length<3)throw Error('There are no notes in this score.')
          t=retime(t,score||preview,data)
          configure(data)
          source=text
          if(refresh)el('report').textContent='Applied to the live engine'
        }catch(e){
          el('editor').open=true
          el('report').textContent=(e.message||String(e)).slice(0,240)
          if(paused)await engine.audioContext.suspend()
          status(playing?'SuperSonic live':'Check score')
          return
        }
      }
      score.events[1]=[0,'/s_new','ar_mix',900,1,0,'beat',bar()/4,...Object.entries(params).flat()]
      if(t>=score.duration-.05)t=0
      paused=false
      cursor=t
      show(t)
      await engine.play(score,t)
      engine.set(900,params)
      live(true)
    }catch(e){report(e)}
    finally{lock(false)}
  }
  play.onclick=async()=>{
    if(busy)return
    if(!playing&&!paused)return begin(cursor)
    lock(true)
    try{
      if(playing){
        await engine.audioContext.suspend()
        cursor=engine.time()
        paused=true
        live(false)
        show(cursor)
      } else {
        await engine.audioContext.resume()
        await flushChanges()
        paused=false
        live(true)
      }
    }catch(e){report(e)}
    finally{lock(false)}
  }
  markers.forEach(btn=>btn.onclick=()=>begin(chapterTime(score||preview,btn)))
  function seekTrack(t){
    if(busy)return
    cursor=Math.max(0,Math.min(t,+path.max-.1))
    seeking=false
    if(playing)begin(cursor)
    else {
      // A seek during pause invalidates the frozen playhead.
      if(paused)paused=false
      show(cursor)
    }
  }
  path.oninput=()=>{seeking=true;show(+path.value)}
  path.onchange=()=>seekTrack(+path.value)
  path.onpointercancel=()=>{seeking=false;show(cursor)}
  el('apply').onclick=()=>begin(playing?engine.time():cursor,true)
  code.oninput=()=>{el('report').textContent=code.value===source?'Score unchanged':'Apply to hear your edits'}
  code.onkeydown=e=>{
    if((e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();el('apply').click()}
  }
  el('restore').onclick=()=>{
    code.value=original
    el('report').textContent='Original score loaded. Apply to hear it.'
  }
  el('save').onclick=()=>{
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([code.value],{type:'text/plain;charset=utf-8'}))
    a.download='bleed-the-303.strudel'
    a.click()
    setTimeout(()=>URL.revokeObjectURL(a.href),3000)
  }
  document.addEventListener('keydown',e=>{
    if(e.code!=='Space'||e.metaKey||e.altKey||e.ctrlKey||e.repeat||
        e.target.closest('input,textarea,button,select,summary,[contenteditable=true]'))return
    e.preventDefault()
    play.click()
  })
  function redraw(){
    if(playing&&!seeking&&!busy){cursor=engine.time();show(cursor)}
    requestAnimationFrame(redraw)
  }
  show(0)
  redraw()
})()
