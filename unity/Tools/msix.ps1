# msix.ps1: packs Builds/windows (ProjectSetup.BuildWindows) into Builds/PITWALL.msix for the Microsoft Store.
# It uses the packaging library that is part of Windows, so no Windows SDK is needed. The Store signs the package itself after the review; until then Windows will not install it by a double click.
# Before the first upload, put the three values from Partner Center (Product management > Product identity) into store/microsoft/identity.json. The Store refuses a package whose identity is not exactly the reserved one.
#   powershell -ExecutionPolicy Bypass -File Tools/msix.ps1
param([string]$From = "$PSScriptRoot/../Builds/windows", [string]$To = "$PSScriptRoot/../Builds/PITWALL.msix")
$ErrorActionPreference = 'Stop'
$From = (Resolve-Path $From).Path; $To = [IO.Path]::GetFullPath($To); $art = (Resolve-Path "$PSScriptRoot/../../store/microsoft/package").Path
$id = Get-Content "$PSScriptRoot/../../store/microsoft/identity.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$setup = Get-Content "$PSScriptRoot/../Assets/Editor/ProjectSetup.cs" -Raw; if ($setup -notmatch 'bundleVersion = "(\d+\.\d+\.\d+)"') { throw 'No version in ProjectSetup.cs' }; $version = $Matches[1] + '.0'      # the Store keeps the fourth number for itself
if (-not (Test-Path "$From/PITWALL.exe")) { throw "No PITWALL.exe in $From. Run ProjectSetup.BuildWindows first" }
function Esc([string]$s) { [Security.SecurityElement]::Escape($s) }

