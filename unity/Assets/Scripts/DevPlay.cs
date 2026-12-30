using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.LowLevel;
using UnityEngine.UIElements;

namespace Pitwall
{
    /// <summary>Test builds only: plays the game the way a person would, through a simulated gamepad and finger.
    ///   play:(challenge or circuit):(laps):(speed):(Easy|Rookie|Pro):(graphics 0-2):(rivals):(dry|wet)   a whole race or challenge, then results, replay, race again
    ///   novice:(circuit):(laps):(speed):(Easy|Rookie|Pro):(rivals):(dry|wet):(tc/esc/calm):(none = never steers)                                a beginner: thumbs on the arrows, a quarter of a second late, gas down all the time
    ///   stunt:(circuit):(dry|wet):(graphics 0-2):(names, with commas)                                      burnout, donut, drift, lock, gravel, grass, runoff, wall, floor, kerb: smoke, dust, sparks and marks, with pictures
    ///   pit:(circuit):(dry|wet):(graphics 0-2):(hit = with a broken wing)                                  a pit stop with taps on BOX: called, announced, called off, called again, counted down, driven off with a finger on the gas
    ///   learnplay                                                                                          the interactive Learn pages and the whole quiz
    ///   cancel                                                                                             leaves after 0, 1, 2 ... 45 frames of loading a circuit, and looks for errors and leftovers
    ///   session:(seconds in each):(circuits):(graphics 0-2)                                               several races in one visit, with the frame rate of every second
    ///   sound:(circuit):(dry|wet):(seconds)                                                               measures what comes out of the speakers during a race
    ///   back                                                                                               Android's Back key: every press must count, the very first one too
    ///   desk:(circuit)                                                                                    the PC version (start it with -desk 1): mouse, keys and controller through menus, race, pause and photo
    ///   turn:(circuit)                                                                                    the screen the other way round, in a race and in the menus
    ///   monkey:(seconds)                                                                                   random taps and drags everywhere
    /// Your own progress is put back afterwards.</summary>
    public partial class DevTour
    {
        /// <summary>race time against real time</summary>
        public static float Speed = 1; public static bool Monkey;
        Gamepad pad; readonly List<string> said = new();

