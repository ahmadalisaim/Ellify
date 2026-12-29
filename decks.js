// Two reusable media elements; their Web Audio nodes can be attached once.
export function createDecks({onProgress,onEnd,onError}) {
 const decks=[new Audio(),new Audio()];const urls=new Map();let live=decks[0],fade=null,clock=0,vol=.8,request=0,loading=false;
 function reset(a){a.pause();a.removeAttribute('src');a.load();let url=urls.get(a);if(url)URL.revokeObjectURL(url);urls.delete(a)}
 function clearFade(){clearInterval(clock);clock=0;if(fade)reset(fade.old);fade=null;live.volume=vol}
 function ramp(){if(!fade)return;const t=performance.now();if(!live.paused)fade.elapsed+=(t-fade.last)/1000;fade.last=t;
 const x=Math.min(1,fade.elapsed/fade.seconds);live.volume=vol*Math.sin(x*Math.PI/2);fade.old.volume=vol*Math.cos(x*Math.PI/2);if(x>=1||fade.old.ended)clearFade()}
 for(const a of decks){a.preload='metadata';a.addEventListener('timeupdate',()=>{if(a===live&&!loading)onProgress(a.currentTime,Number.isFinite(a.duration)?a.duration:0)});a.addEventListener('ended',()=>{if(a===live&&!loading)onEnd()});a.addEventListener('error',()=>{if(a===live&&!loading&&a.currentSrc)onError()})}
 return {decks,get active(){return live},async play(blob,seconds=0){const seq=++request;clearFade();const old=live,next=decks.find(d=>d!==old);reset(next);const url=URL.createObjectURL(blob);urls.set(next,url);next.src=url;const overlap=seconds>0&&!old.paused&&!old.ended;next.volume=overlap?0:vol;loading=true;
 try{await next.play();if(seq!==request)return false;live=next;if(overlap){fade={old,seconds,elapsed:0,last:performance.now()};clock=setInterval(ramp,24)}else reset(old);return true}catch(e){if(seq===request)reset(next);throw e}finally{if(seq===request)loading=false}},
 stop(){request++;loading=false;clearFade();decks.forEach(reset)},pause(){live.pause();if(fade)fade.old.pause()},async resume(){if(fade){fade.last=performance.now();await fade.old.play().catch(()=>clearFade())}await live.play()},seek(v){clearFade();live.currentTime=v},volume(v){vol=Math.max(0,Math.min(1,v));if(fade)ramp();else live.volume=vol},endFade:clearFade}
}
