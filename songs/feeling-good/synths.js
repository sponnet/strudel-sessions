synth('fgvoice', { amp: .35, freq: 174.61, dur: .65, pan: 0, send: .28, bend: 0, vowel: 2, end: 1.65, air: 1, vibrato: 1 }, p => {
  // Articulation responds to the strength, length and vowel of each syllable.
  const t = max(.055, p.dur)
  const belt = min(1, max(0, (p.amp - .24) * 4.7))
  const long = min(1, max(0, (t - .2) * 1.45))
  const glide = min(t * .58, .086 + .016 * abs(p.bend))
  const burst = env([.11, 1, .48, 0], [.027, .049, .09], [0, -1.6, 0])
  const swell = env([.37, .82, .51, 1, .63, .18], [.09*t, .23*t, .32*t, .23*t, .13*t], [-1, 0, 0, 0, 1])
  const attack = min(.029 + .019*p.air, t * .32)
  const power = env([0,.6,1.05,.82,1.17,.77,.41,0],
    [attack*.42, attack*.58, t*.23, t*.31, t*.29, t*.17, min(.12,.046+t*.21)],
    [-.4,-1,0,1,-1.2,0,-1.6], true)
  // Portamento and a transient catch give way to a swelling, irregular vibrato.
  const start = 2 ** (p.bend / 12)
  const scoop = env([start*(.972-.018*p.air), start, 1.023, .996, 1], [.022, glide, .073, .12], [0,-1,-.4,0])
  const fall = env([1,1,1.008,.946], [.52*t, .27*t, .27*t], [0,1,2])
  const rate = 4.27 + 1.39 * swell + .51 * sin(.93, p.air*4)
  const flutter = sin(rate, 1.64 + p.freq * .028)
  const vibrato = env([.002,.003,.016,.013], [.09,.29,.41], [0,1,0]) * p.vibrato
  const jitter = lp(noise(), 92)
  const pitch = p.freq * scoop * fall * (1 + vibrato*flutter + .0054*sin(1.71) + (.053 + burst*.093)*jitter)
  const air = hp(noise(), 890)
  const breath = p.air * env([.37, .84, .07, .115, .36, 0], [.017, min(.07,t*.31), .04, max(0,t-.192), .09], [0,-2,0,2,0])
  // A pair of uneven vocal folds adds a gravelly undertone to strong attacks.
  const cycle = sin(pitch, .32*sin(1.79))
  const fold = max(0, cycle)
  const glottis = fold * fold * (.92 - .76 * sin(pitch,1.571))
  const fry = sin(pitch * (.503 + jitter * .082), .91 + .45*sin(6.7))
  const grain = .058 + .31*burst + .12*swell*belt + .046*long
  const glottal = env([.11,.94,.98,.56], [attack, .74*t, .26*t], [-.5,0,1])
  const throat = sin(pitch*.499,1.09) * grain * .32
  const edge = hp(saw(pitch), 611) * (.16 + swell*.154 + belt*.092)
  const rasp = sin(pitch*1.022, .67 + fry*.47 + .63*lp(noise(),450)) * (.062 + grain*.14)
  const raw = (glottis*.79 + edge + throat + rasp) * (1 + fry*grain + .92*lp(noise(),250)) * glottal
  const source = lp(hp(raw,245) + breath*air*(.68 + cycle*.57), 6580)
  // Move the jaw first and roll into the next vowel late on held notes.
  const morph = env([0, .08, .73, 1], [t*.41, t*.38, t*.21], [0,1.3,-1.6])
  const v = min(4,max(0,p.vowel + (p.end-p.vowel)*morph + .22*sin(1.87,p.air*4 + p.freq*.025) - .18*burst))
  const shape = (a,b,c,d,e) =>
    a + (b-a)*min(v,1) + (c-b)*min(1,max(0,v-1)) + (d-c)*min(1,max(0,v-2)) + (e-d)*max(0,v-3)
  const jaw = env([.64,1.07,.94,.99,.86], [attack*1.72,.23*t,.46*t,.3*t], [-.4,0,0,0]) + swell*.046
  const one = max(p.freq*1.02,shape(329,456,707,501,306)*(jaw+jitter*.17))
  const two = shape(747,846,1140,1780,2140)*(.83 + .17*jaw)
  const three = shape(2260,2370,2470,2460,2860)
  const tract = bp(source,one,.148)*2.63 + bp(source,two,.091)*3.94 + bp(source,three,.105)*3.27
  const ring = hp(bp(source,3260,.19)*1.62 + bp(source,4020,.215)*.89,2170)
  const chest = sin(pitch, .29 + .31*sin(pitch,1.23))*.436 + sin(pitch*2,1.31)*.12 + throat + rasp*.42
  const voice = chest*glottal + tract*1.31 + ring*(.62 + .28*belt)
  const transient = hp(air,2980) * env([0,.41,0], [.013,min(t*.47,.104)], [0,-1.4])
  const sibilance = p.air*transient*.38 + .092*air*breath
  const x = sat((voice+sibilance) * (1.28 + .51*belt))*.486
  const y = leakDC(x,.998) * p.amp * power * (1 + flutter*.079 + jitter*.31)
  const vocal = pan(y,p.pan)
  out(22,vocal)
  out(14,vocal*p.send*(.81 + .31*long))
})