        IEnumerator Play(string what, int laps, float speed, Mode mode, int gfx, int rivals, string wx)
        {
            Keep(); screen = InputSystem.AddDevice<Touchscreen>(); pad = InputSystem.AddDevice<Gamepad>(); var ch = Content.I.challenges.FirstOrDefault(c => c.id == what); var o = Store.Opt;
            o.laps = laps; o.mode = mode; o.gfx = gfx; o.rivals = rivals; o.weather = wx; o.tyre = wx == "wet" ? "W" : what == "gold" ? "S" : "M"; o.steer = 0; o.cam = 0; o.ghost = 1; if (ch == null) o.track = Content.I.TrackIndex(what);
            if (what == "ers") { A.Setup(4); yield return new WaitForSecondsRealtime(1); yield return Tap("Start"); } else A.Drive(ch); yield return Ready(); var s = A.race.sim; var show = s.Msg; s.Msg = (t, c, d) => { Debug.Log($"PW msg {s.raceT:0.0} {t}"); show(t, c, d); };
            Debug.Log($"PW play {what} on {s.T.info.id}, {s.totalLaps} laps, {s.opt.mode}, {s.opt.weather}, tyre {s.tyre}, rivals {s.rivals?.cars.Count ?? 0}"); float still = 0, press = 0; bool boxed = false, half = false; var bot = new Pilot(); bot.Find(s.T.line, s.V.x, s.V.z, true); Speed = speed; int frames = 0; float t0 = Time.realtimeSinceStartup, slow = 0, mute = 0;      // the pause for a test picture is not the game's
            while (!(s.phase == Phase.Done && A.race.paused))
            {
                var g = new GamepadState(); press -= Time.unscaledDeltaTime; frames++; slow = Mathf.Max(slow, frames > 60 && Time.realtimeSinceStartup > mute ? Time.unscaledDeltaTime : 0);
                if (A.race.paused) { Debug.Log("PW play paused by something else, resuming"); A.PauseBack(); yield return new WaitForSecondsRealtime(.3f); continue; }
                if (s.phase == Phase.Race && !s.InPit)
                {
                    var c = s.car; var q = bot.Drive(s.V, s.T.line, s.refVp, s.perf, Time.deltaTime, s.Shy(s.idx), 1 - Mathf.Sqrt(s.TyreGrip() / s.refGrip) + (what == "gold" ? -.02f : .01f)); float st = q.steer; bool stop = q.brk > .02f; g.rightTrigger = q.thr; g.leftTrigger = q.brk;
                    if (Mathf.Abs(st) > .01f) g.leftStick = new Vector2(-Mathf.Sign(st) * (.125f + .8f * (.1f + .9f * Mathf.Pow(Mathf.Abs(st), 1 / 1.4f))), 0);
                    if (press <= 0)
                    {
                        if (what == "ers" && s.ersMode != 2) { g = g.WithButton(GamepadButton.LeftShoulder); press = .3f; }
                        else if ((what == "strategy" || ch == null && laps > 2) && !boxed && s.lap == 2) { g = g.WithButton(GamepadButton.East); press = .5f; boxed = true; }
                        else if (still > 4) { g = g.WithButton(GamepadButton.West); press = 1; still = 0; }
                    }
                    if ((what == "gold" || ch == null) && !stop && c.v > 25 && c.ers > .3f) g = g.WithButton(GamepadButton.South); still = c.v < 2 ? still + Time.unscaledDeltaTime * speed : 0;
                    if (!half && s.lap == Mathf.Max(1, s.totalLaps / 2 + 1) && s.Progress() > s.T.L * .3f) { half = true; yield return Shot($"play-{what}-mid", 0); mute = Time.realtimeSinceStartup + .5f; }
                }
                InputSystem.QueueStateEvent(pad, g); yield return null;
            }
            InputSystem.QueueStateEvent(pad, new GamepadState()); Speed = 1; float real = Time.realtimeSinceStartup - t0;
            Debug.Log($"PW play {what} END laps {string.Join(" ", s.laps.Select(l => U.Time(l.t) + (l.pit ? "p" : "") + (l.valid ? "" : "x") + (l.medal >= 0 ? "m" + l.medal : "") + (l.ers > 0 ? $"/{l.ers:0.00}" : "")))} walls {s.wallHits} limits {s.limits} pits {s.pits} wear {s.wear:0.00} tyres {string.Join("+", s.compoundsUsed)} place {s.rivals?.Result().FindIndex(q => q.you) + 1} fps {frames / real:0} longest frame {slow * 1000:0} ms replay {s.replay.Count}");
            if (ch != null) Debug.Log($"PW play {what} CHALLENGE {s.CheckChallenge() ?? "met"} saved {Store.Done("ch-" + ch.id)}"); yield return Shot($"play-{what}-result", 1);
            // results screen: replay, race again, pause, leave
            yield return Tap("Watch replay"); yield return new WaitForSecondsRealtime(3); Debug.Log($"PW play replay {A.race.replay != null} at {A.race.replay?.t:0.0}"); yield return Shot($"play-{what}-replay", 0); foreach (var n in new[] { "TV cameras", "Chase", "Onboard" }) { yield return Tap(n); yield return new WaitForSecondsRealtime(.6f); } Debug.Log($"PW play replay camera {A.race.replay?.cam}"); yield return Tap("Exit");
            yield return Tap("Race again"); yield return new WaitForSecondsRealtime(1); s = A.race.sim; Debug.Log($"PW play again phase {s.phase} lap {s.lap} laps {s.laps.Count} walls {s.wallHits} pits {s.pits} paused {A.race.paused}"); InputSystem.QueueStateEvent(pad, new GamepadState().WithButton(GamepadButton.Start)); yield return new WaitForSecondsRealtime(.5f); InputSystem.QueueStateEvent(pad, new GamepadState()); Debug.Log("PW play Start button paused " + A.race.paused);
            yield return Tap("Exit to setup"); Debug.Log("PW play race gone " + (A.race == null)); if (ch != null) { A.Setup(4); yield return Shot($"play-{what}-saved"); } InputSystem.RemoveDevice(pad); Restore(); Quit();
        }
        /// <summary>aims at the middle of the road ahead with the arrows, always late. Easy brakes for this driver, in the other modes they brake when the line on the road turns red.</summary>
        IEnumerator Novice(string id, int laps, float speed, Mode mode, int rivals, string wx, string aids, bool hands)
        { Feel();
            Keep(); pad = InputSystem.AddDevice<Gamepad>(); screen = InputSystem.AddDevice<Touchscreen>(); string foot = "", thumb = "";      // drives with the buttons on the screen, as a player does: a gamepad's triggers switch part of the help off
            void Hold(int id, ref string was, string now) { if (was == now) return; if (was != "") Up(id); if (now != "") { var r = A.race.hud.Pad(now); var p = r.center / A.wide.parent.worldBound.size; at[id] = new Vector2(p.x * Screen.width, (1 - p.y) * Screen.height); Send(id, UnityEngine.InputSystem.TouchPhase.Began, at[id]); } was = now; }
            var o = Store.Opt; o.laps = laps; o.mode = mode; o.gfx = 0; o.rivals = rivals; o.weather = wx; o.tyre = wx == "wet" ? "W" : "M"; o.steer = 0; o.cam = 0; o.track = Content.I.TrackIndex(id); A.Drive(null); yield return Ready(); var s = A.race.sim; var T = s.T; Speed = speed; QualitySettings.vSyncCount = 0; Application.targetFrameRate = 240; if (aids != "") { var q = aids.Split('/'); float F(int i) => float.Parse(q[i], System.Globalization.CultureInfo.InvariantCulture); s.V.tc = F(0); s.V.esc = F(1); s.V.calm = F(2); }
            var late = new Queue<(float t, int steer, bool brake)>(); float beta = 0, slid = 0, smoke = 0, still = 0; int spins = 0, resets = 0, was = 0; bool spun = false; (int steer, bool brake) hand = default; float limit = 900;
            while (s.phase != Phase.Done && s.raceT < limit)
            {
                if (A.race.paused) { A.PauseBack(); yield return new WaitForSecondsRealtime(.3f); continue; }
                var g = new GamepadState(); var c = s.car; float dt = Time.deltaTime * speed;
                if (s.phase == Phase.Race)
                {
                    int j = T.W(s.idx + Mathf.RoundToInt((9 + c.v * .75f) / T.ds)); float want = U.Wrap(Mathf.Atan2(T.px[j] - c.x, T.pz[j] - c.z) - (c.h - c.beta)); int st = !hands || Mathf.Abs(want) < .025f ? 0 : want > 0 ? 1 : -1; bool br = mode != Mode.Easy && c.v > s.refVp[T.W(s.idx + Mathf.RoundToInt(c.v * .5f / T.ds))] * .9f;
                    late.Enqueue((s.raceT + .25f, st, br)); while (late.Count > 0 && late.Peek().t <= s.raceT) { var q = late.Dequeue(); hand = (q.steer, q.brake); }
                    Hold(1, ref foot, hand.brake ? "down" : "up"); Hold(2, ref thumb, hand.steer > 0 ? "left" : hand.steer < 0 ? "right" : "");
                    float b = Mathf.Abs(c.beta); if (c.v > 8) { beta = Mathf.Max(beta, b); if (b > .07f) slid += dt; if (Mathf.Max(s.slide[2], s.slide[3]) > .25f) smoke += dt; } if (s.spinning && !spun) spins++; spun = s.spinning;
                    still = c.v < 2 ? still + dt : 0; if (still > 5) { g = g.WithButton(GamepadButton.West); still = 0; resets++; }
                    if (s.lap != was) { was = s.lap; Debug.Log($"PW play novice {id} {mode} lap {was} at {s.raceT:0.0} s: walls {s.wallHits} limits {s.limits} spins {spins} resets {resets}"); }
                }
                InputSystem.QueueStateEvent(pad, g); yield return null;
            }
            Speed = 1; Debug.Log($"PW play novice {id} {mode} {wx} {(hands ? "arrows" : "no steering")} {aids} END laps {string.Join(" ", s.laps.Select(l => U.Time(l.t) + (l.valid ? "" : "x") + (l.medal >= 0 ? "m" + l.medal : "")))} of {s.raceT:0} s, walls {s.wallHits} limits {s.limits} spins {spins} resets {resets} | nose out at most {beta * Mathf.Rad2Deg:0} deg, sliding {slid:0.0} s, smoking {smoke:0.0} s | tyres {s.temp:0} C worn {s.wear:0.00} place {s.rivals?.Result().FindIndex(q => q.you) + 1}");
            InputSystem.RemoveDevice(pad); Restore(); Quit();
        }
        /// <summary>puts the car into situations that throw something up, drives it for a moment and takes pictures from behind and from the side</summary>
        IEnumerator Stunts(string id, string wx, int gfx, string which)
        {
            Keep(); pad = InputSystem.AddDevice<Gamepad>(); var o = Store.Opt; o.laps = 9; o.mode = Mode.Pro; o.gfx = gfx; o.rivals = 0; o.weather = wx; o.tyre = wx == "wet" ? "W" : "M"; o.steer = 0; o.cam = 0; o.aids = 0; o.ghost = 0; o.track = Content.I.TrackIndex(id); A.Drive(null); yield return Ready();
            var r = A.race; var s = r.sim; var T = s.T; s.phase = Phase.Race; s.raceT = 10; A.HudLive(false); int Find(Func<int, bool> ok) { int best = 0, run = 0, at = 0; for (int i = 0; i < T.N * 2; i++) if (ok(T.W(i))) { if (++run > best && run < T.N) { best = run; at = i - run / 2; } } else run = 0; Debug.Log($"PW stunt place {T.W(at)}, {best * T.ds:0} m long"); return T.W(at); }
            int straight = Find(i => Mathf.Abs(T.k[i]) < .0012f); IEnumerator Do(string name, int i, float side, float yaw, float kmh, float steer, float thr, float brk, params float[] shots)
            {
                if (which != "" && !which.Split(',').Any(name.StartsWith)) yield break; float h = T.Heading(i), v = kmh / 3.6f; s.Put(T.px[i] + T.nx[i] * side, T.pz[i] + T.nz[i] * side, h + yaw * Mathf.Deg2Rad); s.idx = s.prevIdx = i; s.V.u = v; s.V.gear = Vehicle.Revs(v).gear; for (int q = 0; q < 4; q++) s.V.W[q].w = v / s.V.W[q].r; s.Snap = true; s.temp = 95; s.spinning = false; s.dmgL = s.dmgR = 0; s.wingGone = false; float t = 0; int n = 0;
                while (n < shots.Length)
                {
                    InputSystem.QueueStateEvent(pad, new GamepadState { rightTrigger = thr, leftTrigger = brk, leftStick = new Vector2(-steer, 0) }); yield return null; t += Mathf.Min(Time.deltaTime, .05f); if (t < shots[n]) continue; n++; r.paused = true;
                    yield return Shot($"{id}-{name}-{n}a", 0); r.photo = new PhotoCam { yaw = s.car.h + (steer < 0 ? 1 : -1) * 1.9f, pitch = .10f, dist = 8.5f, fov = 48 }; yield return null; yield return null; yield return Shot($"{id}-{name}-{n}b", 0); r.photo = null; s.Snap = true; yield return null; yield return null; r.paused = false;
                }
                Debug.Log($"PW stunt {name}: {s.car.v * 3.6f:0} km/h, nose out {s.car.beta * Mathf.Rad2Deg:0} deg, sliding {string.Join(" ", s.slide.Select(x => x.ToString("0.00")))}, on {s.surface}, walls {s.wallHits}, wheels {string.Join(" ", s.V.W.Select(w => (w.w * w.r * 3.6f).ToString("0")))} km/h");
            }
            float H = T.halfW, kw = T.kerbW; yield return Do("burnout", straight, 0, 0, 4, 0, 1, 0, .5f, 1.3f); yield return Do("donut", straight, 0, 0, 34, 1, 1, 0, .7f, 1.6f); yield return Do("drift", straight, -2, 0, 125, .8f, 1, 0, .6f, 1.1f); yield return Do("lock", straight, 0, 0, 270, 0, 0, 1, .5f, 1.2f);
            yield return Do("gravel", Find(i => T.verge[i] == 1 && T.wall[i] > H + 9), H + kw + 3.2f, 0, 150, 0, .6f, 0, .5f, 1.1f); yield return Do("grass", Find(i => T.verge[i] == 0 && Mathf.Abs(T.k[i]) < .002f && T.wall[i] > H + 7), H + 3.5f, 0, 190, 0, .6f, 0, .5f, 1.1f); yield return Do("runoff", Find(i => T.verge[i] == 2 && T.wall[i] > H + 7), H + kw + 2.6f, 0, 130, .8f, 1, 0, .5f, .9f);
            yield return Do("wall", straight, T.wall[straight] - 1.6f, -5, 210, 0, 1, 0, .15f, .4f); int spark = Find(i => r.fx.Bump(i) > .6f && Mathf.Abs(T.k[i]) < .002f); foreach (var (n, back) in new[] { ("floor", 3), ("floor2", 1) }) yield return Do(n, T.W(spark - back), 0, 0, 318, 0, 1, 0, (back + .7f) * T.ds / 88); yield return Do("kerb", Find(i => T.kerb[i] == 1), H + .6f, 0, 170, 0, .4f, 0, .3f, .6f); InputSystem.RemoveDevice(pad); Restore(); Quit();
        }
        IEnumerator PitStop(string id, string wx, int gfx, bool hit)
        {
            Keep(); screen = InputSystem.AddDevice<Touchscreen>(); pad = InputSystem.AddDevice<Gamepad>(); var o = Store.Opt; o.laps = 3; o.mode = Mode.Rookie; o.gfx = gfx; o.rivals = 5; o.weather = wx; o.tyre = wx == "wet" ? "I" : "M"; o.steer = 0; o.cam = 0; o.ghost = 1; o.track = Content.I.TrackIndex(id); A.Drive(null); yield return Ready();
            var s = A.race.sim; var show = s.Msg; s.Msg = (t, c, d) => { Debug.Log($"PW msg {s.raceT:0.0} {t}"); show(t, c, d); }; var bot = new Pilot(); bot.Find(s.T.line, s.V.x, s.V.z, true); bool drives = true, over = false; float Left() => s.T.L - s.Progress();
            IEnumerator Bot()
            {
                while (!over)
                {
                    var g = new GamepadState(); if (drives && s.phase == Phase.Race && !s.InPit) { var q = bot.Drive(s.V, s.T.line, s.refVp, s.perf, Time.deltaTime, s.Shy(s.idx), 1 - Mathf.Sqrt(s.TyreGrip() / s.refGrip) + .03f); g.rightTrigger = q.thr; g.leftTrigger = q.brk; if (Mathf.Abs(q.steer) > .01f) g.leftStick = new Vector2(-Mathf.Sign(q.steer) * (.125f + .8f * (.1f + .9f * Mathf.Pow(Mathf.Abs(q.steer), 1 / 1.4f))), 0); }
                    InputSystem.QueueStateEvent(pad, g); yield return null;
                }
            }
            StartCoroutine(Bot()); while (s.phase == Phase.Grid) yield return null; Speed = 4; while (s.lap == 1 && Left() > 1100) yield return null; Speed = 1; yield return Tap("BOX"); Debug.Log($"PW pit called {s.boxReq}, {Left():0} m before the line"); yield return Shot("pit-1-called", 0);
            while (s.BoxIn == null && s.lap == 1) yield return null; Debug.Log($"PW pit announced {s.BoxIn:0} m before the line"); yield return Shot("pit-2-near", .3f); yield return Tap("BOX " + s.boxReq); Debug.Log($"PW pit called off with one tap: {s.boxReq == null}"); yield return Shot("pit-3-off", 0);
            yield return Tap("BOX"); if (hit) s.dmgL = .3f; Debug.Log($"PW pit called again {s.boxReq}, {Left():0} m before the line"); while (!s.InPit && s.lap == 1) yield return null; float t0 = s.raceT, w0 = s.stopT; drives = false; Gas(true); yield return Shot("pit-4-stop", 1); yield return Shot("pit-5-coach", 2); while (s.stopT > 1.5f) yield return null; yield return Shot("pit-6-last", 0); while (s.InPit) yield return null; float stood = s.raceT - t0;
            yield return Shot("pit-7-go", 1.2f); Debug.Log($"PW pit stood {stood:0.0} s of {w0:0.0}, then {s.car.v * 3.6f:0} km/h after 1.2 s with the finger on the gas, tyre {s.tyre}, wing {s.dmgL + s.dmgR:0.00}, stops {s.pits}, place {s.rivals.Position}"); Gas(false); over = true; yield return null; InputSystem.RemoveDevice(pad); Restore(); Quit();
        }
        IEnumerator Ready() { while (A.race is not { ready: true } || A.race.hud == null) yield return null; }
        bool Has(string t) { bool f = false; A.safe.Query<Label>().ForEach(l => f |= l.text == t && l.worldBound.width > 0); return f; }

