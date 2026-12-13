synth('sakick', { amp:.55, bite:1 }, p => {
  // One continuous pitch dive. The thin, woody chirp precedes the weight by 70 ms.
  const f=env([1770,1220,811,455,301,204,151,115,93,82,69,65,68,57,76,89],
    [.002,.002,.004,.005,.007,.010,.015,.015,.021,.019,.012,.034,.012,.017,.024],
    [-.31,-.27,-.55,-.56,-.52,-.24,-.34,-.62,-.69,.34,-1,0,1.3,1,.1])
  const volume=env([0,.31,.16,.12,.19,.16,.28,.52,.71,1,.95,.66,.37,.27,.25,.14,.12,.02,0],
    [.0009,.003,.004,.004,.004,.004,.011,.017,.021,.011,.010,.011,.012,.027,.014,.021,.009,.026],
    [-1,.07,-1,.2,-.8,1,-.53,.61,-.58,1,.8,-.52,-1,0,-1,.6,-1,-1.7],true)
  const tip=env([1,1,0],[.008,.022],-2)
  const body=sin(f,-.68) * volume * (1 + (p.bite-1)*tip)
  const grain=bp(noise(),1940,.83)*.056*tip*p.bite
  out(18,pan((body+grain)*p.amp))
  out(16,env([0,.62,1,.87,0],[.012,.045,.045,.082],[0,0,-1,-1.6]))
})

synth('sabass', { amp:.188, freq:41.2034, dur:.205, cut:629 }, p => {
  // The E pedal is almost equal parts fundamental and octave.
  // D and E an octave up take turns on the last offbeat of selected bars.
  const f=p.freq*.987
  const high=min(1,max(0,(p.freq-46)/22))
  const t=max(.042,p.dur)
  const a=env([0,1,.91,.98,0],[.005,t*.42,t*.58-.013,.012],[-.7,-1,.14,-1.98],true)
  const tone=sin(f,-.24)*(.626+.48*high) + sin(f*2,-2.76)*(.701-.497*high)
  const edge=sin(f*3,.11)*(.213-.087*high) + sin(f*4,-2.19)*.103
  const opening=env([.6,1,.39,.2],[.009,.12*t,.88*t],[-1,-1,-1.5])
  const texture=hp(saw(f),226) * (.33+.44*opening)
  const upper=rlpf(edge+texture,min(9300,p.cut*(.5+1.23*opening)),.69)
  const x=(tone+upper)*p.amp*a
  out(10,pan(x))
})

synth('sacoil', {amp:.058, freq:82.407, dur:.105, cut:490, sweep:0, accent:1, bend:0, send:.29}, p=>{
  // A sliding octave briefly ties beat two to three. Leave the oscillator audible under the squelch.
  const glide=min(1,abs(p.bend)*.18)
  const t=max(.037,p.dur*(.765+.67*glide))
  const f=p.freq*.996*env([2**(p.bend/12),1],[.067],1.29)
  const pulse=env([0,1,.98,.89,0],[.003,t*.34,t*.53,t*.13],[-1,-1,.3,-1],true)
  const bite=env([.85,1.46,1.13,.91],[.009,t*.29,t*.67],[0,-1.3,-1])
  const cut=min(10500,p.cut*bite*p.accent)
  const raw=saw(f)+.12*varSaw(f,0,.26)
  const bark=rlpf(raw,cut,.31)
  const acid=leakDC(sat((bark*.56+bp(raw,cut,.25)*.37)*1.65),.998)
  const tick=env([.2,1,.48,.12,0],[.008,.021,.039,.025],[0,-1,-1,0])
  const scrape=bp(raw,1040+tick*826,.67)*tick*3.47
  const x=lp(acid*.51+raw*.59+scrape,min(12500,cut*5.2))
  const ridge=bp(raw,p.cut,.14)*min(8,p.cut/p.freq*2.7)
  const note=pan((x+sat(ridge)*p.sweep+sin(f,-.2)*.51)*pulse*p.amp*p.accent)
  out(12,note)
  out(14,note*p.send)
})

synth('sapulse', {amp:.035, freq:164.81, dur:.105, cut:980, pan:0, send:.5}, p=>{
  const t=max(.036,p.dur)
  const a=env([0,.89,1,.78,0],[.012,t*.2,t*.64,t*.29],[-.65,0,-.8,-1.2],true)
  const hue=env([1.019,1.002,1,.971],[.008,.045,.086],[0,-1,0])
  const f=p.cut*hue
  const coil=saw(p.freq*.997)
  const brass=bp(coil,f,.078)*min(21,p.cut/p.freq*2.83)
  const ray=sin(f,.39*sin(p.freq))
  const x=pan(sat(brass*.69+ray*.93+coil*.17)*a*p.amp,p.pan)
  out(12,x)
  out(14,x*p.send)
})