$manifest = @"
<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10" xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10" xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities" IgnorableNamespaces="uap rescap">
  <Identity Name="$(Esc $id.name)" Publisher="$(Esc $id.publisher)" Version="$version" ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>$(Esc $id.displayName)</DisplayName>
    <PublisherDisplayName>$(Esc $id.publisherDisplayName)</PublisherDisplayName>
    <Logo>Assets\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources>
    <Resource Language="en-gb" />
  </Resources>
  <Applications>
    <Application Id="PITWALL" Executable="PITWALL.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="PITWALL" Description="Learn how Formula 1 works, then drive all 24 Grand Prix circuits in 3D" BackgroundColor="#101018" Square150x150Logo="Assets\Square150x150Logo.png" Square44x44Logo="Assets\Square44x44Logo.png">
        <uap:DefaultTile Wide310x150Logo="Assets\Wide310x150Logo.png" Square71x71Logo="Assets\Square71x71Logo.png" Square310x310Logo="Assets\Square310x310Logo.png" />
      </uap:VisualElements>
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
"@

Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.IO; using System.Runtime.InteropServices; using System.Runtime.InteropServices.ComTypes;
public static class Msix
{
    [StructLayout(LayoutKind.Sequential)] struct Settings { public int zip32; public IntPtr hash; }
    [ComImport, Guid("beb94909-e451-438b-b5a7-d79e767b75d8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IFactory { IWriter CreatePackageWriter(IStream to, ref Settings s); IReader CreatePackageReader(IStream from); }
    [ComImport, Guid("9099e33b-246f-41e4-881a-008eb613f858"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IWriter { void AddPayloadFile([MarshalAs(UnmanagedType.LPWStr)] string name, [MarshalAs(UnmanagedType.LPWStr)] string type, int packed, IStream from); void Close(IStream manifest); }
    [ComImport, Guid("b5c49650-99bc-481c-9a34-3d53a4106708"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IReader { [return: MarshalAs(UnmanagedType.IUnknown)] object GetBlockMap(); [return: MarshalAs(UnmanagedType.IUnknown)] object GetFootprintFile(int type); [return: MarshalAs(UnmanagedType.IUnknown)] object GetPayloadFile([MarshalAs(UnmanagedType.LPWStr)] string name); IFiles GetPayloadFiles(); IManifest GetManifest(); }
    [ComImport, Guid("f007eeaf-9831-411c-9847-917cdc62d1fe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IFiles { IFile GetCurrent(); int GetHasCurrent(); int MoveNext(); }
    [ComImport, Guid("91df827b-94fd-468f-827b-57f41b2f6f2e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IFile { int GetCompressionOption(); [return: MarshalAs(UnmanagedType.LPWStr)] string GetContentType(); [return: MarshalAs(UnmanagedType.LPWStr)] string GetName(); ulong GetSize(); IStream GetStream(); }
    [ComImport, Guid("4e1bd148-55a0-4480-a3d1-15544710637c"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IManifest { IId GetPackageId(); }
    [ComImport, Guid("283ce2d7-7153-4a91-9649-7a0f7240945f"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IId { [return: MarshalAs(UnmanagedType.LPWStr)] string GetName(); int GetArchitecture(); [return: MarshalAs(UnmanagedType.LPWStr)] string GetPublisher(); ulong GetVersion(); [return: MarshalAs(UnmanagedType.LPWStr)] string GetResourceId(); int ComparePublisher([MarshalAs(UnmanagedType.LPWStr)] string other); [return: MarshalAs(UnmanagedType.LPWStr)] string GetPackageFullName(); [return: MarshalAs(UnmanagedType.LPWStr)] string GetPackageFamilyName(); }
    [DllImport("shlwapi.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHCreateStreamOnFileEx(string file, uint mode, uint attributes, bool create, IntPtr template, out IStream s);
    [DllImport("urlmon.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void CreateUri(string uri, uint flags, IntPtr reserved, out IntPtr made);
    static IStream Open(string f) { IStream s; SHCreateStreamOnFileEx(f, 0x20, 0, false, IntPtr.Zero, out s); return s; }
    static IFactory Factory() { return (IFactory)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("5842a140-ff9f-4166-8f5c-62f5b7b0c781"))); }
    public static void Pack(string to, string manifest, string[] names, string[] files)
    {
        var set = new Settings(); CreateUri("http://www.w3.org/2001/04/xmlenc#sha256", 0, IntPtr.Zero, out set.hash); IStream o; SHCreateStreamOnFileEx(to, 0x1001 | 0x10, 0x80, true, IntPtr.Zero, out o); var w = Factory().CreatePackageWriter(o, ref set);
        for (int i = 0; i < names.Length; i++) { string e = Path.GetExtension(names[i]).ToLowerInvariant(); bool pic = e == ".png"; var s = Open(files[i]); w.AddPayloadFile(names[i], pic ? "image/png" : e == ".exe" || e == ".dll" ? "application/x-msdownload" : e == ".json" ? "application/json" : "application/octet-stream", pic ? 0 : 1, s); Marshal.ReleaseComObject(s); }
        var m = Open(manifest); w.Close(m); Marshal.ReleaseComObject(m); Marshal.ReleaseComObject(w); o.Commit(0); Marshal.ReleaseComObject(o); Marshal.Release(set.hash);
    }
    /// opens the finished package the way Windows does: a manifest with a mistake is refused here. Every file is read back, which checks it against the package's own checksums
    public static string Check(string f)
    {
        var s = Open(f); var r = Factory().CreatePackageReader(s); var id = r.GetManifest().GetPackageId(); int n = 0; ulong sum = 0; var buf = new byte[1 << 20]; IntPtr got = Marshal.AllocHGlobal(4);
        for (var e = r.GetPayloadFiles(); e.GetHasCurrent() != 0; e.MoveNext()) { var one = e.GetCurrent(); ulong size = one.GetSize(), read = 0; var st = one.GetStream(); while (true) { st.Read(buf, buf.Length, got); int g = Marshal.ReadInt32(got); if (g <= 0) break; read += (ulong)g; } if (read != size) throw new Exception(one.GetName() + " is damaged"); n++; sum += size; Marshal.ReleaseComObject(st); Marshal.ReleaseComObject(one); }
        Marshal.FreeHGlobal(got); ulong v = id.GetVersion(); string t = id.GetPackageFullName() + ", publisher " + id.GetPublisher() + ", version " + (v >> 48) + "." + ((v >> 32) & 0xffff) + "." + ((v >> 16) & 0xffff) + "." + (v & 0xffff) + ", " + n + " files, " + sum / 1048576 + " MB unpacked"; Marshal.ReleaseComObject(r); Marshal.ReleaseComObject(s); return t;
    }
}
'@

$names = @(); $files = @()
Get-ChildItem $From -Recurse -File | Where-Object { $_.FullName -notmatch 'DoNotShip|BackUpThisFolder' } | ForEach-Object { $names += $_.FullName.Substring($From.Length + 1); $files += $_.FullName }
foreach ($a in 'StoreLogo', 'Square44x44Logo', 'Square71x71Logo', 'Square150x150Logo', 'Square310x310Logo', 'Wide310x150Logo') { $names += "Assets\$a.png"; $files += "$art\$a.png" }
$tmp = [IO.Path]::GetTempFileName(); [IO.File]::WriteAllText($tmp, $manifest, (New-Object Text.UTF8Encoding $false))
try { if (Test-Path $To) { Remove-Item $To }; [Msix]::Pack($To, $tmp, $names, $files) } finally { Remove-Item $tmp }
"Package: $To, $([math]::Round((Get-Item $To).Length / 1MB)) MB"; "Checked: $([Msix]::Check($To))"
if ($id.publisher -like '*00000000-0000*') { 'NOTE: this package still has placeholders for its identity. Fill in store/microsoft/identity.json and run this again before you upload it.' }
