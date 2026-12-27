// Explicit ownership for optional feature instances. No timers/listeners until
// a feature creates a scope. Disposal is idempotent and aborts in-flight work.
(() => {
    if(globalThis.VipLifecycle)return;
    const createScope=()=>{
        const controller=new AbortController(),releases=new Set();let disposed=false;
        const own=release=>{
            if(disposed){release();return ()=>{};}
            releases.add(release);
            return ()=>{if(releases.delete(release))release();};
        };
        const listen=(target,type,callback,options)=>{
            if(!target)return ()=>{};
            target.addEventListener(type,callback,options);
            return own(()=>target.removeEventListener(type,callback,options));
        };
        const frame=callback=>{
            if(disposed)return;
            let release;
            const id=requestAnimationFrame(time=>{release();if(!disposed)callback(time);});
            release=own(()=>cancelAnimationFrame(id));
        };
        const dispose=()=>{
            if(disposed)return;
            disposed=true;controller.abort();
            for(const release of [...releases]){releases.delete(release);try{release();}catch(error){console.warn('[VIP cleanup]',error);}}
        };
        return Object.freeze({signal:controller.signal,own,listen,frame,dispose,get disposed(){return disposed;}});
    };
    globalThis.VipLifecycle=Object.freeze({createScope});
})();
