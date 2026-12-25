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
        /// <summary>a beginner with slow thumbs: full arrows a quarter of a second late, gas always down; steers along the road in Easy, along the coloured line in Rookie and Pro, and brakes there when the corner looks too fast</summary>
        IEnumerator AllNovices(int from, int to, int laps)
        {
            Keep(); if (Arg("ramp") is { } ramp) { var q = System.Array.ConvertAll(ramp.Split('/'), x => float.Parse(x, System.Globalization.CultureInfo.InvariantCulture)); (Sim.Quick, Sim.Calm) = (q[0], q[1]); }
            int rivals = (int)Num(Arg("rivals") ?? "0", 0); float early = .45f, share = 1, gap = .2f; if (Arg("early") is { } ea) { var q = System.Array.ConvertAll(ea.Split('/'), x => float.Parse(x, System.Globalization.CultureInfo.InvariantCulture)); (early, share, gap) = (q[0], q[1], q[2]); } bool tap = Arg("tap") != null;
            for (int i = from; i <= to; i++)
            {
                yield return Circuit(i); var T = A.race.sim.T;
                foreach (Mode m in System.Enum.GetValues(typeof(Mode))) foreach (var wx in new[] { "dry", "wet" })
                {
                    if (Arg("only") is { } only && !only.Contains(m + "-" + wx)) continue; var o = Store.Opt.Copy(); o.mode = m; o.weather = wx; o.laps = laps; o.tyre = wx == "wet" ? "W" : "M"; o.rivals = rivals; var s = new Sim(T, o, null, false); if (rivals > 0) s.rivals = new Rivals(s, rivals); s.Restart();
                    if (Arg("aid") is { } aid) { var q = System.Array.ConvertAll(aid.Split('/'), x => float.Parse(x, System.Globalization.CultureInfo.InvariantCulture)); (s.V.tc, s.V.abs, s.V.esc, s.V.align, s.V.trail, s.V.calm) = (q[0], q[1], q[2], q[3], q[4], q[5]); }
                    var late = new Queue<(float t, int steer, bool brake, bool lift)>(); (int steer, bool brake, bool lift) hand = default; float t = 0, still = 0, nose = 0, off = 0, after = 0; int spins = 0, resets = 0, trouble = 0, seen = 0; bool was = false; var last = new Queue<string>();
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
                            P.thr = hand.brake || hand.lift ? 0 : 1; P.brk = hand.brake ? 1 : 0; P.steer = hand.steer; nose = Mathf.Max(nose, c.v > 8 ? Mathf.Abs(c.beta) : 0); if (Mathf.Abs(s.lat) > T.halfW + 1) off += Tock; if (s.spinning && !was) spins++; was = s.spinning; still = c.v < 2 ? still + Tock : 0; if (still > 5) { s.Respawn(); still = 0; resets++; }
                        }
                        s.input = P; s.Tick(Tock);
                        if (Arg("trace") != null && s.phase == Phase.Race && (int)(t / Tock) % 6 == 0)
                        {
                            last.Enqueue($"{s.idx * T.ds:0}m v{s.car.v * 3.6f:0}/{s.refVp[s.idx] * 3.6f:0} lat{s.lat:0.0}/{T.line.off[s.idx]:0.0} press{hand.steer} {(hand.brake ? "BRAKE" : "gas")} st{s.V.steer:0.00} th{s.V.thr:0.0} br{s.V.brk:0.0} b{s.car.beta * 57.3f:0.0} yaw{s.V.r:0.00} r{s.V.W[0].rho:0.0},{s.V.W[1].rho:0.0},{s.V.W[2].rho:0.0},{s.V.W[3].rho:0.0} g{Mathf.Abs(s.V.ay) / 9.81f:0.0}/{s.perf.Turn(s.car.v) / 9.81f:0.0} T{s.temp:0}"); if (last.Count > (int)Num(Arg("trace"), 14)) last.Dequeue();
                            int now = s.limits + s.wallHits + spins + resets; if (now > seen && trouble < 6 && s.raceT > after) { trouble++; after = s.raceT + 6; Debug.Log($"PW trouble {T.info.id} {m} lap {s.lap} {s.raceT:0.0} s: walls {s.wallHits} limits {s.limits} spins {spins}\n  " + string.Join("\n  ", last)); } seen = now;
                        }
                    }
                    Debug.Log($"PW novice {T.info.id} {m} {wx} {(s.phase == Phase.Done ? "" : "NOT FINISHED ")}{string.Join(" ", s.laps.Select(l => U.Time(l.t) + (l.valid ? "" : "x") + (l.medal >= 0 ? "m" + l.medal : "")))} walls {s.wallHits} limits {s.limits} spins {spins} resets {resets} off {off:0.0} s nose {nose * Mathf.Rad2Deg:0} deg worn {s.wear:0.00} place {(s.rivals != null ? s.rivals.Result().FindIndex(q => q.you) + 1 : 0)}"); yield return null;
                }
            }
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
