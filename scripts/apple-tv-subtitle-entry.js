// Metadata-only Apple TV subtitle routing. No playback fetching or translation.
(function () {
  const CATALOG = {"previews":[{"station":"19-mexico","referenceId":"umc.cmr.f1live.sp.44pxqond8524r9rdavtv5frb0","revision":"f1pv261104a-mx","aliases":["mx20261104a","mx20261104b","mx20261104c"],"masterPath":"/__f1_mx_live_preview/master.m3u8"},{"station":"20-sao-paulo","referenceId":"umc.cmr.f1live.sp.4u929zfqzsx24g94h48fc52os","revision":"sp20261109b","aliases":[],"masterPath":"/__f1_sp_live_preview/master.m3u8"},{"station":"21-las-vegas","referenceId":"umc.cmr.f1live.sp.kc2u2tlvwg373tboxy54uvwk","revision":"lv20261123a","aliases":[],"masterPath":"/__f1_lv_live_preview/master.m3u8"},{"station":"22-qatar","referenceId":"umc.cmr.f1live.sp.6wrc7c806c90d5uncxtjxof70","revision":"f1pv261130a-qatar","aliases":[],"masterPath":"/__f1_qatar_live_preview/master.m3u8","serviceId":"tvs.vds.241505"}],"revisions":{"6822052354":"nov1103-af0ce1150f0c","6820735971":"nov1103-e0c60e7390f7","6822050128":"nov1103-6fc55b7e640e","6822053507":"nov1103-8fd5be969c2b","6822048451":"nov1103-f8230d9bb2f5","6822054779":"nov1103-88e1f9dbab3b","6822072736":"nov1103-69640299476e","6820730686":"nov1103-6ef1d79f94db","6822050541":"nov1103-6daa17ad6475","6822054364":"nov1103-cedd5982069e","6822101531":"nov1103-74a882e2b88d","6822048777":"nov1103-247c33b4a2e1","6822054977":"nov1103-2bcdd526499b","6822050093":"nov1103-4727ffd19d96","6820740030":"nov1103-7376a389d1f6","6820731539":"nov1103-0b7da4b5ad97","6824697268":"nov1103-a1bc6bcda5e8","6822040006":"nov1103-0a760bc619f6","6820740767":"nov1103-2e1ab7dbca31"},"movies":{"6793693246":"2016-arrival","6804923769":"2003-master-and-commander","6822052354":"1995-12-monkeys","6820735971":"1993-dave","6822050128":"2014-interstellar","6822053507":"1994-pulp-fiction","6822048451":"1994-forrest-gump","6822054779":"2016-the-nice-guys","6822072736":"2002-minority-report","6820730686":"1995-bad-boys","6822050541":"2013-prisoners","6822054364":"2008-rachel-getting-married","6822101531":"1989-dead-poets-society","6822048777":"2008-get-smart","6822054977":"2006-talladega-nights","6822050093":"2009-julie-and-julia","6820740030":"1988-big","6820731539":"1995-clueless","6824697268":"2004-anchorman","6822040006":"2010-eat-pray-love","6820740767":"2008-body-of-lies"},"replays":[{"slug":"australia","programId":"1337486392","assetId":"1881724926","revision":"f1aur22m1"},{"slug":"china","programId":"1337522687","assetId":"1881777941","revision":"f1cnr21m2"},{"slug":"japan","programId":"1326620577","assetId":"1881763666","revision":"f1jpr20m1"},{"slug":"miami","programId":"1364568578","assetId":"1881733891","revision":"f1mir20m1"},{"slug":"canada","programId":"1392837560","assetId":"1881753363","revision":"f1car20m1"},{"slug":"monaco","programId":"1411825097","assetId":"1881742204","revision":"f1mcr25m1"},{"slug":"barcelona-catalunya","programId":"1413846083","assetId":"1881690171","revision":"f1bar17m1"},{"slug":"austria","programId":"1429344944","assetId":"1882150267","revision":"f1atr22m1"},{"slug":"great-britain","programId":"1436852938","assetId":"1881739464","revision":"f1gbr26m1"},{"slug":"belgium","programId":"1457248952","assetId":"1881786635","revision":"f1ber12m1"},{"slug":"hungary","programId":"1461869625","assetId":"1881700068","revision":"f1hur32m1"},{"slug":"netherlands","programId":"1478680801","assetId":"1882152939","revision":"f1ntr23m1"},{"slug":"spain","programId":"1497835498","assetId":"1881721455","revision":"f1spr22m1"},{"slug":"italy-monza","programId":"1498372256","assetId":"1881758693","revision":"italy-r7-b1d0b3c2f4d9"},{"slug":"azerbaijan","programId":"1509835184","assetId":"1882094604","revision":"azr1-76f792623176"},{"slug":"bahrain-malaysia","programId":"1526866852","assetId":"6819360836","revision":"bhm1-57ce7a36cff3"},{"slug":"bahrain-malaysia","programId":"1529375473","assetId":"6819360836","revision":"bhm1-57ce7a36cff3"},{"slug":"singapore","programId":"1525529454","assetId":"1881782888","revision":"20261024r7"},{"slug":"united-states","programId":"1536601273","assetId":"1881678292","revision":"20261107r6"},{"slug":"mexico","programId":"1543396071","assetId":"1882105309","revision":"f1mx20261117r6"},{"slug":"sao-paulo","programId":"1549722223","assetId":"1881773247","revision":"f1sp20261123r1-74233bf75e98"}]};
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