synth('fgstrings', { amp: .097, freq: 311, dur: 3.81, atk: .38, rel: 1.15, width: 1, send: .53, cut: 2950 }, p => {
  // A pair of small string sections. The two bows drift separately in time.
  const a = min(p.dur * .57, p.atk * 1.65)
  const bloom = env([0,.83,1,.62,0],[a, (p.dur-a)*.53,(p.dur-a)*.47,p.rel],[.55,.18,-1,-3.3],true)
  const f = p.freq * (1 + sin(4.76 + sin(.21)*.34,p.freq*.173) * .0032)
  const spread = p.width * (.0061 + sin(.39,p.freq*.17)*.0019)
  const left = varSaw(f*(1-spread),.09,.16) + .66*saw(f*(1+spread*1.52)) + .29*saw(f*2.013)
  const right = varSaw(f*(1+spread),.38,.13) + .66*saw(f*(1-spread*1.6)) + .29*saw(f*1.987)
  const body = [left,right]*.58 + sin(f, .7)*.4
  const bow = bp(noise(),2600,.45)*.13 + bp(body,1110,.47)*.44
  const timbre = lp(hp(body+bow,154), p.cut*(.63 + bloom*.48))
  const x = timbre * p.amp * bloom * .334 * (1 + .135*sin(.79,p.freq*.134))
  out(20,x)
  out(30,x*p.send*1.28)
})

synth('fghorn', { amp:.2, freq:155.56, dur:.39, atk:.018, cut:2120, send:.5 }, p => {
  // The brass bites together. A wider pair blooms behind the dry attack.
  const t=max(.082,p.dur)
  const f=p.freq*env([.842,1.019,1,.995,.934],[p.atk,.044,t-.067,.12],[-.7,-1,0,1])
  const a=env([0,1,.79,.91,0],[p.atk,.042,t-.059,.149],[-.6,-2,.7,-3.6],true)
  const bray=env([.22,1,.6,.77,.13],[.019,.063,t-.065,.113],[-1,0,.7,-1])
  const core=varSaw(f,.22,.17)+.54*saw(f*2.003)+.56*sin(f,.8)
  const pair=[saw(f*.983)+saw(f*2.018),saw(f*1.017)+saw(f*1.983)]*.46
  const horn=sat((core+pair+bp(noise(),2380,.7)*.14)*1.72)
  const bell=rlpf(horn,210+p.cut*bray,.61)+bp(horn,930,.57)*.57
  const x=(bell+sin(f,.87)*.24)*a*p.amp*.7
  out(20,x)
  out(30,x*p.send*.88)
})

