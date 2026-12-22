; Instalador de Open Podcast (Inno Setup 6). Se genera con build.ps1, uno por edición:
;   ISCC /DEdition=cuda installer.iss       NVIDIA
;   ISCC /DEdition=directml installer.iss   AMD, Intel o sin tarjeta
#ifndef Edition
  #define Edition "cuda"
#endif
#if Edition == "cuda"
  #define Suffix "NVIDIA"
#else
  #define Suffix "AMD-Intel"
#endif

#define AppName "Open Podcast"
#define AppVersion "1.2.0"
#define AppExe "Open Podcast.exe"

[Setup]
AppId={{8C1E6A52-3F0B-4D7A-9C2E-5B7F1A0D4E61}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppName}
DefaultDirName={autopf}\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputDir=..\dist\installer
OutputBaseFilename=OpenPodcast-{#AppVersion}-Windows-{#Suffix}
SetupIconFile=open-podcast.ico
UninstallDisplayIcon={app}\{#AppExe}
WizardStyle=modern
ShowLanguageDialog=auto
Compression=lzma2/normal
SolidCompression=no
LZMANumBlockThreads=8

[Languages]
; el del sistema; si no es español, inglés (el primero de la lista)
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[CustomMessages]
en.NoNvidia=This installer is for NVIDIA cards, but this computer has: %1.%n%nThe app will work, only slower. The "AMD-Intel" installer is a better choice.%n%nInstall anyway?
es.NoNvidia=Este instalador es para tarjetas NVIDIA y en este equipo se detectó: %1.%n%nLa app va a funcionar, pero más lento. Conviene usar el instalador "AMD-Intel".%n%n¿Instalar igualmente?
en.HasNvidia=This computer has an NVIDIA card (%1).%n%nThe app will work, but it is much faster with the "NVIDIA" installer.%n%nInstall anyway?
es.HasNvidia=Este equipo tiene una tarjeta NVIDIA (%1).%n%nLa app va a funcionar, pero con el instalador "NVIDIA" es mucho más rápida.%n%n¿Instalar igualmente?

[Files]
Source: "..\dist\{#Edition}\Open Podcast\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[InstallDelete]
; al cambiar de edición no deben quedar bibliotecas de la otra
Type: filesandordirs; Name: "{app}\_internal"

[Icons]
Name: "{autoprograms}\{#AppName}"; Filename: "{app}\{#AppExe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\{#AppExe}"; Tasks: desktopicon

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Run]
Filename: "{app}\{#AppExe}"; Description: "{cm:LaunchProgram,{#AppName}}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; trabajos temporales y caché de la ventana (no toca los audios que guardaste)
Type: filesandordirs; Name: "{localappdata}\OpenPodcast"

[Code]
function DetectGpus(): String;
var
  Locator, Service, Items, Item: Variant;
  I: Integer;
begin
  Result := '';
  try
    Locator := CreateOleObject('WbemScripting.SWbemLocator');
    Service := Locator.ConnectServer('.', 'root\CIMV2');
    Items := Service.ExecQuery('SELECT Name FROM Win32_VideoController');
    for I := 0 to Items.Count - 1 do
    begin
      Item := Items.ItemIndex(I);
      if Result <> '' then Result := Result + ', ';
      Result := Result + Item.Name;
    end;
  except
    Result := '';
  end;
end;

function InitializeSetup(): Boolean;
var
  Gpus: String;
  HasNvidia: Boolean;
begin
  Result := True;
  Gpus := DetectGpus();
  if Gpus = '' then Exit;
  HasNvidia := Pos('NVIDIA', Uppercase(Gpus)) > 0;
#if Edition == "cuda"
  if not HasNvidia then
    Result := SuppressibleMsgBox(FmtMessage(CustomMessage('NoNvidia'), [Gpus]), mbConfirmation, MB_YESNO, IDYES) = IDYES;
#else
  if HasNvidia then
    Result := SuppressibleMsgBox(FmtMessage(CustomMessage('HasNvidia'), [Gpus]), mbConfirmation, MB_YESNO, IDYES) = IDYES;
#endif
end;
