# 사람이 PC 를 쓰고 있는지 (2026-12-11 사용자 "컴터로 다른 작업 중에는 너가 알려주는 알림들이 먼저 뜨지 않도록 — 작업할 때마다 알림 와서 꺼지면 짜증").
#   Get-IdleSeconds : 마우스·키보드를 마지막으로 만진 뒤 지난 초
#   Test-UserBusy   : 최근 N초(기본 300 = 5분) 안에 만졌으면 $true → 창을 띄우거나 앞으로 가져오지 않는다
if (-not ('SgIdle2' -as [type])) {
  Add-Type @'
using System; using System.Runtime.InteropServices;
public static class SgIdle2 {
  [StructLayout(LayoutKind.Sequential)] struct LII { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LII p);
  public static uint Seconds() { var l = new LII(); l.cbSize = (uint)Marshal.SizeOf(l); if (!GetLastInputInfo(ref l)) return 0; return ((uint)Environment.TickCount - l.dwTime) / 1000; }
}
'@
}
function Get-IdleSeconds { try { [int][SgIdle2]::Seconds() } catch { 0 } }
function Test-UserBusy { param([int]$WithinSeconds = 300) (Get-IdleSeconds) -lt $WithinSeconds }
