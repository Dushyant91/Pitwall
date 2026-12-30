using System;
using System.IO;
using System.Runtime.InteropServices;
using UnityEngine;

namespace Pitwall
{
    /// <summary>Phone features: vibration, and saving or sharing a photo.</summary>
    public static class Phone
    {
#if UNITY_IOS && !UNITY_EDITOR
        [DllImport("__Internal")] static extern void _pwHaptic(float strength);
        [DllImport("__Internal")] static extern void _pwShare(string path);
#endif
#if UNITY_ANDROID && !UNITY_EDITOR
        static AndroidJavaObject vib; static bool amp; static AndroidJavaClass fx;
        static AndroidJavaObject Activity => new AndroidJavaClass("com.unity3d.player.UnityPlayer").GetStatic<AndroidJavaObject>("currentActivity");
#endif
        /// <summary>Android's Back button on the main screen: to the phone's home screen, with the app kept ready</summary>
        public static void Leave()
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            using var a = Activity; a.Call<bool>("moveTaskToBack", true);
#endif
        }
        /// <summary>The game draws 60 pictures a second. On a 90 or 120 Hz screen they would be unevenly spaced, so it asks for the screen's own 60 Hz mode while it is in front. Without such a mode nothing changes. (DevLook asks for other rates to make the graphics chip run flat out.)</summary>
        public static void Hertz(float want = 60)
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            var act = Activity; act.Call("runOnUiThread", new AndroidJavaRunnable(() =>
            {
                try
                {
                    using var win = act.Call<AndroidJavaObject>("getWindow"); using var wm = act.Call<AndroidJavaObject>("getWindowManager"); using var screen = wm.Call<AndroidJavaObject>("getDefaultDisplay"); using var now = screen.Call<AndroidJavaObject>("getMode");
                    int w = now.Call<int>("getPhysicalWidth"), h = now.Call<int>("getPhysicalHeight"), id = 0; float off = 1.5f; string all = "";
                    foreach (var m in screen.Call<AndroidJavaObject[]>("getSupportedModes"))
                    {
                        float hz = m.Call<float>("getRefreshRate"), d = Mathf.Abs(hz - want); if (m.Call<int>("getPhysicalWidth") == w && m.Call<int>("getPhysicalHeight") == h) { all += hz + " "; if (d < off) { off = d; id = m.Call<int>("getModeId"); } } m.Dispose();
                    }
                    if (id > 0) { using var lp = win.Call<AndroidJavaObject>("getAttributes"); lp.Set("preferredDisplayModeId", id); win.Call("setAttributes", lp); } if (App.Dev) Debug.Log($"PW screen modes {all}Hz, asked for mode {id}");
                }
                catch (Exception e) { Debug.LogWarning("Screen mode: " + e.Message); } finally { act.Dispose(); }
            }));
#endif
        }
        /// <summary>a buzz of so many milliseconds, strength 0 to 1</summary>
        public static void Buzz(float ms, float k)
        {
            if (DevTour.Quiet) return;
            try
            {
#if UNITY_ANDROID && !UNITY_EDITOR
                if (vib == null) { using var a = Activity; vib = a.Call<AndroidJavaObject>("getSystemService", "vibrator"); amp = vib.Call<bool>("hasAmplitudeControl"); fx = new AndroidJavaClass("android.os.VibrationEffect"); }
                using var e = fx.CallStatic<AndroidJavaObject>("createOneShot", (long)Mathf.Max(8, ms), amp ? Mathf.Clamp((int)(k * 255), 20, 255) : -1); vib.Call("vibrate", e);
#elif UNITY_IOS && !UNITY_EDITOR
                _pwHaptic(k);
#endif
            }
            catch (Exception e) { Debug.LogWarning("No vibration: " + e.Message); }
        }
        /// <summary>Android: into the gallery, then the share sheet. iPhone: the share sheet, which can save to Photos. PC: the folder PITWALL in Pictures.</summary>
        public static bool Share(byte[] png, string name)
        {
            try
            {
#if UNITY_ANDROID && !UNITY_EDITOR
                using var act = Activity; using var ver = new AndroidJavaClass("android.os.Build$VERSION"); if (ver.GetStatic<int>("SDK_INT") < 29) { File.WriteAllBytes(Path.Combine(Application.persistentDataPath, name), png); return true; }
                using var cr = act.Call<AndroidJavaObject>("getContentResolver"); using var cv = new AndroidJavaObject("android.content.ContentValues"); cv.Call("put", "_display_name", name); cv.Call("put", "mime_type", "image/png"); cv.Call("put", "relative_path", "Pictures/PITWALL");
                using var media = new AndroidJavaClass("android.provider.MediaStore$Images$Media"); using var uri = cr.Call<AndroidJavaObject>("insert", media.GetStatic<AndroidJavaObject>("EXTERNAL_CONTENT_URI"), cv);
                using (var os = cr.Call<AndroidJavaObject>("openOutputStream", uri)) { os.Call("write", (sbyte[])(Array)png); os.Call("close"); }
                using var it = new AndroidJavaObject("android.content.Intent", "android.intent.action.SEND"); it.Call<AndroidJavaObject>("setType", "image/png").Dispose(); it.Call<AndroidJavaObject>("putExtra", "android.intent.extra.STREAM", uri).Dispose(); it.Call<AndroidJavaObject>("addFlags", 1).Dispose();
                using var ic = new AndroidJavaClass("android.content.Intent"); act.Call("startActivity", ic.CallStatic<AndroidJavaObject>("createChooser", it, "Share photo")); return true;
#else
                var dir = Desk.On ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyPictures), "PITWALL") : Application.persistentDataPath; Directory.CreateDirectory(dir); var p = Path.Combine(dir, name); File.WriteAllBytes(p, png);
#if UNITY_IOS && !UNITY_EDITOR
                _pwShare(p);
#endif
                return true;
#endif
            }
            catch (Exception e) { Debug.LogWarning("Photo not saved: " + e.Message); return false; }
        }
    }
}
