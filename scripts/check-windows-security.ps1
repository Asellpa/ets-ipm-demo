# Read-only by default. -QuickScan updates Defender signatures and requests a scan.
# Never collects process command lines, service executable arguments or secrets.
[CmdletBinding()]
param([switch]$QuickScan)
$ErrorActionPreference = 'Stop'
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) { throw 'Run this on the Windows machine hosting the application.' }
function Read-Check([scriptblock]$Action) {
    try { return @{ status = 'available'; data = @(& $Action) } }
    catch { return @{ status = 'unavailable'; note = 'Check unavailable, blocked by policy, or requires an elevated PowerShell window.' } }
}
$report = [ordered]@{
    checkedAtUtc = [DateTime]::UtcNow.ToString('o')
    scope = 'Local Windows host checks. Not a malware-free certificate or an EDR enrollment verification.'
    scan = @{ requested = $false }
}
if ($QuickScan) {
    Write-Host 'Updating Defender signatures and requesting a quick scan. Existing Defender remediation policy applies.'
    $report.scan = @{ requested = $true; startedAtUtc = [DateTime]::UtcNow.ToString('o') }
    try {
        Update-MpSignature -ErrorAction Stop | Out-Null
        Start-MpScan -ScanType QuickScan -ErrorAction Stop | Out-Null
        $report.scan.commandResult = 'returned; verify the latest QuickScanEndTime and scan events below'
    } catch { $report.scan.commandResult = 'failed or unavailable; check Windows Security locally' }
}
$report.defender = Read-Check {
    Get-MpComputerStatus -ErrorAction Stop | Select-Object AMRunningMode, AMServiceEnabled, AntivirusEnabled, RealTimeProtectionEnabled, BehaviorMonitorEnabled, IoavProtectionEnabled, IsTamperProtected, AntivirusSignatureLastUpdated, AntivirusSignatureAge, QuickScanStartTime, QuickScanEndTime, FullScanEndTime
}
$report.threatHistory = Read-Check {
    Get-MpThreat -ErrorAction Stop | Select-Object ThreatID, IsActive, DidThreatExecute, SeverityID
}
$report.recentScanEvents = Read-Check {
    Get-WinEvent -FilterHashtable @{ LogName = 'Microsoft-Windows-Windows Defender/Operational'; Id = 1000,1001,1002; StartTime = (Get-Date).AddDays(-7) } -MaxEvents 12 -ErrorAction Stop | Select-Object TimeCreated, Id
}
$report.firewall = Read-Check {
    Get-NetFirewallProfile -ErrorAction Stop | Select-Object Name, Enabled, DefaultInboundAction, DefaultOutboundAction
}
$report.appListeners = Read-Check {
    Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.LocalPort -in @(5174,5175,5432,3310) } | Select-Object LocalAddress, LocalPort, @{ Name='LoopbackOnly'; Expression={ $_.LocalAddress -in @('127.0.0.1','::1') } }
}
$report.services = Read-Check {
    Get-Service -ErrorAction Stop | Where-Object { $_.Name -in @('WinDefend','Sense','Cloudflared','MpsSvc') } | Select-Object Name, Status
}
$report.diskEncryption = Read-Check {
    Get-BitLockerVolume -ErrorAction Stop | Select-Object MountPoint, VolumeStatus, ProtectionStatus, EncryptionPercentage
}
$report.operatingSystem = Read-Check {
    Get-CimInstance Win32_OperatingSystem -ErrorAction Stop | Select-Object Caption, Version, BuildNumber, LastBootUpTime
}
$report.recentInstalledUpdates = Read-Check {
    Get-HotFix -ErrorAction Stop | Sort-Object InstalledOn -Descending | Select-Object -First 5 HotFixID, InstalledOn
}
$report.fixedDiskSpace = Read-Check {
    Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' -ErrorAction Stop | Select-Object DeviceID, Size, FreeSpace
}
$report.edr = @{ status='not_verified'; note='A running Sense service is only a clue. Confirm device onboarding, current sensor health and alerts in the organisation EDR console. No EDR was installed or configured by this script.' }
$report.notes = @('No firewall, Defender exclusion, account or app configuration changes were made.','No detections does not prove absence of compromise. A scan completion is event 1001 after its matching start; event 1002 means stopped.','Unavailable checks must be investigated; they do not count as a pass.','Keep backup folders and reports private. Do not share database files, passwords or tunnel tokens.')
$report | ConvertTo-Json -Depth 7
