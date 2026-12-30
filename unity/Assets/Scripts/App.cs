using System;
using System.Collections;
using System.Globalization;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.EnhancedTouch;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.UIElements;

namespace Pitwall
{
    /// <summary>The app: starts everything, switches between screens, and keeps the picture smooth.</summary>
    public class App : MonoBehaviour
    {
        public static App I; public static bool Dev => Application.identifier.EndsWith(".dev") || Application.platform == RuntimePlatform.WindowsPlayer && Application.productName.EndsWith(" Dev"); public Camera cam; public Sound sound; public Race race; public Stage stage; public VisualElement safe, wide; UIDocument doc; Hud hud; VisualElement toast; Action back; Menus menus; Learn learn; UniversalRenderPipelineAsset pipe;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)] static void Boot()
        {
            // the texts are English, so numbers are written the English way whatever the phone's language: 5.278 km, not 5,278 km
            CultureInfo.CurrentCulture = CultureInfo.DefaultThreadCurrentCulture = CultureInfo.InvariantCulture; if (!I) DontDestroyOnLoad(new GameObject("App").AddComponent<App>().gameObject);
        }
        void Awake()
        {
            I = this; EnhancedTouchSupport.Enable(); Application.targetFrameRate = 60; Phone.Hertz(); if (Desk.On) { QualitySettings.vSyncCount = 1; Application.targetFrameRate = -1; }      // a PC draws as often as its screen shows pictures
            // Android's Back swipe goes down and up within one frame: asking a key "pressed this frame?" misses the first one, listening for it does not
            esc = new InputAction("Back", InputActionType.Button, "<Keyboard>/escape"); esc.performed += _ => backKey = true; esc.Enable();
            pipe = Instantiate((UniversalRenderPipelineAsset)GraphicsSettings.currentRenderPipeline); QualitySettings.renderPipeline = pipe;
            var c = new GameObject("Camera"); DontDestroyOnLoad(c); cam = c.AddComponent<Camera>(); c.AddComponent<AudioListener>(); c.AddComponent<Limiter>(); cam.allowHDR = false; cam.backgroundColor = new Color(.027f, .027f, .043f, 0); Lens.Hook(cam); Film.Hook(cam); cam.GetUniversalAdditionalCameraData().renderPostProcessing = false;
            sound = new GameObject("Sound").AddComponent<Sound>(); DontDestroyOnLoad(sound.gameObject); Ui.Click = sound.Blip;
            doc = gameObject.AddComponent<UIDocument>(); doc.panelSettings = Instantiate(Resources.Load<PanelSettings>("ui/Panel")); doc.panelSettings.scaleMode = PanelScaleMode.ConstantPixelSize; var r = doc.rootVisualElement; r.styleSheets.Add(Resources.Load<StyleSheet>("ui/App")); r.AddToClassList("root"); r.EnableInClassList("desk", Desk.On); r.pickingMode = PickingMode.Ignore; wide = Ui.Box("full"); safe = Ui.Box("full"); wide.pickingMode = safe.pickingMode = PickingMode.Ignore; r.Add(wide); r.Add(safe); Fit();
            stage = new Stage(cam); menus = new Menus(this); learn = new Learn(this); Home(); if (Dev) gameObject.AddComponent<DevTour>();
        }
        /// <summary>puts a screen up; `b` is what Android's Back button does there</summary>
        public VisualElement Screen_(VisualElement bg, VisualElement e, Action b) { wide.Clear(); safe.Clear(); if (bg != null) wide.Add(bg); safe.Add(e); if (race == null) cam.cullingMask = bg != null ? 0 : ~0; back = b; return e; }
        public void OnBack(Action b) => back = b;
        void Quality(bool racing)
        {
            // a PC's graphics chip does more: its lowest level has the reach of the phone's middle one, its middle one is the phone's best, and the best one is made for PCs (Film.cs)
            int lv = racing ? Store.Opt.gfx : 1, g = Desk.On && racing ? Mathf.Min(2, lv + 1) : lv; bool film = racing && Film.On, dim = racing && !Desk.On && race.track.night; pipe.renderScale = resMax = racing ? (Desk.On ? new[] { .75f, .9f, 1f } : new[] { .6f, .70f, 1f })[lv] : 1; if (Dev && racing && DevTour.Arg("max") is { } most) pipe.renderScale = resMax = float.Parse(most, System.Globalization.CultureInfo.InvariantCulture); resMin = lv == 2 ? .65f : .5f; pipe.msaaSampleCount = g == 0 ? 2 : 4; pipe.shadowDistance = racing ? g == 0 || g == 1 && race.track.night ? 0 : film ? 260 : g == 1 ? 70 : dim ? 45 : 110 : 20; Fx.Near = g == 0 ? new Vector2(0, 26) : g == 1 ? new Vector2(12, 48) : film ? new Vector2(80, 260) : new Vector2(45, 140); Lens.On = g > 0 && !film; Lens.Swift = racing && lv == (Desk.On ? 1 : 2) && !(Dev && DevTour.Arg("blur") == "0"); if (racing) Track.Filter(new[] { 3, 4, 8 }[g]); Smoke.Most = g == 0 ? 48 : g == 1 ? 120 : film ? 480 : 260;
            pipe.shadowCascadeCount = film ? 4 : dim ? 1 : 2; pipe.cascade4Split = new Vector3(.05f, .16f, .42f); pipe.cascade2Split = racing && pipe.shadowDistance > 1 ? 15 / pipe.shadowDistance : .5f; pipe.mainLightShadowmapResolution = g == 2 && !Application.isMobilePlatform ? 4096 : 2048;      // a fine shadow map around the car, a coarse one for the rest; at night a phone only has the first
            perfT = 0; perfN = 0; good = bad = hold = judge = nap = rest = trial = 0; ease = late = easeNext = fresh = 0; easeEnd = -9; easeVain = easeRow = 0; holdFor = 25; if (racing) pipe.renderScale = Mathf.Min(resMax, lv == 2 && Application.isMobilePlatform ? Mathf.Max(resMin, Found(lv) - .05f) : Found(lv)); cap = Mathf.Min(resMax, pipe.renderScale + .1f); if (racing && g > 0 && Application.isMobilePlatform && !fixedSharp) { napFrom = pipe.renderScale; pipe.renderScale = .45f; nap = 3; }      // wake the graphics chip while the start lights are on, not in the first corner
            easing = Application.isMobilePlatform && !(Dev && DevTour.Arg("ease") == "0"); secs = lates = "";
        }
        public void Home() { Leave(); stage.Show(true); Quality(false); menus.Home(); }
        public void Setup(int tab = 0) { Leave(); stage.Show(true); Quality(false); menus.Setup(tab); }
        public void OpenLearn(string chapter = null) { Leave(); stage.Show(true); Quality(false); learn.Open(chapter); }
        void Leave() { load++; Film.Use(false, pipe); if (race != null) { Remember(); race.Dispose(); race = null; hud = null; } Hud.Sensors(false); sound.quiet = true; }
        int load;
        public void Drive(Challenge ch = null, bool demo = false) { Leave(); int id = load; StartCoroutine(Load(ch, demo, id)); }
        IEnumerator Load(Challenge ch, bool demo, int id)
        {
            stage.Show(false); cam.clearFlags = CameraClearFlags.SolidColor; cam.cullingMask = 0; Film.Use(Desk.On && Store.Opt.gfx == 2, pipe, Store.Opt.gfx > 0); race = new Race(Store.Opt, ch, demo, cam, sound); var t = Content.I.tracks[race.opt.track]; var bar = Ui.Box("bar-in").Bg(U.Hex("#e10600")); var hold = Ui.Box("bar-bg", bar); hold.style.width = 330; hold.style.marginTop = 14; hold.style.marginBottom = 16;
            Screen_(Ui.Box("full").Bg(U.Hex("#07070b")), Ui.Box("full center", Ui.Map(t, "loadmap", Color.white, 3), Ui.Txt(t.gp, "h2"), Ui.Txt(t.circuit, "p"), hold, Ui.Btn("Cancel", "", () => Setup())), () => Setup()); safe.Q(className: "loadmap").style.width = 170; safe.Q(className: "loadmap").style.height = 130; yield return null; yield return null; if (id != load) yield break;
            var it = race.Load(p => bar.style.width = Length.Percent(p * 100)); float t0 = Time.realtimeSinceStartup;
            while (true)
            {
                if (id != load) yield break;      // left while loading: the half-built circuit is already gone
                bool more; try { more = it.MoveNext(); } catch (Exception e) { Debug.LogException(e); if (id == load) { Leave(); Screen_(Ui.Box("full").Bg(U.Hex("#07070b")), Ui.Box("full center", Ui.Txt("This circuit could not be loaded.", "h3"), Ui.Txt($"Your {Desk.Say("phone", "PC")} may be low on memory. Close other apps and try again.", "p"), Ui.Btn("Back", "red", () => Setup())), () => Setup()); } yield break; }
                if (id != load) yield break; if (!more) break; yield return it.Current;
            }
            hud = new Hud(race); race.hud = hud; race.ShowPause = _ => menus.Pause(); race.ShowResult = () => menus.Result(); cam.cullingMask = ~0; Quality(true); if (race.opt.steer == 1) Hud.Sensors(true); Screen_(null, hud.root, () => race.Pause(true)); race.sim.Restart(); Debug.Log($"PW loaded {t.id} in {Time.realtimeSinceStartup - t0:0.0} s: {race.opt.mode} {race.opt.weather} {race.opt.tyre}, {race.opt.rivals} rivals, {race.opt.laps} laps, steering {race.opt.steer}, aids {race.opt.aids}");
        }
        /// <summary>back to driving, or to the replay or photo view</summary>
        public void Resume(VisualElement extra = null, Action b = null) { rest = trial = bad = 0; easeNext = 0; fresh = Time.unscaledTime + 5; Screen_(null, hud.root, b ?? (() => race.Pause(true))); hud.Live(extra == null || race.photo is { hud: true }); if (extra != null) safe.Add(extra); hud.Release(); }
        public void HudLive(bool on) => hud.Live(on);
        /// <summary>for DevLook: sharpness, reach of the shadows, smoothing of edges</summary>
        internal bool fixedSharp; internal int Maps { set => pipe.shadowCascadeCount = value; } internal void Sharp(float v) => pipe.renderScale = v; internal float Shade { get => pipe.shadowDistance; set => pipe.shadowDistance = value; } internal int Smooth { get => pipe.msaaSampleCount; set => pipe.msaaSampleCount = value; }
        public void Toast(string t, bool gold = false) { toast?.RemoveFromHierarchy(); var e = toast = Ui.Box("toast" + (gold ? " gold" : ""), Ui.Txt(t, "strong")); e.pickingMode = PickingMode.Ignore; doc.rootVisualElement.Add(e); e.schedule.Execute(() => e.RemoveFromHierarchy()).ExecuteLater(2200); }

        // ---------- every frame ----------
        /// <summary>1 on the narrowest layout, 0 when there is room to spare: the 3D car stands further off and more to the side of the cards</summary>
        public float Narrow { get; private set; }
        Rect wasSafe; Vector2 wasSize; float resMax = 1, resMin = .6f, perfT, logT; int perfN, good, bad, hold, judge, nap, rest, trial; float dropFrom, dropFps, napFrom, cap = 1, ease, easeFrom, easeNext, easeEnd, easeLong, late, fresh; int easeN, easeVain, easeRow, holdFor; bool easing; public static string secs = "", lates = "";
        void Update()
        {
            float real = Time.unscaledDeltaTime, dt = Mathf.Min(.05f, real); Fit();
            if (Desk.On) { Desk.Tick(real, race is { ready: true, paused: false }); if ((race == null || race.paused || !race.ready) && Desk.Back(race is { paused: true, replay: null, photo: null } && race.sim.phase != Phase.Done)) backKey = true; }
            if (backKey) { backKey = false; back?.Invoke(); }
            if (race is { ready: true } && hud != null) { race.Tick(dt * DevTour.Speed); if (race != null) { hud.Tick(dt); menus.Tick(); if (!race.paused || race.replay != null) Tune(real); else if (ease > 0) { ease = 0; pipe.renderScale = easeFrom; } } } else if (race == null) { stage.Tick(dt); learn.Tick(dt); }
            Rest(race == null || race is { paused: true, replay: null, photo: null });
        }
        bool awake, backKey; float busy; InputAction esc;
        /// <summary>Menus and a paused race need no more than every second frame, which saves battery, except around a touch, so that lists scroll smoothly. The screen stays on during a race only.</summary>
        void Rest(bool rest)
        {
            if (UnityEngine.InputSystem.EnhancedTouch.Touch.activeTouches.Count > 0) busy = Time.unscaledTime + 1.5f; OnDemandRendering.renderFrameInterval = rest && Time.unscaledTime > busy && !Desk.On ? 2 : 1;
            if (awake == rest) { awake = !rest; Screen.sleepTimeout = rest ? SleepTimeout.SystemSetting : SleepTimeout.NeverSleep; }
        }
        /// <summary>The screens are laid out in units: at least 430 high, and at least 820 wide between the camera cutouts. So a tablet or an open foldable gets a taller sheet, not squeezed pages. On a PC nothing is made for thumbs, so everything is a quarter smaller.</summary>
        void Fit()
        {
            var size = new Vector2(Screen.width, Screen.height); var a = Dev && DevTour.Notch > 0 ? new Rect(size.x * DevTour.Notch, 0, size.x * (1 - 2 * DevTour.Notch), size.y) : Screen.safeArea; if (a == wasSafe && size == wasSize || a.width < 1) return;
            wasSafe = a; wasSize = size; float k = Desk.On ? Mathf.Max(560 / size.y, 1000 / a.width) : Mathf.Max(430 / size.y, 820 / a.width); doc.panelSettings.scale = 1 / k; safe.style.left = a.xMin * k; safe.style.right = (size.x - a.xMax) * k; Narrow = Mathf.InverseLerp(940, 820, a.width * k);
        }
        /// <summary>a narrow screen shows as much to the sides as a wide one: the view opens up instead (share 1 = fully, .5 = halfway)</summary>
        public static float Wide(float fov, float aspect, float share) => 2 * Mathf.Atan(Mathf.Tan(fov * .5f * Mathf.Deg2Rad) * Mathf.Pow(Mathf.Max(1, 1.9f / aspect), share)) * Mathf.Rad2Deg;
        // ---------- the sharpness that holds 60 pictures a second ----------
        /// <summary>1. Some phones leave their graphics chip in a slow gear after a load or a pause, and lowering the sharpness a little only makes it slower still. Two seconds of much lighter work
        /// get it out, and it then holds full speed at full sharpness: that nap comes first. 2. Slow again right after it: this phone cannot do it. A quarter less, then smaller steps; a step that
        /// did not help is taken back. 3. Sharper again when there is room, up to just below where it last went wrong.</summary>
        void Tune(float real)
        {
            if (real > .5f || fixedSharp) return; if (Dev && real > .0267f && race.sim.raceT < 60) lates += $"{race.sim.raceT:0.0}s/{real * 1000:0} "; if (easing) Ease(real);
            perfT += real; perfN++; if (perfT < 1) return; float fps = perfN / perfT * 60 / Desk.Aim, s = pipe.renderScale; perfT = 0; perfN = 0;
            if (Dev && race.sim.raceT < 60) secs += $"{fps:0}{(s < resMax - .01f ? $"@{s * 100:0}" : "")} ";
            if (ease <= 0)
            {
                if (rest > 0) rest--; if (hold > 0) hold--; bad = fps < 55 ? bad + 1 : 0; good = fps > 57 ? good + 1 : 0;
                if (nap > 0) { if (--nap == 0) { pipe.renderScale = napFrom; bad = good = 0; trial = 4; } }
                else if (judge > 0) { if (--judge == 0) { if (fps < dropFps * 1.05f) { pipe.renderScale = dropFrom; hold = holdFor; holdFor *= 2; } else cap = Mathf.Min(cap, dropFrom - .04f); bad = 0; } }
                else
                {
                    bool lost = trial > 0 && (bad >= 2 || bad == 1 && fps < 50), slow = bad >= 2 || lost; if (lost) { trial = 0; rest = 999; hold = 0; } else if (trial > 0 && --trial == 0) rest = 10;
                    if (slow && rest == 0 && trial == 0) { napFrom = s; pipe.renderScale = Mathf.Min(.5f, s * .75f); nap = 2; bad = 0; }
                    else if (slow && (lost || fps < 52) && s > resMin && hold == 0) { dropFrom = s; dropFps = fps; pipe.renderScale = Mathf.Max(resMin, lost ? s * .75f : s - .1f); judge = 4; bad = 0; }
                    else if (good >= 12 && s < cap) { pipe.renderScale = Mathf.Min(cap, s + .05f); good = 0; }
                    else if (good >= 60) { cap = Mathf.Min(resMax, cap + .05f); good = 0; }
                }
            }
            if (Dev && (logT += 1) >= 3) { Cost.Tick(); logT = 0; var c = race.sim.car; Debug.Log($"PW fps {fps:0} scale {pipe.renderScale:0.00} v {c.v * 3.6f:0} lap {race.sim.lap} t {race.sim.raceT:0.0} prog {race.sim.Progress():0} lat {race.sim.lat:0.0} laps {string.Join(",", race.sim.laps.ConvertAll(l => U.Time(l.t)))} pos {race.sim.rivals?.Position} mem {UnityEngine.Profiling.Profiler.GetTotalAllocatedMemoryLong() / 1048576} {Cost.Text} first seconds {secs}"); }
        }
        /// <summary>The view can grow heavier from one moment to the next, in a hairpin full of cars for instance, and the graphics chip takes a second or two to change up a gear.
        /// So after two late pictures within a third of a second the picture is a little less sharp at once, for two or three seconds.</summary>
        void Ease(float real)
        {
            float now = Time.unscaledTime;
            if (ease > 0)
            {
                easeN++; if ((ease -= real) > 0) return; pipe.renderScale = easeFrom; easeEnd = now; bool vain = easeN < easeLong * 54;
                easeVain = vain ? easeVain + 1 : 0; if (vain) bad = 2; if (easeVain >= 2) { easeVain = 0; easeNext = now + 60; } return;      // slow all the same: a case for Tune
            }
            if (real < .0267f || race.sim.raceT <= 0) return; bool twice = now - late < .35f; late = now; if (!twice || now < easeNext || nap > 0 || judge > 0 || trial > 0) return;
            if (now < fresh) { fresh = 0; napFrom = pipe.renderScale; pipe.renderScale = Mathf.Min(.5f, napFrom * .75f); nap = 3; bad = good = 0; if (Dev) lates += "nap "; return; }      // just back from a pause: the chip is asleep
            easeRow = now - easeEnd < 3 ? easeRow + 1 : 0; easeFrom = pipe.renderScale; if (easeRow > 2) { easeRow = 0; easeFrom = Mathf.Max(resMin, easeFrom - .08f); cap = Mathf.Min(cap, easeFrom); }      // again and again: this phone wants a little less all the time
            pipe.renderScale = Mathf.Max(.5f, easeFrom * .8f); easeLong = ease = easeRow > 0 ? 3 : 2; easeN = 0; if (Dev) lates += "eased ";
        }
        /// <summary>what this phone managed in the last race, for each graphics level: the next one starts there</summary>
        static readonly float[] found = { 1, 1, 0 };
        /// <summary>Best starts a phone low and works its way up, and remembers the result when the app is closed: starting at full sharpness meant ten slow seconds. A race begins one step below that, as the next circuit may be a heavier one</summary>
        static float Found(int g) => found[g] > 0 ? found[g] : found[g] = Application.isMobilePlatform && g == 2 ? Mathf.Clamp(PlayerPrefs.GetFloat("sharp2", .65f), .65f, 1) : 1;
        void Remember() { if (fixedSharp || race == null || race.sim == null || race.sim.raceT < 15) return; found[Store.Opt.gfx] = ease > 0 ? easeFrom : nap > 0 ? napFrom : pipe.renderScale; if (Store.Opt.gfx == 2 && Application.isMobilePlatform) PlayerPrefs.SetFloat("sharp2", found[2]); }
        void OnApplicationPause(bool p) { if (p) Away(); }
        void OnApplicationQuit() => Desk.End();
        void OnApplicationFocus(bool f) { if (!f) Away(); }
        void Away() { PlayerPrefs.Save(); if (DevTour.Touring) return; if (race is { ready: true, paused: false } && race.sim.phase != Phase.Done) race.Pause(true); }

        public int LearnPages => learn.Count; public void LearnAt(int n) { Leave(); stage.Show(true); Quality(false); learn.Jump(n); } public void PauseBack() => back?.Invoke(); public void About() => menus.About();      // for DevTour
    }

    /// <summary>Test builds only: what a frame costs the processor and the graphics chip.</summary>
    public static class Cost
    {
        static readonly FrameTiming[] f = new FrameTiming[30]; static Unity.Profiling.ProfilerRecorder draws, tris, pass; public static string Text = "";
        public static void Tick()
        {
            if (!draws.Valid) { Application.quitting += () => { draws.Dispose(); tris.Dispose(); pass.Dispose(); }; var c = Unity.Profiling.ProfilerCategory.Render; draws = Unity.Profiling.ProfilerRecorder.StartNew(c, "Draw Calls Count"); tris = Unity.Profiling.ProfilerRecorder.StartNew(c, "Triangles Count"); pass = Unity.Profiling.ProfilerRecorder.StartNew(c, "SetPass Calls Count"); }
            FrameTimingManager.CaptureFrameTimings(); uint n = FrameTimingManager.GetLatestTimings(30, f); double m = 0, r = 0, g = 0; for (int i = 0; i < n; i++) { m += f[i].cpuMainThreadFrameTime; r += f[i].cpuRenderThreadFrameTime; g += f[i].gpuFrameTime; }
            Text = $"main {m / Mathf.Max(1, n):0.0} render {r / Mathf.Max(1, n):0.0} gpu {g / Mathf.Max(1, n):0.0} ms draws {draws.LastValue} pass {pass.LastValue} tris {tris.LastValue / 1000}k objects {UnityEngine.Object.FindObjectsByType<Renderer>(FindObjectsInactive.Include, FindObjectsSortMode.None).Length} meshes {Resources.FindObjectsOfTypeAll<Mesh>().Length} materials {Resources.FindObjectsOfTypeAll<Material>().Length}";
        }
    }

    /// <summary>The 3D car behind the menus.</summary>
    public class Stage
    {
        readonly Camera cam; readonly CarView car, below; readonly GameObject floor, glass; float yaw = 150, t; bool on; public float turn; public Vector3 eye = new(0, 1.35f, 11.5f); public float shiftX, shiftY = .15f, spin = 1, side; public bool flap; float cx, cy, cd = 11.5f, cs; public Transform Car => car.root.transform;
        public Stage(Camera c)
        {
            cam = c; car = new CarView(CarView.House); floor = new GameObject("floor"); var mat = new Material(Resources.Load<Shader>("shaders/PWFlat")) { mainTexture = Resources.Load<Texture2D>("car/shade") }; mat.SetColor("_Color", new Color(0, 0, 0, .95f)); floor.AddComponent<MeshFilter>().sharedMesh = Fx.ShadeMesh(); floor.AddComponent<MeshRenderer>().sharedMaterial = mat; floor.transform.SetParent(car.root.transform, false);
            // the floor is polished: the car stands on its own reflection, a second one drawn upside down under it
            glass = new GameObject("glass"); below = new CarView(CarView.House); below.root.transform.SetParent(glass.transform, false); glass.transform.localScale = new Vector3(1, -1, 1); foreach (var r in below.root.GetComponentsInChildren<MeshRenderer>(true)) if (r.shadowCastingMode == UnityEngine.Rendering.ShadowCastingMode.ShadowsOnly) r.enabled = false;
            var slab = new Mesh { vertices = new[] { new Vector3(-60, 0, -60), new Vector3(60, 0, -60), new Vector3(-60, 0, 60), new Vector3(60, 0, 60) }, triangles = new[] { 0, 2, 1, 1, 2, 3 } }; var tiles = new GameObject("slab"); tiles.transform.SetParent(glass.transform, false); tiles.AddComponent<MeshFilter>().sharedMesh = slab; tiles.AddComponent<MeshRenderer>().sharedMaterial = new Material(Resources.Load<Shader>("shaders/PWFloor"));
        }
        /// <summary>null: the app's own colours</summary>
        public void Paint(Team t) { car.Repaint(t ?? CarView.House); below.Repaint(t ?? CarView.House); }
        public void Show(bool v) { on = v; car.root.SetActive(v); glass.SetActive(v); if (!v) return; car.root.transform.position = Vector3.zero; Air.Studio(); cam.cullingMask = ~0; cam.clearFlags = CameraClearFlags.SolidColor; cam.backgroundColor = U.Hex("#07070b"); cam.fieldOfView = 24; cam.nearClipPlane = .3f; cam.farClipPlane = 100; }
        /// <summary>where the car stands: distance, sideways and up/down shift (metres), and 1 for a side view that you can turn</summary>
        public void Pose(float dist, float sx, float sy, float sideView) { eye.z = dist; shiftX = sx; shiftY = sy; side = sideView; turn = 0; }
        public void Tick(float dt)
        {
            if (!on) return; cam.fieldOfView = App.Wide(24, cam.aspect, 1); t += dt; float k = 1 - Mathf.Exp(-dt * 5); cx = Mathf.Lerp(cx, shiftX, k); cy = Mathf.Lerp(cy, shiftY, k); cd = Mathf.Lerp(cd, eye.z, k); cs = Mathf.Lerp(cs, side, k); float want = Mathf.Lerp(-47 - Mathf.Sin(t / 5.2f) * 17, 90 + turn, cs); yaw = Mathf.LerpAngle(yaw, want, k); car.root.transform.rotation = Quaternion.Euler(0, yaw, 0); car.root.transform.position = Vector3.zero; car.Flap(flap, dt); below.root.transform.localRotation = car.root.transform.rotation; below.Flap(flap, dt);
            var e = new Vector3(0, .3f + cd * Mathf.Lerp(.2f, .1f, cs), cd); cam.transform.position = e; cam.transform.LookAt(new Vector3(0, .5f, 0)); cam.transform.position += cam.transform.right * cx + cam.transform.up * cy;
        }
    }
}