        IEnumerator LearnPlay()
        {
            Keep(); screen = InputSystem.AddDevice<Touchscreen>(); yield return new WaitForSecondsRealtime(1.5f); IEnumerator Go(int n) { A.LearnAt(n); yield return new WaitForSecondsRealtime(.7f); }
            yield return Go(6); yield return Tap("Straight mode"); yield return Shot("lp-aero"); yield return Go(7); Down(1, "HOLD: THROTTLE"); yield return new WaitForSecondsRealtime(2); yield return Shot("lp-throttle", 0); Up(1); Down(1, "HOLD: BRAKE"); yield return new WaitForSecondsRealtime(1.5f); yield return Shot("lp-brake", 0); Up(1);
            yield return Go(8); yield return Tap("Full Wet"); yield return Shot("lp-tyre"); yield return Go(9); yield return Tap("Ferrari"); yield return Shot("lp-team"); A.PauseBack(); yield return Shot("lp-team-back"); yield return Go(11); yield return Tap("8  Monaco"); yield return Shot("lp-track");
            yield return Go(14); yield return Tap("Two stops"); yield return Tap("Simulate race"); yield return Shot("lp-strategy", 4);
            yield return Go(15); yield return Tap(Desk.Say("TAP HERE TO START", "CLICK HERE TO START")); yield return new WaitForSecondsRealtime(1); foreach (var l in A.safe.Query<Label>().ToList()) if (l.worldBound.width > 0 && l.ClassListContains("h2")) said.Add(l.text); float e = 0; while (!Has("GO!") && (e += Time.unscaledDeltaTime) < 12) yield return null; Debug.Log("PW learn lights out seen " + Has("GO!")); yield return Tap("GO!"); yield return Shot("lp-reaction");
            yield return Go(20); var f = A.safe.Q<TextField>(); f.value = "undercut"; yield return Shot("lp-search"); f.value = "zzzz"; yield return Shot("lp-search-none");
            yield return Go(21); int right = 0, n0 = Content.I.quiz.Length;
            for (int i = 0; i < n0; i++) { Question q = null; e = 0; while (q == null && (e += Time.unscaledDeltaTime) < 4) { q = Content.I.quiz.FirstOrDefault(x => Has(x.q)); yield return null; } if (q == null) { Debug.Log("PW learn NO QUESTION " + i); break; } bool miss = i == 3; int pick = miss ? (q.c + 1) % q.a.Length : q.c; if (Has($"{(char)('A' + pick)}.  {q.a[pick]}")) right += miss ? 0 : 1; yield return Tap($"{(char)('A' + pick)}.  {q.a[pick]}"); if (i == 3) yield return Shot("lp-quiz-wrong", .1f); while (Has(q.q)) yield return null; }
            Debug.Log($"PW learn quiz answered {right} right of {n0}, screen says it: {Has($"{right}/{n0}")}, chapter done {Store.Done("quiz")}"); yield return Shot("lp-quiz-end"); A.Home(); yield return Shot("lp-home", 3); Restore(); Quit();
        }

