param([switch]$Stop, [switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$statePath = Join-Path $projectRoot '.caroba-server.json'
$logPath = Join-Path $projectRoot '.caroba-start.log'
$errorPath = Join-Path $projectRoot '.caroba-start-error.log'
$address = 'http://localhost:4174/'

function Get-CarobaInfo {
    try {
        $response = Invoke-WebRequest -Uri 'http://127.0.0.1:4174/api/info' -UseBasicParsing -TimeoutSec 2
        $info = $response.Content | ConvertFrom-Json
        if ($info.app -eq 'caroba-rpg') { return $info }
    } catch {}
    return $null
}

function Get-CarobaProcess {
    $connection = Get-NetTCPConnection -LocalPort 4174 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (!$connection) { return $null }
    $process = Get-CimInstance Win32_Process -Filter "ProcessId = $($connection.OwningProcess)"
    if ($process -and $process.CommandLine.Contains($projectRoot) -and $process.CommandLine.Contains('tsx') -and $process.CommandLine.Contains('src/index.ts')) { return $process }
    return $null
}

try {
    if ($Stop) {
        $process = Get-CarobaProcess
        if (!$process) { Write-Host 'O servidor deste Caroba ja esta encerrado.'; exit 0 }
        Stop-Process -Id $process.ProcessId
        if (Test-Path -LiteralPath $statePath) { Remove-Item -LiteralPath $statePath }
        Write-Host 'Servidor Caroba encerrado. Os dados salvos foram mantidos.'
        exit 0
    }

    $info = Get-CarobaInfo
    if ($info -and !(Get-CarobaProcess)) { throw 'A porta 4174 pertence a outra instalacao do Caroba. Encerre-a antes de abrir este projeto.' }
    if (!$info) {
        if (Get-NetTCPConnection -LocalPort 4174 -State Listen -ErrorAction SilentlyContinue) { throw 'A porta 4174 esta ocupada. Encerre o servidor antigo e tente novamente.' }
        $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
        if (!$nodeCommand) { throw 'O Node.js nao esta instalado neste PC.' }
        $tsxPath = Join-Path $projectRoot 'node_modules/tsx/dist/cli.mjs'
        if (!(Test-Path -LiteralPath $tsxPath)) { throw 'As dependencias nao estao instaladas. Execute npm ci na pasta do projeto.' }
        if (!(Test-Path -LiteralPath (Join-Path $projectRoot 'apps/web/dist/index.html'))) { throw 'A versao web precisa ser compilada primeiro com npm run build.' }
        $env:PORT = '4174'
        $env:CAROBA_DATA_DIR = Join-Path $projectRoot 'data'
        $launcher = Start-Process -FilePath $nodeCommand.Source -ArgumentList @(('"' + $tsxPath + '"'),'src/index.ts') -WorkingDirectory (Join-Path $projectRoot 'apps/server') -WindowStyle Hidden -RedirectStandardOutput $logPath -RedirectStandardError $errorPath -PassThru
        for ($attempt = 0; $attempt -lt 30; $attempt++) {
            $info = Get-CarobaInfo
            if ($info) { break }
            if ($launcher.HasExited) { break }
            Start-Sleep -Milliseconds 300
        }
        if (!$info) { throw "Nao foi possivel iniciar o Caroba. Consulte $errorPath" }
        $process = Get-CarobaProcess
        if (!$process) { throw 'Nao foi possivel identificar o servidor iniciado.' }
        @{pid=$process.ProcessId;project=$projectRoot;started=(Get-Date).ToString('o')} | ConvertTo-Json | Set-Content -LiteralPath $statePath
    }
    Write-Host "Caroba RPG aberto: $address"
    Write-Host 'No celular: conecte ao mesmo Wi-Fi e toque em Buscar servidores no Caroba.'
    if (Test-Path -LiteralPath $logPath) {
        $pairLine = Get-Content -LiteralPath $logPath | Select-String 'Autorizar primeiro dispositivo GM'
        if ($pairLine) { Write-Host $pairLine.Line }
    }
    Write-Host 'Para encerrar o servidor, use Encerrar-Caroba.cmd.'
    if (!$NoBrowser) {
        Start-Process $address
        Read-Host 'Pressione Enter para fechar esta janela; o servidor continuara aberto' | Out-Null
    }
} catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }
