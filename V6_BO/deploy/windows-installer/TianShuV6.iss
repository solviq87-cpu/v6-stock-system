; 天枢智策 V6 · Windows native installer.
; This executable installs *application controls only*. WSL and account
; initialization require explicit confirmation in TianShu-FirstRun.ps1.
#ifndef SourceRoot
  #error SourceRoot must be supplied by a verified SHA-pinned CI bundle
#endif

[Setup]
AppId={{8EB4CD3A-D281-4A0B-A95F-89A5A7F9EF71}
AppName=天枢智策 V6
AppVersion={#GetDateTimeString('yyyy.mm.dd', '', '')}
AppPublisher=天枢智策 V6 工程
DefaultDirName={localappdata}\Programs\TianShuV6
DefaultGroupName=天枢智策 V6
DisableProgramGroupPage=yes
DisableDirPage=yes
UsePreviousAppDir=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
WizardStyle=modern
OutputBaseFilename=TianShuV6-Setup
Compression=lzma2
SolidCompression=yes
Uninstallable=yes
UninstallLogMode=new
CloseApplications=no
RestartApplications=no
DisableReadyMemo=yes
ShowLanguageDialog=no
SetupLogging=yes
ChangesEnvironment=no
DisableWelcomePage=no
; No auto-update or account data removal on uninstall.
UninstallDisplayName=天枢智策 V6 安装程序

[Languages]
Name: "chinesesimp"; MessagesFile: "ChineseSimplified.isl"

[Files]
Source: "{#SourceRoot}\*"; DestDir: "{code:BundlePath|runtime}"; Flags: onlyifdoesntexist recursesubdirs createallsubdirs; BeforeInstall: CheckDestination
Source: "ChineseSimplified.LICENSE"; DestDir: "{code:BundlePath|licenses}"; DestName: "ChineseSimplified-translation-LICENSE.txt"; Flags: onlyifdoesntexist; BeforeInstall: CheckDestination

[Icons]
Name: "{autoprograms}\天枢智策 V6\{code:MenuLeaf}"; Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoLogo -NoProfile -STA -ExecutionPolicy Bypass -File ""{code:BundlePath|runtime}\TianShu-FirstRun.ps1"" -Mode Setup"; WorkingDir: "{code:BundlePath|runtime}"; Comment: "继续检查本机环境或打开现有服务"; BeforeInstall: CheckMenu

[Run]
Filename: "{sys}\WindowsPowerShell\v1.0\powershell.exe"; Parameters: "-NoLogo -NoProfile -STA -ExecutionPolicy Bypass -File ""{code:BundlePath|runtime}\TianShu-FirstRun.ps1"" -Mode Setup"; Description: "检测运行环境、保留原账户并启动天枢智策"; WorkingDir: "{code:BundlePath|runtime}"; Flags: postinstall skipifsilent nowait runasoriginaluser

[Code]
var
  Suffix: String;

function NativeAttributes(Path: String): Integer;
  external 'GetFileAttributesW@kernel32.dll stdcall';

{ Do not follow junctions, including broken links that DirExists can miss.
  Only FILE_NOT_FOUND and PATH_NOT_FOUND mean a path is available. }
function Attributes(Path: String): Integer;
var
  ErrorCode: Integer;
begin
  Result := NativeAttributes(Path);
  if Result = -1 then begin
    ErrorCode := DLLGetLastError;
    if (ErrorCode <> 2) and (ErrorCode <> 3) then
      RaiseException('无法安全检查安装路径。');
  end else if (Result and 1024) <> 0 then
    RaiseException('检测到链接或重解析点，已停止以保护原目录。');
end;

procedure CheckDirectory(Path: String);
var
  I, Attr: Integer;
begin
  if (Length(Path) <= 3) or (Copy(Path, 2, 2) <> ':\') or
     (Pos(':', Copy(Path, 3, Length(Path))) > 0) or
     (Pos('/', Path) > 0) or (Pos('\\', Path) > 0) or
     (CompareText(ExpandFileName(Path), Path) <> 0) then
    RaiseException('安装目录必须是本机磁盘上的独立目录。');
  Path := AddBackslash(Path);
  for I := 4 to Length(Path) do
    if Path[I] = '\' then begin
      if (Path[I-1] = '.') or (Path[I-1] = ' ') then
        RaiseException('安装路径含有不明确的目录名。');
      Attr := Attributes(Copy(Path, 1, I-1));
      if (Attr <> -1) and ((Attr and 16) = 0) then
        RaiseException('安装路径与已有文件冲突。');
    end;
end;

function BundlePath(Part: String): String;
begin
  Result := AddBackslash(ExpandConstant('{app}')) + Part + Suffix;
end;

{ Inno Setup validates the parent directory before code constants run.
  Only the leaf is dynamic and both checks use that same leaf. }
function MenuLeaf(Param: String): String;
begin
  Result := '继续安装或打开' + Suffix;
end;

function MenuPath(Param: String): String;
begin
  Result := AddBackslash(ExpandConstant('{autoprograms}\天枢智策 V6')) + MenuLeaf(Param);
end;

procedure CheckRoots;
var
  AppRoot, PrivateRoot: String;
begin
  AppRoot := ExpandConstant('{app}');
  CheckDirectory(AppRoot);
  CheckDirectory(ExtractFileDir(MenuPath('')));
  AppRoot := Lowercase(AddBackslash(AppRoot));
  PrivateRoot := Lowercase(AddBackslash(ExpandConstant('{localappdata}\TianShuV6')));
  if (Pos(PrivateRoot, AppRoot) = 1) or (Pos(AppRoot, PrivateRoot) = 1) then
    RaiseException('安装目录不得与本机账户或稳定启动器目录重叠。');
end;

{ Choose once for the whole transaction. Leave old, partial and foreign
  directories untouched. No files from them belong in this uninstall log. }
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  I, RuntimeAttr, LicenseAttr, MenuAttr: Integer;
begin
  Result := '';
  try
    CheckRoots;
    Suffix := '';
    for I := 1 to 10000 do begin
      RuntimeAttr := Attributes(BundlePath('runtime'));
      LicenseAttr := Attributes(BundlePath('licenses'));
      MenuAttr := Attributes(MenuPath('') + '.lnk');
      if (RuntimeAttr = -1) and (LicenseAttr = -1) and (MenuAttr = -1) then Exit;
      Suffix := '-' + IntToStr(I);
    end;
    Result := '未找到可独立使用的安装目录。';
  except
    Result := GetExceptionMessage;
  end;
end;

procedure CheckDestination;
var
  Dest: String;
begin
  Dest := CurrentFileName;
  if (Pos(Lowercase(AddBackslash(BundlePath('runtime'))), Lowercase(Dest)) <> 1) and
     (Pos(Lowercase(AddBackslash(BundlePath('licenses'))), Lowercase(Dest)) <> 1) then
    RaiseException('文件目标超出本次安装目录。');
  CheckDirectory(ExtractFileDir(Dest));
  if Attributes(Dest) <> -1 then RaiseException('目标文件已存在，拒绝覆盖。');
end;

procedure CheckMenu;
begin
  CheckRoots;
  if Attributes(MenuPath('') + '.lnk') <> -1 then
    RaiseException('开始菜单入口已变化，拒绝覆盖。');
end;

procedure CheckTree(Directory: String; Depth: Integer);
var
  Item: TFindRec;
  Name: String;
begin
  if Depth > 96 then RaiseException('安装目录层级异常，无法安全卸载。');
  if FindFirst(AddBackslash(Directory) + '*', Item) then
    try
      repeat
        if (Item.Name <> '.') and (Item.Name <> '..') then begin
          Name := AddBackslash(Directory) + Item.Name;
          if (Attributes(Name) and 16) <> 0 then CheckTree(Name, Depth + 1);
        end;
      until not FindNext(Item);
    finally
      FindClose(Item);
    end;
end;

function InitializeUninstall: Boolean;
var
  Item: TFindRec;
  AppRoot, Name: String;
begin
  Result := False;
  try
    CheckRoots;
    AppRoot := AddBackslash(ExpandConstant('{app}'));
    if FindFirst(AppRoot + '*', Item) then
      try
        repeat
          Name := Lowercase(Item.Name);
          if (Name = 'runtime') or (Name = 'licenses') or
             (Pos('runtime-', Name) = 1) or (Pos('licenses-', Name) = 1) then
            if (Attributes(AppRoot + Name) and 16) <> 0 then
              CheckTree(AppRoot + Name, 0);
        until not FindNext(Item);
      finally
        FindClose(Item);
      end;
    Result := True;
  except
    Log(GetExceptionMessage);
  end;
end;
