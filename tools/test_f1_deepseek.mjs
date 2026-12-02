import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const preview = process.argv.includes('--candidate');
const root = fileURLToPath(new URL('../', import.meta.url));
const plugin = preview ? execFileSync('python', ['-c',
  'import sys; sys.path.insert(0, "tools"); import generate_loon as g; print(g.generate(g.F1_CANDIDATE_URL)[0][g.F1_PLUGIN], end="")'],
  {cwd: root, encoding: 'utf8'}) : readFileSync(new URL('../loon/apple-video-subtitles-f1-deepseek.plugin', import.meta.url), 'utf8');
const rules = plugin.split('\n').filter(line => /tag=(?:AppleTV\.Subtitles\.UTS|F1\.DeepSeek\.Subtitles),/.test(line))
  .map(line => ({type: line.split(' ')[0], pattern: new RegExp(line.split(' ')[1]),
    script: /script-path=([^,]+)/.exec(line)[1]}));
const stableRevision = 'e288875183d24605a7f3a88e50ff69e35741dea3';
const stableUrl = 'https://cdn.jsdelivr.net/gh/julianaexx/apple-tv-fitness-loon@' + stableRevision + '/scripts/apple-f1-deepseek-vod.js';
const stableSource = execFileSync('git', ['show', stableRevision + ':scripts/apple-f1-deepseek-vod.js'],
  {cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8'});
assert.equal(readFileSync(new URL('../scripts/apple-f1-deepseek-vod.js', import.meta.url), 'utf8'), stableSource);
const runtimes = new Map([[stableUrl, new vm.Script(stableSource)]]);
const entryRule = rules.find(rule => rule.type === 'http-response');
const entrySource = readFileSync(new URL('../scripts/apple-tv-subtitle-entry.js', import.meta.url), 'utf8');
assert.ok(entryRule.script.endsWith('/scripts/apple-tv-subtitle-entry.js'));
assert.doesNotMatch(entrySource, /\$httpClient|F1Captions|chat\/completions/);
runtimes.set(entryRule.script, new vm.Script(entrySource));
const candidate = rules.find(rule => rule.type === 'http-request').script !== stableUrl;
if (candidate) {
  const requestRule = rules.find(rule => rule.type === 'http-request');
  const candidateSource = readFileSync(new URL('../scripts/apple-f1-deepseek-vod-candidate.js', import.meta.url), 'utf8');
  assert.notEqual(entryRule.script, requestRule.script);
  assert.notEqual(requestRule.script, stableUrl);
  assert.doesNotMatch(candidateSource, /registerUTS|staticSource|uts-api/);
  runtimes.set(requestRule.script, new vm.Script(candidateSource));
}
const uts = 'https://uts-api.itunes.apple.com/uts/v3/sporting-events/example';
const linear = 'https://linear.tv.apple.com/v1/hls/playlist.m3u8?referenceId=';
const license = 'https://linear.tv.apple.com/v1/hls/streaming-key-delivery';
const source = linear + 'practice';
const english = 'https://vod-ak-aoc.tv.apple.com/captions/index.m3u8';
const vttSource = 'https://vod-ak-aoc.tv.apple.com/captions/part.webvtt?signed=test';
const nextVttSource = 'https://vod-ak-aoc.tv.apple.com/captions/next.webvtt';
const store = new Map();
const sources = new Map();
let apiCalls = 0;

function run(url, {body, responseStatus = 200, key = 'sk-test-only', api = 'ok', delayedSource, requested = [], logs = [], elapsedByUrl = {}, reply,
  original = ['Box this lap.'], chinese = ['这圈进站。']} = {}) {
  const rule = rules.find(rule => rule.type === (body === undefined ? 'http-request' : 'http-response') && rule.pattern.test(url));
  if (!rule && body !== undefined) return {};
  assert.ok(rule, url);
  const runtime = runtimes.get(rule.script);
  assert.ok(runtime, 'No offline fixture for pinned runtime ' + rule.script);
  const done = [], timers = new Map();
  let timerId = 0, late, elapsed = 0;
  const started = Date.now();
  runtime.runInNewContext({
    Uint8Array, console: {log: line => logs.push(line)}, Date: {now: () => started + elapsed},
    $request: {url, headers: {Cookie: 'mock-cookie', Authorization: 'mock-apple-token'}},
    ...(body === undefined ? {} : {$response: {status: responseStatus, body}}),
    $argument: {deepseek_key: key}, $done: value => done.push(value),
    $persistentStore: {read: name => store.get(name), write(value, name) { store.set(name, value); return true; }},
    setTimeout(fn) { timers.set(++timerId, fn); return timerId; },
    clearTimeout(id) { timers.delete(id); },
    $httpClient: {
      get(options, callback) {
        assert.equal(options.headers.Authorization, undefined);
        assert.equal(options.headers.Cookie, undefined);
        assert.equal(options['auto-redirect'], false);
        requested.push(options);
        const data = sources.get(options.url);
        const complete = () => {
          elapsed += elapsedByUrl[options.url] || 0;
          callback(null, {status: data ? 200 : 404}, data);
        };
        if (options.url === delayedSource) late = complete;
        else complete();
      },
      post(options, callback) {
        apiCalls++;
        assert.equal(options.url, 'https://api.deepseek.com/chat/completions');
        assert.equal(options.headers.Cookie, undefined);
        const request = JSON.parse(options.body);
        assert.equal(request.model, 'deepseek-flash');
        assert.equal(request.thinking.type, 'disabled');
        const {subtitles} = JSON.parse(request.messages[1].content);
        assert.deepEqual(subtitles.map(cue => cue.id), subtitles.map((_, id) => id));
        if (!reply) assert.deepEqual(subtitles.map(cue => cue.text), original);
        if (reply) {
          const [status, response] = reply(subtitles, request);
          callback(null, {statusCode: status}, response);
          return;
        }
        const translated = JSON.stringify({choices: [{
          finish_reason: 'stop', message: {content: JSON.stringify({translations: chinese})},
        }]});
        late = () => callback(null, {status: api === 'error' ? 429 : 200}, translated);
        if (api !== 'timeout') late();
      },
    },
  }, {timeout: 1500});
  for (const timer of timers.values()) timer();
  if (api === 'timeout' || delayedSource) late?.();
  assert.equal(done.length, 1);
  return JSON.parse(JSON.stringify(done[0]));
}

function entry(hlsUrl, title, airingType = 'OnDemand', leagueShortName = 'F1') {
  return {canonicalMetadata: {leagueShortName, title}, airingType, assets: {hlsUrl, fpsKeyServerUrl: license}};
}

for (const route of ['user/settings', 'shelves/player-tabs/uts.col.PlayerTabUpNext', 'view/home', 'canvases/home', 'configurations', 'view/product/example']) {
  const target = 'https://uts-api.itunes.apple.com/uts/v3/' + route;
  assert.ok(!rules.some(rule => rule.pattern.test(target)), 'page endpoints must bypass the script entirely');
  const requested = [], logs = [], before = apiCalls;
  assert.deepEqual(run(target, {body: JSON.stringify({data: {settings: {}, items: []}}), requested, logs}), {});
  assert.deepEqual(run(target, {body: '<html>Unavailable</html>', responseStatus: 503}), {});
  assert.deepEqual(run(target, {body: '{broken-json'}), {});
  assert.deepEqual(requested, []);
  assert.equal(apiCalls, before, 'UTS page responses must never call the translation service');
  assert.equal(logs.length, 0, 'page endpoints must not execute a script');
}
for (const version of ['v1', 'v2', 'v3']) {
  for (const route of ['user/settings', 'shelves/home', 'view/home']) {
    assert.ok(!entryRule.pattern.test('https://uts-api.itunes.apple.com/uts/' + version + '/' + route));
  }
}
for (const route of ['sporting-events/example', 'movies/example']) {
  const target = 'https://uts-api.itunes.apple.com/uts/v3/' + route;
  assert.ok(entryRule.pattern.test(target));
  assert.deepEqual(run(target, {body: '{broken-json'}), {});
  assert.deepEqual(run(target, {body: '{"data":{}}'}), {});
  assert.deepEqual(run(target, {body: '<html>Unavailable</html>', responseStatus: 503}), {});
}

const replay = 'https://play.itunes.apple.com/WebObjects/MZPlayLocal.woa/hls/subscription/playlist.m3u8';
const titles = ['Practice 1', 'Qualifying', 'Sprint', 'Sprint Qualifying'];
const inputs = [
  ...titles.map((title, index) => entry(index ? linear + index : source, title)),
  entry(replay + '?id=1498372256&a=1881758693', 'Monza'),
  entry(linear + 'umc.cmr.f1live.sp.6wrc7c806c90d5uncxtjxof70&serviceId=tvs.vds.241505', 'Qatar'),
  entry(replay + '?a=6822052354', 'Movie', 'OnDemand', 'Other'),
  entry(replay + '?a=1880499459', 'DTS', 'OnDemand', 'Other'),
  entry(linear + 'live', 'Live', 'Live'),
  entry(linear + 'other', 'Other', 'OnDemand', 'Other'),
];
const rewritten = JSON.parse(run(uts, {body: JSON.stringify(inputs)}).body);
const noKey = JSON.parse(run(uts, {body: JSON.stringify(inputs), key: ''}).body);
for (const row of rewritten) assert.equal(row.assets.fpsKeyServerUrl, license);
const resultUrls = rewritten.map(row => row.assets.hlsUrl);
resultUrls.slice(0, 4).forEach(url => assert.match(url, /__loon_f1_cc\/v4\/.*\/master\.m3u8$/));
assert.deepEqual(noKey.slice(0, 4), inputs.slice(0, 4));
assert.match(resultUrls[4], /__f1_replay_master\/italy-monza/);
assert.match(resultUrls[5], /__f1_qatar_live_preview/);
assert.match(resultUrls[6], /__apple_movie_master\/1995-12-monkeys/);
assert.deepEqual(rewritten.slice(7), inputs.slice(7));
assert.equal(run(resultUrls[0]).response.headers.Location, source);

const vtt = 'WEBVTT\nX-TIMESTAMP-MAP=LOCAL:00:00:00.000,MPEGTS:900000\n\n00:01.000 --> 00:02.000 line:85%\nBox this lap.\n\n';
const master = '#EXTM3U\n#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",LANGUAGE="en",NAME="English",URI="' + english + '"\n'
  + '#EXT-X-STREAM-INF:BANDWIDTH=900000,CODECS="avc1",SUBTITLES="subs"\nvideo.m3u8\n';
sources.set(source, master);
sources.set(english, '#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\npart.webvtt?signed=test\n'
  + '#EXTINF:6,\nnext.webvtt\n#EXT-X-ENDLIST\n');
sources.set(vttSource, vtt);
const injected = run(resultUrls[0]).response.body;
assert.match(injected, /LANGUAGE="en"/);
assert.match(injected, /LANGUAGE="zh-Hans"/);
const listUrl = /URI="(https:\/\/hls-amt[^"]+)"/.exec(injected)[1];
const [segmentUrl, nextSegmentUrl] = run(listUrl).response.body.split('\n').filter(line => line.endsWith('.vtt'));
const vttHeader = vtt.split('\n\n')[0] + '\n\n';
assert.equal(run(segmentUrl, {api: 'error'}).response.body, vttHeader);
assert.equal(run(segmentUrl, {api: 'timeout'}).response.body, vttHeader);
assert.equal(run(segmentUrl).response.body, vtt.replace('Box this lap.', '这圈进站。'));
assert.equal(run(segmentUrl).response.body, vtt.replace('Box this lap.', '这圈进站。'));
assert.equal(apiCalls, 3);
const msg = (translations, reason = 'stop') => JSON.stringify({
  choices: [{finish_reason: reason, message: {content: JSON.stringify({translations})}}],
});
const indexedSource = 'WEBVTT\n\n00:00.000 --> 00:01.000\nFirst sector.\n\n'
  + '00:01.000 --> 00:02.000\nSecond sector.\n\n';
