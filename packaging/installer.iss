; Instalador de Open Podcast (Inno Setup 6). Se genera con build.ps1.
; Lleva las dos ediciones y al instalar copia solo la que corresponde a la tarjeta gráfica.

#define AppName "Open Podcast"
#define AppVersion "1.0.0"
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
OutputBaseFilename=OpenPodcast-{#AppVersion}-Setup
SetupIconFile=open-podcast.ico
UninstallDisplayIcon={app}\{#AppExe}
WizardStyle=modern
Compression=lzma2/normal
SolidCompression=no
DiskSpanning=yes
DiskSliceSize=max
LZMANumBlockThreads=8

[Languages]
Name: "es"; MessagesFile: "compiler:Languages\Spanish.isl"

[CustomMessages]
es.EdCuda=NVIDIA (GeForce / RTX) - aceleración CUDA, la más rápida
es.EdDml=AMD Radeon, Intel Arc u otra - aceleración DirectML (también sirve sin tarjeta)
es.Detected=Tarjeta detectada:

[Types]
Name: "auto"; Description: "Según la tarjeta gráfica"; Flags: iscustom

[Components]
Name: "cuda"; Description: "{cm:EdCuda}"; Flags: exclusive
Name: "directml"; Description: "{cm:EdDml}"; Flags: exclusive

[Files]
Source: "..\dist\cuda\Open Podcast\*"; DestDir: "{app}"; Components: cuda; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "..\dist\directml\Open Podcast\*"; DestDir: "{app}"; Components: directml; Flags: ignoreversion recursesubdirs createallsubdirs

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
var
  GpuNames: String;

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

procedure InitializeWizard();
begin
  GpuNames := DetectGpus();
  if Pos('NVIDIA', Uppercase(GpuNames)) > 0 then
    WizardSelectComponents('cuda,!directml')
  else
    WizardSelectComponents('!cuda,directml');
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if (CurPageID = wpSelectComponents) and (GpuNames <> '') then
    WizardForm.SelectComponentsLabel.Caption :=
      CustomMessage('Detected') + ' ' + GpuNames + #13#10 +
      'Ya está elegida la edición adecuada; cámbiala solo si sabes lo que haces.';
end;
