; 小鹿绘境 installer customisation (author: @爆小鹿)
;
; Always install for the current user. This deliberately skips the assisted
; installer's "all users / current user" choice page, so the installer never
; needs UAC elevation (which can fail with error 6 on some Windows accounts).
; Installation directory selection, shortcuts and uninstall remain available.
!macro customInstallMode
  StrCpy $isForceMachineInstall "0"
  StrCpy $isForceCurrentInstall "1"
!macroend

; The stock electron-builder "is the app running?" probe shells out to
; PowerShell and inspects every process path. On some Windows profiles this
; produces a false positive ("小鹿绘境 无法关闭") even when no app process is
; running, blocking the install. 小鹿绘境 is a per-user app and a fresh install has
; nothing to close, so skip that probe for this installer.
!macro customCheckAppRunning
!macroend