synth('fgpulse', { amp:.296, freq:155.56, dur:.092, cut:3860, send:.141, bite:.5 }, p => {
  // A narrow brass core, then a short burst of rasp through the opening filter.
  const t=max(.026,p.dur)
  const f=p.freq*env([1.107,1.01,.993,1],[.006,.019,.071],[-1,-2,0])
  const open=env([.47,1,.49,.11],[.008,.43*t,.57*t],[1.3,-1,-1])
  const gate=env([0,1,.88,.27,0],[.0029,t*.37,t*.63-.0029,.036],[-1,-1.6,.25,-2.16],true)
  const attack=env([1,.45,0],[.012,t*.67],[-1,-1.4])
  const reed=varSaw(f,.19,.09)+.42*saw(1.995*f)+.46*sin(f,.29)
  const center=sin(f*2,.9+sin(f*3)*(.5+1.67*open+.49*p.bite))
  const edge=saw(f*1.007)+.53*saw(f*3.993)+.42*center
  const growl=sat((.78*reed+edge)*1.8)
  const brass=rlpf(growl,min(14800,570+p.cut*open),.53)
  const band=bp(growl,735+1550*open,.63)
  const sand=hp(noise(),2130)*(.28+.26*attack)+hp(growl,2370)*.75
  const rasp=lp(sand,min(14900,1450+p.cut*1.39))*(.48+p.bite*.92)
  const x=hp(brass*.77+band*.66+rasp+center*attack*.26,164)*gate*p.amp*.483
  const core=pan(x)
  out(12,core)
  out(32,core*p.send)
})

synth('fgedge', { amp:.115, freq:155.56, dur:.074, width:1, cut:4270, pan:0, send:.17, bite:.45 }, p => {
  // Different starting phases on the two sides keep even very short notes wide.
  const t=max(.021,p.dur), w=p.width
  const a=env([0,.83,1,.56,0],[.003,t*.19,t*.81-.003,.047],[-.44,.38,-1.32,-1.7],true)
  const f=p.freq*(1+.006*sin(6.7,p.pan*7))
  const bow=[varSaw(f*(1-.017*w),.16,.11),varSaw(f*(1+.013*w),.62,.12)]
  const shifts=[sin(f*1.982,.61+p.pan*4),sin(f*2.023,3.8-p.pan*3)]
  const pair=[saw(f*(2-.021*w))+saw(f*(2+.047*w)),saw(f*(2+.024*w))+saw(f*(2-.051*w))]
  const octave=[varSaw(3.96*f,.67,.15),varSaw(4.05*f,.27,.12)]
  const body=sat((bow+.49*pair+octave*.66+.47*shifts)*1.5)
  const teeth=hp([saw(3.961*f),saw(4.041*f)]+pair*.5,1710)
  const bright=[noise(),noise()]*.56 + hp(body,1400)*1.06 + teeth*.65
  const edge=hp(body,169)*.71+bright*(.25+p.bite*.71)
  const x=lp(edge,min(15500,810+p.cut*(.52+1.31*a)))*p.amp*a*.795
  const stereo=x*[1-p.pan*.56,1+p.pan*.56]
  out(12,stereo)
  out(32,stereo*p.send)
})

synth('fgkick', { amp:.76, freq:43.65, bite:1 }, p => {
  // A hard, fast strike with a short chest note and a separate sub envelope.
  const pitch=env([378,192,114,81,56,47,44,40],[.0024,.006,.011,.021,.027,.059,.067],[-1,-1,.3,-1,-1.7,-1,0])
  const f=pitch*(p.freq/43.65)
  const punch=env([0,1,.97,.86,.54,0],[.0006,.02,.062,.047,.061],[-1,0,-1,-.4,-1.53],true)
  const weight=env([1,.46,0],[.028,.105],-1)
  const shell=sin(f,.26) + (.16+.32*weight)*sin(2*f,.54) + .29*weight*sin(3*f,1.8)
  const cone=sat(shell*(1.68+weight*1.23))
  const crack=env([0,1,.41,0],[.00022,.003,.022],[0,-1,-3])
  const knock=sin(env([2040,415,180],[.0016,.021],-2),.2)*.94 + hp(noise(),2860)*.61
  const skin=env([1,.21,0],[.012,.077],-1.6)
  const head=lp(crack*knock+hp(noise(),2860)*skin*.46,10700)*p.bite + bp(cone,1580,.93)*weight*.74
  out(18,pan(p.amp*(punch*cone*.471+sat(head*1.51)*.515)))
  // Clear a hole for the strike, then get out of the way of the second sixteenth.
  out(16,env([1,1,.48,.12,0],[.064,.059,.039,.028],[0,1.1,-.26,-1]))
})