sources.set(vttSource, indexedSource);
const partialLogs = [];
const partial = run(segmentUrl, {logs: partialLogs,
  reply: () => [200, msg([{id:1,text:'第二计时段。'}], 'length')]}).response.body;
assert.equal(partial, 'WEBVTT\n\n00:01.000 --> 00:02.000\n第二计时段。\n\n');
assert.ok(partialLogs.some(line => line.includes('1/2')));
const authLogs = [];
run(segmentUrl, {logs: authLogs, reply: () => [401, 'mock secret body']});
assert.ok(authLogs.some(line => line.includes('HTTP 401')));
assert.ok(authLogs.every(line => !line.includes('mock secret body')));
const message = content => JSON.stringify({choices:[{finish_reason:'stop',message:{content}}]});
sources.set(vttSource, indexedSource.replace('First sector.', 'Three laps to go.'));
const retriedFormats = [], retryLogs = [];
const retried = run(segmentUrl, {logs: retryLogs, reply: (input, request) => {
  assert.deepEqual(input, [{id:0, text:'Three laps to go.'}]);
  const format = request.response_format.type;
  retriedFormats.push(format);
  return [200, message(format === 'json_object' ? '{"translations": [' : '0|还剩三圈。')];
}}).response.body;
assert.deepEqual(retriedFormats, ['json_object','text']);
assert.ok(retryLogs.some(line => line.includes('用编号文本重试一次')));
assert.match(retried, /00:00\.000 --> 00:01\.000\n还剩三圈。/);
sources.set(vttSource, indexedSource.replace('First sector.', 'New fastest lap.'));
const fenced = String.fromCharCode(96).repeat(3);
assert.match(run(segmentUrl, {reply: () => [200, message(fenced + 'json\n'
  + JSON.stringify({translations:[{id:0,text:'刷新最快圈。'}]}) + '\n' + fenced)]}).response.body, /刷新最快圈。/);
