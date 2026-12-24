<#
.SYNOPSIS
  여월농장 입금 자동 조회를 Windows 작업 스케줄러에 등록한다.

.DESCRIPTION
  지금 로그인한 사용자로 scripts\bank-check\nightly.py 를 실행한다. 시각은 운영자가 정했다(2026-12-08).
    - 매일 21:00
    - 접수 첫 3일(2027-02-01 ~ 02-03)은 10:00부터 22:00까지 한 시간마다 더 (신청이 몰리는 때)
  PC가 꺼져 있어 시각을 놓쳤으면 켜진 뒤에 한 번 실행한다.
  조회는 Aside 브라우저로 하므로 사용자가 로그인해 있을 때만 실행된다.
  시각은 이 PC의 시계(한국 시각)를 따른다.

  한 시간마다 돌려도 nightly.py 는 그대로다. 매번 최근 내역을 읽고, 이미 받은 입금은 홈페이지가 건너뛴다.
  조회를 누른 뒤 실패한 계좌는 그날 더 조회하지 않는다(비밀번호 잠김을 막는다). 그 계좌는 다음 날 다시 한다.

  등록은 배포 때 한다 (설계서 14장 배포 순서 7번). 그 전에는 -WhatIf 로 내용만 본다.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\bank-check\register-task.ps1 -WhatIf
  무엇을 등록할지 보여 주고 등록하지 않는다.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\bank-check\register-task.ps1
  등록한다. 같은 이름의 작업이 있으면 바꾼다.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\bank-check\register-task.ps1 -RushDays 0
  한 시간마다 조회는 빼고 매일 21:00만 등록한다.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\bank-check\register-task.ps1 -Remove
  등록을 지운다.
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [string]$TaskName = 'YeowolFarmBankNightly',
  [string]$At = '21:00',
  # 한 시간마다 조회하는 첫날, 날 수, 하루의 처음과 마지막 조회 시각
  [string]$RushStart = '2027-02-01',
  [ValidateRange(0, 14)][int]$RushDays = 3,
  [string]$RushFrom = '10:00',
  [string]$RushUntil = '22:00',
  [switch]$Remove
)

$ErrorActionPreference = 'Stop'

if ($Remove) {
  if ($PSCmdlet.ShouldProcess($TaskName, '작업 스케줄러에서 지우기')) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "지웠습니다: $TaskName"
  }
  return
}

$script = Join-Path $PSScriptRoot 'nightly.py'
if (-not (Test-Path $script)) { throw "nightly.py 를 찾지 못했습니다: $script" }
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent

# 검은 창이 뜨지 않는 pythonw 를 먼저 찾는다
$python = Get-Command pythonw.exe -ErrorAction SilentlyContinue
if (-not $python) { $python = Get-Command python.exe -ErrorAction SilentlyContinue }
if (-not $python) { throw 'python 을 찾지 못했습니다. PATH 를 확인하세요.' }

$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name

$action = New-ScheduledTaskAction -Execute $python.Source -Argument ('"{0}"' -f $script) -WorkingDirectory $repo
$triggers = @(New-ScheduledTaskTrigger -Daily -At $At)

$rushLines = @()
if ($RushDays -gt 0) {
  $culture = [Globalization.CultureInfo]::InvariantCulture
  $first = [datetime]::ParseExact("$RushStart $RushFrom", 'yyyy-MM-dd HH:mm', $culture)
  $last = [datetime]::ParseExact("$RushStart $RushUntil", 'yyyy-MM-dd HH:mm', $culture)
  if ($last -le $first) { throw "RushUntil($RushUntil) 이 RushFrom($RushFrom) 보다 늦어야 합니다." }
  # 반복 기간을 마지막 조회 시각보다 30분 길게 잡아 마지막 시각에도 한 번 돈다.
  # 기간이 끝나면 돌던 조회도 멈추지만, 한 번은 20분(ExecutionTimeLimit) 안에 끝나므로 22:00 조회는 끝까지 돈다
  $duration = ($last - $first) + (New-TimeSpan -Minutes 30)
  for ($day = 0; $day -lt $RushDays; $day++) {
    $start = $first.AddDays($day)
    $triggers += New-ScheduledTaskTrigger -Once -At $start -RepetitionInterval (New-TimeSpan -Hours 1) -RepetitionDuration $duration
    $rushLines += ('{0:yyyy-MM-dd} {1}~{2} 한 시간마다' -f $start, $RushFrom, $RushUntil)
  }
}
# StartWhenAvailable: 시각을 놓쳤으면 PC가 켜진 뒤에 실행한다
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
# Interactive: 사용자가 로그인해 있을 때 그 사용자의 화면에서 실행한다 (비밀번호를 저장하지 않는다)
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

Write-Host "작업 이름 : $TaskName"
Write-Host "실행 시각 : 매일 $At (놓치면 켜진 뒤에 한 번)"
foreach ($line in $rushLines) { Write-Host "            $line" }
Write-Host "실행 계정 : $user (로그인해 있을 때만)"
Write-Host "실행 명령 : $($python.Source) `"$script`""

if ($PSCmdlet.ShouldProcess($TaskName, '작업 스케줄러에 등록')) {
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $triggers -Settings $settings -Principal $principal -Description '여월농장 입금 자동 조회 (농협 빠른조회, 조회만)' -Force | Out-Null
  Write-Host "등록했습니다. 확인: Get-ScheduledTask -TaskName $TaskName"
}