        /// <summary>several circuits in one visit, as a player would: race, back to the menu, next race; logs the frame rate of every second from the grid on</summary>
        IEnumerator Session(float seconds, string[] ids, int gfx)
        {
            yield return new WaitForSecondsRealtime(2); int n = 0;
            foreach (var id in ids) { A.Setup(); yield return new WaitForSecondsRealtime(3); var o = Store.Opt; o.track = Content.I.TrackIndex(id); o.laps = 5; o.rivals = 9; o.cam = 0; o.gfx = gfx; o.weather = "dry"; A.Drive(null, true); yield return Ready(); while (A.race.sim.phase == Phase.Grid) yield return null; yield return new WaitForSecondsRealtime(seconds); Debug.Log($"PW session {++n} {id}: {App.secs} | late pictures: {App.lates}"); }
            Quit();
        }

        /// <summary>the phone held the other way round: the picture turns, the camera cutout changes sides, tilt steering must still steer the same way</summary>
        IEnumerator Turn(string id)
        {
            Keep(); var o = Store.Opt; o.track = Content.I.TrackIndex(id); o.laps = 5; o.rivals = 5; o.cam = 0; o.gfx = 1; o.weather = "dry"; A.Drive(null, true); yield return Ready(); Hud.Sensors(true); while (A.race.sim.phase == Phase.Grid) yield return null; yield return new WaitForSecondsRealtime(2);
            foreach (var way in new[] { ScreenOrientation.LandscapeLeft, ScreenOrientation.LandscapeRight, ScreenOrientation.LandscapeLeft }) { Screen.orientation = way; yield return new WaitForSecondsRealtime(5); Debug.Log($"PW turn {way}: screen says {Screen.orientation}, {Screen.width}x{Screen.height}, free of cutouts {Screen.safeArea.xMin:0} to {Screen.safeArea.xMax:0}, tilt {Hud.Tilt():0.0}, speeds {App.secs}"); yield return Shot("turn-race-" + way, 0); }
            Screen.orientation = ScreenOrientation.LandscapeRight; A.Home(); yield return Shot("turn-home", 3); A.Setup(); yield return Shot("turn-setup", 1.5f); A.LearnAt(1); yield return Shot("turn-learn", 1.5f); Hud.Sensors(false); Screen.orientation = ScreenOrientation.AutoRotation; Restore(); Quit();
        }
        /// <summary>taps the finished mix: loudest sample, average level, and samples too loud to play, which would crackle</summary>
        class Meter : MonoBehaviour
        {
            public float peak; public double sum; public int n, over; public List<short> tape; void OnAudioFilterRead(float[] d, int channels) { foreach (float x in d) { float a = Math.Abs(x); if (a > peak) peak = a; sum += (double)x * x; n++; if (a > 1) over++; } if (tape != null) for (int i = 0; i + channels <= d.Length; i += channels) { float m = 0; for (int c = 0; c < channels; c++) m += d[i + c] / channels; tape.Add((short)(Math.Clamp(m, -1, 1) * 32767)); } }
            /// <summary>-wav file: keeps the sound, to look at its spectrum</summary>
            public void Save(string path) { using var w = new System.IO.BinaryWriter(System.IO.File.Create(path)); int r = AudioSettings.outputSampleRate, k = tape.Count * 2; w.Write(0x46464952); w.Write(36 + k); w.Write(0x45564157); w.Write(0x20746d66); w.Write(16); w.Write((short)1); w.Write((short)1); w.Write(r); w.Write(r * 2); w.Write((short)2); w.Write((short)16); w.Write(0x61746164); w.Write(k); foreach (short s in tape.ToArray()) w.Write(s); }
            public string Take() { string s = $"peak {peak:0.00} level {(n > 0 ? 20 * Math.Log10(Math.Sqrt(sum / n) + 1e-9) : -180):0} dB over {over}"; peak = 0; sum = 0; n = 0; over = 0; return s; }
        }
        IEnumerator Listen(string id, string wx, float seconds)
        {
            var o = Store.Opt; o.track = Content.I.TrackIndex(id); o.laps = 5; o.rivals = 9; o.cam = 0; o.gfx = 1; o.weather = wx; o.tyre = wx == "wet" ? "W" : "M"; yield return new WaitForSecondsRealtime(1.5f); var m = A.cam.gameObject.AddComponent<Meter>(); yield return new WaitForSecondsRealtime(1); Debug.Log("PW sound menu " + m.Take());
            A.Drive(null, true); yield return Ready(); m.Take(); string wav = Arg("wav"); if (wav != null) m.tape = new List<short>(); var rev = new System.Text.StringBuilder(); float t0 = Time.realtimeSinceStartup, next = 1;
            while (Time.realtimeSinceStartup - t0 < seconds) { yield return null; var s = A.race.sim; float t = Time.realtimeSinceStartup - t0; if (wav != null) rev.Append(FormattableString.Invariant($"{m.tape.Count} {s.rpm:0} {s.car.thr:0.00} {s.car.v * 3.6f:0} {s.gear} {s.car.slip:0.00}\n")); if (t > next) { next++; Debug.Log($"PW sound {s.phase} {s.car.v * 3.6f:0} km/h {m.Take()}"); } }
            if (wav != null) { m.Save(wav); System.IO.File.WriteAllText(wav + ".txt", rev.ToString()); } Quit();
        }