sources.set(vttSource, indexedSource.replace('First sector.', 'Pit window opens.'));
const emptyFormats = [];
const empty = run(segmentUrl, {reply: (_, request) => {
  emptyFormats.push(request.response_format.type);
  return [200, message('')];
}}).response.body;
assert.deepEqual(emptyFormats, ['json_object','text']);
assert.doesNotMatch(empty, /Pit window/);
const bigVtt = 'WEBVTT\n\n' + Array.from({length: 41}, (_, index) => {
  const stamp = n => String(Math.floor(n / 60)).padStart(2,'0') + ':' + String(n % 60).padStart(2,'0') + '.000';
  return stamp(index) + ' --> ' + stamp(index + 1) + '\nCommentary ' + index;
}).join('\n\n') + '\n\n';
sources.set(vttSource, bigVtt);
const counts = [];
const batched = run(segmentUrl, {reply: input => {
  counts.push(input.length);
  return [200, msg(input.map(({id,text}) => ({id,text:'解说 '+text.split(' ')[1]})).reverse())];
}}).response.body;
assert.deepEqual(counts, [20,20,1]);
assert.equal(batched.split('\n').filter(line => line.startsWith('解说 ')).length,41);
assert.match(batched, /00:20\.000 --> 00:21\.000\n解说 20/);
// Preserve warm translations even when another cue fails or remains English.
const additional = '00:02.000 --> 00:03.000\nStay out.',
  further = '00:03.000 --> 00:04.000\nFull push.';
