using System;
using System.Runtime.InteropServices;
using System.Threading;
using UnityEngine;
using UnityEngine.InputSystem;
using Touch = UnityEngine.InputSystem.EnhancedTouch.Touch;

namespace Pitwall
{
    /// <summary>What is different on a Windows PC: the window, keys and a controller instead of thumbs, the mouse pointer, and the words for all that.
    /// The test build shows the phone version, so that phone layouts can be checked on a PC; with -desk 1 it shows this one.</summary>
    public static class Desk
    {
        public static readonly bool On = Application.platform == RuntimePlatform.WindowsPlayer && (!App.Dev || DevTour.Arg("desk") != null);
        public enum By { Keys, Pad, Touch }
        /// <summary>what the player used last: the hints on the screen follow it</summary>
        public static By Hands { get; private set; }
        /// <summary>the frame in which a key already did something in a menu: the same press must not drive the car too</summary>
        public static int Used = -1;

        public static string Say(string phone, string pc) => On ? pc : phone;
        /// <summary>the name of a control, as "B" or "Esc"</summary>
        public static string Key(string key, string pad) => Hands == By.Pad ? pad : key;
        public static readonly (string key, string what)[] Keyboard_ = { ("Arrows / WASD", "Drive"), ("Shift", "Boost + gas"), ("Space", "Brake"), ("B", "Pit stop"), ("Q", "Battery mode"), ("C", "Camera"), ("R", "Reset car"), ("P / Esc", "Pause"), ("F11", "Full screen") };
        public static readonly (string key, string what)[] Pad_ = { ("Left stick", "Steer"), ("RT / LT", "Gas / brake"), ("A", "Boost + gas"), ("B", "Pit stop"), ("LB", "Battery mode"), ("Y", "Camera"), ("X", "Reset car"), ("Menu", "Pause") };

        // ---------- only one at a time ----------
        /// <summary>A copy started while the game is already running brings the first one to the front and closes: two would overwrite each other's progress. (Unity's own setting for this shows an error box.)</summary>
#if UNITY_STANDALONE_WIN && !UNITY_EDITOR
        static Mutex one;
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr w); [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr w, int how); [DllImport("user32.dll")] static extern bool IsIconic(IntPtr w);
        /// <summary>as the very first thing, while this copy's own window still has no picture</summary>
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)] static void Only()
        {
            if (!On || App.Dev) return; one = new Mutex(true, "PITWALL-running", out bool first); if (first) return;
            foreach (var p in System.Diagnostics.Process.GetProcessesByName(System.Diagnostics.Process.GetCurrentProcess().ProcessName)) if (p.Id != System.Diagnostics.Process.GetCurrentProcess().Id && p.MainWindowHandle != IntPtr.Zero) { if (IsIconic(p.MainWindowHandle)) ShowWindow(p.MainWindowHandle, 9); SetForegroundWindow(p.MainWindowHandle); }
            System.Diagnostics.Process.GetCurrentProcess().Kill();      // nothing is loaded or changed yet, so there is nothing to save
        }
#endif

        // ---------- the window ----------
        public static bool Full
        {
            get => Screen.fullScreenMode != FullScreenMode.Windowed;
            set
            {
                var d = Screen.mainWindowDisplayInfo; if (value) { Screen.SetResolution(d.width, d.height, FullScreenMode.FullScreenWindow); return; }
                int w = Mathf.RoundToInt(Mathf.Min(d.width * .75f, d.height * .75f * 16 / 9)); Screen.SetResolution(w, w * 9 / 16, FullScreenMode.Windowed);
            }
        }
        /// <summary>pictures a second to aim for: 60, or what a slower screen can show</summary>
        public static float Aim { get { float hz = On ? (float)Screen.currentResolution.refreshRateRatio.value : 60; return hz > 20 ? Mathf.Min(60, hz) : 60; } }
        /// <summary>a graphics card of its own, not the small chip inside the processor: it gets the best graphics from the start</summary>
        public static bool Strong { get { string n = SystemInfo.graphicsDeviceName; return SystemInfo.graphicsMemorySize >= 2500 && (!n.Contains("Intel") || n.Contains("Arc")); } }
        public static void Quit() { PlayerPrefs.Save(); Application.Quit(); }
        /// <summary>the app is closing, by its own button, Alt+F4 or the cross of the window. Everything is saved, and the program ends here at once: when Unity takes down Direct3D 12 by itself, that sometimes crashes or hangs, and a hanging copy keeps the app from starting again</summary>
        internal static void End()
        {
#if UNITY_STANDALONE_WIN && !UNITY_EDITOR
            PlayerPrefs.Save(); TerminateProcess(GetCurrentProcess(), 0);
#endif
        }
#if UNITY_STANDALONE_WIN && !UNITY_EDITOR
        [System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern System.IntPtr GetCurrentProcess();
        [System.Runtime.InteropServices.DllImport("kernel32.dll")] static extern bool TerminateProcess(System.IntPtr process, uint code);
#endif

        // ---------- every frame ----------
        static float still;
        public static void Tick(float dt, bool driving)
        {
            var k = Keyboard.current; var g = Gamepad.current; var m = Mouse.current;
            if (Touch.activeTouches.Count > 0) Hands = By.Touch; else if (k != null && k.anyKey.wasPressedThisFrame) Hands = By.Keys; else if (g != null && Busy(g)) Hands = By.Pad;
            if (k != null && k.f11Key.wasPressedThisFrame) Full = !Full;
            still = m != null && (m.delta.ReadValue().sqrMagnitude > 0 || m.leftButton.isPressed) ? 0 : still + dt; bool show = !driving || still < 2; if (Cursor.visible != show) Cursor.visible = show;      // the pointer goes away while you drive
        }
        static bool Busy(Gamepad g)
        {
            if (g.leftStick.ReadValue().sqrMagnitude > .1f || g.rightTrigger.ReadValue() > .2f || g.leftTrigger.ReadValue() > .2f || g.dpad.ReadValue() != Vector2.zero) return true;
            return g.buttonSouth.isPressed || g.buttonEast.isPressed || g.buttonWest.isPressed || g.buttonNorth.isPressed || g.startButton.isPressed || g.leftShoulder.isPressed;
        }
        /// <summary>B on a controller goes back, like Esc. On the pause page the keys that paused the race also carry on.</summary>
        public static bool Back(bool pausePage)
        {
            var k = Keyboard.current; var g = Gamepad.current; bool b = g != null && (g.buttonEast.wasPressedThisFrame || pausePage && g.startButton.wasPressedThisFrame) || pausePage && k != null && k.pKey.wasPressedThisFrame; if (b) Used = Time.frameCount; return b;
        }
    }
}