synth('saray', {amp:.054,freq:82.407,dur:.105,cut:1430,accent:0,sweep:0,bend:0,send:.32,pan:0}, p=>{
  // Gated sixteenths. The last bar turns the gate into a long, detuned reed.
  const t=p.dur*(.63+p.accent+.21*min(1,p.sweep))
  const a=env([0,1,.55,0],[.004,t*.73,.008+t*.29],[0,-.6,-1],true)
  const wide=max(0,p.sweep-1)
  const ring=min(1,p.sweep) - wide
  const sweep=env([1.13,1.04,.9,.67],[.012,.045,.076],[-1,.3,-.6])
  const f=p.freq*(.996-.008*wide)*2**(p.bend/12)
  const color=p.cut*(1+(sweep-1)*(.23+.6*wide+.52*p.accent))
  const body=saw(f)+sin(f*.993)*.25
  const voice=bp(body,color,.063)*min(64,color/f*3.44)
  const chirp=sin(color,1.08*sin(f)+.23*sin(f*2.01))
  const fundamental=f*2*(1+.006*sin(6.7))
  const lower=sin(fundamental*3)+sin(fundamental*2)*.62+sin(fundamental*7)*.56
  const bright=min(1,max(0,(color-2470)*.00114))
  const rasp=sin(fundamental*10,1.14*sin(fundamental))*(.53+bright)+sin(fundamental*11.06)*bright
    +sin(fundamental*6,1.61*sin(fundamental))*(1-bright)
  const reed=bp(saw(fundamental),color,.17)*12+lower*(1.08-bright*.78)+rasp
  const acid=sat(voice*(1-ring)+chirp*(.14+.24*wide)+reed*ring)
  const note=hp(acid,395)*a*p.amp*(1+.65*ring)
  const x=pan(note,p.pan)
  out(20,x)
  out(26,x*p.send)
})

synth('saprism', {amp:.09,freq:329.63,dur:.105,cut:1430,bend:0,accent:.12,send:.94,pan:0}, p=>{
  // Pitched double saw, then a different filter throw for each note.
  const t=max(.045,p.dur)
  const peak=p.accent
  const bend=env([2**(p.bend/12),1,1.002,.989],[.021,t*.44,t*.54],[-1,.5,-1])
  const f=p.freq*(.992+.008*peak)*bend
  const gate=env([0,1,.75,.66,0],[.0018,t*.19,t*.55,t*.19],[0,-1,-1,-1.1],true)
  const contour=env([1.23,1.18,1.06,.87,.61],[.006,t*.21,t*.39,t*.31],[0,-1,-1,-.8])
  const cutoff=min(12200,p.cut*contour)
  const saws=saw(f)*.47+.92*saw(f*2)+.55*saw(f*1.992)
  const grit=sat(saws*1.24+.33*sin(f*2,1.4*sin(f)))
  const reed=bp(grit,cutoff,.153-.062*peak)
  const octave=f*2
  const band=bp(saw(octave),cutoff,.177)*max(2,cutoff/octave*3.4)
  const wah=sin(cutoff,.65*sin(octave)+.91*sin(f))
  const scream=reed*4.8+band*(.28+peak)+wah*(.46+.22*peak)
  const spine=sin(octave,.39*sin(f))*1.13+sin(f)*.57
  const x=sat(scream+spine*(1.09-.29*peak)+grit*.43)
  const edge=bp(x,cutoff,.54)
  const note=pan((x+edge*(.28+peak*.78))*p.amp*gate*(1+.48*peak),p.pan)
  out(20,note)
  out(26,note*p.send)
})

synth('sahat', {amp:.1,dur:.105,dec:.14,send:.2,pan:.1}, p=>{
  const t=p.dec
  const a=env([0,.9,.72,.26,0],[.001,.012,t*.26,t*.68],[0,-1.3,-.63,-1.28],true)
  const tin=sin(5280,2.41*sin(3401))+sin(3890,3.8*sin(5740))
  const fizz=hp(noise(),7520)*.83+bp(noise(),8790,.34)*1.1
  const ring=bp(noise(),5711,.051)+bp(noise(),4920,.044)
  const metal=fizz+ring*1.23+tin*.134
  const x=pan(metal*a*p.amp,p.pan)
  out(8,x)
  out(24,x*p.send)
})

