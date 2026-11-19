param([switch]$Stop, [switch]$NoBrowser, [switch]$InstallShortcut)
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$statePath = Join-Path $projectRoot '.caroba-server.json'
$logPath = Join-Path $projectRoot '.caroba-start.log'
$errorPath = Join-Path $projectRoot '.caroba-start-error.log'
$address = 'http://localhost:4174/mestre'

function Get-CarobaInfo {
    try {
        $response = Invoke-WebRequest -Uri 'http://127.0.0.1:4174/api/info' -UseBasicParsing -TimeoutSec 2
        $info = $response.Content | ConvertFrom-Json
        if ($info.app -eq 'caroba-rpg') { return $info }
    } catch {}
    return $null
}

function Get-CarobaPortOwner {
    foreach ($line in (netstat.exe -ano -p tcp)) {
        if ($line -match '^\s*TCP\s+\S+:4174\s+0\.0\.0\.0:0\s+\S+\s+(\d+)\s*$') {
            return [int]$Matches[1]
        }
    }
}

function Get-CarobaProcess {
    $owner = Get-CarobaPortOwner
    if (Test-Path -LiteralPath $statePath) {
        try {
            $state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
            if ($state.project -eq $projectRoot -and $state.startTime -and (!$owner -or $state.pid -eq $owner)) {
                $process = Get-Process -Id $state.pid -ErrorAction SilentlyContinue
                if ($process -and $process.ProcessName -eq 'node' -and $state.startTime -eq $process.StartTime.ToFileTimeUtc().ToString()) {
                    return $process
                }
            }
        } catch {}
    }
    # Recognize a server started by the preceding launcher before this state format existed.
    if (!$owner) { return $null }
    try {
        $commandLine = (Get-CimInstance Win32_Process -Filter "ProcessId = $owner").CommandLine
        if ($commandLine -and $commandLine.Contains($projectRoot) -and $commandLine.Contains('tsx') -and $commandLine.Contains('src/index.ts')) {
            return Get-Process -Id $owner -ErrorAction SilentlyContinue
        }
    } catch {}
}

function New-CarobaShortcut([string]$Desktop = [Environment]::GetFolderPath('DesktopDirectory')) {
    if (!$Desktop -or !(Test-Path -LiteralPath $Desktop -PathType Container)) {
        throw 'A Area de Trabalho do Windows nao foi encontrada.'
    }
    $path = Join-Path $Desktop 'Abrir Caroba RPG.lnk'
    $target = Join-Path $projectRoot 'Iniciar-Caroba.cmd'
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($path)
    if ((Test-Path -LiteralPath $path) -and $shortcut.TargetPath -ne $target) {
        throw 'Ja existe um atalho Abrir Caroba RPG de outra pasta. Renomeie o atalho existente e tente novamente.'
    }
    $shortcut.TargetPath = $target
    $shortcut.WorkingDirectory = $projectRoot
    $shortcut.Description = 'Abrir o painel do mestre do Caroba RPG'
    $shortcut.Save()
    Write-Host "Atalho pronto: $path"
}

function Start-CarobaServer {
    $info = Get-CarobaInfo
    if ($info -and !(Get-CarobaProcess)) { throw 'A porta 4174 pertence a outra instalacao do Caroba. Encerre-a antes de abrir este projeto.' }
    if (!$info) {
        if (Get-CarobaPortOwner) { throw 'A porta 4174 esta ocupada. Encerre o servidor antigo e tente novamente.' }
        $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
        if (!$nodeCommand) { throw 'O Node.js nao esta instalado neste PC.' }
        $tsxPath = Join-Path $projectRoot 'node_modules/tsx/dist/cli.mjs'
        if (!(Test-Path -LiteralPath $tsxPath)) { throw 'As dependencias nao estao instaladas. Execute npm ci na pasta do projeto.' }
        if (!(Test-Path -LiteralPath (Join-Path $projectRoot 'apps/web/dist/index.html'))) { throw 'A versao web precisa ser compilada primeiro com npm run build.' }
        $env:PORT = '4174'
        $env:CAROBA_DATA_DIR = Join-Path $projectRoot 'data'
        $launcher = Start-Process -FilePath $nodeCommand.Source -ArgumentList @('--import','tsx','apps/server/src/index.ts') -WorkingDirectory $projectRoot -WindowStyle Hidden -RedirectStandardOutput $logPath -RedirectStandardError $errorPath -PassThru
        for ($attempt = 0; $attempt -lt 30; $attempt++) {
            $info = Get-CarobaInfo
            if ($info) { break }
            if ($launcher.HasExited) { break }
            Start-Sleep -Milliseconds 300
        }
        if (!$info) { throw "Nao foi possivel iniciar o Caroba. Consulte $errorPath" }
        $owner = Get-CarobaPortOwner
        if ($launcher.HasExited -or ($owner -and $owner -ne $launcher.Id) -or
            !(Select-String -LiteralPath $logPath -SimpleMatch 'Caroba RPG pronto:' -Quiet)) {
            throw 'Nao foi possivel identificar o servidor iniciado.'
        }
        @{pid=$launcher.Id;project=$projectRoot;startTime=$launcher.StartTime.ToFileTimeUtc().ToString()} | ConvertTo-Json | Set-Content -LiteralPath $statePath
    }
}

try {
    if ($InstallShortcut) { New-CarobaShortcut; exit 0 }

    $mutex = New-Object System.Threading.Mutex($false, 'Local\CarobaRpg-4174')
    $acquired = $false
    try {
        try { $acquired = $mutex.WaitOne(20000) }
        catch [System.Threading.AbandonedMutexException] { $acquired = $true }
        if (!$acquired) { throw 'Outra janela esta iniciando o Caroba. Aguarde e tente novamente.' }
        if ($Stop) {
            $process = Get-CarobaProcess
            if (!$process) { Write-Host 'O servidor deste Caroba ja esta encerrado.'; exit 0 }
            Stop-Process -Id $process.Id
            if (Test-Path -LiteralPath $statePath) { Remove-Item -LiteralPath $statePath }
            Write-Host 'Servidor Caroba encerrado. Os dados salvos foram mantidos.'
            exit 0
        }
        Start-CarobaServer
    } finally {
        if ($acquired) { $mutex.ReleaseMutex() }
        $mutex.Dispose()
    }

    Write-Host "Caroba RPG aberto: $address"
    Write-Host 'Crie ou continue a sala no PC. Os jogadores entram pelo QR Code no mesmo Wi-Fi.'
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
