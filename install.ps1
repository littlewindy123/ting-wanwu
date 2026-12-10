# Windows PowerShell 5.1+ / PowerShell 7 (Windows desktop).
[CmdletBinding()]
param(
    [ValidateSet('Edge', 'Chrome')][string]$Browser = 'Edge',
    [switch]$PrepareOnly,
    [string]$ProfileDirectory,
    [string]$UserDataDir
)
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Use the ZIP installation instructions on macOS/Linux.' }
$version = '1.2.0'
$revision = 'c58b41678b1bc5db53df2487147f8d8561a676ba'
$expectedHash = '4C4D04B29F705C70F534DD8CFB9FB596493DA428E3543C3A82C6EDCBEAD6D009'
$url = "https://raw.githubusercontent.com/littlewindy123/ting-wanwu/$revision/downloads/ting-wanwu-$($Browser.ToLowerInvariant())-$version.zip"
$base = Join-Path $env:LOCALAPPDATA "TingWanwu\$Browser"
$folder = Join-Path $base 'extension'
$scheme = if ($Browser -eq 'Edge') { 'edge' } else { 'chrome' }
$manager = "${scheme}://extensions/"
$nonce = [guid]::NewGuid().ToString('N')
$stage = Join-Path $base "install-$nonce"

function Wait-For($description, [scriptblock]$check) {
    $end = [DateTime]::UtcNow.AddSeconds(20)
    do {
        $result = & $check
        if ($result) { return $result }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $end)
    throw "Could not find $description."
}

function Get-BrowserExe {
    $relative = if ($Browser -eq 'Edge') { 'Microsoft\Edge\Application\msedge.exe' } else { 'Google\Chrome\Application\chrome.exe' }
    foreach ($prefix in @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA)) {
        if ($prefix) {
            $candidate = Join-Path $prefix $relative
            if (Test-Path -LiteralPath $candidate -PathType Leaf) { return $candidate }
        }
    }
    throw "$Browser executable not found."
}

function Find-Control($root, [string]$pattern, [string[]]$types) {
    $all = $root.FindAll([Windows.Automation.TreeScope]::Descendants, [Windows.Automation.Condition]::TrueCondition)
    foreach ($el in $all) {
        if ($el.Current.Name -match $pattern -and $types -contains $el.Current.ControlType.ProgrammaticName) { return $el }
    }
}

function Get-InstalledCard($doc) {
    Find-Control $doc '^听万物(?:$| 版本 | version )' @('ControlType.Text','ControlType.Group','ControlType.Heading')
}

