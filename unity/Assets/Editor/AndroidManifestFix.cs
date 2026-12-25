#if UNITY_ANDROID
using System.IO;
using UnityEditor.Android;

/// <summary>Unity only asks for vibration when Handheld.Vibrate is used; PITWALL calls Android's vibrator itself.</summary>
public class AndroidManifestFix : IPostGenerateGradleAndroidProject
{
    public int callbackOrder => 0;
    public void OnPostGenerateGradleAndroidProject(string path)
    {
        var f = Path.Combine(path, "src/main/AndroidManifest.xml"); var s = File.ReadAllText(f); if (s.Contains("android.permission.VIBRATE")) return;
        int at = s.IndexOf("<application"); if (at < 0) throw new System.Exception("No <application> in " + f);
        File.WriteAllText(f, s.Insert(at, "<uses-permission android:name=\"android.permission.VIBRATE\" />\n  "));
    }
}
#endif
