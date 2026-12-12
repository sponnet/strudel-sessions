// Strudel 1.3.0 (core, mini, tonal and transpiler), bundled once with esbuild 0.28.2.
// From this directory, with those packages available, regenerate the browser and worker adapter using
// esbuild bridge.mjs --bundle --platform=browser --format=iife --global-name=Feeling --minify --outfile=bridge.js
import * as core from '@strudel/core'
import * as notation from '@strudel/mini'
import * as tonal from '@strudel/tonal'
import * as language from '@strudel/transpiler'

const ready = core.evalScope(core,notation,tonal,language)
const names = new Set('fgvoice fgstrings fghorn fgsub fgreese fgpulse fgedge fgkick fgclap fghat fgroll fgrise fgsigh fghit fgcut'.split(' '))
export const defaults = {kick:1,bass:1,lead:1,voice:1,strings:1,duck:.88,space:1,level:.95}
const bound = (x,lo,hi) => Math.min(hi, Math.max(x,lo))
const seconds = t => Math.round(t*1e6)/1e6
const controls = {
  pan:['pan',-1,1], cutoff:['cut',110,14500], room:['send',0,1.6], attack:['atk',.001,2.4],
  release:['rel',.01,4], shape:['bite',0,1.7], detune:['width',0,2.2],
  bend:['bend',-14,16], vowel:['vowel',0,4], end:['end',0,4], air:['air',0,2.2],
  vibrato:['vibrato',0,2], speed:['speed',.2,2.4], decay:['dec',.012,1.25]
}
export async function makeScore(code,params=defaults){
  await ready
  let failure
  const repl = core.repl({transpiler:language.transpiler, getTime:()=>0,
    onSchedule:()=>{},onEvalError:e=>{failure=e}})
  const pattern=await repl.evaluate(code,false)
  if(!pattern)throw failure || Error("End the score with a pattern.")
  const cps=repl.scheduler.cps
  if (!(cps>=.3 && cps<=.9)) throw Error("Choose a tempo between 72 and 216 BPM.")
  const bar=1/cps, pickup=.5*bar
  const events=[[0,'/g_new',101,0,0],[0,'/s_new','ar_mix',900,1,0,'beat',bar/4,...Object.entries(params).flat()]]
  const spans=new Map()
  const shots={fgkick:.1906,fgclap:.216,fghit:2.1}
  let id=1100
  for(let cycle=0;cycle<104;cycle++){
    const hits=pattern.queryArc(cycle,cycle+1,{_cps:cps}).filter(h=>h.hasOnset())
    for(const h of hits) {
      h.ensureObjectValue()
      const v=h.value, name=v.s
      if(!names.has(name)) throw Error('Unknown instrument '+String(name)+' near bar '+(cycle+1))
      const amp=bound((v.gain??.2)*(v.velocity??1)*(v.postgain??1),0,1.5)
      if(!amp) continue
      const length = bound(h.duration*bar,.015,25)
      const p={amp}
      if(v.note!==undefined)p.freq=bound(core.midiToFreq(core.noteToMidi(v.note)),24,9000)
      if(!shots[name])p.dur=length
      for(const field of Object.keys(v)){
        if(!Object.hasOwn(controls,field))continue
        const [key,low,high]=controls[field]
        p[key]=bound(field==='pan'?v[field]*2-1:v[field],low,high)
      }
      if(!Object.values(p).every(Number.isFinite))throw Error('Check '+name+' near bar '+(cycle+1))
      const t=seconds(h.whole.begin.valueOf()*bar)
      events.push([t,'/s_new',name,++id,0,101,...Object.entries(p).flat()])
      spans.set(id,seconds(shots[name]??p.dec??length))
    }
  }
  events.sort((a,b)=>a[0]-b[0])
  const lengths=events.map(row=>spans.get(row[3])??0)
  return {events,lengths,setupCount:2,pickup,duration:seconds(103.5*bar + 5.857143),bar}
}

// Recover the sustained instruments across a seek, including vowel position.
export function forPlayback(score,start){
  if(start<=0) return score
  const {events,lengths,setupCount}=score,held=[]
  for(let i=setupCount;i<events.length && events[i][0]<start-1e-6;i++){
    const row=events[i],name=row[2]
    if(!['fgstrings','fgvoice','fghorn','fgreese'].includes(name))continue
    const age=start-row[0], left=lengths[i]-age
    if(left<.045)continue
    const p={}
    for(let k=6;k<row.length;k+=2)p[row[k]]=row[k+1]
    if(name==='fgvoice') {
      p.air=.18
      p.bend=0
      p.vowel=(p.vowel??2)+((p.end??1.65)-(p.vowel??2))*age/lengths[i]
    }else p.atk=.055
    p.dur=left
    held.push([0,...row.slice(1,6),...Object.entries(p).flat()])
  }
  if(!held.length)return score
  return {...score,setupCount:setupCount+held.length,
    events:[...events.slice(0,setupCount),...held,...events.slice(setupCount)],
    lengths:[...lengths.slice(0,setupCount),...held.map(()=>0),...lengths.slice(setupCount)]}
}
