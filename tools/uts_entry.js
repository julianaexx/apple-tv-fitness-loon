// Metadata-only Apple TV subtitle routing. No playback fetching or translation.
(function () {
  const CATALOG = /* INSERT_CATALOG */ null;
  const PREFIX='https://hls-amt.itunes.apple.com/__loon_f1_cc/v4/';
  const STORAGE_PREFIX='f1cc-v4-';
  const args=typeof $argument==='object' && $argument ? $argument : {};
  const apiKey=String(args.deepseek_key||'').trim();
  const hasKey=/^sk-[A-Za-z0-9_-]+$/.test(apiKey);
  function resource(key,kind){return PREFIX+key+'/'+kind;}
  function hash(text){let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return(h>>>0).toString(16);}
  function write(key,value){try{return $persistentStore.write(JSON.stringify(value),STORAGE_PREFIX+key);}catch(_){return false;}}
  const vodPlayback=/^https:\/\/play(?:-edge)?(?:-cdn)?\.itunes\.apple\.com\/WebObjects\/MZPlayLocal\.woa\/hls\/subscription\/playlist\.m3u8\?[^#\s\\]+$/;
  function masterSource(value){
    return vodPlayback.test(value||'')||/^https:\/\/linear\.tv\.apple\.com\/v1\/hls\/playlist\.m3u8\?[^#\s]+$/.test(value||'');
  }
  function vodIdentity(value){
    const program=field(value,'id'),asset=field(value,'a');
    return /^\d+$/.test(program||'')&&/^\d+$/.test(asset||'')?{program,asset}:null;
  }
  function field(value,name){
    const at=value.indexOf('?');
    if(at<0)return null;
    const query=value.slice(at+1);
    const pair=query.split('&').find(part=>part.startsWith(name+'='));
    try{return pair?decodeURIComponent(pair.slice(name.length+1)):null;}catch(_){return null;}
  }
  function identity(value){
    try{
      const ref=field(value,'referenceId');if(ref)return 'ref-'+ref;
      const asset=field(value,'a'),program=field(value,'id');return asset&&program?'asset-'+program+'-'+asset:null;
    }catch(_){return null;}
  }
  function staticSource(value){
    if(typeof value!=='string')return value;
    const source=value.replace(/^https:\/\/play-edge-cdn\.itunes\.apple\.com(?=\/)/i,'https://play-edge.itunes.apple.com')
      .replace(/^https:\/\/play-cdn\.itunes\.apple\.com(?=\/)/i,'https://play.itunes.apple.com');
    const bridge=(path,rev,target)=>'https://hls-amt.itunes.apple.com'+path+'?rev='+encodeURIComponent(rev)+'&src='+encodeURIComponent(target);
    if(/^https:\/\/linear\.tv\.apple\.com\/v1\/hls\/playlist\.m3u8\?/.test(source)){
      const preview=CATALOG.previews.find(row=>row.referenceId===field(source,'referenceId')
        &&(!row.serviceId||row.serviceId===field(source,'serviceId')));
      return preview?bridge(preview.masterPath,preview.revision,source):value;
    }
    if(!/^https:\/\/play(?:-edge)?\.itunes\.apple\.com\//i.test(source))return value;
    if(masterSource(source)){
      const replay=CATALOG.replays.find(row=>row.programId===field(source,'id')&&row.assetId===field(source,'a'));
      if(replay)return bridge('/__f1_replay_master/'+replay.slug+'/index.m3u8',replay.revision,source);
    }
    const movie=Object.keys(CATALOG.movies).find(asset=>source.includes(asset));
    return movie?bridge('/__apple_movie_master/'+CATALOG.movies[movie]+'/index.m3u8',
      CATALOG.revisions[movie]||(movie==='6796433608'?'v260925a':'v260904a'),source):value;
  }
  function registerUTS(body){
    let changed=0;
    function walk(node,inherited,airing,isCondensed){
      if(!node||typeof node!=='object')return;
      const meta=node.canonicalMetadata||{};
      const league=meta.leagueShortName||meta.leagueName||node.leagueShortName||node.leagueName;
      const f1=league?/^(?:f1|formula 1)$/i.test(league):inherited;
      const type=node.airingType||airing;
      const condensed=isCondensed||/^condensed$/i.test(node.recapType||meta.recapType||'')
        ||[node.title,node.shortTitle,node.feedName,meta.title,meta.shortTitle].some(value=>
          typeof value==='string'&&/\brace\s+in\s+30\b|(?:30\s*分钟.*精简|精简.*30\s*分钟)/i.test(value));
      for(const key of Object.keys(node)){
        if(key!=='hlsUrl'||typeof node[key]!=='string'){walk(node[key],f1,type,condensed);continue;}
        const source=node[key],fixed=staticSource(source);
        if(fixed!==source){node[key]=fixed;changed++;continue;}
        const replay=/^on.?demand$/i.test(type||'')||(!type&&source.includes('/hls/subscription/playlist.m3u8?'));
        if(f1&&replay&&hasKey&&masterSource(source)&&(!vodPlayback.test(source)||vodIdentity(source))){
          const id=identity(source);
          if(id){
            const token=hash(condensed?'condensed:'+source:source);
            const master=resource(token,'master.m3u8');
            const encodedSource=vodPlayback.test(source)&&source.length<=4096?encodeURIComponent(source):null;
            if(encodedSource&&encodedSource.length<=12288){
              node[key]=master+'?src='+encodedSource;
              changed++;
            }else if(write('event-'+token,{identity:id,source,condensed:!!condensed,at:Date.now()})){
              node[key]=master;changed++;
            }
          }
        }
      }
    }
    const data=JSON.parse(body);walk(data,false);
    return changed?JSON.stringify(data):null;
  }
  try {
    const source=$request.url;
    if(typeof $response==='undefined'||Number($response.status)!==200
        ||!/^https:\/\/uts-api\.itunes\.apple\.com\/uts\/(?:v1|v2|v3)\/(?:sporting-events|movies)\//.test(source)
        ||typeof $response.body!=='string'||!$response.body.includes('"hlsUrl"')){
      $done({});
      return;
    }
    const output=registerUTS($response.body);
    $done(output?{body:output}:{});
  } catch (_) {
    $done({});
  }
})();