sources.set(vttSource, vtt + additional + '\n\n' + additional + '\n\n' + further + '\n\n');
const phrases = ['Stay out.', 'Full push.'];
assert.equal(run(segmentUrl, {api: 'error', original: phrases}).response.body, vtt.replace('Box this lap.', '这圈进站。'));
const mixed = run(segmentUrl, {original: phrases, chinese: ['继续留在赛道上。', 'Full push.']}).response.body;
assert.equal(mixed, vtt.replace('Box this lap.', '这圈进站。') + additional.replace('Stay out.', '继续留在赛道上。') + '\n\n');
sources.set(nextVttSource, vttHeader + '00:06.500 --> 00:07.000\nBox this lap.\n\n');
const beforeCacheHit = apiCalls;
assert.match(run(nextSegmentUrl).response.body, /这圈进站。/);
assert.equal(apiCalls, beforeCacheHit);
sources.delete(vttSource);
assert.equal(run(segmentUrl).response.body, 'WEBVTT\n\n');
sources.set(source, master.replace('LANGUAGE="en"', 'LANGUAGE="zh-Hant"'));
assert.equal(run(resultUrls[0]).response.headers.Location, source);

// The capture establishes the sports WebVTT path and content type. The Mexico
// master and subtitle playlist below are synthetic until those responses are captured.
const sportsMasterUrl = 'https://play-edge.itunes.apple.com/WebObjects/MZPlayLocal.woa/hls/subscription/playlist.m3u8?id=1539618295&a=1881726954&t=mock%2Bmaster%3D';
const sportsSubList = sportsMasterUrl.replace('/subscription/', '/subscription/stream/')
  .replace(/\?.+$/, '?mainAssetAdamId=1881726954&p=1539618295&t=mock%2Blist%3D');
const sportsFile = 'P1539618295_A1881726954_en_subtitles_V2';
const sportsFolder = '/itunes-assets/HLSSportsVodVideo221/v4/5a/77/a7/example/';
const sportsDirectList = 'https://vod-ak-aoc.tv.apple.com' + sportsFolder + sportsFile + '.m3u8?accessKey=mock%2Flist';
const sportsSegment = 'https://hls.itunes.apple.com' + sportsFolder + sportsFile + '-52.webvtt?accessKey=mock%2Fseg%3D';
const nextSportsSegment = 'https://vod-ak-aoc.tv.apple.com' + sportsFolder + sportsFile + '-53.webvtt?accessKey=mock%2Bnext';
const fairPlay = '#EXT-X-SESSION-KEY:METHOD=SAMPLE-AES,URI="skd://original",KEYFORMAT="com.apple.streamingkeydelivery"';
const steering = '#EXT-X-CONTENT-STEERING:SERVER-URI="https://example.test/steering?t=mock",PATHWAY-ID="ap"';
const sportsFixture = ['#EXTM3U', '#EXT-X-VERSION:7', fairPlay, steering,
  '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",LANGUAGE="en",NAME="English",URI="https://example.test/audio.m3u8?t=mock"',
  '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="s-ap",PATHWAY-ID="ap",LANGUAGE="en",NAME="English",URI="' + sportsSubList + '"',
  '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="s-ak",PATHWAY-ID="ak",LANGUAGE="en-US",NAME="English",URI="' + sportsDirectList + '"',
  '#EXT-X-STREAM-INF:BANDWIDTH=800000,CODECS="avc1,mp4a",AUDIO="audio",SUBTITLES="s-ap",PATHWAY-ID="ap"',
  'https://example.test/360.m3u8?key=mock%2Bpreserve%3D',
  '#EXT-X-STREAM-INF:BANDWIDTH=6000000,CODECS="hvc1,mp4a",AUDIO="audio",SUBTITLES="s-ak",PATHWAY-ID="ak"',
  'https://example.test/1080.m3u8?key=mock%2Bpreserve%3D', ''].join('\r\n');
const sportsPlaylist = segment => '#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-MEDIA-SEQUENCE:52\n#EXTINF:6,\n'
  + segment + '\n#EXT-X-ENDLIST\n';
