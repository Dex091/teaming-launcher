!macro customInstall
  ${IfNot} ${FileExists} "$INSTDIR\ffmpeg.dll"
    DetailPrint "$(decompressionFailed): ffmpeg.dll"
    ${IfNot} ${Silent}
      MessageBox MB_OK|MB_ICONSTOP "$(decompressionFailed): ffmpeg.dll"
    ${EndIf}
    SetErrorLevel 1
    Quit
  ${EndIf}
!macroend
