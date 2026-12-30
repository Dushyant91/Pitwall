using System;
using System.Collections;
using System.Linq;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.InputSystem;
using static UnityEngine.Mathf;

namespace Pitwall
{
    public class Replay { public float t, t0, t1, speed = 1; public bool playing = true, fromEnd; public int cam; }
    public class PhotoCam { public float yaw, pitch = .22f, dist = 9, fov = 45; public bool hud; }

    /// <summary>One race on screen: loads the circuit, runs the simulation, moves the car and cameras, and handles pause, replay and photo mode.</summary>
    public class Race
    {
        public readonly Options opt; public readonly Challenge ch; public readonly bool demo; public Sim sim; public Track track; CarView car; bool mirrors; internal Fx fx; public bool ready, paused; public Replay replay; public PhotoCam photo; public Hud hud;
        public (Vector3 at, Quaternion to, float fov)? look; readonly Camera cam; readonly Sound sound; public int camMode; float camH, camY, fov = 62, padBuzz, lift; bool dead; public Action<bool> ShowPause = delegate { }; public Action ShowResult = delegate { };
        public Race(Options o, Challenge c, bool ai, Camera k, Sound s)
        {
            opt = o.Copy(); ch = c; demo = ai; cam = k; sound = s;
            if (c != null)
            {
                if (c.track != "") opt.track = Content.I.TrackIndex(c.track); if (c.laps > 0) opt.laps = c.laps; if (c.weather != "") opt.weather = c.weather; if (c.tyre != "") opt.tyre = c.tyre;
                if (opt.mode == Mode.Easy) opt.mode = Mode.Rookie; if (c.weather == "dry" && !Compound.IsDry(opt.tyre)) opt.tyre = "M";       // challenges test your own braking and steering
            }
            camMode = opt.cam;
        }
        public IEnumerator Load(Action<float> progress)
        {
            var info = Content.I.tracks[opt.track]; var packed = Pack.Grab("circuits/" + info.id); progress(.05f); yield return null;
            var job = Task.Run(() => new Track(info, packed)); float p = .05f; while (!job.IsCompleted) { p = Min(.4f, p + Time.unscaledDeltaTime * .2f); progress(p); yield return null; }
            if (job.IsFaulted) throw job.Exception.InnerException; track = job.Result; if (dead) yield break;
            CarView.Load(); yield return null; foreach (var q in track.Build(opt.weather == "wet")) { if (dead) yield break; progress(.4f + q * .5f); yield return null; }
            sim = new Sim(track, opt, ch, demo); if (opt.rivals > 0) sim.rivals = new Rivals(sim, opt.rivals); progress(.93f); yield return null; if (dead) yield break;
            car = new CarView(sim.team); if (Film.On) { car.Mirrors(); Film.Hide(car.root); mirrors = sim.wet || track.Water; } fx = new Fx(sim, car); track.Rubber(sim.refVp, 32); Air.Circuit(track, sim.wet); sound.Hook(sim); sim.Buzz = Buzz; sim.Finished = () => ShowResult(); cam.clearFlags = CameraClearFlags.Skybox; progress(1);
            sim.Restart(); Place(0, false); yield return null; if (!dead) ready = true;
        }
        void Buzz(float ms, float k)
        {
            if (sim.ai || opt.vibe == 0) return; Phone.Buzz(ms, k); if (Gamepad.current != null) { Gamepad.current.SetMotorSpeeds(k, Min(1, k * 1.4f)); padBuzz = ms / 1000 + .03f; }
        }
        public void Restart() { replay = null; photo = null; fx.ClearSkids(); sim.Restart(); paused = false; }
        public void Pause(bool on) { if (!ready || paused == on) return; paused = on; if (on) ShowPause(true); }
        public void CycleCam() { camMode = (camMode + 1) % 4; sim.Snap = true; sim.Msg(new[] { "CHASE CAM", "T-CAM", "HELICOPTER", "COCKPIT" }[camMode], Color.white, .9f); }
        public void StartReplay(bool all, bool fromEnd)
        {
            var b = sim.replay; if (b.Count < 2) return; replay = new Replay { t0 = b[0].t, t1 = b[^1].t, fromEnd = fromEnd }; replay.t = all ? replay.t0 : Max(replay.t0, replay.t1 - 15); sim.BeginReplay();
        }
        public void EndReplay() { if (replay == null) return; replay = null; sim.EndReplay(); }
        public void StartPhoto() => photo = new PhotoCam { yaw = sim.car.h + PI * .8f };
        public void EndPhoto() { photo = null; sim.Snap = true; }