const sportsRegistrations = titles.map(title => entry(sportsMasterUrl, title));
const vodResults = JSON.parse(run(uts, {body: JSON.stringify(sportsRegistrations)}).body);
for (const result of vodResults) assert.equal(result.assets.fpsKeyServerUrl, license);
const vodBridge = vodResults[0].assets.hlsUrl;
assert.ok(vodResults.every(result => result.assets.hlsUrl === vodBridge), 'format, not the session title, decides the route');
assert.deepEqual(run(uts, {body: JSON.stringify(entry(sportsMasterUrl, 'Other', 'OnDemand', 'Other'))}), {});
sources.set(sportsMasterUrl, sportsFixture);
sources.set(sportsSubList, sportsPlaylist(sportsSegment));
sources.set(sportsDirectList, sportsPlaylist('./' + sportsFile + '-53.webvtt?accessKey=mock%2Bnext'));
const vodRequests = [];
const vodMaster = run(vodBridge, {requested: vodRequests, delayedSource: sportsDirectList});
assert.equal(vodMaster.response.status, 200);
assert.deepEqual(vodRequests.map(request => request.url), [sportsMasterUrl]);
const vodOutput = vodMaster.response.body;
assert.equal(vodOutput.split('\r\n').filter(line => !line.includes('LANGUAGE="zh-Hans"')).join('\r\n'), sportsFixture);
const chineseRows = vodOutput.split('\r\n').filter(line => line.includes('LANGUAGE="zh-Hans"'));
assert.equal(chineseRows.length, 2);
assert.match(chineseRows[0], /GROUP-ID="s-ap".*PATHWAY-ID="ap"/);
assert.match(chineseRows[1], /GROUP-ID="s-ak".*PATHWAY-ID="ak"/);
const failingList = /URI="([^"]+)"/.exec(chineseRows[1])[1];
const listLogs = [];
assert.equal(run(failingList, {delayedSource: sportsDirectList, logs: listLogs}).response.status, 503);
assert.ok(listLogs.some(line => line.includes('体育点播英文字幕子列表读取超时')));
assert.equal(run(vodBridge).response.status, 200);
const directListBody = sources.get(sportsDirectList);
sources.delete(sportsDirectList);
assert.equal(run(failingList).response.status, 503);
sources.set(sportsDirectList, sportsPlaylist(sportsSegment.replace('A1881726954', 'A1234')));
assert.equal(run(failingList).response.status, 503);
sources.set(sportsDirectList, sportsPlaylist(sportsSegment).replace('#EXTINF:6,', '#EXT-X-BYTERANGE:123@0\n#EXTINF:6,'));
assert.equal(run(failingList).response.status, 503);
sources.set(sportsDirectList, directListBody);
for (const [index, target] of [sportsSegment, nextSportsSegment].entries()) {
  const list = /URI="([^"]+)"/.exec(chineseRows[index])[1];
  const sourceReads = [];
  const listResponse = run(list, {requested: sourceReads});
  assert.deepEqual(sourceReads.map(request => request.url), [[sportsSubList, sportsDirectList][index]]);
  assert.equal(sourceReads[0].timeout, 5800);
  const cachedReads = [];
  assert.equal(run(list, {requested: cachedReads}).response.body, listResponse.response.body);
  assert.deepEqual(cachedReads, []);
  sourceReads.length = 0;
  assert.match(listResponse.response.body, /#EXT-X-MEDIA-SEQUENCE:52/);
  const segment = listResponse.response.body.split('\n').find(line => line.startsWith('https://'));
  const sample = 'WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:900000,LOCAL:00:00:00.000\n\n'
    + '00:00:00.240 --> 00:00:04.560 line:0%,start position:50%,middle\nYellow flag in sector two.\n\n';
  sources.set(target, Uint8Array.from(Buffer.from(sample, 'utf8')));
  const options = {original: ['Yellow flag in sector two.'], chinese: ['第二计时段出示黄旗。'], requested: sourceReads};
  const result = run(segment, options).response;
  assert.equal(result.body, sample.replace('Yellow flag in sector two.', '第二计时段出示黄旗。'));
  assert.deepEqual(sourceReads.map(request => request.url), [target]);
}
const expectNative = (options, reason, expectedLog) => {
  const logs = [];
  const response = run(vodBridge, {...options, logs}).response;
  assert.equal(response.status, 302);
  assert.equal(response.headers.Location, sportsMasterUrl);
  if (reason) assert.ok(logs.some(line => line.includes('[' + reason + ']')));
  if (expectedLog) assert.ok(logs.some(line => line.includes(expectedLog)));
  assert.ok(logs.every(line => !/(?:https?:\/\/|mock%2|sk-test|Authorization|Cookie)/.test(line)),
    'diagnostics must not contain signed URLs or credentials');
};
expectNative({delayedSource: sportsMasterUrl}, null, '体育点播主列表读取超时');
const noSubtitleFetch = [];
sources.set(sportsMasterUrl, sportsFixture.replace('LANGUAGE="en-US"', 'LANGUAGE="cmn-Hans"'));
expectNative({requested: noSubtitleFetch}, 'native-chinese');
assert.deepEqual(noSubtitleFetch.map(request => request.url), [sportsMasterUrl]);
sources.set(sportsDirectList, sportsPlaylist(nextSportsSegment));
const relativeMaster = sportsFixture.replace(sportsSubList, sportsSubList.slice(sportsSubList.indexOf('/stream/')+1))
  .replace('https://example.test/steering?t=mock', '../steering?t=mock')
  .replace('https://example.test/audio.m3u8?t=mock', '//example.test/audio.m3u8?t=mock')
  .replace('https://example.test/1080.m3u8', './%2e/1080.m3u8')
  .replace('https://example.test/360.m3u8?key=', '?key=');
