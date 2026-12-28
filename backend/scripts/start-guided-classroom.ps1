$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$names = @('TALKORA_GUIDED_PILOT_STUDENT_IDS','TALKORA_GUIDED_PILOT_ENABLED','TALKORA_GUIDED_PILOT_REVIEW_HASH','TALKORA_GUIDED_QWEN_ENABLED','TALKORA_GUIDED_CONVERSATION_ENABLED','TALKORA_SERVICE_KEY')
foreach ($name in $names) {
    $value = [Environment]::GetEnvironmentVariable($name, 'Process')
    if (-not $value) { $value = [Environment]::GetEnvironmentVariable($name, 'User') }
    if (-not $value) { throw "Missing required pilot configuration: $name" }
    Set-Item "Env:$name" $value
}
$version = [Environment]::GetEnvironmentVariable('TALKORA_TEACHER_CONTRACT_V2', 'Process')
if (-not $version) { $version = [Environment]::GetEnvironmentVariable('TALKORA_TEACHER_CONTRACT_V2', 'User') }
if ($version) { $env:TALKORA_TEACHER_CONTRACT_V2 = $version }
$env:TALKORA_GUIDED_TURN_TIMING = 'true'
if ($env:TALKORA_GUIDED_PILOT_ENABLED -cne 'YES' -or $env:TALKORA_GUIDED_QWEN_ENABLED -cne 'true' -or $env:TALKORA_GUIDED_CONVERSATION_ENABLED -cne 'true') { throw 'Guided pilot and both Qwen flags must be enabled' }
if (Get-NetTCPConnection -LocalPort 5000 -State Listen -ErrorAction SilentlyContinue) { throw 'Port 5000 is already in use. Stop the old backend terminal first.' }
pnpm exec tsx -r dotenv/config src/scripts/check-guided-classroom.ts --conversation
if ($LASTEXITCODE -ne 0) { throw 'Guided preflight failed. Backend not started.' }
Write-Host 'Starting checked 95-step classroom. Sign in using the authorized Class 1 test PIN.' -ForegroundColor Green
pnpm dev
