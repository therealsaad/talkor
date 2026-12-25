import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkCloudQwen,pilotOrigin} from '../scripts/check-cloud-qwen.mjs';
const model='qwen/qwen3.5-4b-free';
const cases=['bag-short','bag-paraphrase','bag-wrong','colour-clause','colour-appearance','colour-wrong','colour-negated','garden-control','window-control'];
const config={TALKORA_CLOUD_PILOT_ENABLED:'YES',TALKORA_CLOUD_PILOT_URL:'https://pilot.example',TALKORA_CLOUD_PILOT_KEY:'x'.repeat(32)};
const response=(value)=>({ok:true,json:async()=>value});
function fetcher(change={}) {
  return async (url, opts)=>{
    assert.equal(opts.redirect,'error');
    assert.equal(opts.headers['X-Talkora-Cloud-Pilot-Key'],config.TALKORA_CLOUD_PILOT_KEY);
    assert(!opts.body);
    if(opts.method==='GET')return response({contextBudget:16384,activeContextVerified:false,studentReleaseCertified:false,
      models:{mixlayer:model,bytez:'Qwen/Qwen3-4B-Instruct-2507'},caseIds:cases});
    return response({caseId:url.split('/').at(-1),model,provider:'mixlayer',expected:'match',verdict:'match',passed:true,studentReleaseCertified:false,...change});
  };
}
test('all cases and provenance',async()=>{const r=await checkCloudQwen(config,fetcher());assert.equal(r.tested,9);assert(r.passed);assert.equal(r.studentReleaseCertified,false)});
test('no release or mismatched provider accepted',async()=>{for(const change of [{studentReleaseCertified:true},{model:'other'},{verdict:'retry'}])assert.equal((await checkCloudQwen(config,fetcher(change))).passed,false)});
test('disabled and invalid origin fail before network',async()=>{await assert.rejects(checkCloudQwen({...config,TALKORA_CLOUD_PILOT_ENABLED:'NO'},()=>assert.fail()));assert.throws(()=>pilotOrigin('http://public.example'));assert.throws(()=>pilotOrigin('https://user:pass@pilot.example'));assert.equal(pilotOrigin('http://pilot.railway.internal:8002',true),'http://pilot.railway.internal:8002')});
