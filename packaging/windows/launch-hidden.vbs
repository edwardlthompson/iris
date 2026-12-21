Option Explicit
' Headless GUI-subsystem launcher for Windows Scheduled Tasks.
' Launches a PowerShell script with SW_HIDE (0) and waits silently so no console
' window ever flashes or steals focus, and Task Scheduler tracks the live state.
Dim shell, args, scriptPath, cmd, rc
Set shell = CreateObject("WScript.Shell")
Set args = WScript.Arguments
If args.Count < 1 Then WScript.Quit 1
scriptPath = args(0)
cmd = "powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & scriptPath & """"
Dim i
For i = 1 To args.Count - 1
  cmd = cmd & " """ & args(i) & """"
Next
rc = shell.Run(cmd, 0, True)
WScript.Quit rc