sources.set(sportsMasterUrl, relativeMaster);
const relativeLogs = [], relativeReads = [];
const relativeResult = run(vodBridge, {logs: relativeLogs, requested: relativeReads}).response;
assert.equal(relativeResult.status, 200);
assert.deepEqual(relativeReads.map(request => request.url), [sportsMasterUrl]);
const expectedResolved = sportsFixture
  .replace('https://example.test/steering?t=mock', new URL('../steering?t=mock', sportsMasterUrl).href)
  .replace('https://example.test/1080.m3u8?key=mock%2Bpreserve%3D', new URL('./%2e/1080.m3u8?key=mock%2Bpreserve%3D', sportsMasterUrl).href)
  .replace('https://example.test/360.m3u8?key=mock%2Bpreserve%3D', new URL('?key=mock%2Bpreserve%3D', sportsMasterUrl).href);
assert.equal(relativeResult.body.split('\r\n').filter(line => !line.includes('LANGUAGE="zh-Hans"')).join('\r\n'), expectedResolved);
assert.ok(relativeLogs.some(line => line.includes('解析 5 个相对 URI')));
sources.set(sportsMasterUrl, sportsFixture.replace(sportsSubList, 'stream/playlist.m3u8?t={$token}'));
expectNative({}, 'invalid-uri');
sources.set(sportsMasterUrl, sportsFixture.replace('https://example.test/1080.m3u8', 'http://example.test/1080.m3u8'));
expectNative({}, 'invalid-media-uri');
sources.set(sportsMasterUrl, sportsFixture.replace('SUBTITLES="s-ak"', 'SUBTITLES="unknown"'));
expectNative({}, 'no-matching-english');
sources.set(sportsMasterUrl, sportsFixture.replace(sportsDirectList, sportsDirectList.replace('vod-ak-aoc.tv.apple.com', 'example.test')));
expectNative({}, 'subtitle-url');
sources.set(sportsMasterUrl, sportsFixture.replace(sportsDirectList, sportsDirectList.replace('A1881726954', 'A1234')));
if (!candidate) expectNative({}, 'subtitle-id');
else {
  const independent = run(vodBridge).response;
  assert.equal(independent.status, 200);
  const row = independent.body.split('\r\n').filter(line => line.includes('LANGUAGE="zh-Hans"'))[1];
  const list = /URI="([^"]+)"/.exec(row)[1];
  const donor = sportsDirectList.replace('A1881726954', 'A1234');
  sources.set(donor, sportsPlaylist(nextSportsSegment));
  assert.equal(run(list).response.status, 503, 'donor IDs must match every segment');
  sources.set(donor, sportsPlaylist(nextSportsSegment.replace('A1881726954', 'A1234')));
  assert.equal(run(list).response.status, 200);
}
// The recap metadata is captured, but the URL/ID combinations below are synthetic.
const recapUrl = sportsMasterUrl.replace('1539618295','1539046002').replace('1881726954','6829576697');
const recapEntry = entry(recapUrl, 'Mexico: Race');
const recapMetadata = {leagueShortName: 'F1', feedName: 'Race in 30', playables: [recapEntry]};
const recapBridge = JSON.parse(run(uts, {body: JSON.stringify(recapMetadata)}).body).playables[0].assets.hlsUrl;
const trackList = sportsSubList + '&a=1881726954';
const recapMaster = sportsFixture.replace(sportsSubList, trackList);
sources.set(recapUrl, recapMaster);
sources.set(trackList, sportsPlaylist(sportsSegment));
sources.set(sportsDirectList, sportsPlaylist(nextSportsSegment));
const recapLogs = [];
if (candidate) {
  const [legacyBridge, encodedSource] = recapBridge.split('?src=');
  assert.equal(decodeURIComponent(encodedSource), recapUrl, 'the original signed source must survive exactly');
  const key = 'f1cc-v4-event-' + new URL(legacyBridge).pathname.split('/')[3];
  store.delete(key);
  assert.equal(run(legacyBridge).response.status, 404);
  assert.equal(run(recapBridge, {delayedSource: recapUrl}).response.headers.Location, recapUrl);
  assert.equal(run(recapBridge, {key: ''}).response.headers.Location, recapUrl);
  for (const tampered of [recapUrl.replace('itunes.apple.com', 'example.test'), recapUrl + '&a=42']) {
    const requests = [];
    assert.equal(run(legacyBridge + '?src=' + encodeURIComponent(tampered), {requested: requests}).response.status, 404);
    assert.deepEqual(requests, []);
  }
  store.set(key, JSON.stringify({source: recapUrl, condensed: true, at: Date.now()}));
  assert.equal(run(legacyBridge).response.status, 200, 'previously rewritten URLs must still work with stored entries');
  store.delete(key);
}
const recapResult = run(recapBridge, {logs: recapLogs}).response;
assert.equal(recapResult.status, 200);
assert.ok(recapLogs.some(line => line.includes('独立英文字幕资源')));
for (const line of recapResult.body.split('\r\n').filter(line => line.includes('LANGUAGE="zh-Hans"'))) {
  assert.equal(run(/URI="([^"]+)"/.exec(line)[1]).response.status, 200);
}
const badRecapList = trackList.replace('&a=1881726954', '&a=987654');
sources.set(recapUrl, recapMaster.replace(trackList, badRecapList));
sources.set(badRecapList, sportsPlaylist(sportsSegment));
const badRecapTrack = run(recapBridge).response.body.split('\r\n').find(line => line.includes('LANGUAGE="zh-Hans"'));
assert.equal(run(/URI="([^"]+)"/.exec(badRecapTrack)[1]).response.status, 503);
sources.set(recapUrl, recapMaster.replace(trackList, trackList.replace('play-edge.itunes.apple.com','example.test')));
assert.equal(run(recapBridge).response.headers.Location, recapUrl);
sources.set(recapUrl, recapMaster);
const normalBridge = JSON.parse(run(uts, {body: JSON.stringify(recapEntry)}).body).assets.hlsUrl;
if (!candidate) assert.equal(run(normalBridge).response.headers.Location, recapUrl);
else {
  const unmarked = run(normalBridge).response;
  assert.equal(unmarked.status, 200, 'recap metadata must not decide whether a donor is usable');
  assert.equal(unmarked.body.split('\r\n').filter(line => !line.includes('LANGUAGE="zh-Hans"')).join('\r\n'), recapMaster);
  const sample = 'WEBVTT\nX-TIMESTAMP-MAP=MPEGTS:900000,LOCAL:00:00:00.000\n\n'
    + '00:00:01.000 --> 00:00:03.000 line:85%\nBox this lap.\n\n';
  sources.set(sportsSegment, sample);
  sources.set(nextSportsSegment, sample);
  for (const row of unmarked.body.split('\r\n').filter(line => line.includes('LANGUAGE="zh-Hans"'))) {
    const list = /URI="([^"]+)"/.exec(row)[1];
    const response = run(list).response;
    assert.equal(response.status, 200);
    const segment = response.body.split('\n').find(line => line.startsWith('https://'));
    assert.equal(run(segment).response.body, sample.replace('Box this lap.', '这圈进站。'));
  }
  for (const query of ['mainAssetAdamId=987654', 'mainAssetAdamId=987654&p=1539618295', 'a=1881726954', 't=opaque%2Btoken%3D', '']) {
    const wrapper = sportsSubList.replace(/\?.*$/, query ? '?' + query : '');
    sources.set(recapUrl, recapMaster.replace(trackList, wrapper));
    const requested = [], logs = [];
    const result = run(normalBridge, {requested, logs}).response;
    assert.equal(result.status, 200, query);
    assert.deepEqual(requested.map(request => request.url), [recapUrl], 'master must not wait for the subtitle playlist');
    assert.ok(logs.some(line => line.includes('未提供完整资源 ID')));
    assert.ok(logs.every(line => !/(?:https?:\/\/|opaque%2|mock%2|sk-test|Authorization|Cookie)/.test(line)));
    const row = result.body.split('\r\n').find(line => line.includes('LANGUAGE="zh-Hans"'));
    const list = /URI="([^"]+)"/.exec(row)[1];
    sources.set(wrapper, sportsPlaylist(sportsSegment.replace('hls.itunes.apple.com', 'example.test')));
    assert.equal(run(list).response.status, 503);
    sources.set(wrapper, sportsPlaylist(sportsSegment.replace('_en_', '_fr_')));
    assert.equal(run(list).response.status, 503);
    sources.set(wrapper, sportsPlaylist(sportsSegment).replace('#EXT-X-ENDLIST',
      '#EXTINF:6,\n' + nextSportsSegment.replace('A1881726954', 'A1234') + '\n#EXT-X-ENDLIST'));
    assert.equal(run(list).response.status, 503, 'a later segment must match the inferred first segment identity');
    sources.set(wrapper, sportsPlaylist(sportsSegment));
    const subtitleReads = [], identityLogs = [];
    const ready = run(list, {requested: subtitleReads, logs: identityLogs}).response;
    assert.equal(ready.status, 200);
    assert.deepEqual(subtitleReads.map(request => request.url), [wrapper]);
    assert.ok(identityLogs.some(line => line.includes('已从英文字幕分片确认字幕资源 ID')));
    const segment = ready.body.split('\n').find(line => line.startsWith('https://'));
    const before = apiCalls;
    assert.equal(run(segment).response.body, sample.replace('Box this lap.', '这圈进站。'));
    assert.equal(run(segment).response.body, sample.replace('Box this lap.', '这圈进站。'));
    assert.ok(apiCalls - before <= 1, 'repeated cues must use the translation cache');
    assert.equal(run(list, {requested: subtitleReads}).response.body, ready.body);
    assert.equal(subtitleReads.length, 1);
  }
}
sources.set(sportsMasterUrl, sportsFixture.replace('\r\n', '\r\n#EXT-X-DEFINE:NAME="signed",VALUE="mock%2Bsecret"\r\n'));
expectNative({}, 'hls-variables');
sources.set(sportsMasterUrl, '\ufeff' + sportsFixture);
sources.set(sportsDirectList, sportsPlaylist(nextSportsSegment));
assert.equal(run(vodBridge).response.status, 200);
apiCalls = 0;

