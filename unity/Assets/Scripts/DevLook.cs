using System;
using System.Collections;
using System.Globalization;
using UnityEngine;

namespace Pitwall
{
    /// <summary>Test builds only: puts the car somewhere on a circuit, stops time and takes pictures.
    ///   look:(circuits, with +):(dry|wet):(graphics 0-2):(rivals):(shots, with commas):(team)
    ///   a shot is the percentage of the lap and a camera: c chase, t T-cam, p cockpit, h helicopter, o(yaw)/(pitch)/(distance)/(lens) around the car, w(sideways)/(height)/(yaw)/(pitch)/(lens)/(m/s of the car, 0: nothing is blurred) from beside the road. v the TV camera of the replays. n in front: leave the opponents out
    ///   -set "_PWFog=60,.0003,1.2,0;road._Tone=.2,.2,.2,1" tries other values without a new build</summary>
    public partial class DevTour
    {
        static float Num(string s, float d) => float.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var v) ? v : d;
        IEnumerator Look(string where, string wx, int gfx, int rivals, string shots, string team)
        {
            Keep(); foreach (var id in where.Split('+'))
            {
                var o = Store.Opt; o.track = Content.I.TrackIndex(id); o.laps = 3; o.mode = Mode.Pro; o.gfx = gfx; o.rivals = rivals; o.weather = wx; o.tyre = wx == "wet" ? "W" : "S"; o.aids = 0; o.ghost = 0; if (team != "") o.team = Array.FindIndex(Content.I.teams, t => t.id == team); A.Drive(); yield return Ready(); var r = A.race; var s = r.sim; s.phase = Phase.Race; s.raceT = 60; r.paused = true; A.HudLive(false); int n = 0;
                foreach (var one in shots.Split(','))
                {
                    int k = one.IndexOfAny("ctphowv".ToCharArray()); int i = s.T.W(Mathf.RoundToInt(Num(one.Substring(0, k), 0) / 100 * s.T.N)); var q = one.Substring(k + 1).Split('/'); float P(int j, float d) => q.Length > j ? Num(q[j], d) : d; var L = s.T.line; float h = Mathf.Atan2(L.x[(i + 1) % s.T.N] - L.x[i], L.z[(i + 1) % s.T.N] - L.z[i]);
                    s.Put(L.x[i], L.z[i], h); s.idx = s.prevIdx = i; s.lat = s.T.off[i]; s.car.v = 55; s.carY = s.T.ty[i]; r.camMode = one[k] switch { 't' => 1, 'h' => 2, 'p' => 3, _ => 0 }; r.photo = null; r.look = null;
                    if (one[k] == 'o') r.photo = new PhotoCam { yaw = h + P(0, 150) * Mathf.Deg2Rad, pitch = P(1, 12) * Mathf.Deg2Rad, dist = P(2, 8), fov = P(3, 45) };
                    if (one[k] == 'w') { var at = U.V(s.T.px[i] + s.T.nx[i] * P(0, 8), s.T.ty[i] + P(1, 2), s.T.pz[i] + s.T.nz[i] * P(0, 8)); r.look = (at, Quaternion.Euler(-P(3, 0), -(h * Mathf.Rad2Deg + P(2, 0)), 0), P(4, 60)); s.car.v = P(5, 55); }
                    if (one[k] == 'v') { int c = s.T.CamAt(i) * 3; var tv = s.T.tv; var at = U.V(tv[c], tv[c + 1], tv[c + 2]); var to = U.V(L.x[i], s.T.ty[i] + .6f, L.z[i]) - at; r.look = (at, Quaternion.LookRotation(to), Mathf.Clamp(2 * Mathf.Atan(7 / to.magnitude) * Mathf.Rad2Deg, 5, 55)); }
                    if (s.rivals != null) for (int c = 0; c < s.rivals.cars.Count; c++) { var e = s.rivals.cars[c]; e.s = i * s.T.ds + (c % 2 == 0 ? 1 : -1) * (9 + c * 6.5f); e.lat = Mathf.Clamp(s.T.off[i] + (c % 3 - 1) * 2.6f, 1.2f - s.T.halfW, s.T.halfW - 1.2f); e.v = 55; e.gone = false; e.spin = c * 1.3f; }
                    s.Snap = true; yield return null; yield return null; yield return null; yield return Shot($"{id}-{++n:00}-{one.Replace('/', '_')}", .12f);
                }
            }
            Restore(); Quit();
        }
        /// <summary>cost:(circuit):(dry|wet):(graphics 0-2):(sharpness):(rivals): what each part of the picture costs. A demo race runs with the screen at 90 Hz, so that the graphics chip works flat out,
        /// and one thing at a time is left out and put back four times. -only shadows,trees runs just these, -at 8 stops the race 8 seconds after the start and measures that view</summary>
        IEnumerator CostOf(string id, string wx, int gfx, float scale, int rivals)
        {
            Keep(); var o = Store.Opt; o.track = Content.I.TrackIndex(id); o.laps = 5; o.gfx = gfx; o.rivals = rivals; o.weather = wx; o.tyre = wx == "wet" ? "W" : "M"; o.aids = 1; o.cam = 0; A.Drive(null, true); yield return Ready(); var r = A.race; A.fixedSharp = true; Application.targetFrameRate = 90; Phone.Hertz(90);
            while (r.sim.phase == Phase.Grid) yield return null; if (Arg("at") is { } at) { float until = float.Parse(at, System.Globalization.CultureInfo.InvariantCulture); while (r.sim.raceT < until) yield return null; DevTour.Speed = 1e-4f; Debug.Log($"PW cost frozen at {r.sim.Progress():0} m"); yield return Shot("cost-" + id); } else yield return new WaitForSecondsRealtime(4); A.Sharp(scale); var all = FindObjectsByType<Renderer>(FindObjectsInactive.Include, FindObjectsSortMode.None); var f = new FrameTiming[60]; var fx = GameObject.Find("Effects").transform; var only = Arg("only")?.Split(',');
            IEnumerator Try(string what, Action<bool> set)
            {
                if (only != null && !Array.Exists(only, what.Contains)) yield break; double[] ms = new double[2], gpu = new double[2];
                for (int k = 0; k < 8; k++)
                {
                    int q = (k + k / 2) % 2; set(q == 0); yield return new WaitForSecondsRealtime(.2f); float t0 = Time.realtimeSinceStartup; int n = 0; while (Time.realtimeSinceStartup - t0 < .5f) { n++; yield return null; }
                    ms[q] += (Time.realtimeSinceStartup - t0) * 1000 / n / 4; FrameTimingManager.CaptureFrameTimings(); uint c = FrameTimingManager.GetLatestTimings((uint)Mathf.Clamp(n - 3, 1, 60), f); double g = 0; for (int e = 0; e < c; e++) g += f[e].gpuFrameTime; gpu[q] += g / Math.Max(1, c) / 4;
                }
                set(true); Debug.Log($"PW cost {what,-20} saves {ms[0] - ms[1],5:0.0} ms a frame ({ms[0]:0.0} -> {ms[1]:0.0}), {gpu[0] - gpu[1],5:0.0} on the graphics chip ({gpu[0]:0.0} -> {gpu[1]:0.0})");
            }
            IEnumerator Part(string what, Func<Renderer, bool> which) { var q = Array.FindAll(all, e => e && which(e)); return Try($"{what} ({q.Length})", on => { foreach (var e in q) if (e) e.forceRenderingOff = !on; }); }
            bool Is(Renderer q, params string[] k) => q.transform.root == r.track.root.transform && Array.Exists(k, x => q.name.StartsWith(x)); bool Own(Renderer q) => q.transform.root.name == "Car"; bool Fx_(Renderer q, params string[] k) => q.transform.IsChildOf(fx) && Array.Exists(k, x => q.name == x); var known = new[] { "puffs", "sparks", "rain", "gloss", "line", "bars", "skids", "shade", "lamp" };
            float d = A.Shade; int m = A.Smooth; yield return Try("nothing (check)", _ => { }); yield return Try("shadows", on => A.Shade = on ? d : 0); yield return Try("lens", on => Lens.On = on && gfx > 0); yield return Try("rich shaders", on => Film.Look(Film.Dark, on)); yield return Try("light meter", on => Lens.Watch = on); yield return Part("town details", q => q.transform.root == r.track.root.transform && q.name.StartsWith("town")); yield return Try("speed blur", on => Lens.Swift = on && gfx == 2); yield return Try("smooth edges", on => A.Smooth = on ? m : 1); yield return Try("sharpness x .8", on => A.Sharp(on ? scale : scale * .8f));
            var pics = Array.FindAll(Resources.FindObjectsOfTypeAll<Texture2D>(), e => e.anisoLevel > 4); yield return Try($"filter 4x ({pics.Length})", on => { foreach (var e in pics) if (e) e.anisoLevel = on ? 8 : 4; }); var sky = RenderSettings.skybox; yield return Try("sky", on => RenderSettings.skybox = on ? sky : null); yield return Try("second shadow map", on => A.Maps = on ? 2 : 1);
            yield return Part("ground", q => Is(q, "ground", "lawn", "turf", "floor", "gravel", "sand", "apron")); yield return Part("hills, fields", q => Is(q, "terr", "field")); yield return Part("trees", q => Is(q, "tree")); yield return Part("road, kerbs", q => Is(q, "road", "kerb", "paint")); yield return Part("barriers", q => Is(q, "wall")); yield return Part("fences", q => Is(q, "fence")); yield return Part("steel, boards", q => Is(q, "steel", "board"));
            yield return Part("buildings", q => q.transform.root == r.track.root.transform && !Is(q, "ground", "lawn", "turf", "floor", "gravel", "sand", "apron", "terr", "field", "tree", "road", "kerb", "paint", "wall", "fence", "steel", "board")); yield return Part("own car", Own); yield return Part("rivals", q => q.transform.IsChildOf(fx) && !Array.Exists(known, x => q.name == x));
            yield return Part("smoke and spray", q => Fx_(q, "puffs", "sparks")); yield return Part("rain, wet gloss", q => Fx_(q, "rain", "gloss")); yield return Part("line, marks, shades", q => Fx_(q, "line", "bars", "skids", "shade", "lamp")); yield return Try("dials, buttons", on => A.wide.parent.style.display = on ? UnityEngine.UIElements.DisplayStyle.Flex : UnityEngine.UIElements.DisplayStyle.None);
            DevTour.Speed = 1; Application.targetFrameRate = 60; Phone.Hertz(); Restore(); Quit();
        }
        // ---------- values tried from the command line ----------
        (string mat, string name, Vector4 v, int n)[] tries;
        void LateUpdate()
        {
            tries ??= Array.ConvertAll((Cmd("-set") ?? "").Split(';', StringSplitOptions.RemoveEmptyEntries), e => { var p = e.Split('='); var a = p[1].Split(','); var v = new Vector4(); for (int i = 0; i < a.Length && i < 4; i++) v[i] = Num(a[i], 0); int d = p[0].IndexOf('.'); return (d < 0 ? "" : p[0].Substring(0, d), p[0].Substring(d + 1), v, a.Length); });
            foreach (var (m, n, v, c) in tries) if (m == "") { if (c == 1) Shader.SetGlobalFloat(n, v.x); else Shader.SetGlobalVector(n, v); } else if (A.race?.track?.root) foreach (var r in A.race.track.root.GetComponentsInChildren<Renderer>()) if (r.sharedMaterial.name.StartsWith(m)) { if (c == 1) r.sharedMaterial.SetFloat(n, v.x); else r.sharedMaterial.SetVector(n, v); }
        }
    }
}
