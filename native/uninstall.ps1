param()
foreach($browser in @('Google\Chrome','Microsoft\Edge','Chromium')) {
 $key="HKCU:\Software\$browser\NativeMessagingHosts\com.crawlhub.clipboard"
 if((Test-Path $key) -and (Get-Item $key).GetValue('') -eq "$PSScriptRoot\host.json"){Remove-Item $key}
}