        IEnumerator Cancels()
        {
            Keep(); int errors = 0, loaded = 0; Application.logMessageReceived += (m, st, t) => { if (t is LogType.Exception or LogType.Error) errors++; }; yield return new WaitForSecondsRealtime(1.5f);
            Store.Opt.rivals = 5; A.Drive(null, true); yield return Ready(); A.Setup(); yield return new WaitForSecondsRealtime(1); int Meshes() => Resources.FindObjectsOfTypeAll<Mesh>().Length; int m0 = Meshes();
            for (int k = 0; k <= 45; k++) { Store.Opt.track = k % 24; A.Drive(null, true); for (int f = 0; f < k; f++) yield return null; if (A.race is { ready: true }) loaded++; if (k % 2 == 0) A.Setup(); else A.Home(); for (int f = 0; f < 6; f++) yield return null; }
            yield return new WaitForSecondsRealtime(1.5f); int left = FindObjectsByType<Transform>(FindObjectsSortMode.None).Count(t => t.name.StartsWith("Circuit ")); Debug.Log($"PW cancel 46 loads left early, {loaded} of them already loaded: {errors} errors, {left} circuits left behind, meshes {m0} then {Meshes()}");
            Store.Opt.track = 7; A.Drive(null, true); yield return Ready(); yield return Shot("cancel-then-drive", 3); Debug.Log($"PW cancel then a normal start: phase {A.race.sim.phase}, {errors} errors"); A.Setup(); Restore(); Quit();
        }

