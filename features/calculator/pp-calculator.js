// SPDX-License-Identifier: MIT
// Osu! Ultimate PP Engine. See LICENSE and NOTICE.md.
// Standalone entry point for browser content scripts, workers and Node.
(function (host) {
  'use strict';

  const { min, max, exp, log, log10, sqrt, floor, PI, SQRT2 } = Math;
  const unit = x => min(1, max(0, x));
  const number = x => Number.isFinite(+x) ? +x : 0;
  const sigmoid = x => 1 / (1 + exp(-x));
  const norm = (...xs) => xs.reduce((s,x) => s + x ** 1.1, 0) ** (1 / 1.1);
  const normalizePpSystem = x => x === 'legacy' ? 'legacy' : 'live-v19';
  const keys = ['great','ok','meh','miss','perfect','good','large_tick_hit',
                'large_tick_miss','small_tick_hit','small_tick_miss'];
  const rates = new Map([['NC',1.5],['DT',1.5],['DC',0.75],['HT',0.75]]);

  // Positive-term expansion of the Gaussian integral. Inputs here are nonnegative.
  function gaussian(x) {
    if (x >= 6) return 1;
    let sum = x, term = x;
    for (let j = 3; j < 301; j += 2) {
      term *= 2*x*x / j;
      sum += term;
      if (term <= sum*1e-16) break;
    }
    return min(1, 2*exp(-x*x)*sum/sqrt(PI));
  }

  function quantile(p) {
    let low = 0, high = 6;
    for (let i=0; i<48; i++) {
      const mid = (low+high)/2;
      if (gaussian(mid) < p) low=mid;
      else high=mid;
    }
    return (low+high)/2;
  }

  // v19 taiko is calibrated against a distinct approximation, including a tail correction.
  function drumQuantile(p) {
    const t = -Math.log1p(-p*p), b = 2/(0.147*PI) - t/2;
    return sqrt(Math.hypot(b,sqrt(t/0.147))-b) + (max(0,p-0.85)/0.293)**8;
  }

  function drumGaussian(x) {
    const u = 1/(1+0.3275911*x);
    const poly = [1.061405429,-1.453152027,1.421413741,-0.284496736,0.254829592];
    return 1 - exp(-x*x)*poly.reduce((v,c)=>(v+c)*u,0);
  }

  function lowerBound(hits, total) {
    const z2 = 2.32634787404**2;
    return (hits+z2/2-sqrt(z2*(hits*(1-hits/total)+z2/4)))/(total+z2);
  }

  function context(input, attributes) {
    const map = input.beatmap, a = {};
    for (const [k,v] of Object.entries(attributes)) {
      if (v != null) a[k] = number(v);
    }
    const mods = new Map();
    for (const mod of input.mods ?? []) {
      if (!mod) continue;
      const name = typeof mod === 'string' ? mod : mod.acronym || mod.mod || mod.name || mod.code;
      if (name) mods.set(name.toUpperCase(), mod.settings || {});
    }
    const has = key => mods.has(key);
    let rate = 1;
    for (const [key,settings] of mods) {
      if (rates.has(key)) rate *= +settings.speed_change > 0 ? +settings.speed_change : rates.get(key);
    }
    const scale = has('HR') ? 1.4 : has('EZ') ? 0.5 : 1;
    function stat(key,base) {
      const v = scale * number(mods.get('DA')?.[key] ?? map[base]);
      return a[key] ?? (has('HR') ? min(v,10) : v);
    }
    const ar = stat('approach_rate','ar');
    const preempt = (1200 + (5-ar)*(ar<5 ? 120 : 150))/rate;
    const time = +input.ruleset_id===2 && a.time_preempt || preempt;
    return {
      a, mods, has, rate, map, mode: +input.ruleset_id,
      legacy: input.pp_system === 'legacy',
      classic: has('CL') && mods.get('CL').no_slider_head_accuracy !== false,
      v2: has('SV2') || has('V2'),
      cap: number(map.max_combo) || a.max_combo || 0,
      circles: number(map.count_circles ?? a.hit_circle_count),
      sliders: number(map.count_sliders ?? a.slider_count),
      spinners: number(map.count_spinners ?? a.spinner_count),
      od: stat('overall_difficulty','accuracy'), hp: stat('drain_rate','drain'),
      ar: 5 + (1200-time)/(time>1200 ? 120 : 150),
      v1: number(input.legacy_total_score)
    };
  }

  function hits(raw, combo, accuracy) {
    const row = {...raw, max_combo: max(0,number(combo)), accuracy:unit(number(accuracy))};
    for (const key of keys) row[key] = max(0,number(row[key]));
    return row;
  }

  function fullCombo(c,s) {
    const f = {...s, miss:0, great:s.great+s.miss, max_combo:c.cap};
    const total = f.great+f.ok+f.meh;
    const ratio = (p,q) => q ? p/q : 1;
    switch(c.mode) {
      case 0: {
        if (c.classic) delete f.slider_tail_hit;
        else f.slider_tail_hit=c.sliders;
        const tail = (f.slider_tail_hit || 0)*3;
        f.accuracy=ratio(6*f.great+2*f.ok+f.meh+tail,6*(c.circles+c.sliders+c.spinners)+tail);
        break;
      }
      case 1: f.accuracy=ratio(f.great+f.ok/2,total); break;
      case 2: {
        f.large_tick_hit+=f.large_tick_miss;
        f.large_tick_miss=0;
        const caught=f.great+f.large_tick_hit+f.small_tick_hit;
        f.accuracy=ratio(caught,caught+f.small_tick_miss);
        break;
      }
      case 3: f.accuracy=ratio(6*(f.perfect+f.great)+4*f.good+2*f.ok+f.meh,6*(total+f.perfect+f.good));
    }
    return f;
  }

  function mania({a,has},s) {
    const n=s.perfect+s.great+s.good+s.ok+s.meh+s.miss;
    const quality=n ? (32*s.perfect+30*s.great+20*s.good+10*s.ok+5*s.meh)/(32*n) : 0;
    const weight=(has('NF')?0.75:1)*(has('EZ')?0.5:1);
    const stars=max(0.05,(a.star_rating||0)-0.15);
    return {pp: 8*weight*stars**2.2*max(0,5*quality-4)*(1+min(n,1500)/15000)};
  }

  function fruits({a,has,ar,legacy},s) {
    const dropped=s.miss+s.large_tick_miss;
    const n=s.great+s.large_tick_hit+dropped;
    const total=n+s.small_tick_hit+s.small_tick_miss;
    const accuracy=total ? (n-dropped+s.small_tick_hit)/total : 0;
    const length=0.95+0.3*unit(n/2500)+0.475*log10(max(1,n/2500));
    const combo=a.max_combo ? unit(s.max_combo/a.max_combo)**(legacy?0.8:0.35) : 1;
    const approach=1+0.1*(max(0,ar-9)+max(0,ar-10))+0.025*max(0,8-ar);
    const hidden=ar<=10 ? 1.05+0.075*(10-ar) : 1.01+0.04*max(0,11-ar);
    const bonus=(has('HD')?hidden:1)*(has('FL')?1.35*length:1)*(has('NF')?max(0.9,1-dropped/50):1);
    const base=(5*max(1,(a.star_rating||0)/0.0049)-4)**2/1e5;
    return {pp: base*length*combo*approach*bonus*accuracy**5.5*0.97**dropped};
  }

  function taiko({a,map,rate,od,has,legacy},s) {
    const n=s.great+s.ok+s.meh+s.miss;
    const windowMs=legacy ? (50-3*od)/rate : a.great_hit_window;
    if (!s.great || !(windowMs>0)) return {pp:0};
    const inv=legacy?quantile:drumQuantile;
    const urAt=hits => 10*windowMs/(SQRT2*inv(lowerBound(hits,n)));
    const ur=urAt(s.great), stars=a.star_rating||0, mono=a.mono_stamina_factor||0;
    const converted=legacy?map.convert:(a.is_convert??map.convert);
    const hd=has('HD'), fl=has('FL');
    const duo=hd && fl && !converted ? max(1,1.05*min(1.15,(n/1500)**0.3)) : 1;
    const effort=n*(a.consistency_factor||0);
    const length=legacy ? 1+min(1500,n)/15000 : 1+0.25*effort/(effort+4000);
    const endurance=((legacy?gaussian:drumGaussian)((500-300*mono)/(ur*SQRT2)))**(2+mono);
    function strain(sr) {
      const x=5*max(1,sr/0.11)-4;
      const base=min(x**3/69052.51,x**2.25/1250);
      const lamp=fl?max(1,1.05-min(1,mono/50)*length):1;
      return base*(1+0.1*max(0,stars-10))*length*lamp*endurance;
    }
    if (legacy) {
      const lost=s.miss*max(1,1000/(n-s.miss));
      const skill=strain(stars)*0.986**lost*(has('EZ')?0.9:1)*(hd?1.025:1);
      const timing=100*duo*stars**0.4*(70/ur)**1.1;
      return {pp:1.13*norm(skill,timing)*(hd&&!converted?1.075:1)*(has('EZ')?0.95:1)};
    }
    const low=urAt(n), high=urAt(n*0.8);
    const rhythm=stars ? unit(4*((a.rhythm_difficulty||0)/stars-0.15)) : 0;
    const discount=0.25*rhythm**3*sigmoid(10*((ur-low)/(high-low)-0.5));
    const hidden=fl?1:!has('CL')?0.2:has('EZ')?0.5:1;
    const visibility=hd ? 1+hidden*(converted?0.025:0.1) : 1;
    const difficultyValue=effort ? 1.08*strain(stars*(1-discount))*visibility*
      (0.97+0.03*effort/(effort+1500))**s.miss : 0;
    const accuracyValue=517*duo*0.9885**ur*(1+(50/ur)**2*stars**2.8/600)*
      (hd&&!converted?1.075:1)*(1+0.3*effort/(effort+4000));
    return {pp:difficultyValue+accuracyValue, difficultyValue, accuracyValue, estimatedUnstableRate:ur};
  }

  // Stable scores can constrain the combo break estimate using the score budget.
  function stableBreaks({cap,v1,a,sliders,mods},s,n) {
    if (!sliders || !cap) return s.miss;
    const target=cap-sliders/10;
    if (s.max_combo>=target) return s.miss;
    const ceiling=min((target/max(1,s.max_combo))**2.5,n-s.great,
      s.miss+min(sliders,floor((cap-s.max_combo)/2)));
    const factors={NF:0.5,EZ:0.5,HT:0.3,DC:0.3,HD:1.06,HR:1.06,DT:1.12,NC:1.12,
                   FL:1.12,SO:0.9,RX:0,AP:0};
    const scale=12*(a.legacy_score_base_multiplier??1);
    let weight=scale;
    for (const key of mods.keys()) weight*=factors[key]??1;
    const stride=cap*(cap-2)/max(1,cap-2+2*(a.maximum_legacy_combo_score||0)/scale);
    const perCombo=(n-s.miss)*(300+(a.nested_score_per_object||0))/cap;
    function points(size) {
      const bonus=stride>0 ? (size/stride-1)*(size-2)*weight/2 : 0;
      return s.accuracy*(perCombo*size+bonus);
    }
    const budget=v1-points(s.max_combo);
    return budget>0 ? min(ceiling,max(1,points(cap-s.max_combo)/budget)) : ceiling;
  }

  function estimate(c,s,n,combo,tails) {
    const {a,cap,sliders,classic}=c;
    if (!sliders) return s.miss;
    if (classic && !c.v2 && c.v1>0) return max(s.miss,stableBreaks(c,s,n));
    const fraction=0.04+0.06*min(1,a.aim_top_weighted_slider_factor||0)**2;
    const threshold=cap-(classic ? min(sliders,4+fraction*sliders) : tails);
    if (combo>=threshold) return s.miss;
    const limit=classic ? min(s.ok+s.meh,sliders,floor((cap-combo)/2)) : s.large_tick_miss;
    return max(s.miss,min(s.miss+limit,threshold/max(1,combo)));
  }

  function timingSpread(s,n,notes,windows) {
    const [great,ok,meh]=windows;
    const pool=0.9*notes+0.1*n-s.miss;
    if (pool<=0 || n===s.miss) return null;
    const good=max(0,pool-s.meh), top=max(0,good-s.ok);
    const p=lowerBound(top,max(1,good));
    let variance=ok**2/3;
    if (p>0.01) {
      const sigma=great/(SQRT2*quantile(p)), t=ok/sigma;
      variance=sigma**2*(1-sqrt(2/PI)*t*exp(-t*t/2)/gaussian(t/SQRT2));
    }
    const edge=(ok*ok+ok*meh+meh*meh)/3;
    return sqrt((good*variance+(pool-good)*edge)/pool);
  }

  function standard(c,s) {
    const {has,a,rate,ar,od,classic,sliders,cap}=c;
    const n=s.great+s.ok+s.meh+s.miss, acc=s.accuracy;
    const combo=min(s.max_combo,a.max_combo||cap);
    const tails=s.slider_tail_hit===undefined ? 0 : max(0,sliders-number(s.slider_tail_hit));
    const windows=[80-6*od,140-8*od,200-10*od].map(x=>(floor(x)-0.5)/rate);
    const adjusted=(79.5-windows[0])/6;
    const baseMiss=min(n,estimate(c,s,n,combo,tails));
    const relax=has('RX'), blind=has('BL'), trace=has('TC');
    const ratio=max(0,adjusted/13.33);
    const misses=relax ? min(n,baseMiss+0.75*s.ok*max(0,1-ratio)+s.meh*max(0,1-ratio**5)) : baseMiss;
    const minor=s.ok+s.meh;
    function sliderLoss(factor) {
      if (!classic || !minor || !cap || baseMiss<=1) return 0;
      const t=unit(baseMiss-1), expected=min(minor,baseMiss*(factor||0));
      return expected*(minor+4.5-expected)/(minor+4)*t*t*(3-2*t)*sigmoid(15*(0.67-combo/cap));
    }
    const aimLoss=sliderLoss(a.aim_top_weighted_slider_factor);
    const speedLoss=sliderLoss(a.speed_top_weighted_slider_factor);
    const limit=n-s.great+s.large_tick_miss;
    const power=x=>c.legacy ? (5*max(1,x/0.0675)-4)**3/1e5 : 4*max(0,x)**3;
    function penalty(loss,count) {
      if (!misses) return 1;
      if (!(count>1)) return 0;
      return 0.93/(1+loss/(4*log(count)));
    }

    const sf=a.slider_factor??1, hard=a.aim_difficult_slider_count||0;
    const drops=classic ? min(n-s.great,cap-combo) : tails+s.large_tick_miss;
    const tracking=hard>0 && sliders ? sf+(1-sf)*(1-unit(drops/hard))**3 : 1;
    const length=0.95+0.35*unit(n/2000)+0.5*log10(max(1,n/2000));
    let aim=has('AP') ? 0 : power((a.aim_difficulty||0)*tracking)*length*acc*
      penalty(min(limit,misses+aimLoss),a.aim_difficult_strain_count);
    if (blind) aim*=1.3+0.0016*n*acc**16*(1-0.003*c.hp**2)/(1+2*misses);
    else if (trace) {
      const low=max(0,7-max(0,ar))+1-1.5**min(0,ar);
      aim*=1.0275+0.0125*(12-max(7,ar))*(1+sf**6)+0.025*low*sf**6;
    }

    const spread=timingSpread(s,n,a.speed_note_count||0,windows);
    const difficulty=a.speed_difficulty||0;
    let speed=0;
    if (!relax && spread>0 && difficulty>0) {
      const raw=power(difficulty), cutoff=100+220*(22/spread)**6.5;
      const excess=max(0,raw-cutoff);
      const corrected=raw-unit((spread-22)/5)*(excess-50*Math.log1p(excess/50));
      const hit=gaussian(20*(4/difficulty)**0.35/spread);
      speed=corrected*hit*hit*(blind?1.12:1)*penalty(min(limit,misses+speedLoss),a.speed_difficult_strain_count);
    }

    const judged=c.circles+(!classic||c.v2?sliders:0);
    const precise=judged ? max(0,(6*(s.great-max(0,n-judged))+2*s.ok+s.meh)/(6*judged)) : 0;
    const accuracyValue=relax ? 0 : 2.83*1.52163**adjusted*precise**24*
      (judged/1000)**(judged<1000?0.3:0.1)*(blind?1.14:trace?1+0.08*unit((11.5-ar)/1.5):1);
    const reading=power(a.reading_difficulty||0)*acc**3*penalty(misses+aimLoss,a.reading_difficult_note_count);
    const comboScale=cap ? unit(combo/cap)**0.8 : 1;
    const lampLoss=misses ? 0.97*(1-(misses/n)**0.775)**(misses**0.875) : 1;
    const flashlight=has('FL') ? 12.5*(a.flashlight_difficulty||0)**2*comboScale*lampLoss*(1+acc) : 0;
    const overlap=reading>0 ? max(0.25,unit(flashlight/reading)) : 1;
    const multiplier=1.12*(has('NF') ? max(0.9,1-baseMiss/50) : 1)*
      (has('SO') && n ? 1-(c.spinners/n)**0.85 : 1);
    const pp=multiplier*norm(aim,speed,accuracyValue,reading,flashlight*overlap);
    return {pp,aim,speed,accuracyValue,reading,flashlight,effectiveMissCount:misses,
            usingClassicSliderAccuracy:classic,speedDeviation:spread};
  }

  const modes=[standard,taiko,fruits,mania];
  function buildScore(input,attributes={}) {
    if (!input?.beatmap || !Number.isInteger(input.ruleset_id) || !modes[input.ruleset_id]) return null;
    const c=context(input,attributes||{});
    const evaluate=row=>modes[c.mode](c,row);
    const statistics=hits(input.statistics,input.max_combo,input.accuracy);
    const fc_statistics=fullCombo(c,statistics);
    const maximum_statistics=hits(input.maximum_statistics,c.cap,1);
    return {statistics,fc_statistics,maximum_statistics,ppSystem:normalizePpSystem(input.pp_system),
      calculator:evaluate(statistics),
      get calculator_fc(){return evaluate(fc_statistics);},
      get calculator_ss(){return evaluate(maximum_statistics);}
    };
  }

  function computeIfFc(input,attributes) {
    const score=buildScore(input,attributes);
    const pp=score?.calculator_fc.pp;
    if (!Number.isFinite(pp) || pp<=0) return null;
    const current=score.calculator.pp;
    return {pp,currentPp:Number.isFinite(current)?current:null,fcAccuracy:score.fc_statistics.accuracy};
  }

  const api={buildScore,computeIfFc,normalizePpSystem,PP_SYSTEM_LIVE_V19:'live-v19',
    PP_SYSTEM_LEGACY:'legacy',LIVE_REWORK:Object.freeze({version:19,code:'live',id:1,
      updatedAt:'2026-07-19 12:09',commit:'b11b274d1cb5c22eabe9dba5df14fa1e4ecc4e6d'})};
  if (typeof module !== 'undefined' && module.exports) module.exports=api;
  host.PpCalc=api;
})(globalThis);

