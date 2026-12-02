; Ranking Video Maker — NSIS customisations
;
; The app is a per-user install (no Administrator rights, §24.1). User data lives
; in %APPDATA%\RankingVideoMaker and is intentionally left behind on uninstall;
; this page tells the user where it is and offers to remove it.

!include LogicLib.nsh

LangString RVM_DATA_TEXT ${LANG_ENGLISH} "Your templates and videos are stored in:$\r$\n$APPDATA\RankingVideoMaker$\r$\n$\r$\nThey are kept when the application is uninstalled. Delete that folder manually to remove them as well."
LangString RVM_DATA_TITLE ${LANG_ENGLISH} "User data"

!macro customUnInstall
  MessageBox MB_ICONINFORMATION|MB_OK "$(RVM_DATA_TEXT)"
!macroend

!macro customInstall
  ; Nothing to do: the starter template is seeded by the app on first run so the
  ; same code path is used for installed and portable builds.
!macroend