        IEnumerator Backs()
        {
            // the phone's Back key belongs to a keyboard that turns up with the first press, and that press goes down and up within one frame
            yield return new WaitForSecondsRealtime(1.5f); foreach (var d in InputSystem.devices.OfType<Keyboard>().ToArray()) InputSystem.RemoveDevice(d); Keyboard kb = null; int lost = 0, asked = 0, n = 0;
            IEnumerator Press(string where, Func<bool> done)
            {
                kb ??= InputSystem.AddDevice<Keyboard>(); InputSystem.QueueStateEvent(kb, new KeyboardState(Key.Escape)); InputSystem.QueueStateEvent(kb, new KeyboardState());
                bool polled = false; for (int f = 0; f < 4; f++) { yield return null; polled |= kb.escapeKey.wasPressedThisFrame; } n++; bool ok = done(); if (!ok) lost++; if (!polled) asked++; Debug.Log($"PW back {where}: {(ok ? "works" : "LOST")}, asking each frame would {(polled ? "see it" : "miss it")}"); yield return new WaitForSecondsRealtime(.4f);
            }
            var page = A.safe[0]; A.Setup(); page = A.safe[0]; yield return new WaitForSecondsRealtime(.5f); yield return Press("from the Drive page, first press ever", () => A.safe[0] != page);
            A.Drive(null, true); yield return Ready(); yield return Press("pauses the race", () => A.race.paused); yield return Press("resumes it", () => !A.race.paused); yield return Press("pauses again", () => A.race.paused);
            InputSystem.RemoveDevice(kb); kb = null; yield return Press("with a new keyboard", () => !A.race.paused); Debug.Log($"PW back {n} presses, {lost} lost; asking each frame would lose {asked}"); A.Setup(); Quit();
        }

