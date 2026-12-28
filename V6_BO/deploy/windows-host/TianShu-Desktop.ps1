[CmdletBinding()]
param([ValidateSet('Gui','AutoStart','Probe')][string]$Mode='Gui')
# Windows PowerShell 5.1; no implicit Initialize, migration, update apply or network exposure.
$ErrorActionPreference='Stop'
$control=Join-Path $PSScriptRoot 'windows-host.ps1'
$exe=Join-Path $PSHOME 'powershell.exe'
$installed=Join-Path $env:LOCALAPPDATA 'TianShuV6\current'
$startup=Join-Path ([Environment]::GetFolderPath('Startup')) 'TianShuV6-LocalServer.lnk'

function Assert-Launcher {
    if ($env:OS -ne 'Windows_NT') { throw '只支持 Windows 电脑。' }
    $part=$installed
    while($part -and $part.Length -gt 3) {
        if(([IO.File]::GetAttributes($part) -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw '桌面控制器路径包含链接，拒绝操作其他账户。'
        }
        $part=[IO.Path]::GetDirectoryName($part)
    }
    foreach($file in @($control,(Join-Path $installed 'source.json'))) {
        if(([IO.File]::GetAttributes($file) -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw '桌面控制器文件被重定向。'
        }
    }
    if (-not (Test-Path -LiteralPath $control -PathType Leaf)) { throw '启动控制器缺失，请重新安装。' }
    if ([IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\') -ine [IO.Path]::GetFullPath($installed).TrimEnd('\')) {
        throw '请先双击 TianShu-Install.cmd 安装桌面入口。'
    }
    if (-not (Test-Path -LiteralPath (Join-Path $installed 'source.json'))) { throw '安装来源清单缺失。' }
}
function Assert-StartupFolder {
    $part=Split-Path -Path $startup -Parent
    while($part -and $part.Length -gt 3) {
        if(([IO.File]::GetAttributes($part) -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw '登录启动目录包含链接，拒绝修改。'
        }
        $part=[IO.Path]::GetDirectoryName($part)
    }
}
function Read-DesktopDistribution([bool]$Required) {
    $distroConfig=Join-Path $env:LOCALAPPDATA 'TianShuV6\WSLDistribution.txt'
    if (-not (Test-Path -LiteralPath $distroConfig)) {
        if ($Required) { throw '未找到已确认的 Ubuntu 位置。请先继续安装环境。' }
        return $null
    }
    $record=Get-Item -LiteralPath $distroConfig -Force
    if ($record.PSIsContainer -or ($record.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or $record.Length -gt 128) {
        throw 'Ubuntu 安装位置记录不安全，拒绝操作其他账户。'
    }
    $distro=([IO.File]::ReadAllText($distroConfig)).Trim()
    if ($distro -notin @('Ubuntu-24.04','Ubuntu')) { throw 'Ubuntu 安装位置记录无效，拒绝操作其他账户。' }
    return $distro
}
function Run-Host([ValidateSet('Start','Stop','Status','Open','Update','NetworkStatus')][string]$Action,
                  [string]$ExpectedDistribution='') {
    $distro=Read-DesktopDistribution $true
    if ($ExpectedDistribution -and $distro -cne $ExpectedDistribution) { throw '操作期间 Ubuntu 位置已变化。' }
    $output=@(& $exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File $control -Action $Action -Distribution $distro 2>&1)
    $code=$LASTEXITCODE
    $row=@($output | ForEach-Object { [string]$_ } | Where-Object { $_.TrimStart().StartsWith('{') } | Select-Object -Last 1)
    $result=$null
    if ($row.Count) { try { $result=$row[-1] | ConvertFrom-Json } catch {} }
    return [pscustomobject]@{ ExitCode=$code; Result=$result }
}
function Get-State {
    try {
        $selection=Read-DesktopDistribution $false
        if(-not $selection) { return [pscustomobject]@{ State='missing'; Label='请先继续安装环境，确认原 Ubuntu 账户位置'; Sha='' } }
        $r=Run-Host 'Status' $selection
        if ($null -eq $r.Result) { return [pscustomobject]@{ State='error'; Label='后台状态未验证'; Sha='' } }
        $s=[string]$r.Result.code
        $sha=[string]$r.Result.sourceSha
        if ($sha.Length -gt 12) { $sha=$sha.Substring(0,12) }
        if ($s -eq 'running' -and $r.ExitCode -eq 0 -and $r.Result.mode -cin @('normal','smoke') -and $r.Result.health -is [bool]) {
            if (-not $r.Result.health) {
                return [pscustomobject]@{ State='unhealthy'; Label='后台未就绪，请稍后刷新或停止后重试'; Sha=$sha; Distribution=$selection }
            }
            if ($r.Result.mode -ceq 'smoke') {
                return [pscustomobject]@{ State='smoke'; Label='处于安装自检模式，请继续安装或停止后正常启动'; Sha=$sha; Distribution=$selection }
            }
            return [pscustomobject]@{ State='running'; Label='服务器运行正常'; Sha=$sha; Distribution=$selection }
        }
        if ($s -eq 'stopped' -and $r.ExitCode -eq 0) {
            return [pscustomobject]@{ State='stopped'; Label='服务器已安装，尚未启动'; Sha=$sha; Distribution=$selection }
        }
        if ($s -eq 'not-initialized') {
            return [pscustomobject]@{ State='missing'; Label='尚未初始化，请使用完整安装包'; Sha='' }
        }
        return [pscustomobject]@{ State='error'; Label=('后台安全检查未通过：'+$s); Sha=$sha }
    } catch {
        return [pscustomobject]@{ State='error'; Label='无法验证后台状态'; Sha='' }
    }
}
function Startup-Arguments {
    return '-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + (Join-Path $installed 'TianShu-Desktop.ps1') + '" -Mode AutoStart'
}
function Startup-IsOurs {
    try {
        Assert-StartupFolder
        if (-not (Test-Path -LiteralPath $startup -PathType Leaf)) { return $false }
        $item=Get-Item -LiteralPath $startup -Force
        if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { return $false }
        $link=(New-Object -ComObject WScript.Shell).CreateShortcut($startup)
        return ($link.TargetPath -and [IO.Path]::GetFullPath($link.TargetPath) -ieq [IO.Path]::GetFullPath($exe) -and
            $link.WorkingDirectory -ieq $installed -and $link.Arguments -ceq (Startup-Arguments))
    } catch { return $false }
}
function Set-Startup([bool]$Enabled) {
    Assert-StartupFolder
    if ($Enabled) { $selection=Read-DesktopDistribution $true }
    if ($Enabled -and $selection -cne $script:displayedDistribution) { throw '请先确认原 Ubuntu 位置。' }
    if (Test-Path -LiteralPath $startup -PathType Leaf) {
        if (-not (Startup-IsOurs)) { throw '发现同名但不属于本程序的启动项，拒绝修改。' }
        if (-not $Enabled) { Remove-Item -LiteralPath $startup -Force }
        return
    }
    if (-not $Enabled) { return }
    $tempLink=Join-Path (Split-Path -Path $startup -Parent) ('TianShuV6-'+[Guid]::NewGuid().ToString('N')+'.lnk')
    try {
        $link=(New-Object -ComObject WScript.Shell).CreateShortcut($tempLink)
        $link.TargetPath=$exe
        $link.Arguments=Startup-Arguments
        $link.WorkingDirectory=$installed
        $link.Description='Windows 登录后仅启动现有 V6 后台'
        $link.WindowStyle=7
        $link.Save()
        Assert-StartupFolder
        [IO.File]::Move($tempLink,$startup)
    } finally {
        if(Test-Path -LiteralPath $tempLink -PathType Leaf) { Remove-Item -LiteralPath $tempLink -Force }
    }
    if (-not (Startup-IsOurs)) { throw '无法确认启动快捷方式。' }
}
function Test-StartupStatus([object]$response,[bool]$allowStopped) {
    if ($null -eq $response -or $response.ExitCode -ne 0 -or $null -eq $response.Result) { return $false }
    $state=$response.Result
    if ($state.sourceSha -isnot [string] -or $state.sourceSha -cnotmatch '^[0-9a-f]{40}$' -or
        $state.health -isnot [bool]) { return $false }
    if ($allowStopped -and $state.code -ceq 'stopped') { return (-not $state.health) }
    return ($state.code -ceq 'running' -and $state.mode -ceq 'normal' -and $state.health)
}
if ($Mode -eq 'Probe') {
    if (-not (Test-Path -LiteralPath $control -PathType Leaf)) { throw 'missing-controller' }
    # Exercise status classification only. Never access login settings or WSL here.
    $sha=([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'source.json')) | ConvertFrom-Json).sourceSha
    $probe=[pscustomobject]@{ExitCode=0;Result=[pscustomobject]@{sourceSha=$sha;code='stopped';health=$false;mode='normal'}}
    if (-not (Test-StartupStatus $probe $true) -or (Test-StartupStatus $probe $false)) { throw 'invalid-stop-guard' }
    $probe.Result.code='running'; $probe.Result.health=$true
    if (-not (Test-StartupStatus $probe $false)) { throw 'invalid-run-guard' }
    $probe.Result.mode='smoke'
    if (Test-StartupStatus $probe $true) { throw 'invalid-smoke-guard' }
    Write-Output 'DESKTOP_PROBE_OK'
    exit 0
}
try { Assert-Launcher }
catch {
    if ($Mode -eq 'Gui') {
        Add-Type -AssemblyName System.Windows.Forms
        [void][Windows.Forms.MessageBox]::Show('安装位置或控制器异常。请保留现有文件并从可信安装包继续检查。','天枢智策','OK','Warning')
    }
    exit 2
}
if ($Mode -eq 'AutoStart') {
    try {
        if (-not (Startup-IsOurs)) { exit 2 }
        $target=Read-DesktopDistribution $true
        $before=Run-Host 'Status' $target
        if (-not (Test-StartupStatus $before $true)) { exit 2 }
        $r=Run-Host 'Start' $target
        if ($r.ExitCode -ne 0 -or $r.Result.code -cnotin @('started','already-running') -or
            $r.Result.sourceSha -cne $before.Result.sourceSha -or $r.Result.mode -cne 'normal' -or
            $r.Result.health -isnot [bool] -or -not $r.Result.health) { exit 2 }
        $after=Run-Host 'Status' $target
        if (-not (Test-StartupStatus $after $false) -or $after.Result.sourceSha -cne $before.Result.sourceSha -or
            (Read-DesktopDistribution $true) -cne $target) { exit 2 }
        exit 0
    } catch { exit 3 }
}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$form=New-Object Windows.Forms.Form
$form.Text='天枢智策 V6 · 本机服务器'
$form.Size=New-Object Drawing.Size(550,545)
$form.MinimumSize=$form.Size
$form.MaximumSize=$form.Size
$form.StartPosition='CenterScreen'
$form.Font=New-Object Drawing.Font('Microsoft YaHei UI',10)
$form.BackColor=[Drawing.Color]::FromArgb(247,246,251)
$title=New-Object Windows.Forms.Label
$title.Text='天枢智策 V6  ·  服务器管理'
$title.Font=New-Object Drawing.Font('Microsoft YaHei UI',17,[Drawing.FontStyle]::Bold)
$title.ForeColor=[Drawing.Color]::FromArgb(81,58,139)
$title.Location=New-Object Drawing.Point(22,20)
$title.Size=New-Object Drawing.Size(500,42)
$form.Controls.Add($title)
$status=New-Object Windows.Forms.Label
$status.Location=New-Object Drawing.Point(24,75)
$status.Size=New-Object Drawing.Size(490,32)
$form.Controls.Add($status)
$version=New-Object Windows.Forms.Label
$version.Location=New-Object Drawing.Point(24,108)
$version.Size=New-Object Drawing.Size(490,28)
$form.Controls.Add($version)
function Button([string]$text,[int]$x,[int]$y,[int]$w) {
    $b=New-Object Windows.Forms.Button
    $b.Text=$text
    $b.Location=New-Object Drawing.Point($x,$y)
    $b.Size=New-Object Drawing.Size($w,45)
    $b.BackColor=[Drawing.Color]::White
    $b.FlatStyle='Flat'
    $b.FlatAppearance.BorderColor=[Drawing.Color]::FromArgb(209,201,231)
    $form.Controls.Add($b)
    return $b
}
$start=Button '启动服务器' 24 150 155
$open=Button '打开应用' 192 150 155
$stop=Button '停止服务器' 360 150 155
$refresh=Button '检查运行状态' 24 207 239
$update=Button '检查更新（不安装）' 276 207 239
$setup=Button '首次安装 / 自动检测所需环境' 24 268 491
$auto=New-Object Windows.Forms.CheckBox
$auto.Text='登录 Windows 后自动启动（不需要再输入命令）'
$auto.Location=New-Object Drawing.Point(24,330)
$auto.Size=New-Object Drawing.Size(490,32)
$form.Controls.Add($auto)
$note=New-Object Windows.Forms.Label
$note.Text='不会自动更新、覆盖账户、启动模拟交易或暴露公网端口。'
$note.Location=New-Object Drawing.Point(24,389)
$note.Size=New-Object Drawing.Size(490,28)
$form.Controls.Add($note)
$foot=New-Object Windows.Forms.Label
$foot.Text='手机访问需另行配置私网 HTTPS；电脑关机后后台不可用。'
$foot.Location=New-Object Drawing.Point(24,435)
$foot.Size=New-Object Drawing.Size(490,28)
$form.Controls.Add($foot)
function Refresh-State {
    $state=Get-State
    $script:displayedDistribution=$state.Distribution
    $status.Text=$state.Label
    $status.ForeColor=if ($state.State -eq 'running') { [Drawing.Color]::ForestGreen } elseif ($state.State -eq 'stopped') { [Drawing.Color]::DarkOrange } else { [Drawing.Color]::Firebrick }
    $version.Text=if ($state.Sha) { $state.Distribution+' · Git 版本：'+$state.Sha } else { '尚未验证安装版本' }
    $start.Enabled=($state.State -eq 'stopped')
    $stop.Enabled=($state.State -in @('running','smoke','unhealthy'))
    $open.Enabled=($state.State -eq 'running')
    $update.Enabled=[bool]$script:displayedDistribution
    $setup.Enabled=(Test-Path -LiteralPath (Join-Path $installed 'TianShu-FirstRun.ps1') -PathType Leaf)
}
function Run-Button([string]$Action) {
    $form.UseWaitCursor=$true
    [Windows.Forms.Application]::DoEvents()
    try {
        if(-not $script:displayedDistribution) { throw '请先检查运行状态。' }
        $r=Run-Host $Action $script:displayedDistribution
        if ($r.ExitCode -ne 0) { throw '当前操作没有通过安全检查。' }
        return $true
    } catch {
        $reason=if ($Action -eq 'Open') { '页面或后台版本未通过核对。请刷新状态，确认原服务正常运行后再打开。' } else { '操作未完成，请保留原安装目录和账户数据。' }
        [Windows.Forms.MessageBox]::Show($reason,'天枢智策','OK','Warning') | Out-Null
        return $false
    } finally { $form.UseWaitCursor=$false }
}
$start.Add_Click({ $null=Run-Button 'Start'; Refresh-State })
$stop.Add_Click({ if (Run-Button 'Stop') { Refresh-State } })
$open.Add_Click({ if (-not (Run-Button 'Open')) { Refresh-State } })
$refresh.Add_Click({ Refresh-State })
$update.Add_Click({
    if (Run-Button 'Update') {
        [Windows.Forms.MessageBox]::Show('只读更新检查完成，程序不会自动安装。','天枢智策','OK','Information') | Out-Null
    }
})
$setup.Add_Click({
    $wizard=Join-Path $installed 'TianShu-FirstRun.ps1'
    if(-not (Test-Path -LiteralPath $wizard -PathType Leaf)) {
        [Windows.Forms.MessageBox]::Show('安装助手文件缺失，原有数据不会重置。','天枢智策','OK','Warning') | Out-Null
        return
    }
    & $exe -NoLogo -NoProfile -STA -ExecutionPolicy Bypass -File $wizard -Mode Setup
    Refresh-State
})
function Sync-StartupCheckbox {
    $script:readingStartup=$true
    try { $auto.Checked=Startup-IsOurs }
    finally { $script:readingStartup=$false }
}
Sync-StartupCheckbox
$auto.Add_CheckedChanged({
    if($script:readingStartup) { return }
    try {
        if ($auto.Checked) {
            $answer=[Windows.Forms.MessageBox]::Show('确认登录 Windows 后自动启动现有本地后台？不会自动升级或修改账户。','开启自动启动','YesNo','Question')
            if ($answer -ne [Windows.Forms.DialogResult]::Yes) { Sync-StartupCheckbox; return }
        }
        Set-Startup $auto.Checked
    } catch {
        [Windows.Forms.MessageBox]::Show('自动启动项未更改。请先继续安装环境，确认原 Ubuntu 账户位置。','天枢智策','OK','Warning') | Out-Null
        Sync-StartupCheckbox
    }
})
Refresh-State
[void][Windows.Forms.Application]::Run($form)
