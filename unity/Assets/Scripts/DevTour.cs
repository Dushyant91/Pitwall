using System;
using System.Collections;
using System.IO;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.UIElements;

namespace Pitwall
{
    /// <summary>Test builds only: opens a screen from the command line or adb, or visits screens and saves pictures of them.
    ///   PC      pitwall-test.exe -pw drive:mco:demo:3 -out shots
    ///   Android adb shell am start -n (app)/com.unity3d.player.UnityPlayerGameActivity -e pw tour:menus</summary>
    public partial class DevTour : MonoBehaviour
    {
        string dir; App A => App.I;
        public static string Arg(string key = "pw")
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            using var a = new AndroidJavaClass("com.unity3d.player.UnityPlayer").GetStatic<AndroidJavaObject>("currentActivity"); using var i = a.Call<AndroidJavaObject>("getIntent"); return i.Call<string>("getStringExtra", key);
#else
            return Cmd("-" + key);
#endif
        }
        /// <summary>-culture de-DE: as on a phone set to another language</summary>
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)] static void Abroad() { if (App.Dev && Cmd("-culture") is { } c) System.Globalization.CultureInfo.CurrentCulture = System.Globalization.CultureInfo.DefaultThreadCurrentCulture = new System.Globalization.CultureInfo(c); }
        static string Cmd(string k) { var a = Environment.GetCommandLineArgs(); int i = Array.IndexOf(a, k); return i >= 0 && i + 1 < a.Length ? a[i + 1] : null; }
        public static bool Touring, Quiet; public static readonly float Notch = float.Parse(Cmd("-notch") ?? "0", System.Globalization.CultureInfo.InvariantCulture); void Start() { dir = Cmd("-out") ?? Application.persistentDataPath; Directory.CreateDirectory(dir); var x = Arg(); clock = !string.IsNullOrEmpty(Arg("clock")); if (Quiet = !string.IsNullOrEmpty(Arg("quiet"))) AudioListener.volume = 0; if (!string.IsNullOrEmpty(x)) Application.focusChanged += f => Debug.Log("PW window in front " + f); if (!string.IsNullOrEmpty(x)) { Touring = Application.platform == RuntimePlatform.WindowsPlayer; Application.runInBackground = true; } if (!string.IsNullOrEmpty(x)) StartCoroutine(Run(x.Split(':'))); }
        // -e clock 1: logs when each frame reads the controls, in Android's own clock, and makes every 300th frame late on purpose, so that frames can be matched with the moments they reached the screen
        bool clock; readonly System.Collections.Generic.List<long> reads = new(); int beat;
        void Update()
        {
            if (!clock) return; long now = System.Diagnostics.Stopwatch.GetTimestamp() / (System.Diagnostics.Stopwatch.Frequency / 1000000); reads.Add(now);
            if (++beat % 300 == 0) { Debug.Log("PW late " + now); System.Threading.Thread.Sleep(70); }
            if (reads.Count == 100) { Debug.Log("PW reads " + string.Join(" ", reads)); reads.Clear(); }
        }
        IEnumerator Shot(string n, float wait = .7f) { yield return new WaitForSecondsRealtime(wait); yield return new WaitForEndOfFrame(); var t = ScreenCapture.CaptureScreenshotAsTexture(); File.WriteAllBytes(Path.Combine(dir, n + ".png"), t.EncodeToPNG()); Destroy(t); Debug.Log("PW shot " + n); }
        IEnumerator Run(string[] q)
        {
            yield return null; string S(int i, string d) => q.Length > i && q[i] != "" ? q[i] : d;
            if (q[0] == "tour" && S(1, "menus") == "menus")
            {
                yield return Shot("home", 3.2f); A.About(); yield return Shot("about", .7f); A.Home(); for (int i = 0; i < 5; i++) { A.Setup(i); yield return Shot("setup" + i, i == 1 ? 1.6f : .7f); } for (int i = 0; i < A.LearnPages; i++) { A.LearnAt(i); yield return Shot($"learn{i:00}", i is 5 or 6 ? 1.8f : .6f); } Quit();
            }
            else if (q[0] == "drive")
            {
                // drive:<circuit>:demo|me:<laps>:<dry|wet>:<camera>:<rivals>:<mode>:<shot times, comma separated>
                var o = Store.Opt; o.track = Content.I.TrackIndex(q[1]); o.laps = int.Parse(S(3, "1")); o.weather = S(4, "dry"); o.cam = int.Parse(S(5, "0")); o.rivals = int.Parse(S(6, "5")); if (q.Length > 9) o.gfx = int.Parse(q[9]); if (q.Length > 7) o.mode = Enum.Parse<Mode>(S(7, "Easy")); o.tyre = o.weather == "wet" ? "W" : "M"; A.Drive(null, S(2, "me") == "demo"); if (q.Length <= 8) yield break;
                while (A.race is not { ready: true } || A.race.hud == null) yield return null; float t = 0; foreach (var x in q[8].Split(',')) { if (x == "end") { while (A.race.sim.phase != Phase.Done) yield return null; yield return Shot(q[1] + "-result", 2.2f); continue; } if (x == "pause") { A.race.Pause(true); yield return Shot(q[1] + "-pause"); A.PauseBack(); continue; } if (x.StartsWith("cam")) { A.race.camMode = int.Parse(x.Substring(3)); A.race.sim.Snap = true; continue; } float at = float.Parse(x, System.Globalization.CultureInfo.InvariantCulture); while (t < at) { t += Time.unscaledDeltaTime; yield return null; } yield return Shot($"{q[1]}-{x}-c{A.race.camMode}", 0); }
                Quit();
            }
            else if (q[0] == "all")
            {
                // all:<first>:<last>: a picture and the frame rate of every circuit
                for (int i = int.Parse(S(1, "0")); i <= int.Parse(S(2, "23")); i++) { var o = Store.Opt; o.track = i; o.laps = 1; o.weather = i % 5 == 4 ? "wet" : "dry"; o.rivals = 9; o.cam = 0; A.Drive(null, true); while (A.race is not { ready: true } || A.race.hud == null) yield return null; int n = 0; float t = 0; yield return new WaitForSecondsRealtime(5.5f); while (t < 3) { t += Time.unscaledDeltaTime; n++; yield return null; } Debug.Log($"PW all {Content.I.tracks[i].id} fps {n / t:0} phase {A.race.sim.phase} paused {A.race.paused} prog {A.race.sim.Progress():0} pos {A.race.sim.rivals?.Position} mem {UnityEngine.Profiling.Profiler.GetTotalAllocatedMemoryLong() / 1048576}"); yield return Shot("all-" + Content.I.tracks[i].id, 0); }
                Quit();
            }
            else if (q[0] == "touch")
            {
                Keep(); Store.Opt.steer = 0;      // a phone lying on its side would steer into the wall
                screen = InputSystem.AddDevice<Touchscreen>(); yield return new WaitForSecondsRealtime(2);
                yield return Tap("Drive"); yield return Shot("t1-setup"); yield return Tap("Race"); yield return Tap("Solo"); yield return Tap("Rookie"); yield return Shot("t2-race"); Debug.Log($"PW touch opts rivals {Store.Opt.rivals} mode {Store.Opt.mode}");
                yield return Tap("LIGHTS OUT"); while (A.race is not { ready: true } || A.race.hud == null) yield return null; while (A.race.sim.phase == Phase.Grid) yield return null;
                Down(1, "GAS"); yield return new WaitForSecondsRealtime(4); Say("gas 4 s"); float h = A.race.sim.car.h; var arrows = new Vector2(.066f, .13f); Send(2, UnityEngine.InputSystem.TouchPhase.Began, new Vector2(arrows.x * Screen.width, arrows.y * Screen.height)); yield return new WaitForSecondsRealtime(.4f); Say("left .4 s, heading change " + (A.race.sim.car.h - h)); yield return Shot("t3-left", 0); Up(2); Up(1);
                Down(1, "BRAKE"); { var s = A.race.sim; string o = ""; float t0 = s.raceT, next = 0; while (s.raceT - t0 < 2) { if (s.raceT - t0 >= next) { o += $" {s.car.v * 3.6f:0}{(s.surface == Surface.Road ? "" : " " + s.surface)}"; next += .2f; } yield return null; } Debug.Log($"PW touch brake button, km/h every .2 s on {s.tyre}, half the road {s.T.halfW:0.0} m, pedal {s.V.brk:0.00}, walls {s.wallHits}:{o}"); } Say("brake 2 s"); Up(1); yield return Tap("VIEW"); Say("view, camera " + A.race.camMode); yield return Tap("RESET"); yield return new WaitForSecondsRealtime(1); Say("reset");
                PauseTap(); yield return new WaitForSecondsRealtime(.5f); Say("paused " + A.race.paused); yield return Tap("Instant replay"); yield return Shot("t4-replay", 2); Say("replay " + (A.race.replay != null)); yield return Tap("Exit"); yield return Tap("Photo mode"); yield return Shot("t5-photo", 1); Say("photo " + (A.race.photo != null)); A.PauseBack(); yield return new WaitForSecondsRealtime(.4f); yield return Tap("Resume"); Say("resumed, paused " + A.race.paused);
                PauseTap(); yield return new WaitForSecondsRealtime(.5f); yield return Tap("Exit to setup"); yield return Shot("t6-setup"); Debug.Log("PW touch race gone " + (A.race == null)); Restore(); Quit();
            }
            else if (q[0] == "cost") yield return CostOf(S(1, "jpn"), S(2, "dry"), int.Parse(S(3, "1")), Num(S(4, "0.75"), 1), int.Parse(S(5, "9")));
            else if (q[0] == "look") yield return Look(S(1, "ita"), S(2, "dry"), int.Parse(S(3, "2")), int.Parse(S(4, "5")), S(5, "2c"), S(6, ""));
            else if (q[0] == "play") yield return Play(S(1, "mco"), int.Parse(S(2, "3")), float.Parse(S(3, "1"), System.Globalization.CultureInfo.InvariantCulture), Enum.Parse<Mode>(S(4, "Rookie")), int.Parse(S(5, "1")), int.Parse(S(6, "5")), S(7, "dry")); else if (q[0] == "novice") yield return Novice(S(1, "mco"), int.Parse(S(2, "1")), float.Parse(S(3, "3"), System.Globalization.CultureInfo.InvariantCulture), Enum.Parse<Mode>(S(4, "Easy")), int.Parse(S(5, "0")), S(6, "dry"), S(7, ""), S(8, "") != "none"); else if (q[0] == "pit") yield return PitStop(S(1, "mex"), S(2, "dry"), int.Parse(S(3, "1")), S(4, "") == "hit"); else if (q[0] == "stunt") yield return Stunts(S(1, "ita"), S(2, "dry"), int.Parse(S(3, "2")), S(4, "")); else if (q[0] == "laps") yield return AllLaps(int.Parse(S(1, "0")), int.Parse(S(2, "23")), int.Parse(S(3, "3"))); else if (q[0] == "brakes") yield return AllBrakes(int.Parse(S(1, "5"))); else if (q[0] == "holds") yield return AllHolds(int.Parse(S(1, "5"))); else if (q[0] == "stops") yield return AllStops(int.Parse(S(1, "19"))); else if (q[0] == "novices") yield return AllNovices(int.Parse(S(1, "0")), int.Parse(S(2, "23")), int.Parse(S(3, "2"))); else if (q[0] == "races") yield return AllRaces(int.Parse(S(1, "0")), int.Parse(S(2, "23")), int.Parse(S(3, "2"))); else if (q[0] == "learnplay") yield return LearnPlay(); else if (q[0] == "session") yield return Session(float.Parse(S(1, "12"), System.Globalization.CultureInfo.InvariantCulture), S(2, "jpn,bhr,sau").Split(','), int.Parse(S(3, "1"))); else if (q[0] == "sound") yield return Listen(S(1, "mco"), S(2, "dry"), float.Parse(S(3, "30"), System.Globalization.CultureInfo.InvariantCulture)); else if (q[0] == "turn") yield return Turn(S(1, "gbr")); else if (q[0] == "back") yield return Backs(); else if (q[0] == "desk") yield return AtDesk(S(1, "gbr")); else if (q[0] == "cancel") yield return Cancels(); else if (q[0] == "monkey") yield return Apes(float.Parse(S(1, "60")));
            else if (q[0] == "learn") A.LearnAt(int.Parse(S(1, "0"))); else if (q[0] == "setup") { var o = Store.Opt; if (q.Length > 2) { (o.mode, o.rivals, o.laps, o.weather, o.tyre) = (Enum.Parse<Mode>(q[2]), int.Parse(S(3, "9")), int.Parse(S(4, "10")), S(5, "wet"), S(6, "I")); } A.Setup(int.Parse(S(1, "0"))); if (q.Length > 2) { yield return Shot(string.Join("-", q)); Quit(); } }      // setup:2:Rookie:9:10:wet:I opens that page with these choices (not saved)
        }
        // ---------- a simulated finger, through the same input path as a real one ----------
        Touchscreen screen; readonly System.Collections.Generic.Dictionary<int, Vector2> at = new();
        void Say(string x) { var c = A.race.sim.car; Debug.Log($"PW touch {x}: {c.v * 3.6f:0} km/h, progress {A.race.sim.Progress():0}, side {A.race.sim.lat:0.0}"); }
        void Send(int id, UnityEngine.InputSystem.TouchPhase p, Vector2 v) { at[id] = v; InputSystem.QueueStateEvent(screen, new TouchState { touchId = id, phase = p, position = v }); }
        UnityEngine.InputSystem.Keyboard keys;
        /// The gas: a finger on the button, or the arrow key in the PC version, which has no buttons to touch
        void Gas(bool on)
        {
            if (!Desk.On) { if (on) Down(1, "GAS"); else Up(1); return; }
            keys ??= UnityEngine.InputSystem.InputSystem.AddDevice<UnityEngine.InputSystem.Keyboard>(); UnityEngine.InputSystem.InputSystem.QueueStateEvent(keys, on ? new UnityEngine.InputSystem.LowLevel.KeyboardState(UnityEngine.InputSystem.Key.UpArrow) : new UnityEngine.InputSystem.LowLevel.KeyboardState());
        }

        void Up(int id) => Send(id, UnityEngine.InputSystem.TouchPhase.Ended, at[id]);
        bool Down(int id, string label)
        {
            Label hit = null; A.safe.Query<Label>().ForEach(l => { if (hit == null && l.text == label && l.worldBound.width > 0 && l.resolvedStyle.visibility == Visibility.Visible) hit = l; }); if (hit == null) { Debug.Log("PW touch NOT FOUND " + label); return false; }
            float k = Screen.height / hit.panel.visualTree.worldBound.height; var c = hit.worldBound.center * k; Send(id, UnityEngine.InputSystem.TouchPhase.Began, new Vector2(c.x, Screen.height - c.y)); return true;
        }
        int landed; bool counting;
        IEnumerator Tap(string label)
        {
            if (!counting) { counting = true; A.safe.panel.visualTree.RegisterCallback<PointerDownEvent>(_ => landed++, TrickleDown.TrickleDown); }
            int before = landed; if (Down(9, label)) { yield return new WaitForSecondsRealtime(.09f); Up(9); } yield return new WaitForSecondsRealtime(.45f); if (landed == before) Debug.Log($"PW touch NOT RECEIVED {label}, window in front {Application.isFocused}");
        }
        void PauseTap() { var v = new Vector2(Screen.safeArea.xMax - Screen.height * .076f, Screen.height * .935f); Send(9, UnityEngine.InputSystem.TouchPhase.Began, v); StartCoroutine(Lift()); }
        IEnumerator Lift() { yield return new WaitForSecondsRealtime(.09f); Up(9); }
        void Quit() { Debug.Log("PW tour done"); if (Application.platform == RuntimePlatform.WindowsPlayer) Application.Quit(); }
    }
}