// Exercise the clear CC1 path with one fragmented MP4 sample and no subtitle files.
const u32 = number => { const bytes = Buffer.alloc(4); bytes.writeUInt32BE(number); return bytes; };
const box = (type, ...data) => {
  const content = Buffer.concat(data);
  return Buffer.concat([u32(content.length + 8), Buffer.from(type), content]);
};
const packet = Buffer.from([71, 65, 57, 52, 3, 0x44, 255, 0xfc, 0x14, 0x25, 0xfc, 72, 69, 0xfc, 76, 76, 0xfc, 79, 32]);
const sidx = box('sidx', u32(0), u32(1), u32(1000), u32(0), u32(0), u32(0));
const fragment = offset => box('moof', box('traf', box('tfhd', u32(0x20000), u32(1)), box('tfdt', u32(0), u32(0)),
  box('trun', u32(0x301), u32(1), u32(offset), u32(6000), u32(packet.length))));
const bytes = new Uint8Array(Buffer.concat([sidx, fragment(fragment(0).length + 8), box('mdat', packet)]));
const catchup = 'https://linear-ak-p-har-prod-a.tv.apple.com/Content/HLS_CBC/CatchUp/Channel(name=test)/Stream(04)/';
sources.set(source, '#EXTM3U\n#EXT-X-MEDIA:TYPE=CLOSED-CAPTIONS,GROUP-ID="cc",LANGUAGE="en",INSTREAM-ID="CC1"\n'
  + '#EXT-X-STREAM-INF:BANDWIDTH=1000,CODECS="avc1",CLOSED-CAPTIONS="cc"\n' + catchup + 'index.m3u8\n');