synth('sacrash', {amp:.105,dur:1.67,dec:1.55,send:.48}, p=>{
  const t=p.dec
  const a=env([0,1,.66,.28,0],[.002,.041,t*.25,t*.75],[-1,-1,-1,-2.34],true)
  const hash=noise()*.7+[noise(),noise()]*.56
  const f=env([1.036,.991,1],[.053,t*.74],[-1,-2])
  const steel=bp(hash,4055*f,.042)+bp(hash,4148/f,.04)+bp(hash,4320,.034)
  const brass=bp(hash,4730,.051)+bp(hash,5580*f,.037)
  const top=hp(hash,7470)*.91
  const x=(steel*1.39+brass+top)*p.amp*a*2.38
  out(8,x)
  out(28,x*p.send)
})

synth('sasnare', {amp:.1,dur:.105,dec:.18,send:.58,pan:0}, p=>{
  const t=p.dec
  const a=env([0,.99,.67,.91,.32,0],[.002,.012,.008,t*.68,t*.32],[0,-1,0,-1,-3],true)
  const f=env([7800,4810,2540],[.028,t],[-2,1])
  const shell=sin(env([440,205,172],[.007,.04],-2))*env([1,0],[.078],-2)
  const pop=hp(noise(),2700)*.88+bp(noise(),f,.52)*1.32
  const x=pan((pop+shell*.12)*p.amp*a,p.pan)
  out(8,x)
  out(24,x*p.send)
})

synth('sabubble', {amp:.039,freq:293.66,dur:.21,cut:2349,accent:1,send:.85,pan:0}, p=>{
  const t=p.dur
  const a=env([0,1,.73,.46,0],[.016,t*.32,t*.37,t*.78],[-1,-.8,0,-2.1],true)
  const bend=env([.72,1.027,1,.97,.52],[.011,.023,.091,.13],[-1,-1,0,1])
  const osc=saw(p.freq*.997)+.32*sin(p.freq*.5)
  const whistle=bp(osc,p.cut*bend,.046)*9.1
  const ping=sin(p.cut*bend,1.53*sin(p.freq))
  const bubble=sat(whistle*1.88+ping*.42+osc*(.36-.16*p.accent))
  const x=pan(bubble*p.amp*a,p.pan)
  out(22,x)
  out(32,x*p.send)
  out(30,x*p.send*.49)
})

synth('saorbit', {amp:.059,freq:41.2,dur:1.68,dec:.082,cut:4050,sweep:1,send:.5}, p=>{
  // The climb and the short answering croak share one resonator.
  const s=p.sweep
  const t=p.dur*s+p.dec*(1-s)
  const rise=env([.16,.104,.14,.24,.34,.57,.84,1],[.131*t,.124*t,.25*t,.12*t,.12*t,.13*t,.125*t],[-1,0,1,1,1,1,.2])
  const croak=env([1,.89,.69],[.03,.31],[-1,.1])
  const f=p.cut*(rise*s+croak*(1-s))*(1+.019*sin(2.42))
  const drive=env([.54,.99,.65,.51,1],[.4*t,.22*t,.08*t,.28*t],[0,-1,0,.6])
  const a=env([0,1,.94,0],[.005,t*.89,t*.11],[-1,0,-1],true)
  const saws=sat(saw(p.freq)*2.8+.39*noise())
  const acid=bp(saws,f,.066)*(6.1+f*.004)
  const trill=sin(p.freq*.49)
  const whistle=sin(f,(.11+1.66*s)*sin(p.freq*2)+.28*trill)
  const vowel=(.82+.58*trill)*(1-s)
  const quack=sat(whistle*1.64+acid*.22+hp(saws,580)*.09)
  const growl=sat(whistle*.71+acid+hp(saws,480)*.61)
  const x=pan((growl*s+lp(quack,f*1.55)*vowel)*p.amp*a*drive,.32*s*sin(1/t,2.1))
  out(22,x)
  out(32,x*p.send)
})

synth('sapad', {amp:.016,freq:329.63,dur:6.7,cut:1570,send:.78}, p=>{
  const t=p.dur
  const a=env([0,1,.63,.54,0],[.083,t*.29,t*.41,t*.33],[-1,-1,.6,-1.7],true)
  const f=p.freq*(1+.006*sin(2.42))
  const partials=saw([f*.991,f*1.007])+sin([f*2.001,f*1.997],1.74*sin(f*.5))*.6
  const x=lp(partials,p.cut*(.81+.27*sin(.34)))*a*p.amp
  out(22,x)
  out(30,x*p.send)
})

