import { pathToFileURL } from 'node:url';

const models = Object.freeze({
  mixlayer: 'qwen/qwen3.5-4b-free',
  bytez: 'Qwen/Qwen3-4B-Instruct-2507',
});
const smoke = ['bag-short','bag-paraphrase','bag-wrong','colour-clause','colour-appearance','colour-wrong','colour-negated','garden-control','window-control'];
const verdicts = ['match','partial','retry','uncertain'];

export function pilotOrigin(value, allowPrivate = false) {
  const u = new URL(value);
  const local = ['localhost','127.0.0.1','[::1]'].includes(u.hostname);
  if (u.username || u.password || u.pathname !== '/' || u.search || u.hash ||
      !(u.protocol === 'https:' || (u.protocol === 'http:' && (local || (allowPrivate && u.hostname.endsWith('.railway.internal'))))))
    throw new Error('Invalid cloud pilot origin');
  return u.origin;
}

export async function checkCloudQwen(config = process.env, request = fetch) {
  if (config.TALKORA_CLOUD_PILOT_ENABLED !== 'YES') throw new Error('Synthetic pilot opt-in required');
  const key = config.TALKORA_CLOUD_PILOT_KEY;
  if (!key || key.length < 32 || key.startsWith('replace-')) throw new Error('Pilot credential required');
  const origin = pilotOrigin(config.TALKORA_CLOUD_PILOT_URL, config.TALKORA_PRIVATE_SERVICE_HTTP === 'YES');
  const provider = config.TALKORA_CLOUD_TEST_PROVIDER || 'mixlayer';
  if (!['mixlayer','bytez','auto'].includes(provider)) throw new Error('Invalid pilot provider');
  const suite = config.TALKORA_CLOUD_TEST_SUITE || 'smoke';
  if (!['smoke','registry'].includes(suite)) throw new Error('Invalid suite');
  const count = Number(config.TALKORA_CLOUD_TEST_LIMIT || (suite === 'smoke' ? 9 : 10));
  const offset = Number(config.TALKORA_CLOUD_TEST_OFFSET || 0);
  if (!Number.isSafeInteger(count) || count < 1 || count > 100 ||
      !Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid batch bounds');
  const headers = {'X-Talkora-Cloud-Pilot-Key': key};
  const get = async (path, method, timeout) => {
    const response = await request(origin + path, {method, headers, redirect:'error', signal:AbortSignal.timeout(timeout)});
    if (!response.ok) throw new Error('Pilot HTTP failure');
    return response.json();
  };
  const cases = await get('/v1/cloud-pilot/cases?suite=' + suite,'GET',5000);
  if (cases.studentReleaseCertified !== false || cases.activeContextVerified !== false ||
      cases.contextBudget !== 16384 || Object.entries(models).some(([p,m]) => cases.models?.[p] !== m) ||
      !Array.isArray(cases.caseIds) || new Set(cases.caseIds).size !== cases.caseIds.length ||
      !cases.caseIds.every(id => typeof id === 'string' && (suite === 'smoke' ? smoke.includes(id) : /^registry-[0-9a-f]{24}$/.test(id))) ||
      (suite === 'smoke' && cases.caseIds.length !== smoke.length)) throw new Error('Pilot contract mismatch');
  const selected = cases.caseIds.slice(offset, offset + count);
  if (!selected.length) throw new Error('No synthetic cases selected');
  const checks = [];
  for (const id of selected) {
    try {
      const row = await get('/v1/cloud-pilot/' + provider + '/' + id,'POST',35000);
      const attributed = Object.hasOwn(models, row.provider) && row.model === models[row.provider] &&
        (provider === 'auto' || provider === row.provider);
      const valid = row.caseId === id && row.studentReleaseCertified === false &&
        attributed && verdicts.includes(row.expected) && verdicts.includes(row.verdict);
      checks.push({caseId:id, provider:attributed ? row.provider : null, model:attributed ? row.model : null,
        verdict:valid ? row.verdict : null, expected:valid ? row.expected : null,
        passed:valid && row.passed === true && row.verdict === row.expected});
    } catch { checks.push({caseId:id, passed:false}); }
  }
  return {suite, offset, totalRegistered:cases.caseIds.length, tested:checks.length,
    checks, passed:checks.every(c => c.passed), studentReleaseCertified:false};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  checkCloudQwen().then(result => {
    console.log(JSON.stringify(result,null,2));
    if (!result.passed) process.exitCode = 1;
  }).catch(() => {
    console.error(JSON.stringify({reason:'cloud_pilot_unavailable_or_invalid_configuration',passed:false,studentReleaseCertified:false}));
    process.exitCode = 1;
  });
}