sources.set(catchup + 'index.m3u8', '#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6,\nSegment(0).m4v\n#EXT-X-ENDLIST\n');
sources.set(catchup + 'Segment(0).m4v', bytes);
const ccMaster = run(resultUrls[0]).response.body;
const ccList = /URI="(https:\/\/hls-amt[^"]+)"/.exec(ccMaster)[1];
const ccSegment = run(ccList).response.body.split('\n').find(line => line.endsWith('.vtt'));
assert.doesNotMatch(run(ccSegment, {key: ''}).response.body, /HELLO/);
assert.match(run(ccSegment, {original: ['HELLO'], chinese: ['你好']}).response.body, /你好/);

const decoder = {};
vm.runInNewContext(readFileSync(new URL('./f1_cc608.js', import.meta.url), 'utf8') + '\nthis.decode = F1Captions.decode;', decoder);
const chars = (a, b = ' ') => [a.charCodeAt(0), b.charCodeAt(0)];
const rolling = decoder.decode({origin: 0, duration: 6, frames: [
  {time: 0.4, pairs: [[20, 37], chars('B', 'O')]},
  {time: 0.8, pairs: [chars('X', ' ')]},
  {time: 1.4, pairs: [chars('N', 'O'), chars('W')]},
  {time: 3.1, pairs: [[20, 45], chars('P', 'U')]},
  {time: 3.8, pairs: [chars('S', 'H')]},
]}, null);
assert.deepEqual(Array.from(rolling.cues, cue => [cue.text, cue.start, cue.end]),
  [['BOX NOW', 0.4, 3.1], ['PUSH', 3.1, 6]]);
const continuation = decoder.decode({origin: 6, duration: 3, frames: [
  {time: 1, pairs: [[20, 45], chars('G', 'O')]},
]}, rolling.state);
assert.deepEqual(Array.from(continuation.cues, cue => [cue.text, cue.start, cue.end]), [['PUSH', 0, 1], ['GO', 1, 3]]);
console.log('F1 DeepSeek ' + (candidate ? 'candidate' : 'baseline') + ': pinned-rule dispatch, UTS pass-through, routing, WebVTT, CC1, cache and fallback passed.');