synth('saair', {amp:.056,dur:1.68,cut:7600,send:.65}, p=>{
  const t=p.dur
  const a=env([0,.072,.46,1,0],[t*.51,t*.3,t*.17,t*.05],[.91,1,0,-1],true)
  const f=env([470,1410,p.cut,2610],[t*.41,t*.54,t*.092],[.82,1,-1])
  const x=hp([noise(),noise()]*.52+noise(),f*.62)*p.amp*a
  out(22,x)
  out(30,x*p.send)
})

synth('savoice', {amp:.113,freq:98,dur:.17,vowel:2,end:1,air:.3,send:.68}, p=>{
  // A rough low glottal source with a short aspirated attack, three moving formants.
  const t=p.dur
  const a=env([0,.84,1,.64,0],[.015,t*.19,t*.57,t*.24],[-1,0,-1,-2],true)
  const v=env([p.vowel,p.vowel,p.end],[t*.39,t*.61],-1)
  const scoop=env([.82,1.054,.94,.79],[.036,t*.56,t*.38],[-1,.3,1])
  const f=p.freq*scoop*(1+.27*lp(noise(),91)+.031*sin(4.29))
  const breath=env([.41,1,.06,.12],[.016,t*.32,t*.58],[0,-2,1])*p.air
  const cycle=sin(f)
  const fold=max(0,cycle)
  const rough=fold*fold*(1-.91*sin(f,1.57))+.14*hp(saw(f),375)
  const throat=rough*(1+.32*sin(f*.49)+2.35*lp(noise(),318))+.32*noise()*breath
  const f1=316+380*max(0,1-abs(v-2)*.5)
  const f2=798+213*v+693*max(0,v-3)
  const mouth=bp(throat,f1,.19)*4.28+bp(throat,f2,.13)*3.1+bp(throat,2650+v*87,.14)*1.64
  const sibilant=bp(noise(),5380,.65)*breath*.72
  const x=pan((sat(mouth*1.68+hp(rough,154)*.34)+sibilant)*p.amp*a)
  out(22,x)
  out(30,x*p.send)
})

synth('ar_mix', {beat:.419395,kick:1,bass:1,acid:1,lead:1,drums:1,fx:1,space:1,level:1}, p=>{
  const pump=input(16,1)*.19
  const lead=smoother(p.lead),fx=smoother(p.fx),drums=smoother(p.drums),acid=smoother(p.acid)
  const center=input(18)*smoother(p.kick)+input(10)*smoother(p.bass)
  const coils=input(12)*acid
  const leads=input(20)*lead
  const lines=coils+leads+input(22)*fx
  // Two tape heads slightly to either side of a dotted eighth. The longer return is louder.
  const send=hp(input(26),355)*lead
  const first=comb([send[1],send[0]],.73,p.beat*.78647,2.27)
  const second=comb(send,.73,p.beat*.71364,1.76)
  const ricochet=lp(first*[.62,.42]+second*[.21,.39],6840)
  const short=hp(input(14)*acid+input(24)*drums+input(32)*fx,390)
  const ping=comb([short[1],short[0]],.73,[p.beat*.751,p.beat*.748],1.82)
  const echoes=ricochet+lp(ping,4920)*.63
  const diffuse=hp(input(30)*fx+input(28)*drums+echoes*.22+short*.23,322)
  const hall=reverb([delay(diffuse[0],.021),delay(diffuse[1],.035)],1,.831,.46)
  // Slowly modulate the spacing of the lead's reflections. Fold cleanly to mono.
  const source=hp(leads[0]+coils[1]*.86+input(8)[0]*drums*.39,268)
  const drift=comb(source,.06,.0083+.0017*lfo(.32),.004)
  const side=(drift-delay(source,.0153))*.34 + (first[1]-second[0])*.16
  const field=lines+(echoes+hp(hall,213)*1.75+[side,-side])*smoother(p.space)
  const mix=leakDC(center+input(8)*drums+field*(1-pump),.9987)
  const glue=compander(mix,max(abs(mix[0]),abs(mix[1])),.56,1,.62,.007,.063)
  out(0,limiter(sat(glue*1.6)*smoother(p.level),.915,.004))
})
