// Lightweight route/button adapter. Workbook UI and calculations load on use.
(() => {
    if (globalThis.VipTournamentLauncher) return;
    const key='oep-util-profile-refsheet';
    const icon=globalThis.VipSettings.profileActionIcons.refsheet.svg;
    let helpers, enabled=false, loaded=false, pendingMatch=null;
    const flag=value=>globalThis.VipSettings.utilityFlag(value,globalThis.VipSettings.utilityDefault(key));
    const sync=nextHelpers=>{
        if(nextHelpers)helpers=nextHelpers;
        if(globalThis.VipTournaments){globalThis.VipTournaments.sync(helpers);return;}
        const profile=/^\/users\/\d+(?:\/|$)/.test(location.pathname);
        const match=location.pathname.match(/^\/community\/matches\/(\d+)\/?$/)?.[1];
        if(pendingMatch&&pendingMatch.id!==match)pendingMatch=null;
        if(match){
            globalThis.VipFeatures.load('tournaments').then(()=>{
                globalThis.VipTournaments.sync(helpers);
                if(pendingMatch&&location.pathname===`/community/matches/${pendingMatch.id}`)globalThis.VipTournaments.updateGames(pendingMatch.id,pendingMatch.games);
                pendingMatch=null;
            }).catch(error=>console.warn('[VIP tournaments]',error));
        }
        if(!profile||!loaded||!enabled){helpers?.remove('vip-refsheet-btn');return;}
        if(document.getElementById('vip-refsheet-btn'))return;
        const uk=['ua','uk'].includes(localStorage.getItem('osu_custom_bg_lang'));
        helpers?.mount({id:'vip-refsheet-btn',order:7,kind:'refsheet',title:uk?'Турніри та рефшити':'Tournaments & ref sheets',label:uk?'Рефшити':'Ref sheets',icon,onClick:async()=>{
            const route=location.pathname;
            try{
                await globalThis.VipFeatures.load('tournaments');
                if(location.pathname===route){globalThis.VipTournaments.sync(helpers);globalThis.VipTournaments.open();}
            }catch(error){console.warn('[VIP tournaments]',error);}
        }});
    };
    globalThis.VipTournamentLauncher={sync,updateGames:(id,games)=>{
        if(globalThis.VipTournaments)return globalThis.VipTournaments.updateGames(id,games);
        pendingMatch={id:String(id),games:[...games]};
    }};
    chrome.storage.local.get([key],data=>{enabled=flag(data?.[key]??localStorage.getItem(key));loaded=true;sync();});
    chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&Object.hasOwn(changes,key)){enabled=flag(changes[key].newValue);loaded=true;sync();}});
})();