function Install-InBrowser {
    $exe = Get-BrowserExe
    Add-Type -AssemblyName UIAutomationTypes,UIAutomationClient
    if (-not ('TingWanwuPicker' -as [type])) {
        Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TingWanwuPicker {
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    public static extern IntPtr SendMessage(IntPtr hwnd, uint message, IntPtr wParam, string text);
    [DllImport("user32.dll")]
    public static extern bool PostMessage(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);
}
'@
    }
    $argsList = @('--new-window','--force-renderer-accessibility')
    foreach ($arg in @($ProfileDirectory,$UserDataDir)) {
        if ($arg -match '["\r\n]') { throw 'Invalid browser profile argument.' }
    }
    if ($ProfileDirectory) { $argsList += "--profile-directory=`"$ProfileDirectory`"" }
    if ($UserDataDir) { $argsList += @("--user-data-dir=`"$UserDataDir`"",'--no-first-run','--no-default-browser-check') }

    # Bind to the window we opened, even when multiple browser profiles are running.
    $marker = "TingWanwu Setup $nonce"
    $page = Join-Path $stage 'setup.html'
    [IO.File]::WriteAllText($page, "<!doctype html><meta charset=utf-8><title>$marker</title><p>正在打开扩展管理页…</p>")
    $argsList += ([uri]$page).AbsoluteUri
    Start-Process -FilePath $exe -ArgumentList $argsList
    $u = [Windows.Automation.AutomationElement]
    $window = Wait-For "$Browser setup window" {
        $windows = $u::RootElement.FindAll([Windows.Automation.TreeScope]::Children,[Windows.Automation.Condition]::TrueCondition)
        foreach ($w in $windows) {
            if ($w.Current.Name -like "*$marker*" -and (Get-Process -Id $w.Current.ProcessId).Path -eq $exe) { return $w }
        }
    }
    $bar = Find-Control $window '地址和搜索栏|地址栏|address and search bar|address bar' @('ControlType.Edit')
    if (!$bar) { throw 'Address bar unavailable.' }
    $bar.SetFocus()
    $bar.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue($manager)
    if (!$u::FocusedElement.Equals($bar)) { throw 'Browser focus changed.' }
    (New-Object -ComObject WScript.Shell).SendKeys('{ENTER}')
    # Chromium can leave the first WebUI document out of the accessibility tree
    # when UI Automation attached while the marker page was still displayed.
    Start-Sleep -Milliseconds 1200
    if (!(Find-Control $window '^(扩展(?:程序)?|Extensions)$' @('ControlType.Document'))) {
        $address = $bar.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value
        if ($address.TrimEnd('/') -eq $manager.TrimEnd('/')) {
            $refresh = Find-Control $window '^(重新加载|刷新|Reload(?: this page)?)$' @('ControlType.Button')
            if ($refresh) { $refresh.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
        }
    }
    $doc = Wait-For 'extension management page' {
        $wp = $window.GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern)
        if ($wp.Current.WindowVisualState -eq 'Minimized') { $wp.SetWindowVisualState('Normal') }
        Find-Control $window '^(扩展(?:程序)?|Extensions)$' @('ControlType.Document')
    }
    if (Get-InstalledCard $doc) {
        Write-Host "Already listed in $Browser. No duplicate installed. Check its enabled switch at $manager"
        return
    }
    $loadPattern = '^(加载(?:已解压.*|解压缩.*|未打包.*)|Load unpacked(?: extension)?)$'
    $buttons = @('ControlType.Button','ControlType.CheckBox')
    $load = Find-Control $doc $loadPattern $buttons
    if (!$load -or $load.Current.IsOffscreen) {
        $dev = Find-Control $doc '^(Developer mode|开发人员模式|开发者模式)$' $buttons
        if (!$dev -or !$dev.Current.IsEnabled) { throw 'Developer mode unavailable (possibly managed by policy).' }
        $toggle = $dev.GetCurrentPattern([Windows.Automation.TogglePattern]::Pattern)
        if ($toggle.Current.ToggleState -eq 'Off') { $toggle.Toggle() }
        $load = Wait-For 'Load unpacked' { Find-Control $doc $loadPattern $buttons }
    }
    if (!$load.Current.IsEnabled) { throw 'Load unpacked is disabled.' }
    $load.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
    $scope = [Windows.Automation.TreeScope]::Descendants
    $picker = Wait-For 'extension directory chooser' {
        $dlg = $window.FindFirst($scope,[Windows.Automation.PropertyCondition]::new($u::ClassNameProperty,'#32770'))
        if ($dlg -and $dlg.Current.Name -match '选择扩展|选择文件夹|Select (the )?extension|Select Folder|Choose Folder') { $dlg }
    }
    $nodes = $picker.FindAll($scope,[Windows.Automation.Condition]::TrueCondition)
    $edit = $nodes | Where-Object { $_.Current.ClassName -eq 'Edit' -and $_.Current.AutomationId -eq '1152' } | Select-Object -First 1
    $choose = $nodes | Where-Object { $_.Current.ClassName -eq 'Button' -and $_.Current.AutomationId -eq '1' } | Select-Object -First 1
    if (!$edit.Current.NativeWindowHandle -or !$choose.Current.NativeWindowHandle) { throw 'Unsupported folder chooser.' }
    if (![TingWanwuPicker]::SendMessage($edit.Current.NativeWindowHandle,12,0,$folder).ToInt64()) { throw 'Could not set folder.' }
    if (![TingWanwuPicker]::PostMessage($choose.Current.NativeWindowHandle,245,0,0)) { throw 'Could not submit folder.' }
    $null = Wait-For 'installed extension card' { Get-InstalledCard $doc }
    Write-Host "Installed: 听万物 $version in $Browser. Pin it from the extensions menu."
}

New-Item -ItemType Directory -Path $stage -Force | Out-Null
try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $archive = Join-Path $stage 'release.zip'
    $unpacked = Join-Path $stage 'extension'
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $archive
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expectedHash) { throw 'Release checksum mismatch.' }
    Expand-Archive -LiteralPath $archive -DestinationPath $unpacked
    if (!(Test-Path -LiteralPath $folder)) {
        try { [IO.Directory]::Move($unpacked,$folder) }
        catch [IO.IOException] { if (!(Test-Path -LiteralPath $folder -PathType Container)) { throw } }
    }
    if (Test-Path -LiteralPath $unpacked) {
        foreach ($file in Get-ChildItem -LiteralPath $folder -File -Force -Recurse) {
            $relative = $file.FullName.Substring($folder.Length + 1)
            if (!$relative.StartsWith('_metadata\') -and !(Test-Path -LiteralPath (Join-Path $unpacked $relative) -PathType Leaf)) {
                throw "Unexpected file $relative in $folder. Nothing overwritten."
            }
        }
        foreach ($file in Get-ChildItem -LiteralPath $unpacked -File -Recurse) {
            $existing = Join-Path $folder $file.FullName.Substring($unpacked.Length + 1)
            if (!(Test-Path -LiteralPath $existing -PathType Leaf) -or
                (Get-FileHash -LiteralPath $existing).Hash -ne (Get-FileHash -LiteralPath $file.FullName).Hash) {
                throw "Existing files differ at $folder. Nothing overwritten; use the manual installation instructions."
            }
        }
    }
    Write-Host "Verified files: $folder"
    if (!$PrepareOnly) {
        try { Install-InBrowser }
        catch {
            Write-Warning $_.Exception.Message
            Write-Host "Manual step required: open $manager in $Browser, enable Developer mode, select Load unpacked, then choose: $folder"
            exit 2
        }
    }
} finally {
    # Only remove the unique staging directory created by this invocation.
    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
}
exit 0
