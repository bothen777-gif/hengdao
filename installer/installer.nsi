; 横道图 施工进度计划 安装脚本（NSIS 3，Unicode）
; 用法：makensis -DVERSION=1.0.0 -DSRCDIR=..\dist\win-unpacked -DOUTFILE=..\dist\HengDao-Setup-1.0.0.exe installer.nsi
Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma

!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!ifndef SRCDIR
  !define SRCDIR "..\dist\win-unpacked"
!endif
!ifndef OUTFILE
  !define OUTFILE "..\dist\HengDao-Setup-${VERSION}.exe"
!endif

!define APPNAME "HengDao"
!define DISPLAYNAME "横道图 施工进度计划"
!define EXENAME "HengDao.exe"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\HengDao"

Name "${DISPLAYNAME}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\HengDao"
InstallDirRegKey HKCU "Software\HengDao" "InstallDir"
RequestExecutionLevel user
BrandingText "HengDao ${VERSION}"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=2052 "ProductName" "${DISPLAYNAME}"
VIAddVersionKey /LANG=2052 "FileDescription" "${DISPLAYNAME} 安装程序"
VIAddVersionKey /LANG=2052 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=2052 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=2052 "LegalCopyright" "MIT License"

!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "WinVer.nsh"
!include "x64.nsh"
!define MUI_ICON "..\build\icon.ico"
!define MUI_UNICON "..\build\icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "欢迎安装 ${DISPLAYNAME}"
!define MUI_WELCOMEPAGE_TEXT "这个软件用来编制施工进度横道图：$\r$\n$\r$\n• 填开始日期和工期（或结束日期），横道自动画出来$\r$\n• 设置前置工作（FS / SS / FF 和间隔天数），日期自动推算$\r$\n• 导出 Excel 和 PDF$\r$\n$\r$\n点击“下一步”继续。"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXENAME}"
!define MUI_FINISHPAGE_RUN_TEXT "立即运行 ${DISPLAYNAME}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "..\LICENSE"
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE DirLeave
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

;
; 先看系统合不合适，免得装上了打不开
Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "这个软件需要 64 位的 Windows，这台电脑是 32 位的，装不了。" /SD IDOK
    Abort
  ${EndIf}
!ifdef WIN7
  ${IfNot} ${AtLeastWin7}
    MessageBox MB_OK|MB_ICONSTOP "这个版本需要 Windows 7 或更新的系统。" /SD IDOK
    Abort
  ${EndIf}
  ${If} ${IsWin7}
  ${AndIfNot} ${AtLeastServicePack} 1
    MessageBox MB_OK|MB_ICONSTOP "这台 Windows 7 还没有装 SP1 补丁，软件打不开。请先装 Windows 7 SP1，再来安装。" /SD IDOK
    Abort
  ${EndIf}
!else
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "这个安装包需要 Windows 10 或更新的系统。Windows 7、8 请下载文件名里带 Win7 的安装包。" /SD IDOK
    Abort
  ${EndIf}
!endif
FunctionEnd

; 始终装进名为 HengDao 的独立文件夹，卸载时就不会误删用户自己的文件
Function DirLeave
  ${GetFileName} "$INSTDIR" $0
  StrCmp $0 "HengDao" +2
    StrCpy $INSTDIR "$INSTDIR\HengDao"
FunctionEnd

!macro CheckRunning
  retry:
  IfFileExists "$INSTDIR\${EXENAME}" 0 free
  ClearErrors
  FileOpen $0 "$INSTDIR\${EXENAME}" a
  IfErrors 0 closeit
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "横道图正在运行，请先关闭它，再点“重试”。" /SD IDCANCEL IDRETRY retry
    Abort
  closeit:
  FileClose $0
  free:
!macroend

Section "Install"
  !insertmacro CheckRunning
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\resources"
  File /r "${SRCDIR}\*.*"

  WriteUninstaller "$INSTDIR\Uninstall HengDao.exe"

  CreateDirectory "$SMPROGRAMS"
  CreateShortCut "$SMPROGRAMS\${DISPLAYNAME}.lnk" "$INSTDIR\${EXENAME}" "" "$INSTDIR\${EXENAME}" 0
  CreateShortCut "$DESKTOP\${DISPLAYNAME}.lnk" "$INSTDIR\${EXENAME}" "" "$INSTDIR\${EXENAME}" 0

  WriteRegStr HKCU "Software\HengDao" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "${DISPLAYNAME}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "HengDao"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\${EXENAME}"
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall HengDao.exe"'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  !insertmacro CheckRunning
  Delete "$DESKTOP\${DISPLAYNAME}.lnk"
  Delete "$SMPROGRAMS\${DISPLAYNAME}.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "Software\HengDao"
SectionEnd
