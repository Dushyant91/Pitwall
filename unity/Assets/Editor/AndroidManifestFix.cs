#if UNITY_ANDROID
using System.IO;
using System.Linq;
using System.Xml.Linq;
using UnityEditor.Android;

/// <summary>What PITWALL may do on a phone: vibrate, nothing else. Unity only asks for vibration when Handheld.Vibrate is used, but PITWALL calls Android's vibrator itself.
/// And Unity asks for the internet by itself, which PITWALL never uses: without that permission it cannot go online at all.</summary>
public class AndroidManifestFix : IPostGenerateGradleAndroidProject
{
    public int callbackOrder => 999;
    public void OnPostGenerateGradleAndroidProject(string path)
    {
        var f = Path.Combine(path, "src/main/AndroidManifest.xml"); var x = XDocument.Load(f); XNamespace a = "http://schemas.android.com/apk/res/android", t = "http://schemas.android.com/tools"; var root = x.Root;
        root.SetAttributeValue(XNamespace.Xmlns + "tools", t.NamespaceName); XElement Ask(string n) => root.Elements("uses-permission").FirstOrDefault(e => (string)e.Attribute(a + "name") == "android.permission." + n);
        if (Ask("VIBRATE") == null) root.AddFirst(new XElement("uses-permission", new XAttribute(a + "name", "android.permission.VIBRATE")));
        foreach (var n in new[] { "INTERNET", "ACCESS_NETWORK_STATE" }) { Ask(n)?.Remove(); root.AddFirst(new XElement("uses-permission", new XAttribute(a + "name", "android.permission." + n), new XAttribute(t + "node", "remove"))); }      // "remove" also stops a library from bringing it back
        x.Save(f);
    }
}
#endif