        (int, bool, bool, bool) held;
        /// <summary>test build only: every change of what the driver holds, to see how somebody really drives</summary>
        void Note(Controls p)
        {
            var now = (p.steer > .1f ? 1 : p.steer < -.1f ? -1 : 0, p.thr > .1f, p.brk > .1f, p.boost); if (now == held || sim.phase != Phase.Race) return; held = now;
            Debug.LogFormat(LogType.Log, LogOption.NoStacktrace, null, "{0}", $"PW press{(now.Item1 > 0 ? " left" : now.Item1 < 0 ? " right" : "")}{(now.Item2 ? " gas" : "")}{(now.Item3 ? " brake" : "")}{(now.Item4 ? " boost" : "")} at {sim.raceT:0.00} s, {sim.car.v * 3.6f:0} km/h, {sim.Progress():0} m, side {sim.lat:0.0}");
        }
        // ---------- every frame ----------
        public void Tick(float dt)
        {
            if (!ready) return; if (padBuzz > 0 && (padBuzz -= dt) <= 0) Gamepad.current?.ResetHaptics();
            if (replay != null)
            {
                var r = replay; if (r.playing) { r.t += dt * r.speed; if (r.t >= r.t1) { r.t = r.t1; r.playing = false; } } sim.ShowReplay(r.t, r.playing ? dt * r.speed : 0);
            }
            else if (!paused) { sim.input = hud.Read(dt); if (App.Dev) Note(sim.input); sim.Tick(dt); }
            Place(paused && replay == null ? 0 : dt, replay != null || !paused); sound.quiet = paused && replay == null; sound.Tick(sim, dt, cam.transform);
        }
        void Place(float dt, bool moving)
        {
            var c = sim.car; var T = track; Vector3 wf = car.Wheel(0), wr = car.Wheel(2); float yF = sim.RoadY(wf.z), yR = sim.RoadY(wr.z), slope = (yF - yR) / (wf.z - wr.z), tilt = Atan(slope), cy = sim.carY = yR - wr.z * slope;
            float up = (sim.surface == Surface.Kerb ? .016f : 0) - sim.heave; if (up > lift) lift = up; else lift = Lerp(lift, up, 1 - Exp(-dt * 20));
            car.root.transform.SetPositionAndRotation(U.V(c.x, cy - .004f + lift, c.z), Quaternion.Euler((sim.bodyPitch - tilt) * Rad2Deg, -c.h * Rad2Deg, sim.bodyRoll * Rad2Deg)); car.Drive(sim, dt); fx.tiltDeg = -tilt * Rad2Deg;
            Look(dt, cy); fx.Tick(replay == null ? dt : replay.playing ? dt * replay.speed : 0, cam.transform, moving, replay != null); track.turf?.Draw(cam); track.folk?.Draw(cam); fx.Guide(replay == null && photo == null); Air.Lamps(T, sim.idx); Lens.Meter(Time.unscaledDeltaTime);
        }
        void Look(float dt, float cy)
        {
            var c = sim.car; var t = cam.transform; bool snap = sim.Snap; sim.Snap = false; float slip = Clamp(c.beta, -.6f, .6f) * .7f * Clamp01((c.v - 5) / 12); camH += U.Wrap(c.h - slip - camH) * (snap ? 1 : 1 - Exp(-dt * 5));      // it looks where the car is going, so a slide shows
            sim.shake *= Pow(.9f, dt * 60);
            float fx = Sin(camH), fz = Cos(camH), hx = Sin(c.h), hz = Cos(c.h), sh = sim.shake * .12f, jx = (UnityEngine.Random.value - .5f) * sh, jy = (UnityEngine.Random.value - .5f) * sh, want, near = .8f; int mode = camMode; if (replay != null) mode = replay.cam == 0 ? 4 : replay.cam - 1; if (photo != null) mode = 5; Vector3 pos, at; bool hard = false;
            bool moves = replay != null ? replay.playing : !paused; car.Helmet(mode != 3);
            if (mode == 5) { var p = photo; float cp = Cos(p.pitch); pos = U.V(c.x + Sin(p.yaw) * cp * p.dist, cy + .6f + Sin(p.pitch) * p.dist, c.z + Cos(p.yaw) * cp * p.dist); at = U.V(c.x, cy + .5f, c.z); want = p.fov; hard = true; near = .3f; }
            else if (mode == 4)
            {
                var q = track.tv; int best = track.CamAt(sim.idx);
                pos = best < 0 ? U.V(c.x + 20, cy + 5, c.z) : U.V(q[best * 3], q[best * 3 + 1], q[best * 3 + 2]); at = U.V(c.x, cy + .6f, c.z); want = Clamp(2 * Atan(7 / Vector3.Distance(pos, at)) * Rad2Deg, 5, 55); hard = true;
            }
            else if (mode == 0) { float back = 7.2f + c.v * .012f; camY = snap ? cy : Lerp(camY, cy, 1 - Exp(-dt * 7.7f)); pos = U.V(c.x - fx * back + jx, 2.5f + camY + jy, c.z - fz * back); at = U.V(c.x + fx * 5, 1 + cy, c.z + fz * 5); want = 60 + c.v * .16f; }
            else if (mode == 2) { var tg = U.V(c.x - fx * 34, cy + 38, c.z - fz * 34); pos = snap ? tg : Vector3.Lerp(t.position, tg, 1 - Exp(-dt * 3)); at = U.V(c.x + fx * 10, cy, c.z + fz * 10); want = 55; }
            else { bool pit = mode == 3; float y = pit ? CarView.CockpitY : CarView.TcamY, z = pit ? CarView.CockpitZ : CarView.TcamZ, ah = track.YAt(sim.idx + RoundToInt(25 / track.ds), 0); pos = U.V(c.x + hx * z + jx * .5f, y + cy + jy * .5f, c.z + hz * z); at = U.V(c.x + hx * 25, (pit ? .75f : .9f) + ah, c.z + hz * 25); want = (pit ? 72 : 66) + c.v * .12f; near = .12f; }
            var run = (pos - t.position) / Max(dt, 1e-3f) * .009f; if (snap || (pos - t.position).sqrMagnitude > 400) Film.Cut = true; float mh = c.h - c.beta; Film.Ride = !moves ? U.V(Sin(mh), 0, Cos(mh)) * (c.v / 170) : Vector3.zero; Shader.SetGlobalVector("_PWBlur", Film.On || snap || dt <= 0 || run.sqrMagnitude > 1.4f ? Vector4.zero : new Vector4(run.x, 0, run.z, 0));       // shutter open for 1/110 s
            if (look is { } k) { t.SetPositionAndRotation(k.at, k.to); cam.fieldOfView = k.fov; cam.nearClipPlane = .3f; cam.farClipPlane = 6000; Track.Reach(cam); Film.Frame(U.V(c.x, cy, c.z), dt, mirrors); Lens.Speed(cam, this, 0, mode, Film.Ride, true); return; }
            t.position = pos; t.LookAt(at); fov = hard || snap ? want : Lerp(fov, want, 1 - Exp(-dt * 6.3f)); cam.fieldOfView = mode == 5 ? fov : App.Wide(fov, cam.aspect, .5f); cam.nearClipPlane = near; cam.farClipPlane = 6000; Track.Reach(cam); Film.Frame(U.V(c.x, cy, c.z), dt, mirrors); Lens.Speed(cam, this, dt, mode, Film.Ride, snap || Film.Cut);
        }
        public string BestLapText() { var v = sim.laps.Where(l => l.valid && !l.pit).ToList(); return v.Count > 0 ? U.Time(v.Min(l => l.t)) : "-"; }
        public void Dispose() { dead = true; ready = false; Gamepad.current?.ResetHaptics(); sound.Tick(null, 0, cam.transform); fx?.Dispose(); car?.Dispose(); track?.Dispose(); }
    }
}
