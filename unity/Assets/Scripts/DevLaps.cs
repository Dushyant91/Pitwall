using System.Collections;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;

namespace Pitwall
{
    /// <summary>Test builds only: whole races worked out as fast as the processor allows, without drawing them.
    ///   laps:(first circuit):(last circuit):(laps)   a good driver alone in every mode, dry and wet: lap times (the medals come from these), walls, track limits, spins, tyres
    ///     -only Pro-wet,Rookie-wet; -aid tc/abs/esc/align/trail/calm; -trace 1 shows what led to the first mistakes
    ///   novices:(first circuit):(last circuit):(laps) a clumsy beginner on the arrow buttons; -rivals 9; -ramp quick/calm; -early (seconds it looks ahead for braking)/(share of the ideal speed)/(reaction time); -tap 1: an average player instead, who taps the arrows
    ///   races:(first circuit):(last circuit):(laps)  the demo driver among nine opponents in every mode: places, contacts, times</summary>
    public partial class DevTour
    {
        const float Tock = 1 / 60f;
        IEnumerator Circuit(int i) { var o = Store.Opt; o.track = i; o.laps = 3; o.rivals = 0; o.weather = "dry"; o.gfx = 0; A.Drive(null); yield return Ready(); A.race.paused = true; }
        IEnumerator AllLaps(int from, int to, int laps)
        {
            Keep(); for (int i = from; i <= to; i++)
            {
                yield return Circuit(i); var T = A.race.sim.T;
                foreach (Mode m in System.Enum.GetValues(typeof(Mode))) foreach (var wx in new[] { "dry", "wet" })
                {
                    if (Arg("only") is { } only && !only.Contains(m + "-" + wx)) continue;
                    var o = Store.Opt.Copy(); o.mode = m; o.weather = wx; o.laps = laps; o.tyre = wx == "wet" ? "W" : "M"; var s = new Sim(T, o, null, false); s.Restart(); var bot = new Pilot(); bot.Find(T.line, s.V.x, s.V.z, true); float t = 0, nose = 0, hot = 0, out_ = 0, react = 0; int spins = 0, trouble = 0; bool was = false; var last = new Queue<string>(); float after = 0; if (Arg("aid") is { } aid) { var q = System.Array.ConvertAll(aid.Split('/'), x => float.Parse(x, System.Globalization.CultureInfo.InvariantCulture)); (s.V.tc, s.V.abs, s.V.esc, s.V.align, s.V.trail, s.V.calm) = (q[0], q[1], q[2], q[3], q[4], q[5]); }
                    while (s.phase != Phase.Done && (t += Tock) < Mathf.Min(900, laps * 260))
                    {
                        var P = new Controls(); if (s.phase == Phase.Race && (react += Tock) > .25f)
                        {
                            var q = bot.Drive(s.V, T.line, s.refVp, s.perf, Tock, s.Shy(s.idx), 1 - Mathf.Sqrt(s.TyreGrip() / s.refGrip) + .01f); P.steer = Mathf.Clamp(q.steer, -1, 1); P.thr = m == Mode.Easy ? 1 : q.thr; P.brk = m == Mode.Easy ? 0 : q.brk;
                            nose = Mathf.Max(nose, s.car.v > 8 ? Mathf.Abs(s.car.beta) : 0); hot = Mathf.Max(hot, s.temp); if (Mathf.Abs(s.lat) > T.halfW + 1) out_ += Tock; if (s.spinning && !was) spins++; was = s.spinning;
                        }
                        int bad0 = s.limits + s.wallHits + (s.spinning ? 1 : 0); s.input = P; s.Tick(Tock); if (s.phase == Phase.Race && (int)(t / Tock) % 6 == 0) { last.Enqueue($"{s.idx * T.ds:0}m v{s.car.v * 3.6f:0}/{s.refVp[s.idx] * 3.6f:0} lat{s.lat:0.0}/{T.line.off[s.idx]:0.0} st{P.steer:0.00} th{P.thr:0.0} br{P.brk:0.0} b{s.car.beta * 57.3f:0.0} r{s.V.W[0].rho:0.0},{s.V.W[1].rho:0.0},{s.V.W[2].rho:0.0},{s.V.W[3].rho:0.0} k{s.V.W[0].kap:0.00},{s.V.W[2].kap:0.00} T{s.temp:0}"); if (last.Count > (int)Num(Arg("trace") ?? "14", 14)) last.Dequeue(); }
                        if (trouble < 2 && s.limits + s.wallHits + (s.spinning ? 1 : 0) > bad0 && s.raceT > after) { trouble++; after = s.raceT + 8; if (Arg("trace") != null) Debug.Log($"PW trouble {T.info.id} {m} {wx} lap {s.lap} {s.raceT:0.0} s\n  " + string.Join("\n  ", last)); }
                    }
                    Debug.Log($"PW laps {T.info.id} {m} {wx} {(s.phase == Phase.Done ? "" : "NOT FINISHED ")}times {string.Join(" ", s.laps.Select(l => (l.t - l.pen).ToString("0.00", System.Globalization.CultureInfo.InvariantCulture)))} walls {s.wallHits} limits {s.limits} spins {spins} off {out_:0.0} s nose {nose * Mathf.Rad2Deg:0} deg tyres {hot:0} C worn {s.wear:0.00} battery {s.car.ers:0.00} top {s.topSpeed * 3.6f:0}"); yield return null;
                }
            }
            Restore(); Quit();
        }
        static void Feel() { if (Arg("pro") is { } pro) { var q = System.Array.ConvertAll(pro.Split('/'), x => float.Parse(x, System.Globalization.CultureInfo.InvariantCulture)); (Aid.ProHelp, Aid.ProYield, Aid.ProLift, Aid.ProQuick) = (q[0], q[1], q[2], q[3] > 0); } Sim.Watch = Arg("watch") != null ? new() : null; Aid.Knock = Num(Arg("knock") ?? "", Aid.Knock); Aid.Rescue = Num(Arg("rescue") ?? "", Aid.Rescue); if (Arg("feel") is { } feel) { var q = System.Array.ConvertAll(feel.Split('/'), x => float.Parse(x, System.Globalization.CultureInfo.InvariantCulture)); (Aid.Hold, Aid.Rate, Aid.Soft, Aid.Bite, Vehicle.Press) = (q[0], q[1], q[2], q[3], q[4]); Aid.BiteWet = q.Length > 5 ? q[5] : q[3]; } }
        /// <summary>how far the car needs to stop on the start straight, with the BRAKE button held and no steering</summary>
        IEnumerator AllStops(int circuit)
        {
            Keep(); Feel(); yield return Circuit(circuit); var T = A.race.sim.T;
            foreach (Mode m in System.Enum.GetValues(typeof(Mode))) foreach (var tyre in new[] { "M", "I", "W" }) foreach (var from in new[] { 130f, 220f })
            {
                var o = Store.Opt.Copy(); o.mode = m; o.weather = tyre == "M" ? "dry" : "wet"; o.laps = 1; o.tyre = tyre; o.rivals = 0; var s = new Sim(T, o, null, false); s.Restart(); float t = 0, stop = -1, way = 0, was = 0, half = 0; string end = "never got there";
                while ((t += Tock) < 40) { float v = s.car.v * 3.6f; if (s.phase == Phase.Race && stop < 0 && v >= from) (stop, was) = (t, v); if (stop >= 0) { way += s.car.v * Tock; if (half == 0 && v < from / 2) half = t - stop; if (v < 8) { end = $"stopped after {t - stop:0.00} s and {way:0} m, half the speed after {half:0.00} s, {(was - v) / 3.6f / (t - stop) / 9.81f:0.0} g on average, {s.lat:0.0} m from the middle"; break; } } s.input = new Controls { digital = true, buttons = true, thr = stop < 0 ? 1 : 0, brk = stop < 0 ? 0 : 1 }; s.Tick(Tock); }
                Debug.Log($"PW stop {m} {tyre} from {was:0} km/h: {end}");
            }
            Restore(); Quit();
        }
        /// <summary>holds:(circuit) -log (file): every long press of a real drive, taken from the "PW press" notes in a phone's log, pressed again at the same place and speed; then the same presses on a straight at several speeds</summary>
        IEnumerator AllHolds(int circuit)
        {
            Keep(); Feel(); if (Arg("sure") is { } sure) { var q = System.Array.ConvertAll(sure.Split('/'), x => float.Parse(x, System.Globalization.CultureInfo.InvariantCulture)); (Aid.Corner, Aid.CornerWet, Aid.Mix, Aid.Help) = (q[0], q[1], q[2], q[3]); if (q.Length > 4) Aid.Lift = q[4]; if (q.Length > 5) Aid.Trust = q[5]; if (q.Length > 6) Aid.Yield = q[6]; if (q.Length > 7) Aid.Edge = q[7]; }
            yield return Circuit(circuit); var T = A.race.sim.T; var ci = System.Globalization.CultureInfo.InvariantCulture; var ev = new List<(string k, float t, float v, float s, float x)>();
            foreach (var l in System.IO.File.ReadAllLines(Arg("log"))) { if (l.Contains("PW loaded")) ev.Clear(); var m = System.Text.RegularExpressions.Regex.Match(l, @"PW press ?(.*?) at ([\d.]+) s, (-?\d+) km/h, (-?\d+) m, side (-?[\d.]+)"); if (m.Success) ev.Add((m.Groups[1].Value, float.Parse(m.Groups[2].Value, ci), float.Parse(m.Groups[3].Value, ci), float.Parse(m.Groups[4].Value, ci), float.Parse(m.Groups[5].Value, ci))); }
            (float v, float lat, float brake, int hits, float secs) Press(string k, float v, float at, float x, float secs, Mode mode, string tyre, float side = 0)
            {
                var o = Store.Opt.Copy(); o.mode = mode; o.weather = tyre == "M" ? "dry" : "wet"; o.laps = 3; o.tyre = tyre; o.rivals = 0; var s = new Sim(T, o, null, false); s.Restart(); for (int n = 0; n < 900 && s.phase != Phase.Race; n++) { s.input = new Controls { digital = true, buttons = true }; s.Tick(Tock); }
                int i = T.W(Mathf.RoundToInt(at / T.ds)); x = Mathf.Clamp(x, 1.5f - T.halfW, T.halfW - 1.5f); s.temp = 65; s.Put(T.px[i] + T.nx[i] * x, T.pz[i] + T.nz[i] * x, T.Heading(i) - Mathf.Clamp(side / (v / 3.6f), -.15f, .15f)); s.V.u = v / 3.6f; for (int q = 0; q < 4; q++) s.V.W[q].w = s.V.u / s.V.W[q].r; s.V.gear = Vehicle.Revs(s.V.u).gear;
                float t = 0; for (; t < secs; t += Tock) { s.input = new Controls { digital = true, buttons = true, steer = k.Contains("left") ? 1 : k.Contains("right") ? -1 : 0, thr = k.Contains("gas") ? 1 : 0, brk = k.Contains("brake") ? 1 : 0 }; s.Tick(Tock); if (s.wallHits > 0 || s.car.v < 2) { t += Tock; break; } }
                return (s.car.v * 3.6f, s.lat, (v / 3.6f - s.car.v) / t / 9.81f, s.wallHits, t);
            }
            for (int n = 0; n + 1 < ev.Count; n++) { var e = ev[n]; float d = ev[n + 1].t - e.t; if (d < .45f || !(e.k.Contains("brake") || e.k.Contains("left") || e.k.Contains("right")) || e.v < 60) continue; float gap = n > 0 ? e.t - ev[n - 1].t : 9; var r = Press(e.k, e.v, e.s, e.x, d, Mode.Rookie, "I", gap < .7f ? (e.x - ev[n - 1].x) / gap : 0); Debug.Log($"PW hold {e.k,-12} {d:0.0} s at {e.s,4:0} m from {e.v,3:0} km/h: you {ev[n + 1].v,3:0} km/h, side {e.x,5:0.0} to {ev[n + 1].x,5:0.0} | again {r.v,3:0} km/h, side {r.lat,5:0.0}, {r.brake,4:0.0} g{(r.hits > 0 ? $", wall after {r.secs:0.0} s" : "")}"); }
            float at0 = Num(Arg("at") ?? "2150", 2150); foreach (var (mode, tyre) in new[] { (Mode.Rookie, "I"), (Mode.Rookie, "M"), (Mode.Easy, "I"), (Mode.Pro, "M") }) foreach (float v in new[] { 100f, 160, 220, 290 })
            { var a = Press("brake", v, at0, 0, 1, mode, tyre); var b = Press("left brake", v, at0, 4, 1, mode, tyre); var c = Press("left gas", v, at0, 5, 1, mode, tyre); var e = Press("right gas", v, at0, -5, 1, mode, tyre); Debug.Log($"PW press {mode} {tyre} {v:0} km/h for 1 s: brake {a.brake:0.0} g | brake with left {b.brake:0.0} g and {4 - b.lat:0.0} m over | gas with left {5 - c.lat:0.0} m, with right {e.lat + 5:0.0} m over"); }
            Restore(); Quit();
        }
        /// <summary>brakes:(circuit) on a straight: how well the car turns while it brakes, against turning alone; brake first or arrow first; from one arrow to the other on the brakes; letting go of one of the two; and how soon each press is felt</summary>
        IEnumerator AllBrakes(int circuit)
        {
            Keep(); Feel(); Aid.Yield = Num(Arg("yield") ?? "", Aid.Yield); yield return Circuit(circuit); var T = A.race.sim.T; float at = Num(Arg("at") ?? "2150", 2150);
            void Run(string name, Mode mode, string tyre, float v, System.Func<float, (int st, float b, float g)> hands, float secs, float hit = 0, float askew = 0)
            {
                var o = Store.Opt.Copy(); o.mode = mode; o.weather = tyre == "M" ? "dry" : "wet"; o.laps = 3; o.tyre = tyre; o.rivals = 0; var s = new Sim(T, o, null, false); s.Restart(); for (int n = 0; n < 900 && s.phase != Phase.Race; n++) { s.input = new Controls { digital = true, buttons = true }; s.Tick(Tock); }
                int i = T.W(Mathf.RoundToInt(at / T.ds)); s.temp = 65; s.Put(T.px[i], T.pz[i], T.Heading(i)); s.V.u = v / 3.6f; for (int q = 0; q < 4; q++) s.V.W[q].w = s.V.u / s.V.W[q].r; s.V.gear = Vehicle.Revs(s.V.u).gear;
                float back = -1, h0 = s.V.h, brakeAt = -1, turnAt = -1, nose = 0, lock_ = 0, gx = 0, gy = 0; string line = ""; bool rev = false; int k = 0;
                for (float t = 0; t < secs; t += Tock, k++)
                {
                    var (st, b, g) = hands(t); s.input = new Controls { digital = true, buttons = true, steer = st, brk = b, thr = g }; if (k == 0 && askew != 0) { if (Arg("hurt") is { } hurt) s.DamageWing(hurt == "right", .7f); float a = askew / 57.3f, all = s.V.u; s.V.h -= a; s.V.u = all * Mathf.Cos(a); s.V.w = all * Mathf.Sin(a); } if (k > 0 && askew != 0 && back < 0 && Mathf.Abs(s.car.beta) < .1f) back = t; if (k == 24) s.V.Knock(-2.4f * (mode == Mode.Pro ? 1 : Aid.Knock), 0, 0, hit * Vehicle.Mass); s.Tick(Tock); gx = -s.V.ax / 9.81f; gy = s.V.ay / 9.81f; if (brakeAt < 0 && gx > 1) brakeAt = t + Tock; if (turnAt < 0 && Mathf.Abs(gy) > 1) turnAt = t + Tock; if (s.car.v > 8) nose = Mathf.Max(nose, Mathf.Abs(s.car.beta) * 57.3f); lock_ = Mathf.Max(lock_, s.lockUp); rev |= s.rev;
                    if (k % 12 == 11) line += $" {s.car.v * 3.6f:0}/{gx:0.0}/{gy:0.0}/{U.Wrap(s.V.h - h0) * 57.3f:0}" + (Arg("drift") != null ? $"/slide{s.car.beta * 57.3f:0}{(Mathf.Abs(s.lat) > T.halfW + 1 ? "off" : "")}" : "");
                }
                Debug.Log($"PW brakes {mode} {tyre} {v:0} {name,-26} brake felt {brakeAt:0.00} s, turn felt {turnAt:0.00} s, nose {nose:0} deg, locked {lock_:0.0}, moved {-s.lat:0.0} m{(askew != 0 ? $", straight after {back:0.00} s" : "")}{(s.wallHits > 0 ? " WALL" : "")}{(s.spinning ? " SPIN" : "")}{(rev ? " reversing" : "")} | every .2 s km/h, g slowing, g left, degrees left:{line}");
            }
            if (Arg("drift") != null)
            {   // full power and an arrow held in a slow corner: the tail must still come round in Pro, and stay out
                foreach (var tyre in new[] { "M", "I" }) foreach (float v in new[] { 60f, 80, 100, 130 }) { Run("drift: arrow and gas held", Mode.Pro, tyre, v, t => (1, 0, 1), 2.4f); Run("tap .25 s on the gas", Mode.Pro, tyre, v, t => (t < .25f ? 1 : 0, 0, 1), 1.6f); }
                Restore(); Quit(); yield break;
            }
            foreach (var (mode, tyre) in new[] { (Mode.Rookie, "I"), (Mode.Rookie, "M"), (Mode.Pro, "I") }) foreach (float v in new[] { 100f, 180, 280 })
            {
                Run("arrow alone", mode, tyre, v, t => (1, 0, 0), 1.2f); Run("arrow and gas", mode, tyre, v, t => (1, 0, 1), 1.2f); Run("brake and arrow at once", mode, tyre, v, t => (1, 1, 0), 1.2f); Run("brake, arrow .4 s later", mode, tyre, v, t => (t < .4f ? 0 : 1, 1, 0), 1.6f); Run("arrow, brake .4 s later", mode, tyre, v, t => (1, t < .4f ? 0 : 1, 0), 1.6f);
                Run("left to right on the brake", mode, tyre, v, t => (t < .5f ? 1 : -1, 1, 0), 1.4f); Run("brake let go, arrow stays", mode, tyre, v, t => (1, t < .6f ? 1 : 0, 0), 1.4f); Run("arrow let go, brake stays", mode, tyre, v, t => (t < .6f ? 1 : 0, 1, 0), 1.4f);
            }
            foreach (float v in new[] { 120f, 180, 250 }) foreach (float hit in new[] { -2f, -3, -4, -5 }) { Run($"hit {-hit} m/s, arrow and gas", Mode.Rookie, "I", v, t => (1, 0, 1), 1.6f, hit); Run($"hit {-hit} m/s, arrow and brake", Mode.Rookie, "I", v, t => (1, 1, 0), 1.6f, hit); }
            foreach (float v in new[] { 110f, 155, 220 }) foreach (float a in new[] { 20f, 28, 38 }) { Run($"{a} deg askew, arrow, gas", Mode.Rookie, Arg("on") ?? "I", v, t => (1, 0, 1), 1.6f, 0, a); Run($"{a} deg askew, arrow, brake", Mode.Rookie, Arg("on") ?? "I", v, t => (1, 1, 0), 1.6f, 0, a); Run($"{a} deg askew, gas", Mode.Rookie, Arg("on") ?? "I", v, t => (0, 0, 1), 1.6f, 0, a); }
            Run("brake held to a stop", Mode.Rookie, "I", 100, t => (0, 1, 0), 3); Run("brake and arrow to a stop", Mode.Rookie, "I", 100, t => (1, 1, 0), 3); Restore(); Quit();
        }
        /// <summary>a beginner with slow thumbs: full arrows a quarter of a second late, gas always down; steers along the road in Easy, along the coloured line in Rookie and Pro, and brakes there when the corner looks too fast</summary>
        IEnumerator AllNovices(int from, int to, int laps)
        {
            Keep(); Aid.Help = Num(Arg("help") ?? "", Aid.Help); Feel(); if (Arg("sure") is { } sure) { var q = System.Array.ConvertAll(sure.Split('/'), x => float.Parse(x, System.Globalization.CultureInfo.InvariantCulture)); (Aid.Corner, Aid.CornerWet, Aid.Mix, Aid.Help) = (q[0], q[1], q[2], q[3]); if (q.Length > 4) Aid.Lift = q[4]; if (q.Length > 5) Aid.Trust = q[5]; if (q.Length > 6) Aid.Yield = q[6]; if (q.Length > 7) Aid.Edge = q[7]; } float sumOff = 0, sumT = 0; int sumLim = 0, sumWall = 0, sumSpin = 0, sumBack = 0, sumN = 0; float thumb = Num(Arg("thumb") ?? "0.08", .08f);
            int rivals = (int)Num(Arg("rivals") ?? "0", 0); float early = .45f, share = 1, gap = .2f; if (Arg("early") is { } ea) { var q = System.Array.ConvertAll(ea.Split('/'), x => float.Parse(x, System.Globalization.CultureInfo.InvariantCulture)); (early, share, gap) = (q[0], q[1], q[2]); } bool tap = Arg("tap") != null;
            for (int i = from; i <= to; i++)
            {
                yield return Circuit(i); var T = A.race.sim.T;
                foreach (Mode m in System.Enum.GetValues(typeof(Mode))) foreach (var wx in new[] { "dry", "wet" })
                {
                    if (Arg("only") is { } only && !only.Contains(m + "-" + wx)) continue; var o = Store.Opt.Copy(); o.mode = m; o.weather = wx; o.laps = laps; o.tyre = Arg("tyre") ?? (wx == "wet" ? "W" : "M"); o.rivals = rivals; var s = new Sim(T, o, null, false); if (rivals > 0) s.rivals = new Rivals(s, rivals); s.Restart();
                    if (Arg("aid") is { } aid) { var q = System.Array.ConvertAll(aid.Split('/'), x => float.Parse(x, System.Globalization.CultureInfo.InvariantCulture)); (s.V.tc, s.V.abs, s.V.esc, s.V.align, s.V.trail, s.V.calm) = (q[0], q[1], q[2], q[3], q[4], q[5]); }
                    var late = new Queue<(float t, int steer, bool brake, bool lift)>(); int now0 = 0; float since = 0; (int steer, bool brake, bool lift) hand = default; float t = 0, still = 0, nose = 0, off = 0, after = 0; int spins = 0, resets = 0, trouble = 0, seen = 0; bool was = false; var last = new Queue<string>();
                    while (s.phase != Phase.Done && (t += Tock) < laps * 260)
                    {
                        var P = new Controls { digital = true, buttons = true }; var c = s.car; if (s.phase == Phase.Race)
                        {
                            int j = T.W(s.idx + Mathf.RoundToInt((9 + c.v * .75f) / T.ds)); bool ribbon = m != Mode.Easy; float want = U.Wrap(Mathf.Atan2((ribbon ? T.line.x[j] : T.px[j]) - c.x, (ribbon ? T.line.z[j] : T.pz[j]) - c.z) - (c.h - c.beta)); int st = Mathf.Abs(want) < .025f ? 0 : want > 0 ? 1 : -1;
                            if (tap)
                            {   // an average player: knows which wheel angle the corner needs, taps the arrow until the wheel is there and lets go again
                                var L = T.line; int at = s.idx, a2 = T.W(at + Mathf.RoundToInt(c.v * (.12f + gap) / T.ds)); float hd = L.head[at], err = -((c.x - L.x[at]) * Mathf.Cos(hd) - (c.z - L.z[at]) * Mathf.Sin(hd)), psi = U.Wrap(c.h - c.beta - hd), ld = 10 + .6f * c.v, kc = L.k[a2] + 2 * err / (ld * ld) - 2 * Mathf.Sin(psi) / ld, ask = c.v * c.v * kc / Mathf.Max(6, s.perf.Turn(c.v));
                                st = ask > .14f && ask > c.steer - .05f ? 1 : ask < -.14f && ask < c.steer + .05f ? -1 : 0; if (c.beta * st > 0 && Mathf.Abs(c.beta) > .2f) st = 0;      // and lets go when the tail steps out
                            }
                            bool br = ribbon && c.v * (1 + s.Worn) > s.guide[T.W(s.idx + Mathf.RoundToInt(c.v * early / T.ds))] * share;
                            bool lift = tap && ribbon && c.v > 12 && Mathf.Abs(c.beta) > .24f && Mathf.Abs(c.beta) < 1.3f || tap && ribbon && c.v > 12 && Mathf.Abs(s.lat) < T.halfW + 1.5f && Mathf.Abs(s.lat + s.Pace().side * .45f) > T.halfW - .4f;      // sees the edge of the road coming
                            late.Enqueue((s.raceT + gap, st, br, lift)); while (late.Count > 0 && late.Peek().t <= s.raceT) { var q = late.Dequeue(); hand = (q.steer, q.brake, q.lift); }
                            if (hand.steer != now0 && s.raceT - since >= thumb) { now0 = hand.steer; since = s.raceT; }      // a thumb cannot tap faster than this
                            P.thr = hand.brake || hand.lift ? 0 : 1; P.brk = hand.brake ? 1 : 0; P.steer = now0; nose = Mathf.Max(nose, c.v > 8 ? Mathf.Abs(c.beta) : 0); if (Mathf.Abs(s.lat) > T.halfW + 1) off += Tock; if (s.spinning && !was) spins++; was = s.spinning; still = c.v < 2 ? still + Tock : 0; if (still > 5) { s.Respawn(); still = 0; resets++; }
                        }
                        s.input = P; s.Tick(Tock);
                        if (Arg("trace") != null && s.phase == Phase.Race && (int)(t / Tock) % 6 == 0)
                        {
                            last.Enqueue($"{s.idx * T.ds:0}m v{s.car.v * 3.6f:0}/{s.refVp[s.idx] * 3.6f:0} lat{s.lat:0.0}/{T.line.off[s.idx]:0.0} press{hand.steer} {(hand.brake ? "BRAKE" : "gas")} st{s.V.steer:0.00} th{s.V.thr:0.0} br{s.V.brk:0.0} b{s.car.beta * 57.3f:0.0} yaw{s.V.r:0.00} r{s.V.W[0].rho:0.0},{s.V.W[1].rho:0.0},{s.V.W[2].rho:0.0},{s.V.W[3].rho:0.0} g{Mathf.Abs(s.V.ay) / 9.81f:0.0}/{s.perf.Turn(s.car.v) / 9.81f:0.0} T{s.temp:0}"); if (last.Count > (int)Num(Arg("trace"), 14)) last.Dequeue();
                            int now = s.limits + s.wallHits + spins + resets; if (now > seen && trouble < 6 && s.raceT > after) { trouble++; after = s.raceT + 6; Debug.Log($"PW trouble {T.info.id} {m} lap {s.lap} {s.raceT:0.0} s: walls {s.wallHits} limits {s.limits} spins {spins}\n  " + string.Join("\n  ", last)); } seen = now;
                        }
                    }
                    Debug.Log($"PW novice {T.info.id} {m} {wx} {(s.phase == Phase.Done ? "" : "NOT FINISHED ")}{string.Join(" ", s.laps.Select(l => U.Time(l.t) + (l.valid ? "" : "x") + (l.medal >= 0 ? "m" + l.medal : "")))} walls {s.wallHits} limits {s.limits} spins {spins} resets {resets} off {off:0.0} s nose {nose * Mathf.Rad2Deg:0} deg worn {s.wear:0.00} place {(s.rivals != null ? s.rivals.Result().FindIndex(q => q.you) + 1 : 0)}"); sumOff += off; sumLim += s.limits; sumWall += s.wallHits; sumSpin += spins; sumBack += resets; sumT += s.laps.Sum(l => l.t); sumN += s.laps.Count; yield return null;
                }
            }
            Debug.Log($"PW novices in all: {sumN} laps, off the road {sumOff / Mathf.Max(1, sumN):0.00} s a lap, limits {sumLim}, walls {sumWall}, spins {sumSpin}, resets {sumBack}, average lap {sumT / Mathf.Max(1, sumN):0.00} s, help {Aid.Help}, thumb {thumb} s, reaction {gap} s{(tap ? ", taps" : "")}");
            Restore(); Quit();
        }
        IEnumerator AllRaces(int from, int to, int laps)
        {
            Keep(); for (int i = from; i <= to; i++)
            {
                yield return Circuit(i); var T = A.race.sim.T;
                foreach (Mode m in System.Enum.GetValues(typeof(Mode)))
                {
                    if (Arg("only") is { } only && !only.Contains(m.ToString())) continue; var last = new Queue<string>(); int trouble = 0, seen = 0; float after = 0;
                    var o = Store.Opt.Copy(); o.mode = m; o.laps = laps; o.rivals = 9; var s = new Sim(T, o, null, true); s.rivals = new Rivals(s, 9); s.Restart(); float t = 0, slow = 0; int spins = 0, hits = 0; bool was = false; var place = new List<int>(); float next = 10; s.Msg = (x, _, _) => { if (x == "CONTACT") hits++; };
                    while (s.phase != Phase.Done && (t += Tock) < 900) {
                        s.input = default; s.Tick(Tock); if (s.spinning && !was) spins++; was = s.spinning;
                        if (Arg("trace") != null && s.phase == Phase.Race && (int)(t / Tock) % 6 == 0)
                        {
                            float y = (s.lap - 1) * T.L + s.Progress(); var near = s.rivals.cars.Where(c => !c.gone && Mathf.Abs(c.s - y) < 25).OrderBy(c => Mathf.Abs(c.s - y)).Take(3).Select(c => $"[{c.s - y:0} {c.lat:0.0} v{c.v * 3.6f:0}]");
                            last.Enqueue($"{s.idx * T.ds:0}m v{s.car.v * 3.6f:0}/{s.refVp[s.idx] * 3.6f:0} lat{s.lat:0.0}/{T.line.off[s.idx]:0.0}+{s.shifted:0.0} st{s.V.steer:0.00} th{s.V.thr:0.0} br{s.V.brk:0.0} b{s.car.beta * 57.3f:0.0} yaw{s.V.r:0.00} {string.Join(" ", near)}"); if (last.Count > (int)Num(Arg("trace"), 14)) last.Dequeue();
                            int now = s.limits + s.wallHits + spins + s.resets; if (now > seen && trouble < 3 && s.raceT > after) { trouble++; after = s.raceT + 8; Debug.Log($"PW trouble {T.info.id} {m} lap {s.lap} {s.raceT:0.0} s: walls {s.wallHits} limits {s.limits} spins {spins}\n  " + string.Join("\n  ", last)); } seen = now;
                        } if (s.phase == Phase.Race && s.raceT > 4 && s.car.v < 5) slow += Tock; if (s.raceT > next) { place.Add(s.rivals.Position); next += 20; } }
                    var r = s.rivals.Result(); var times = s.rivals.cars.Where(c => c.t != null).Select(c => c.t.Value).OrderBy(x => x).ToList();
                    Debug.Log($"PW races {T.info.id} {m} {(s.phase == Phase.Done ? "" : "NOT FINISHED ")}{(s.ai ? "" : "LOST CONTROL ")}demo {string.Join(" ", s.laps.Select(l => l.t.ToString("0.0")))} place {r.FindIndex(q => q.you) + 1} on the way {string.Join("", place)} contacts {hits} walls {s.wallHits} limits {s.limits} spins {spins} resets {s.resets} standing {slow:0.0} s damage {s.dmgL + s.dmgR:0.00} total {s.raceT:0.0}, others done {string.Join(" ", times.Select(x => x.ToString("0.0")))}"); yield return null;
                }
            }
            Restore(); Quit();
        }
    }
}
