[CmdletBinding()]
param([ValidateSet('Setup','Probe','Verify')][string]$Mode='Setup')
# Guided, per-user Windows first run. Never migrate, overwrite or promote an account.
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$hostExe=Join-Path $PSHOME 'powershell.exe'
$installer=Join-Path $PSScriptRoot 'TianShu-Install.ps1'
$staged=Join-Path $env:LOCALAPPDATA 'TianShuV6\current'
$distributionFile=Join-Path $env:LOCALAPPDATA 'TianShuV6\WSLDistribution.txt'
function Check-Files {
    foreach($file in @('TianShu-Install.ps1','TianShu-Desktop.ps1','windows-host.ps1',
                        'install-node.sh','manifest.json','source.json','SHA256SUMS.txt')) {
        if(-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot $file) -PathType Leaf)) {
            throw ('缺少安装文件：'+$file)
        }
    }
}
function Assert-PageIdentity([string]$contentType,[string]$actual,[string]$expected,[object]$runningHash) {
    if($contentType -notmatch '^text/html(?:\s*;|$)' -or
       $runningHash -isnot [string] -or $runningHash -cnotmatch '^[0-9a-f]{64}$' -or
       $actual -cne $expected -or $actual.ToLowerInvariant() -cne $runningHash) {
        throw '本机页面、安装包与正在运行的版本不一致，拒绝打开。'
    }
}
function Read-Distribution {
    if(-not (Test-Path -LiteralPath $distributionFile)) { return $null }
    $record=Get-Item -LiteralPath $distributionFile -Force
    if($record.PSIsContainer -or ($record.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $record.Length -gt 128) {
        throw '已保存的 Ubuntu 选择不安全，拒绝自动修改账户位置。'
    }
    $name=([IO.File]::ReadAllText($distributionFile)).Trim()
    if($name -notin @('Ubuntu-24.04','Ubuntu')) { throw '已保存的 Ubuntu 选择无效，拒绝自动修改账户位置。' }
    return $name
}
function Verify-Archive {
    $checks=@()
    if($Mode -eq 'Setup') { $checks=@('-CheckDesktop') }
    & $hostExe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $installer -Mode Verify @checks
    if($LASTEXITCODE -ne 0) { throw '完整性校验未通过。请勿使用来历不明或损坏的安装程序。' }
}
if($Mode -eq 'Probe') {
    Check-Files
    $tokens=$null
    $errors=$null
    [void][System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'windows-host.ps1'),[ref]$tokens,[ref]$errors)
    if ($errors.Count -gt 0) { throw 'Windows 本机控制器语法检查失败。' }
    # Read-only checks on both actual packaged pages. No WSL, HTTP or browser.
    $homeHash=(Get-FileHash -LiteralPath (Join-Path $PSScriptRoot 'payload/public/nova/tianshu.html') -Algorithm SHA256).Hash
    $loginHash=(Get-FileHash -LiteralPath (Join-Path $PSScriptRoot 'payload/public/nova/index.html') -Algorithm SHA256).Hash
    Assert-PageIdentity 'text/html; charset=utf-8' $homeHash $homeHash ($homeHash.ToLowerInvariant())
    Assert-PageIdentity 'text/html' $loginHash $loginHash ($loginHash.ToLowerInvariant())
    $refused=$false
    try { Assert-PageIdentity 'text/html' $homeHash $homeHash ($loginHash.ToLowerInvariant()) } catch { $refused=$true }
    if(-not $refused) { throw '首启页面交叉核对失败。' }
    Write-Output 'NATIVE_FIRST_RUN_PROBE_OK'
    exit 0
}
try {
    if($env:OS -ne 'Windows_NT') { throw '只支持 Windows 电脑。' }
    Check-Files
    Verify-Archive
    if($Mode -eq 'Verify') { exit 0 }
    Add-Type -AssemblyName System.Windows.Forms
    [Windows.Forms.Application]::EnableVisualStyles()
    function Notice([string]$message,[string]$icon='Information') {
        [void][Windows.Forms.MessageBox]::Show($message,'天枢智策 V6 · 安装向导','OK',$icon)
    }
    function Consent([string]$message) {
        return ([Windows.Forms.MessageBox]::Show($message,'天枢智策 V6 · 安装向导',
            'YesNo','Question','Button2') -eq [Windows.Forms.DialogResult]::Yes)
    }
    # A new machine needs a resumable desktop entry before WSL setup. On
    # reinstall keep the working launcher until both pages and the existing
    # backend match the verified candidate.
    $installed=([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'source.json')) | ConvertFrom-Json).sourceSha
    if($installed -isnot [string] -or $installed -cnotmatch '^[a-f0-9]{40}$') { throw '安装包版本无效。' }
    $hadLauncher=Test-Path -LiteralPath $staged
    function Stage-Controls {
        & $hostExe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $installer -Mode StageOnly -ExpectedSha $installed
        if($LASTEXITCODE -ne 0) { throw '无法安放已验证的运行文件，原有账户未被替换。请检查桌面同名快捷方式和安装目录。' }
    }
    if(-not $hadLauncher) { Stage-Controls }
    $controller=Join-Path $PSScriptRoot 'windows-host.ps1'
    if(-not (Test-Path -LiteralPath $controller -PathType Leaf)) { throw '本地运行控制器未就绪。' }
    $wsl=Get-Command wsl.exe -ErrorAction SilentlyContinue
    if($null -eq $wsl) {
        Notice 'Windows 未找到微软 WSL。请更新 Windows 并启用 WSL2，然后重新打开桌面「天枢智策 V6」。' 'Warning'
        exit 2
    }
    $raw=(& $wsl.Source --list --quiet 2>&1 | Out-String) -replace [char]0,''
    $available=@()
    foreach($d in @('Ubuntu-24.04','Ubuntu')) {
        if($raw -match ('(?m)(^|[\r\n])\s*\*?\s*'+[regex]::Escape($d)+'\s*(?=[\r\n]|$)')) {
            $available+= $d
        }
    }
    # Preserve an explicitly selected distro; never silently switch to another ledger.
    $preferred=Read-Distribution
    if($preferred) {
        if($available -notcontains $preferred) { throw '上次安装使用的 Ubuntu 不可用；拒绝切换到另一个账户环境。' }
    }
    if($available.Count -eq 0) {
        if(-not (Consent '此电脑还没有 Ubuntu WSL。是否允许执行微软官方 WSL 安装？Windows 可能要求管理员批准、重启以及第一次设置 Ubuntu 用户密码。')) {
            Notice '已保留桌面快捷方式。以后双击它，可继续检查环境；本次未安装 WSL。'
            exit 0
        }
        $p=Start-Process -FilePath $wsl.Source -ArgumentList @('--install','-d','Ubuntu-24.04') -Verb RunAs -Wait -PassThru
        if($p.ExitCode -ne 0) { throw '微软官方 WSL 安装未完成。' }
        Notice '已执行微软 WSL 安装。若提示需要重启，请先重启 Windows；然后打开 Ubuntu 完成首次本机用户设置，再双击桌面「天枢智策 V6」，选择「继续安装环境」。'
        exit 0
    }
    # WSL boots with the existing default user; never create a Linux user or reset a password.
    $oldLocations=@()
    foreach($d in $available) {
        $found=(& $wsl.Source --distribution $d --exec bash -c 'root=$HOME/.tian-shu-local; if [[ $HOME != /* || $HOME == / || ! -d $HOME || ! -x $HOME || -L $root || -L $root.updater ]]; then printf UNSAFE; elif [[ -d $root ]]; then printf EXISTING; elif [[ -e $root ]]; then printf UNSAFE; elif [[ -e $root.updater ]]; then printf RECOVERY; else printf NONE; fi' 2>$null | Out-String).Trim()
        if($LASTEXITCODE -ne 0) { throw ('无法检查 '+$d+' 的已有数据。请先从开始菜单打开 Ubuntu 完成首次设置。') }
        if($found -eq 'EXISTING') { $oldLocations+= $d }
        elseif($found -eq 'RECOVERY') { throw ('发现 '+$d+' 的独立更新或恢复目录。请先完成原账户恢复，不得在其他 Ubuntu 新建账户。') }
        elseif($found -ne 'NONE') { throw ('无法确认 '+$d+' 的原安装目录。') }
    }
    if($oldLocations.Count -gt 1) { throw '发现多个 Ubuntu 账户目录。为了保护原有账本，不能自动选择。' }
    $chosen=if($preferred){$preferred}elseif($oldLocations.Count -eq 1){$oldLocations[0]}else{$available[0]}
    if($oldLocations.Count -eq 1 -and $oldLocations[0] -ne $chosen) {
        throw '发现已有账户与保存的 Ubuntu 位置不一致；拒绝自动新建第二账户。'
    }
    $details=((& $wsl.Source --list --verbose 2>&1 | Out-String) -replace [char]0,'')
    if(-not [regex]::IsMatch($details,'(?m)^\s*\*?\s*'+[regex]::Escape($chosen)+'\s+.+\s+2\s*$')) {
        throw ('无法确认 '+$chosen+' 是 WSL2；本程序不会自动转换旧发行版。')
    }
    function Tools-Ready([string]$d) {
        & $wsl.Source --distribution $d --exec bash -c 'for p in python3 curl flock tar sha256sum mktemp; do command -v "$p" >/dev/null || exit 7; done'
        return ($LASTEXITCODE -eq 0)
    }
    if(-not (Tools-Ready $chosen)) {
        if(-not (Consent 'Ubuntu 缺少必要工具。是否允许通过 Ubuntu 官方软件源安装 Python、curl、flock 等依赖？不会修改原有持仓、密码或交易配置。')) {
            Notice '未安装缺少的依赖。可通过桌面快捷方式继续安装。'
            exit 0
        }
        & $wsl.Source --distribution $chosen --user root --exec bash -c 'export DEBIAN_FRONTEND=noninteractive; apt-get update && apt-get install -y python3 python3-venv curl util-linux ca-certificates tar xz-utils'
        if($LASTEXITCODE -ne 0 -or -not (Tools-Ready $chosen)) {
            throw '安装 Ubuntu 基础工具失败；请检查 Ubuntu 官方软件源的网络连通性。'
        }
    }
    function Node-Ready([string]$d) {
        $rawVersion=(& $wsl.Source --distribution $d --exec bash -c 'export PATH="$HOME/.local/bin:$PATH"; command -v node >/dev/null || exit 7; node --version' 2>$null | Out-String).Trim()
        if($LASTEXITCODE -ne 0 -or $rawVersion -notmatch '^v([0-9]+)\.([0-9]+)\.') { return $false }
        $major=[int]$Matches[1];$minor=[int]$Matches[2]
        return ($major -gt 22 -or ($major -eq 22 -and $minor -ge 6))
    }
    if(-not (Node-Ready $chosen)) {
        $offlineDir=Join-Path $env:LOCALAPPDATA 'TianShuV6\offline-runtime'
        $installArgs=@()
        if(Test-Path -LiteralPath $offlineDir -PathType Container) {
            $offlineLinux=(& $wsl.Source --distribution $chosen --exec wslpath -a -u $offlineDir | Out-String).Trim()
            if($LASTEXITCODE -ne 0 -or -not $offlineLinux.StartsWith('/')) { throw '离线运行包目录转换失败。' }
            $installArgs=@('--offline-dir',$offlineLinux)
            $installPrompt='是否校验本机离线包，并在当前 Ubuntu 用户目录安装 Linux Node.js？'
        } else {
            $installPrompt='没有检测到合格的 Linux Node.js。是否允许从 Node.js 官方网站下载固定版本，并在校验 SHA256 后安装到当前 Ubuntu 用户目录？'
        }
        if(-not (Consent $installPrompt)) {
            Notice '可以将官方固定版本及校验清单放入本机 offline-runtime 目录，然后重新打开安装向导。'
            exit 0
        }
        $linux=(& $wsl.Source --distribution $chosen --exec wslpath -a -u $PSScriptRoot | Out-String).Trim()
        if($LASTEXITCODE -ne 0 -or -not $linux.StartsWith('/')) { throw 'Windows 到 Ubuntu 的安装路径转换失败。' }
        & $wsl.Source --distribution $chosen --exec bash ($linux.TrimEnd('/')+'/install-node.sh') @installArgs
        if($LASTEXITCODE -ne 0 -or -not (Node-Ready $chosen)) { throw 'Node.js 安装包读取、校验或安装失败。请核对架构、固定版本和官方校验清单。' }
    }
    # Store the selected Linux distribution only after it is unambiguous.
    if(-not $preferred) {
        $stream=[IO.File]::Open($distributionFile,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
        try {
            $bytes=[Text.Encoding]::ASCII.GetBytes($chosen)
            $stream.Write($bytes,0,$bytes.Length)
            $stream.Flush($true)
        } finally { $stream.Dispose() }
    }
    function Run-Control([string]$action) {
        if((Read-Distribution) -cne $chosen) { throw '检查期间 Ubuntu 选择已变化。请核对原账户位置。' }
        $output=@(& $hostExe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $controller -Action $action -Distribution $chosen 2>&1)
        $exitCode=$LASTEXITCODE
        if($exitCode -ne 0) { throw ('后台 '+$action+' 安全检查失败，原账户和文件未被重装。') }
        $line=@($output | ForEach-Object { [string]$_ } | Where-Object { $_.TrimStart().StartsWith('{') } | Select-Object -Last 1)
        if($line.Count -ne 1) { throw ('无法可靠读取 '+$action+' 的后台状态。') }
        return ($line[0] | ConvertFrom-Json)
    }
    $status=Run-Control 'Status'
    # Reinstallation is not consent to start or stop a different backend.
    if($status.code -ne 'not-initialized' -and $status.sourceSha -cne $installed) {
        throw '已有后台与安装包版本不同。未启动、停止或替换原后台，请先通过原管理器核对版本和更新记录。'
    }
    if($status.code -eq 'not-initialized') {
        if($oldLocations.Count -ne 0) { throw '已发现的安装目录在检查期间消失，拒绝重复建账。' }
        if(-not (Consent '没有发现本程序在当前 Ubuntu 用户目录的正式安装。是否建立全新的私有本机研究账户？模拟自动交易和外发通知保持关闭，不接管已有云端账户。')) {
            Notice '未新建本机账户。你随时可以在桌面程序里继续安装。'
            exit 0
        }
        $null=Run-Control 'Initialize'
        $null=Run-Control 'Smoke'
        $null=Run-Control 'Stop'
        $null=Run-Control 'Start'
    } elseif($status.code -eq 'stopped') {
        $null=Run-Control 'Start'
    } elseif($status.code -eq 'running' -and $status.health -eq $true -and $status.mode -eq 'smoke') {
        $null=Run-Control 'Stop'
        $null=Run-Control 'Start'
    } elseif($status.code -eq 'running' -and $status.health -eq $true -and $status.mode -eq 'normal') {
        # Reuse healthy installed backend; no implicit code/ledger update.
    } else {
        throw '原后台状态不明确，已停止以保护订单和账户；不允许重复初始化。'
    }
    $ready=Run-Control 'Entry'
    if($ready.code -ne 'running' -or $ready.health -ne $true -or $ready.mode -ne 'normal') {
        throw '后台未通过本机健康检查。运行目录和备份保持原样。'
    }
    # The Phoenix home and the owner login shell are distinct HTTP entries.
    $checkedPackage=([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'source.json')) | ConvertFrom-Json).sourceSha
    if($checkedPackage -cne $installed -or $ready.sourceSha -cne $installed) {
        throw '运行版本与安装包不同。已保留原账户，请在桌面管理器核对原版本，勿重复初始化。'
    }
    function Check-Entry([string]$uri,[string]$asset,[string]$marker,[object]$runningHash) {
        $page=Invoke-WebRequest -UseBasicParsing -Uri $uri -MaximumRedirection 0 -TimeoutSec 8
        if($page.StatusCode -ne 200 -or ([string]$page.Content) -cnotmatch $marker) {
            throw '页面身份未通过验证。'
        }
        $page.RawContentStream.Position=0
        $actual=(Get-FileHash -InputStream $page.RawContentStream -Algorithm SHA256).Hash
        $expected=(Get-FileHash -LiteralPath (Join-Path $PSScriptRoot $asset) -Algorithm SHA256).Hash
        Assert-PageIdentity ([string]$page.Headers['Content-Type']) $actual $expected $runningHash
    }
    Check-Entry 'http://127.0.0.1:8787/' 'payload/public/nova/tianshu.html' 'id="bootStatus"' $ready.entry.home
    Check-Entry 'http://127.0.0.1:8787/nova/index.html?fayoReturn=tianshu' 'payload/public/nova/index.html' 'id="fayo-root"' $ready.entry.login
    $confirmed=Run-Control 'Entry'
    $finalPackage=([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'source.json')) | ConvertFrom-Json).sourceSha
    if ($finalPackage -cne $installed -or $confirmed.sourceSha -cne $installed -or
        $confirmed.entry.instance -cne $ready.entry.instance -or
        $confirmed.entry.home -cne $ready.entry.home -or $confirmed.entry.login -cne $ready.entry.login -or
        (Read-Distribution) -cne $chosen) {
        throw '检查页面期间后台已切换，请在桌面管理器重新核对版本。'
    }
    if($hadLauncher) { Stage-Controls }
    $controller=Join-Path $staged 'windows-host.ps1'
    $published=Run-Control 'Entry'
    $publishedPackage=([IO.File]::ReadAllText((Join-Path $staged 'source.json')) | ConvertFrom-Json).sourceSha
    if ($publishedPackage -cne $installed -or $published.sourceSha -cne $installed -or
        $published.entry.instance -cne $ready.entry.instance -or
        $published.entry.home -cne $ready.entry.home -or $published.entry.login -cne $ready.entry.login -or
        (Read-Distribution) -cne $chosen) {
        throw '安放桌面入口期间运行版本已改变，请在桌面管理器重新核对。'
    }
    Start-Process 'http://127.0.0.1:8787/'
    Notice '安装并启动成功！以后双击桌面「天枢智策 V6」即可打开。首次设置口令时，请在所选 Ubuntu 中运行 cat ~/.tian-shu-local/run/owner-setup-token，将结果仅填入本机页面的「私有初始化凭证」，请勿转发或截图；手机远程访问、云端联动与自动应用更新仍需单独验收。'
    exit 0
} catch {
    if($Mode -eq 'Setup') {
        Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue
        [void][Windows.Forms.MessageBox]::Show(('安装未完成：'+[Environment]::NewLine+$_.Exception.Message+
            [Environment]::NewLine+'原账户、订单和已有运行状态未被强制重建。'),'天枢智策 V6','OK','Warning')
    } else {
        Write-Error 'FIRST_RUN_VERIFICATION_FAILED'
    }
    exit 1
}
