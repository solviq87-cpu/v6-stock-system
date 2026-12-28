[CmdletBinding()]
param([ValidateSet('Install','Verify','StageOnly')][string]$Mode='Install',
      [ValidatePattern('^[0-9a-f]{40}$')][string]$ExpectedSha,
      [switch]$CheckDesktop)
# Copies an already hash-verified runtime bundle to a stable per-user directory.
# Never writes WSL account state, initializes services, or edits Windows network settings.
$ErrorActionPreference='Stop'
$source=[IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\')
$base=Join-Path $env:LOCALAPPDATA 'TianShuV6'
$target=Join-Path $base 'current'
$desktop=Join-Path ([Environment]::GetFolderPath('Desktop')) 'TianShu V6 - Local Server.lnk'
$exe=Join-Path $PSHOME 'powershell.exe'
function Assert-PlainPath([string]$Path) {
    $full=[IO.Path]::GetFullPath($Path)
    if($full -ine $Path -or $full -notmatch '^[a-z]:\\' -or $full.Substring(2).Contains(':')) {
        throw '安装路径必须是本机磁盘上的独立目录。'
    }
    $cursor=[IO.Path]::GetPathRoot($full)
    foreach($part in $full.Substring($cursor.Length).Split('\')) {
        if(-not $part -or $part -match '[. ]$') { throw '安装路径含有不明确的目录名。' }
        $cursor=[IO.Path]::Combine($cursor,$part)
        try { $attributes=[IO.File]::GetAttributes($cursor) }
        catch [IO.FileNotFoundException] { return }
        catch [IO.DirectoryNotFoundException] { return }
        if(($attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw '安装路径含有链接或重解析点，拒绝继续。'
        }
    }
}
function Get-PackageFiles([string]$Root) {
    # Reject even unlisted links and empty junctions before descending.
    foreach($item in Get-ChildItem -LiteralPath $Root -Force) {
        if(($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw '安装目录中不允许链接。' }
        if($item.PSIsContainer) { Get-PackageFiles $item.FullName } else { $item.FullName }
    }
}
function Verify-Package([string]$Root) {
    Assert-PlainPath $Root
    $sumFile=Join-Path $Root 'SHA256SUMS.txt'
    Assert-PlainPath $sumFile
    if (-not (Test-Path -LiteralPath $sumFile -PathType Leaf)) { throw '安装包没有 SHA256SUMS.txt，拒绝安装。' }
    $files=@(Get-PackageFiles $Root | ForEach-Object { $_.Substring($Root.Length+1).Replace('\','/') } | Where-Object { $_ -ne 'SHA256SUMS.txt' })
    $found=@{}
    foreach($line in [IO.File]::ReadAllLines($sumFile)) {
        if ($line -cnotmatch '^([0-9a-f]{64})  (.+)$') { throw '文件清单不合法。' }
        $digest=$matches[1]; $name=$matches[2]
        if ($name -match '(^[/\\]|\\|:|//|[. ](/|$)|/$)' -or $found.ContainsKey($name)) { throw '安装文件路径不安全。' }
        $found[$name]=$digest
        $full=[IO.Path]::GetFullPath((Join-Path $Root ($name.Replace('/',[IO.Path]::DirectorySeparatorChar))))
        if (-not $full.StartsWith($Root+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw '安装文件越界。' }
        if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { throw '安装文件缺失：'+$name }
        Assert-PlainPath $full
        if ((Get-FileHash -LiteralPath $full -Algorithm SHA256).Hash.ToLowerInvariant() -cne $digest) { throw '文件校验失败：'+$name }
    }
    foreach($name in @('TianShu-Desktop.ps1','TianShu-FirstRun.ps1','TianShu-Install.ps1','TianShu-Install.cmd','windows-host.ps1','host-runtime.js','manifest.json','source.json')) {
        if (-not $found.ContainsKey($name)) { throw '缺少启动模块：'+$name }
    }
    if ($files.Count -ne $found.Count -or @($files | Where-Object { -not $found.ContainsKey($_) }).Count -gt 0) { throw '发现不在校验清单中的文件。' }
    $identity=Get-Content -LiteralPath (Join-Path $Root 'source.json') -Raw | ConvertFrom-Json
    $manifest=Get-Content -LiteralPath (Join-Path $Root 'manifest.json') -Raw | ConvertFrom-Json
    if ($identity.sourceSha -isnot [string] -or $identity.sourceSha -cnotmatch '^[0-9a-f]{40}$' -or
        $identity.sourceSha -cne $identity.controlsSourceSha -or $manifest.schemaVersion -ne 1 -or
        $identity.sourceSha -cne $manifest.sourceSha -or $manifest.sourceSha -cne $manifest.provenance.sourceSha -or
        $identity.sourceSha -cne $identity.provenance.sourceSha -or $identity.provenance.sourceTree -cnotmatch '^[0-9a-f]{40}$' -or
        $identity.provenance.sourceTree -cne $manifest.provenance.sourceTree) { throw '应用、来源清单和控制器版本不一致。' }
    # Check the inner WSL selection before moving any existing Windows controls.
    $payload=@{}
    foreach($file in $manifest.files) {
        $key='payload/'+$file.path
        if ($payload.ContainsKey($key) -or -not $found.ContainsKey($key) -or $found[$key] -cne $file.sha256) {
            throw '后台文件与安装清单不匹配。'
        }
        $payload[$key]=$true
    }
    if ($payload.Count -ne @($found.Keys | Where-Object { $_ -like 'payload/*' }).Count -or
        -not $payload.ContainsKey('payload/server.js') -or -not $payload.ContainsKey('payload/public/nova/tianshu.html') -or
        -not $payload.ContainsKey('payload/public/nova/index.html')) { throw '后台文件清单不完整。' }
    return [string]$identity.sourceSha
}
function Install-Shortcut([switch]$CheckOnly) {
    Assert-PlainPath $desktop
    $desktopFolder=Split-Path -Path $desktop -Parent
    $arguments='-NoLogo -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+(Join-Path $target 'TianShu-Desktop.ps1')+'" -Mode Gui'
    if(Test-Path -LiteralPath $desktop) {
        if(-not (Test-Path -LiteralPath $desktop -PathType Leaf)) { throw '桌面入口与已有目录冲突。' }
        $old=(New-Object -ComObject WScript.Shell).CreateShortcut($desktop)
        if (-not $old.TargetPath -or [IO.Path]::GetFullPath($old.TargetPath) -ine [IO.Path]::GetFullPath($exe) -or
            $old.WorkingDirectory -ine $target -or $old.Arguments -cne $arguments) {
            throw '桌面已有同名但不同内容的快捷方式，拒绝覆盖。'
        }
        return
    }
    if($CheckOnly) { return }
    if (-not (Test-Path -LiteralPath $desktopFolder -PathType Container)) {
        New-Item -ItemType Directory -Path $desktopFolder | Out-Null
    }
    $shell=New-Object -ComObject WScript.Shell
    # WScript.Shell on some unattended Windows runners cannot save a Unicode .lnk
    # filename directly. Save to a unique ASCII temporary .lnk, then rename.
    $temporary=Join-Path $desktopFolder ('TianShuV6-'+[Guid]::NewGuid().ToString('N')+'.lnk')
    try {
        $link=$shell.CreateShortcut($temporary)
        $link.TargetPath=$exe
        $link.Arguments=$arguments
        $link.WorkingDirectory=$target
        $link.Description='TianShu V6 local server manager'
        $link.Save()
        if (-not (Test-Path -LiteralPath $temporary -PathType Leaf)) { throw '桌面快捷方式没有创建成功。' }
        Assert-PlainPath $desktop
        [IO.File]::Move($temporary,$desktop)
    } finally {
        if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
    }
}
try {
    if($env:OS -ne 'Windows_NT') { throw '请使用 Windows 电脑。' }
    Assert-PlainPath $base
    Assert-PlainPath $target
    $sha=Verify-Package $source
    if($ExpectedSha -and $sha -cne $ExpectedSha) { throw '所选安装包在检查期间发生变化。' }
    if($CheckDesktop) { Install-Shortcut -CheckOnly }
    if($Mode -eq 'Verify' -and -not $CheckDesktop) { Write-Output ('PACKAGE_VERIFIED:'+$sha); exit 0 }
    if($source -ine [IO.Path]::GetFullPath($target).TrimEnd('\')) {
        if($source.StartsWith($target+'\',[StringComparison]::OrdinalIgnoreCase) -or
           $target.StartsWith($source+'\',[StringComparison]::OrdinalIgnoreCase)) {
            throw '安装来源与桌面控制器目录重叠。'
        }
        $hadTarget=Test-Path -LiteralPath $target
        if($hadTarget) {
            $oldIdentity=Join-Path $target 'source.json'
            Assert-PlainPath $oldIdentity
            Assert-PlainPath (Join-Path $target 'TianShu-Desktop.ps1')
            if(-not (Test-Path -LiteralPath $oldIdentity -PathType Leaf) -or
               -not (Test-Path -LiteralPath (Join-Path $target 'TianShu-Desktop.ps1') -PathType Leaf)) {
                throw '已有控制器目录身份不明确，保持原样。'
            }
            $oldSha=([IO.File]::ReadAllText($oldIdentity) | ConvertFrom-Json).sourceSha
            if($oldSha -isnot [string] -or $oldSha -cnotmatch '^[a-f0-9]{40}$') { throw '已有控制器版本不明确。' }
            if($Mode -ne 'Verify' -and $oldSha -cne $sha -and -not $ExpectedSha) {
                throw '已有不同版本的桌面控制器。请保留原入口，使用新安装包中的首次安装向导核对后台版本。'
            }
        }
    }
    if($Mode -eq 'Verify') { Write-Output ('PACKAGE_VERIFIED:'+$sha); exit 0 }
    Add-Type -AssemblyName System.Windows.Forms
    Install-Shortcut -CheckOnly
    if(-not (Test-Path -LiteralPath $base)) { New-Item -ItemType Directory -Path $base | Out-Null }
    if($source -ine [IO.Path]::GetFullPath($target).TrimEnd('\')) {
        $stage=Join-Path $base ('staging-'+[Guid]::NewGuid().ToString('N'))
        $previous=Join-Path $base ('previous-'+[DateTime]::UtcNow.ToString('yyyyMMddHHmmss')+'-'+[Guid]::NewGuid().ToString('N').Substring(0,8))
        New-Item -ItemType Directory -Path $stage | Out-Null
        Assert-PlainPath $stage
        foreach($entry in Get-ChildItem -LiteralPath $source -Force) { Copy-Item -LiteralPath $entry.FullName -Destination $stage -Recurse }
        if ((Verify-Package $stage) -cne $sha) { throw '复制过程中安装版本发生变化，原目录已保留。' }
        Assert-PlainPath $target
        if($hadTarget) {
            Assert-PlainPath $oldIdentity
            if(([IO.File]::ReadAllText($oldIdentity) | ConvertFrom-Json).sourceSha -cne $oldSha) {
                throw '桌面控制器在复制期间发生变化，拒绝覆盖。'
            }
            [IO.Directory]::Move($target,$previous)
        }
        $published=$false
        try {
            [IO.Directory]::Move($stage,$target)
            $published=$true
            Install-Shortcut
        } catch {
            # Leave the failed copy separate. Never recursively remove an
            # unknown path, merge directories, or overwrite another publisher.
            Assert-PlainPath $target
            if($published) { [IO.Directory]::Move($target,$stage) }
            if($hadTarget -and -not (Test-Path -LiteralPath $target)) {
                Assert-PlainPath $previous
                Move-Item -LiteralPath $previous -Destination $target
            }
            throw
        }
    } else { Install-Shortcut }
    if ($Mode -eq 'StageOnly') { Write-Output ('STAGED:'+$sha); exit 0 }
    [Windows.Forms.MessageBox]::Show('安装完成：桌面出现“TianShu V6 - Local Server”快捷方式。打开后是中文界面。原账户、持仓、历史与网络设置没有被更改。','天枢智策 V6','OK','Information') | Out-Null
    & $exe -NoLogo -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy Bypass -File (Join-Path $target 'TianShu-Desktop.ps1') -Mode Gui
    exit $LASTEXITCODE
} catch {
    if($Mode -eq 'Install') {
        Add-Type -AssemblyName System.Windows.Forms
        [Windows.Forms.MessageBox]::Show('安装未完成：'+$_.Exception.Message+'。原账户和服务器没有被覆盖。','天枢智策 V6','OK','Error') | Out-Null
    } elseif ($Mode -eq 'StageOnly') { Write-Error ('PACKAGE_STAGING_FAILED: '+$_.Exception.Message) } else { Write-Error 'PACKAGE_VERIFICATION_FAILED' }
    exit 1
}
