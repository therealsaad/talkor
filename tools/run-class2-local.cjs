/** Disposable Class 2 runtime; never writes or loads over an existing env file. */
const { spawn } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const mode = process.argv[2];
const realVoice = process.argv.includes('--real-voice');
if (realVoice && process.argv.includes('--production')) throw Error('Use the development-only Class 2 real voice rehearsal.');
if (realVoice && mode === 'backend' && (!process.env.AZURE_SPEECH_KEY || !process.env.SARVAM_API_KEY)) {
  throw Error('Real voice requires Azure Speech and Sarvam credentials already set in the local process environment.');
}
const env = { ...process.env, NODE_ENV: 'development', PORT: '5000',
  MONGODB_URI: 'mongodb://127.0.0.1:27018/talkora_class2_draft',
  JWT_SECRET: 'class2-local-disposable-only-secret', PIN_LOOKUP_SECRET: 'class2-local-disposable-pin-secret',
  CLIENT_URL: 'http://127.0.0.1:3000', NEXT_PUBLIC_API_URL: 'http://127.0.0.1:5000/api',
  CLASS2_DRAFT_ACCEPTANCE_ENABLED: 'true', CLASS2_DRAFT_ACCEPTANCE_STUDENT_IDS: 'c20000000000000000000001',
  AI_PROVIDER: 'mock', SPEECH_PROVIDER: realVoice ? 'sarvam' : 'mock', VOICE_PROVIDER: 'mock', CONVERSATION_VOICE_PROVIDER: 'mock',
  CLASS2_LOCAL_REAL_VOICE: String(realVoice), NEXT_PUBLIC_CLASS2_LOCAL_REAL_VOICE: String(realVoice),
  AI_SERVICE_URL: 'http://127.0.0.1:8001', TTS_VOICE_ID: 'talkora-priya-v7-female-teacher',
  KG_FEEDBACK_PREWARM: 'false', VOICE_WARMUP_ENABLED: 'false',
  // Empty values must reach dotenv as real environment entries. PowerShell's
  // empty env assignments can remove them, allowing .env credentials back in.
  AZURE_SPEECH_KEY: realVoice && mode === 'backend' ? process.env.AZURE_SPEECH_KEY : '', GROQ_API_KEY: '', QWEN_API_KEY: '', OPENAI_API_KEY: '', GEMINI_API_KEY: '',
  SARVAM_API_KEY: realVoice && mode === 'backend' ? process.env.SARVAM_API_KEY : '', INDICF5_API_KEY: '', AWS_ACCESS_KEY_ID: '', AWS_SECRET_ACCESS_KEY: '', AWS_SESSION_TOKEN: '',
};
if (process.argv.includes('--local-qwen')) env.CLASS2_LOCAL_QWEN_ENABLED = 'true';
else env.CLASS2_LOCAL_QWEN_ENABLED = 'false';
const command = mode === 'seed' ? [path.join(root, 'backend/dist/seed/class2-local.js')]
  : mode === 'backend' ? [path.join(root, 'backend/dist/server.js')]
  : mode === 'frontend' ? [path.join(root, 'client/node_modules/next/dist/bin/next'), process.argv.includes('--production') ? 'start' : 'dev', '--hostname', '127.0.0.1', '--port', '3000'] : null;
if (!command) throw Error('Usage: node tools/run-class2-local.cjs seed|backend|frontend [--production] [--local-qwen] [--real-voice]');
const child = spawn(process.execPath, command, { cwd: path.join(root, mode === 'frontend' ? 'client' : 'backend'), env,
  stdio: 'inherit', windowsHide: true });
child.on('exit', code => { process.exitCode = code || 0; });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
