param([Parameter(Mandatory=$true)][ValidatePattern('^[a-p]{32}$')][string]$ExtensionId)
$ErrorActionPreference='Stop'
$dir=$PSScriptRoot
$csc="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (!(Test-Path $csc)) { $csc="$env:WINDIR\Microsoft.NET\Framework\v4.0.30319\csc.exe" }
& $csc /nologo /target:exe /reference:System.Windows.Forms.dll /reference:System.Web.Extensions.dll "/out:$dir\ClipboardHost.exe" "$dir\ClipboardHost.cs"
if($LASTEXITCODE -ne 0){throw '编译失败'}
$manifest=@{name='com.crawlhub.clipboard';description='CrawlHub ZIP clipboard';path="$dir\ClipboardHost.exe";type='stdio';allowed_origins=@("chrome-extension://$ExtensionId/")}
$manifest | ConvertTo-Json | Set-Content "$dir\host.json" -Encoding ascii
# Write UTF-8 without BOM for Chromium.
[IO.File]::WriteAllText("$dir\host.json",($manifest|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
foreach($browser in @('Google\Chrome','Microsoft\Edge','Chromium')) {
 $key="HKCU:\Software\$browser\NativeMessagingHosts\com.crawlhub.clipboard"
 New-Item -Force $key | Out-Null
 Set-Item $key -Value "$dir\host.json"
}
Write-Host '已安装。重新加载 CrawlHub 扩展即可。'