        /// <summary>the PC version, with a simulated mouse, keyboard and controller; every line says ok or WRONG</summary>
        IEnumerator AtDesk(string id)
        {
            Keep(); int wrong = 0; void Check(string what, bool ok) { if (!ok) wrong++; Debug.Log($"PW desk {(ok ? "ok" : "WRONG")}: {what}"); } var mouse = InputSystem.AddDevice<Mouse>(); var kb = InputSystem.AddDevice<Keyboard>(); pad = InputSystem.AddDevice<Gamepad>(); yield return new WaitForSecondsRealtime(4);
            Vector2 Spot(VisualElement e) { float k = Screen.height / e.panel.visualTree.worldBound.height; var c = e.worldBound.center * k; return new Vector2(c.x, Screen.height - c.y); }
            VisualElement Named(string t) { Label hit = null; A.safe.Query<Label>().ForEach(l => { if (hit == null && l.text == t && l.worldBound.width > 0) hit = l; }); if (hit == null) Check("found " + t, false); return hit; }
            IEnumerator Click(string t) { var e = Named(t); if (e == null) yield break; var p = Spot(e); InputSystem.QueueStateEvent(mouse, new MouseState { position = p, delta = Vector2.one }); yield return new WaitForSecondsRealtime(.15f); InputSystem.QueueStateEvent(mouse, new MouseState { position = p }.WithButton(UnityEngine.InputSystem.LowLevel.MouseButton.Left)); yield return new WaitForSecondsRealtime(.08f); InputSystem.QueueStateEvent(mouse, new MouseState { position = p }); yield return new WaitForSecondsRealtime(.35f); }
            IEnumerator Hold(float s, params Key[] k) { InputSystem.QueueStateEvent(kb, new KeyboardState(k)); yield return new WaitForSecondsRealtime(s); InputSystem.QueueStateEvent(kb, new KeyboardState()); yield return new WaitForSecondsRealtime(.15f); }
            IEnumerator Pad(GamepadButton b) { InputSystem.QueueStateEvent(pad, new GamepadState().WithButton(b)); yield return new WaitForSecondsRealtime(.1f); InputSystem.QueueStateEvent(pad, new GamepadState()); yield return new WaitForSecondsRealtime(.25f); }
            bool Shows(string t) { bool y = false; A.safe.Query<Label>().ForEach(l => y |= l.text == t && l.worldBound.width > 0); return y; }
            Check("PC version is on", Desk.On); yield return Shot("d-home", 0); yield return Hold(.05f, Key.Escape); Check("Esc on the main screen asks before quitting", Shows("Quit PITWALL?")); yield return Shot("d-quit", .2f); yield return Hold(.05f, Key.Escape); Check("Esc again stays", !Shows("Quit PITWALL?"));
            yield return Click("About & credits"); yield return Shot("d-about", .3f); yield return Pad(GamepadButton.East); Check("B closes About", !Shows("About PITWALL"));
            yield return Click("Drive"); yield return Shot("d-circuit", .5f); yield return Click("Car"); yield return Shot("d-car", 1.5f); yield return Click("Race"); yield return Click("Rookie"); yield return Click("5"); yield return Shot("d-race", .3f); Check("mouse sets Rookie", Store.Opt.mode == Mode.Rookie); yield return Click("Challenges"); yield return Shot("d-challenges", .3f); yield return Click("Options"); yield return Shot("d-options", .3f);
            Store.Opt.track = Content.I.TrackIndex(id); Store.Opt.laps = 3; Store.Opt.weather = "dry"; Store.Opt.tyre = "M"; Store.Opt.cam = 0; yield return Click("LIGHTS OUT"); yield return Ready(); var s = A.race.sim; yield return Shot("d-grid", 2.5f); while (s.phase == Phase.Grid) yield return null;
            Check("no touch buttons", !Shows("GAS")); InputSystem.QueueStateEvent(kb, new KeyboardState(Key.UpArrow)); yield return new WaitForSecondsRealtime(3); Check($"up arrow drives ({s.car.v * 3.6f:0} km/h)", s.car.v > 30); yield return Shot("d-drive", 0); Check("pointer hidden while driving", !UnityEngine.Cursor.visible); float h = s.car.h; InputSystem.QueueStateEvent(kb, new KeyboardState(Key.W, Key.A)); yield return new WaitForSecondsRealtime(.35f); float turn = s.car.h - h; Check($"A steers left ({turn:0.000})", turn > .002f); h = s.car.h;
            float v = s.car.v; yield return Hold(1, Key.Space); Check($"space brakes ({v * 3.6f:0} to {s.car.v * 3.6f:0} km/h)", s.car.v < v - 8); int c0 = A.race.camMode; yield return Hold(.05f, Key.C); Check("C changes the camera", A.race.camMode != c0); A.race.camMode = 0; yield return Hold(.05f, Key.B); Check("B calls the pit stop", s.boxReq != null); int e0 = s.ersMode; yield return Hold(.05f, Key.Q); Check("Q changes the battery mode", s.ersMode != e0);
            c0 = A.race.camMode; yield return Click("VIEW"); Check("mouse on VIEW", A.race.camMode != c0); A.race.camMode = 0; yield return Hold(.05f, Key.P); Check("P pauses", A.race.paused); yield return Shot("d-pause", .2f); Check("pointer back", UnityEngine.Cursor.visible); yield return Hold(.05f, Key.P); Check("P carries on", !A.race.paused); yield return Hold(.05f, Key.Escape); Check("Esc pauses", A.race.paused); yield return Hold(.05f, Key.Escape); Check("Esc carries on", !A.race.paused);
            string box = s.boxReq; yield return Pad(GamepadButton.Start); Check("Menu pauses", A.race.paused); yield return Pad(GamepadButton.East); Check("B carries on, without calling the pits", !A.race.paused && s.boxReq == box); yield return Pad(GamepadButton.Start); yield return Pad(GamepadButton.Start); Check("Menu carries on", !A.race.paused); InputSystem.QueueStateEvent(pad, new GamepadState { rightTrigger = 1 }); yield return new WaitForSecondsRealtime(1.5f); Check("hints show the controller", Shows("LB")); yield return Shot("d-pad", 0); InputSystem.QueueStateEvent(pad, new GamepadState());
            yield return Hold(.05f, Key.P); yield return Click("Photo mode"); float d = A.race.photo.dist; InputSystem.QueueStateEvent(mouse, new MouseState { position = new Vector2(Screen.width / 2f, Screen.height / 2f), scroll = new Vector2(0, 120) }); yield return new WaitForSecondsRealtime(.3f); InputSystem.QueueStateEvent(mouse, new MouseState { position = new Vector2(Screen.width / 2f, Screen.height / 2f) }); Check($"wheel zooms in ({d:0.0} to {A.race.photo.dist:0.0} m)", A.race.photo.dist < d); yield return Shot("d-photo", .3f);
            string pics = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyPictures), "PITWALL"); var old = Directory.Exists(pics) ? Directory.GetFiles(pics) : new string[0]; yield return Click("Save photo"); yield return Shot("d-saved", .4f); var now = Directory.Exists(pics) ? Directory.GetFiles(pics).Except(old).ToArray() : new string[0]; Check($"photo saved ({string.Join(", ", now.Select(f => Path.GetFileName(f) + " " + new FileInfo(f).Length / 1024 + " KB"))})", now.Length == 1); foreach (var f in now) File.Delete(f); if (old.Length == 0 && Directory.Exists(pics) && !Directory.EnumerateFileSystemEntries(pics).Any()) Directory.Delete(pics);
            yield return Hold(.05f, Key.Escape); yield return Click("Instant replay"); yield return Shot("d-replay", 1); yield return Hold(.05f, Key.Escape); yield return Click("Exit to setup"); Check("left the race", A.race == null);
            var size = new Vector2Int(Screen.width, Screen.height); bool full = Desk.Full; yield return Hold(.05f, Key.F11); yield return new WaitForSecondsRealtime(2); Check($"F11 changes full screen: {full} {size.x}x{size.y} to {Desk.Full} {Screen.width}x{Screen.height}", Desk.Full != full); yield return Shot("d-f11", .3f); yield return Hold(.05f, Key.F11); yield return new WaitForSecondsRealtime(2); Check($"and back: {Desk.Full} {Screen.width}x{Screen.height}", Desk.Full == full); if (!full) Screen.SetResolution(size.x, size.y, FullScreenMode.Windowed);
            Debug.Log($"PW desk finished, {wrong} wrong"); Restore(); Quit();
        }

        IEnumerator Apes(float seconds)
        {
            Keep(); Monkey = true; UnityEngine.Random.InitState(7); screen = InputSystem.AddDevice<Touchscreen>(); yield return new WaitForSecondsRealtime(1.5f); float t0 = Time.realtimeSinceStartup; int taps = 0, races = 0, shots = 0; bool was = false; var seen = new HashSet<string>();
            while (Time.realtimeSinceStartup - t0 < seconds)
            {
                var all = A.safe.panel.visualTree.Query(className: "tap").ToList().Where(e => e.worldBound.width > 0 && e.enabledInHierarchy).ToList(); float r = UnityEngine.Random.value; Vector2 p = new(UnityEngine.Random.value * Screen.width, UnityEngine.Random.value * Screen.height), to = p; float hold = .06f;
                if (r < .72f && all.Count > 0) { var e = all[UnityEngine.Random.Range(0, all.Count)]; float k = Screen.height / e.panel.visualTree.worldBound.height; var c = e.worldBound.center * k; to = p = new Vector2(c.x, Screen.height - c.y); var l = e.Q<Label>(); seen.Add(l != null ? l.text : "icon"); } else if (r < .9f) { to = p + UnityEngine.Random.insideUnitCircle * Screen.height * .4f; hold = .25f; }
                if (r > .97f && A.race != null) A.PauseBack(); else { Send(3, UnityEngine.InputSystem.TouchPhase.Began, p); yield return new WaitForSecondsRealtime(hold / 2); if (to != p) Send(3, UnityEngine.InputSystem.TouchPhase.Moved, to); yield return new WaitForSecondsRealtime(hold / 2); Up(3); taps++; }
                bool now = A.race is { ready: true }; if (now && !was) races++; was = now; if (Time.realtimeSinceStartup - t0 > (shots + 1) * seconds / 6) yield return Shot("ape-" + shots++, 0); yield return new WaitForSecondsRealtime(.12f);
            }
            Debug.Log($"PW monkey {taps} taps, {races} races opened, {seen.Count} different buttons"); Monkey = false; A.Home(); yield return Shot("ape-home", 1); Restore(); Quit();
        }

        // ---------- leave the player's progress as it was ----------
        static IEnumerable<string> Keys() => new[] { "drive", "learn-at", "react", "quiz", "sound" }.Concat(Content.I.tracks.SelectMany(t => new[] { "best2-" + t.id }.Concat(Enum.GetNames(typeof(Mode)).Select(m => $"medal-{t.id}-{m}")))).Concat(Content.I.challenges.Select(c => "done-ch-" + c.id)).Concat(Learn.Chapters.Select(c => "done-" + c.id));
        static string Spare => Path.Combine(Application.persistentDataPath, Application.isMobilePlatform ? "spare" : "spare" + System.Diagnostics.Process.GetCurrentProcess().Id);      // on the PC several test runs may go at once
        /// <summary>PC test runs side by side share one save folder: only one at a time may copy or put back</summary>
        static FileStream Alone() { if (Application.isMobilePlatform) return null; for (int n = 0; ; n++) try { return File.Open(Path.Combine(Application.persistentDataPath, "saves.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); } catch (IOException) when (n < 200) { System.Threading.Thread.Sleep(50); } }
        static void Keep() { using (Alone()) KeepAll(); }
        static void Restore() { using (Alone()) RestoreAll(); }
        static void KeepAll()
        {
            InputSystem.settings.backgroundBehavior = InputSettings.BackgroundBehavior.IgnoreFocus;      // another window in front must not cut off the simulated controls
            if (Directory.Exists(Spare)) RestoreAll(); Directory.CreateDirectory(Spare); foreach (var g in Directory.GetFiles(Application.persistentDataPath, "ghost-*.bin")) File.Copy(g, Path.Combine(Spare, Path.GetFileName(g)), true);
            var v = new List<string>(); foreach (var k in Keys()) if (PlayerPrefs.HasKey(k)) { string s = PlayerPrefs.GetString(k, "\u0001"); if (s != "\u0001") v.Add("s" + k + "\t" + s); else { int i = PlayerPrefs.GetInt(k, int.MinValue); v.Add(i != int.MinValue ? "i" + k + "\t" + i : "f" + k + "\t" + PlayerPrefs.GetFloat(k).ToString("R", System.Globalization.CultureInfo.InvariantCulture)); } } File.WriteAllLines(Path.Combine(Spare, "prefs.txt"), v); Debug.Log($"PW kept {v.Count} saved values");
        }
        static void RestoreAll()
        {
            foreach (var k in Keys()) PlayerPrefs.DeleteKey(k); foreach (var l in File.ReadAllLines(Path.Combine(Spare, "prefs.txt"))) { var p = l.Substring(1).Split('\t', 2); if (l[0] == 's') PlayerPrefs.SetString(p[0], p[1]); else if (l[0] == 'i') PlayerPrefs.SetInt(p[0], int.Parse(p[1])); else PlayerPrefs.SetFloat(p[0], float.Parse(p[1], System.Globalization.CultureInfo.InvariantCulture)); } PlayerPrefs.Save();
            foreach (var g in Directory.GetFiles(Application.persistentDataPath, "ghost-*.bin")) if (!File.Exists(Path.Combine(Spare, Path.GetFileName(g)))) File.Delete(g); foreach (var g in Directory.GetFiles(Spare, "ghost-*.bin")) { var to = Path.Combine(Application.persistentDataPath, Path.GetFileName(g)); if (!File.Exists(to) || !File.ReadAllBytes(g).SequenceEqual(File.ReadAllBytes(to))) File.Copy(g, to, true); }      // unchanged ones stay: another test run may be reading them
            Directory.Delete(Spare, true); Debug.Log("PW saved values put back");
        }
    }
}
