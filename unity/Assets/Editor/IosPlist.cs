#if UNITY_IOS
using System.IO;
using UnityEditor;
using UnityEditor.Callbacks;
using UnityEditor.iOS.Xcode;

/// <summary>Info.plist entries the App Store and the share sheet need.</summary>
public static class IosPlist
{
    [PostProcessBuild]
    public static void Add(BuildTarget target, string path)
    {
        if (target != BuildTarget.iOS) return;
        var file = Path.Combine(path, "Info.plist"); var p = new PlistDocument(); p.ReadFromFile(file);
        p.root.SetString("NSPhotoLibraryAddUsageDescription", "PITWALL saves the race photos you take.");   // without it, "Save Image" closes the app
        p.root.SetBoolean("ITSAppUsesNonExemptEncryption", false);
        p.WriteToFile(file);
    }
}
#endif