synth('fgsub', { amp:.35, freq:38.89, dur:.47 }, p => {
  // Mono E flat foundation. The octave pair moves outwards as the kick clears.
  const t=max(.12,p.dur)
  const a=env([0,.09,.82,1,.97,0],[.22*t,.15*t,.13*t,.43*t,.07*t],[1.6,.47,-1,-1,-2],true)
  const f=p.freq
  const roll=sin(4/t,-.54)
  const sub=sin(f,.27)*.72 + sin(f*2,.89)*.82 + sin(f*3,1.87)*.24
  const root=sat(sub*1.27)*.73
  const left=varSaw(f*1.975,.04,.18)+saw(f*4.046)*.39
  const right=varSaw(f*2.027,.69,.19)+saw(f*3.958)*.39
  const grain=hp(sat((saw(f*2)*.73 + [left,right]*.9 + sin(f,.17)*.32)*1.78),109)
  const growl=rlpf(grain,810+310*roll,.68)*(.53+.205*roll)
  const sides=[sin(f*1.986,.17),sin(f*2.014,2.77)]*.247
  const floor=root*(.95+.072*roll)+sides+growl
  out(10,floor*a*p.amp*.645)
})

synth('fgreese', { amp:.26, freq:77.78, dur:1.88, atk:.09, cut:612, send:.17 }, p => {
  const attack=min(.47*p.dur,p.atk)
  const a=env([0,1,.84,0],[attack,p.dur-attack,.22],[-1,-1,-3],true)
  const f=p.freq
  const air=[saw(f*1.013)+saw(f*2.018),saw(f*.983)+saw(f*1.977)]
  const tone=sin(f)+.34*sin(f*.5,.34)+.33*sin(f*2,1.95)
  const arc=env([.37,.68,1,.46],[p.dur*.65,p.dur*.35,.217],[1,1,-1])
  const pad=sat(pan(tone)+hp(air,115)*(.44+.25*arc))
  const x=lp(pad,p.cut*(.63+.59*arc))*p.amp*a*.492
  out(10,x)
  out(36,x*p.send)
})

synth('fgclap', { amp:.29, send:.22 }, p => {
  const tap=env([0,1,0,.93,0,.98,0,.82,0],[.00066,.007,.002,.009,.002,.01,.002,.182],-2.67,true)
  const texture=[noise(),noise()] + noise()*.75
  const clap=hp(lp(texture,11310),968)*.64 + bp(texture,1520,.55)*1.16
  const shell=sin(env([344,205,202],[.018,.046],-2))*.39
  const x=(clap+shell)*tap*p.amp
  out(8,x)
  out(34,x*p.send)
})

synth('fghat', { amp:.19, dur:.119, dec:.09 }, p => {
  const t=p.dec
  const a=env([0,1,.59,0],[.0005,.009,t],[-1,-1,-3.3],true)
  const metal=sin(7209,sin(4223)*2.16)+sin(10377,sin(9158))
  const hiss=hp([noise(),noise()] + .64*noise() + metal*.34,7336)
  out(8,hiss*a*p.amp)
})

synth('fgroll', { amp:.17, dur:.15, send:.12 }, p => {
  const t=min(.20,p.dur*1.43)
  const a=env([0,1,.55,0],[.0012,t*.33,t*.67],[-1,-2,-2.5],true)
  const crack=hp(noise(),1760)*.79 + bp(noise(),2290,.5)*1.36
  const shell=sin(env([418,210,182],[.017,t*.76],-2),.39)
  const x=(pan(shell*.76+crack)*.86 + [noise(),noise()]*.32)*a*p.amp*.86
  out(8,x)
  out(34,x*p.send)
})

synth('fghit', { amp:.39, freq:38.89, send:.42 }, p => {
  const f=env([125,67,p.freq,p.freq*.96],[.026,.082,1.66],[-2,-2,0])
  const l=env([0,1,.83,0],[.006,.178,1.916],[0,-.8,-2.05],true)
  const h=env([0,1,.42,0],[.005,.124,1.41],-2)
  const crash=lp([noise(),noise()]+noise()*.35,7850)
  const x=hp(crash,815)*h*p.amp*.36
  out(10,pan(sat(sin(f)*1.26+.26*saw(f*2))*p.amp*l*.615))
  out(26,x)
  out(34,x*p.send)
})

synth('fgrise', { amp:.2, dur:14.25, send:.22 }, p => {
  const t=p.dur
  const a=env([0,.23,.71,1,0],[t*.55,t*.35,t*.098,t*.002],[1,1,0,0],true)
  const h=env([370,910,3230,5860],[t*.45,t*.37,t*.18],1.2)
  const fizz=bp([noise(),noise()],h,.82)
  const whistle=sin(h*.22,1.37*sin(h*.11))*.135
  const x=(fizz + hp(noise(),5450)*.31 + whistle)*a*p.amp*.49
  out(26,x)
  out(34,x*p.send)
})

synth('fgsigh', { amp:.12, dur:1.86, send:.35 }, p => {
  const t=p.dur
  const a=env([0,.12,1,0],[t*.28,t*.687,t*.033],[1,2,-1],true)
  const f=env([440,3450,872],[.86*t,.14*t],1.5)
  const breath=bp([noise(),noise()],f,.94) + .45*bp(noise(),f*1.22,.31)
  const flutter=sin(8.67,sin(3.9)*.54)
  const glide=sin(f*.39,1.36*sin(f*.27)+flutter*2.7) * env([0,.031,.087,0],[.34*t,.41*t,.25*t])
  const x=(breath + glide + sat([saw(315),saw(309)]*.17))*p.amp*a
  out(26,x)
  out(34,x*p.send)
})

synth('fgcut', { amp:1, dur:.78 }, p => {
  // Let the air rush past the last note. The tape squeak falls into the gap.
  const t=max(.08,p.dur)
  const close=env([0,.58,1,1,0],[t*.46,.018,t*.46,.042],[1.3,1,0,-1],true)
  const wash=env([0,.71,1,0],[t*.085,t*.36,t*.074],[-1,0,-1])
  const squeak=env([0,0,1,0],[t*.53,t*.026,t*.39],[0,0,-2.4])
  const f=env([2250,1770,482,80],[t*.44,t*.16,t*.37],[0,1,-1])
  const brake=bp(noise(),f*1.37,.52)*squeak*.016 + sin(f,1.8*sin(f*1.72))*squeak*.00095
  const tail=[noise(),noise()]*.74+noise()*.58
  const spray=lp(hp(tail,980),1860+5610*wash)*wash*.121
  out(8,(spray+brake)*p.amp)
  // The FX level adjusts the sweep without scaling the master mute envelope.
  out(24,close)
})

synth('ar_mix', { kick:1, bass:1, voice:1, lead:1, strings:1, duck:.88, space:1, level:.95, beat:.47619 }, p => {
  const lead=smoother(p.lead), voice=smoother(p.voice)
  const bass=smoother(p.bass), strings=smoother(p.strings)
  const gate=1-input(24,1)
  const pump=input(16,1)*smoother(p.duck)
  const riff=input(12)*lead
  const bite=bp(riff,1840,1.16)
  const line=riff*.9 + hp(sat((riff+bite*.87)*5.4),749)*.038
  const side=hp(delay(line[1],.0078)-delay(line[0],.0121),243)*.29
  const front=line+[side,-side]*1.27
  const room=hp(input(14)*voice+input(30)*strings+input(36)*bass,211)
  const plates=hp(input(32)*lead+input(34),371)
  const early=comb([room[1],room[0]],.9,[p.beat*.75,p.beat],2.23)
  const veil=reverb([delay(room[0],.037),delay(room[1],.051)] + lp(early,3750)*.33,1,.928,.42)
  // A dotted eighth bounces the gated notes into the gaps as the filter opens.
  const echoes=comb([plates[1],plates[0]],.81,[p.beat*.75,p.beat*.5],1.3)
  const scatter=lp(hp(echoes,453),5900)
  const steel=reverb(plates+scatter*.57,1,.78,.39)
  const fx=hp(veil,196)*1.54+lp(hp(early,324),3910)*.285+hp(steel,391)*1.57+scatter*.53
  const mix=input(22)*voice + input(20)*strings + front*max(0,1-pump*1.015) + input(26)
  const bed=(mix+fx*smoother(p.space)*(1-pump*.66))*gate
  const sum=leakDC(input(18)*smoother(p.kick)+input(8)+input(10)*bass*(1-pump*.77)+bed,.9987)
  const detector=max(abs(sum[0]),abs(sum[1]))
  const glue=compander(sum,detector,.41,1,.43,.009,.067)
  // Soften the highest overtones of the drive before the lookahead limiter.
  const master=lp(sat(glue*1.79),15400)*smoother(p.level)
  out(0,limiter(master,.835,.003))
})
