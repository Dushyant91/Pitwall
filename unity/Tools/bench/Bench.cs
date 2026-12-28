// Physics test bench: runs the car without Unity. See bench.sh.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using Pitwall;
using static System.MathF;

static class Bench
{
    const float DT = 1 / 480f;
    class Circuit { public string id { get; set; } public float len { get; set; } public string rec { get; set; } public int N { get; set; } public float ds { get; set; } public float L { get; set; } public float halfW { get; set; } public float[] px { get; set; } public float[] pz { get; set; } public float[][] elev { get; set; } public float[] nx, nz, y; }
    static readonly Dictionary<string, (float level, float air)> Wings = Setups.All;

    static void Main(string[] a)
    {
        System.Globalization.CultureInfo.CurrentCulture = System.Globalization.CultureInfo.InvariantCulture; if (Environment.GetEnvironmentVariable("FEEL") is { } feel) { var q = feel.Split('/').Select(float.Parse).ToArray(); (Aid.Hold, Aid.Rate, Aid.Soft, Aid.Bite, Vehicle.Press) = (q[0], q[1], q[2], q[3], q[4]); } string what = a.Length > 0 ? a[0] : "all", dir = Path.GetDirectoryName(typeof(Bench).Assembly.Location);
        if (what is "all" or "line") Straight(); if (what is "all" or "turn") Skidpad(); if (what is "all" or "step") StepSteer(); if (what is "all" or "slide") Slides(); if (what is "all" or "mash") Mash(); if (what is "all" or "thumb") Thumbs(); if (what is "all" or "arrow") Arrows();
        if (what == "trace") Trace(Load(Lines).First(q => q.id == a[1]), a.Length > 2 ? float.Parse(a[2]) : 20);
        if (what == "near") { var c = Load(Lines).First(q => q.id == a[1]); float w = c.halfW - .75f; var L = new RaceLine(c.px, c.pz, c.nx, c.nz, _ => (-w, w)); int m = int.Parse(a[2]) / 3; for (int i = m - 14; i <= m + 14; i++) { int p = i - 1, q = i + 1; float h0 = Atan2(c.px[i] - c.px[p], c.pz[i] - c.pz[p]), h1 = Atan2(c.px[q] - c.px[i], c.pz[q] - c.pz[i]); Console.WriteLine($"{i} mid ({c.px[i]:0.00},{c.pz[i]:0.00}) bend {(h1 - h0) / 3:0.0000} off {L.off[i]:0.00} line bend {L.k[i]:0.0000} step {L.len[i]:0.00}"); } }
        if (what == "ideal") foreach (var c in Load(Lines)) { if (a.Length > 1 && !a[1].Split(',').Contains(c.id)) continue; float w = c.halfW - .75f; var L = new RaceLine(c.px, c.pz, c.nx, c.nz, _ => (-w, w)); var (lv, air) = Wings[c.id]; var car = Car("pro", lv); car.Setup(lv, air); var v = L.Speeds(new Perf(car, 1, 1)); var lows = Enumerable.Range(0, c.N).Where(i => { for (int q = -14; q <= 14; q++) if (v[(i + q + c.N) % c.N] < v[i]) return false; return v[i] < 80; }).Select(i => $"{v[i] * 3.6f:0}"); Console.WriteLine($"{c.id} {L.Time(v):0.0} {string.Join(" ", lows)}"); }
        if (what == "tune2") foreach (var tc in new[] { 1.2f, 1.5f, 1.8f }) foreach (var esc in new[] { .25f, .45f, .7f })
            {
                var o = $"rookie tc {tc:0.00} esc {esc:0.00} "; foreach (var kmh in new[] { 75f, 110f, 150f, 200f }) foreach (var react in new[] { 9f, .35f })
                { var c = Car("rookie"); c.tc = tc; c.esc = esc; var (most, hold, spun, end) = Slide(c, kmh, 1, 1, react); o += $"| {kmh:0} {(react > 1 ? "free" : react.ToString("0.00"))}: {(spun ? "SPUN" : $"{most * 57.3f:0}deg {hold:0.0}s")} "; }
                Console.WriteLine(o);
            }
        if (what == "tune3") foreach (var (mode, tc, esc, align, calm) in new[] { ("easy", 1.4f, .9f, .95f, .13f), ("easy", 1.5f, .85f, .95f, .12f), ("easy", 1.6f, .7f, .95f, .12f), ("rookie", 1.7f, .4f, .9f, .1f), ("rookie", 1.8f, .4f, .9f, .1f), ("rookie", 1.9f, .4f, .9f, .1f), ("rookie", 1.8f, .4f, .95f, .1f), ("rookie", 2f, .4f, .95f, .1f), ("rookie", 2f, .45f, .9f, .1f), ("rookie", 2.2f, .5f, .95f, .1f) })
            {
                var o = $"{mode,-6} tc {tc:0.00} esc {esc:0.00} calm {calm:0.00} "; foreach (var kmh in new[] { 60f, 90f, 130f, 180f }) foreach (var react in new[] { 9f, .35f })
                { var c = Car(mode); c.tc = tc; c.esc = esc; c.align = align; c.calm = calm; var (most, hold, spun, end) = Slide(c, kmh, 1, 1, react); o += $"| {kmh:0} {(react > 1 ? "free" : react.ToString("0.00"))}: {(spun ? "SPUN" : $"{most * 57.3f:0}deg {hold:0.0}s {end * 3.6f:0}")} "; }
                Console.WriteLine(o);
            }
        if (what == "launch") foreach (var mode in new[] { "pro", "rookie", "easy" }) foreach (var b in new[] { false, true })
            {
                var c = Car(mode); c.buttons = b; var o = $"{mode,-6} {(b ? "button " : "trigger")} rear tyres slide (m/s) at"; float next = .1f; Run(c, 4, t => new Pedals { thr = t > .02f ? 1 : 0 }, t => { if (t >= next) { o += $" {c.Speed * 3.6f:0}:{(c.W[2].slide + c.W[3].slide) / 2:0.0}"; next += t < 1 ? .15f : .4f; } }); Console.WriteLine(o + " km/h:slide");
            }
        if (what == "tune4") foreach (var (tc, esc, calm) in new[] { (1.6f, .7f, .12f), (1.8f, .5f, .12f), (2f, .35f, .12f), (2.2f, .35f, .12f), (2.2f, .25f, .12f), (2.4f, .2f, .12f) })
            {
                var o = $"rookie buttons tc {tc:0.0} esc {esc:0.00} "; foreach (var act in new[] { "holds on", "lets go", "brakes" }) { o += "| " + act; foreach (var kmh in new[] { 60f, 90f, 130f, 180f }) { var c = Car("rookie"); (c.tc, c.esc, c.calm) = (tc, esc, calm); var (most, held, late, spun) = Thumb(c, true, kmh, act); o += $" {(spun ? "SPUN" : $"{most * 57.3f:0}/{late * 57.3f:0}")}"; } }
                Console.WriteLine(o);
            }
        if (what == "tune") foreach (var tc in new[] { 1.35f, 1.8f, 2.4f, 3.2f }) foreach (var calm in new[] { .03f, .06f, .09f })
            {
                var o = $"tc {tc:0.00} calm {calm:0.00} "; foreach (var (kmh, thr) in new[] { (75f, 1f), (110f, 1f), (150f, 1f), (200f, 1f) }) foreach (var react in new[] { 9f, .35f, .2f })
                { var c = Car("pro"); c.tc = tc; c.calm = calm; var (most, hold, spun, end) = Slide(c, kmh, .85f, thr, react); o += $"| {kmh:0} {(react > 1 ? "free" : react.ToString("0.00"))}: {(spun ? "SPUN" : $"{most * 57.3f:0}deg {hold:0.0}s")} "; }
                Console.WriteLine(o);
            }
        if (what is "all" or "laps") Laps(Load(Lines), a.Length > 1 ? a[1] : "");
    }
    static string Lines => Environment.GetEnvironmentVariable("PW_LINES") ?? "Tools/bench/lines.json";
    static Vehicle Car(string mode, float level = .6f) { var c = new Vehicle(); c.Setup(level, 1); Aid.Set(c, mode); if (mode != "pro") c.bite = Aid.Bite; return c; }
    static void Run(Vehicle c, float s, Func<float, Pedals> f, Action<float> see = null) { for (float t = 0; t < s; t += DT) { c.Step(f(t), DT); see?.Invoke(t); } }

    static void Straight()
    {
        foreach (var (mode, boost, lv) in new[] { ("pro", true, .6f), ("rookie", true, .6f), ("pro", false, .6f), ("pro", true, 0f) })
        {
            var c = Car(mode, lv); float t100 = 0, t200 = 0, t300 = 0, d = 0, maxA = 0, slip = 0; Run(c, 30, t => new Pedals { thr = 1, boost = boost }, t => { float k = c.u * 3.6f; if (t100 == 0 && k >= 100) t100 = t; if (t200 == 0 && k >= 200) t200 = t; if (t300 == 0 && k >= 300) t300 = t; maxA = Max(maxA, c.ax); if (t < 3) slip = Max(slip, c.W[2].rho); });
            Console.WriteLine($"{mode,-6} wing {lv:0.0} boost {boost,-5} 0-100 {t100:0.00}  0-200 {t200:0.00}  0-300 {t300:0.00}  top {c.u * 3.6f:0} km/h  best {maxA / 9.81f:0.00} g  battery {c.soc:0.00}  gear {c.gear} rpm {c.rpm:0}  wheelspin x{slip:0.0}  drift {c.x:0.00} m");
        }
        foreach (var mode in new[] { "pro", "rookie" }) foreach (var v0 in new[] { 330f, 200f, 100f })
        {
            var c = Car(mode); c.buttons = true; c.u = v0 / 3.6f; foreach (int i in new[] { 0, 1, 2, 3 }) c.W[i].w = c.u / c.W[i].r; Run(c, .3f, t => new Pedals { thr = .5f }); float z0 = c.z, v1 = c.u, g = 0, lockT = 0, T = 0; Run(c, 8, t => new Pedals { brk = 1 }, t => { g = Max(g, -c.ax); if (c.u > .5f) T = t; if (c.lockF > .1f && c.u > 3) lockT += DT; });
            Console.WriteLine($"{mode,-6} brake {v1 * 3.6f:0}-0 in {T:0.00} s, {c.z - z0:0} m, peak {g / 9.81f:0.0} g, front lock {lockT:0.00} s, charged {c.soc:0.00}");
        }
    }
    static void Skidpad()
    {
        var c0 = Car("pro"); var p = new Perf(c0, 1, 1);
        foreach (var mode in new[] { "pro", "rookie" }) foreach (var kmh in new[] { 60f, 100f, 150f, 200f, 250f, 300f })
        {
            var c = Car(mode); c.u = kmh / 3.6f; for (int i = 0; i < 4; i++) c.W[i].w = c.u / c.W[i].r; float best = 0, at = 0, spin = 0, n = 0, sum = 0; Run(c, 8, t => { float s = Math.Clamp(t / 6, 0, 1), e = kmh / 3.6f - c.Speed; return new Pedals { steer = s, thr = Vehicle.Clamp01(e * .6f + .15f + kmh / 900), brk = 0 }; }, t => { float g = Abs(c.r * c.Speed) / 9.81f; if (t > 7) { sum += g; n++; } if (g > best && t > .5f) { best = g; at = t / 6; } spin = Max(spin, Abs(c.Beta)); });
            Console.WriteLine($"{mode,-6} turn {kmh,3} km/h: best {best:0.00} g at steer {at:0.00}, held {sum / n:0.00} g at {c.Speed * 3.6f:0} km/h, tables say {p.Turn(kmh / 3.6f) / 9.81f:0.00} g, radius {c.Speed / Max(.01f, Abs(c.r)):0} m, wheel {c.delta * 57.3f:0.0} deg, nose {c.Beta * 57.3f:0.0} deg (most {spin * 57.3f:0}), front/rear slip {(c.W[0].rho + c.W[1].rho) / 2:0.00}/{(c.W[2].rho + c.W[3].rho) / 2:0.00}, roll {c.roll * 57.3f:0.00} deg");
        }
    }
    static void StepSteer()
    {
        foreach (var mode in new[] { "pro", "rookie" }) foreach (var kmh in new[] { 100f, 200f, 300f }) foreach (var amp in new[] { .5f, 1f })
        {
            var c = Car(mode); c.u = kmh / 3.6f; for (int i = 0; i < 4; i++) c.W[i].w = c.u / c.W[i].r; float t90 = 0, peak = 0, b1 = 0, b2 = 0, settle = 0; var g = new List<float>(); float s = 0;
            Run(c, 3, t => { float want = t < 1.2f ? amp : 0; s = s < want ? Min(want, s + DT * 7) : Max(want, s - DT * 9); return new Pedals { steer = s, thr = kmh > 250 ? .8f : .35f }; }, t => { float q = c.r * c.Speed / 9.81f; g.Add(q); if (t < 1.2f) { peak = Max(peak, q); b1 = Max(b1, Abs(c.Beta)); } else { b2 = Max(b2, Abs(c.Beta)); if (Abs(q) > .15f) settle = t - 1.2f; } });
            float ss = g.Skip((int)(1f / DT)).Take((int)(.15f / DT)).Average(); for (int i = 0; i < g.Count; i++) if (g[i] >= .9f * ss) { t90 = i * DT; break; }
            Console.WriteLine($"{mode,-6} step {kmh} km/h steer {amp:0.0}: {ss:0.00} g, 90% after {t90:0.00} s, overshoot {(peak / Max(.01f, ss) - 1) * 100:0}%, nose {b1 * 57.3f:0.0}/{b2 * 57.3f:0.0} deg, straight again after {settle:0.00} s");
        }
    }
    /// flat out in a slow corner, then a driver who steers against the slide after his reaction time
    static void Slides()
    {
        foreach (var mode in new[] { "pro", "rookie", "easy" }) foreach (var (kmh, steer, thr, name) in new[] { (75f, .8f, 1f, "power slide"), (110f, .8f, 1f, "power slide"), (150f, .9f, 1f, "power slide"), (200f, .9f, 0f, "lift off") })
            foreach (var react in new[] { 9f, .25f })
            {
                var c = Car(mode); c.u = kmh / 3.6f; for (int i = 0; i < 4; i++) c.W[i].w = c.u / c.W[i].r; float hold = 0, most = 0, t0 = -1, rec = 0, smoke = 0; float s = 0; bool spun = false; var hist = new Queue<float>();
                Run(c, 5, t => { hist.Enqueue(c.Beta); float seen = hist.Count > react / DT ? hist.Dequeue() : 0; float want = t < .8f ? steer * .8f : steer; float th = t < .8f ? .3f : thr; if (react < 1 && Abs(seen) > .1f) { want = Math.Clamp(-seen * 3.5f, -1, 1); th = Min(th, .45f); } s = s < want ? Min(want, s + DT * 7) : Max(want, s - DT * 7); return new Pedals { steer = s, thr = th }; },
                    t => { float b = Abs(c.Beta); most = Max(most, b); if (b > .12f) { if (t0 < 0) t0 = t; hold += DT; } if (b > 1.5f && c.Speed > 5) spun = true; smoke = Max(smoke, c.W[2].slide); });
                Console.WriteLine($"{mode,-6} {name} {kmh,3} km/h, {(react < 1 ? "caught after " + react + " s" : "never caught   ")}: starts {t0:0.00} s, most {most * 57.3f:0} deg, sliding {hold:0.0} s, {(spun ? "SPUN" : "kept it")}, rear rubber {smoke:0} m/s, ends {c.Speed * 3.6f:0} km/h");
            }
    }
    /// a player on the arrow buttons: the arrow and the gas held into a corner, then what a thumb does next
    static void Thumbs()
    {
        foreach (var mode in new[] { "pro", "rookie", "easy" }) foreach (var kmh in new[] { 60f, 90f, 130f, 180f, 240f }) foreach (var act in new[] { "holds on", "lets go", "steers back", "brakes" })
        {
            var c = Car(mode); var (most, held, late, spun) = Thumb(c, mode != "pro", kmh, act); Console.WriteLine($"{mode,-6} {kmh,3} km/h arrow and gas, {act,-11}: slides for {held:0.0} s, most {most * 57.3f:0} deg, at the end {late * 57.3f:0} deg, {(spun ? "SPUN" : "kept it")}, ends {c.Speed * 3.6f:0} km/h");
        }
    }
    /// <summary>What an arrow button does on a straight road, 14 m wide, with the help of each mode: how soon the car moves over when the arrow is held, and where a short tap leaves it.</summary>
    static void Arrows()
    {
        foreach (var (mode, share) in new[] { ("easy", 1), ("rookie", Aid.Help), ("pro", 0) })
        {
            foreach (var kmh in new[] { 100f, 200f, 290f })
            {
                (float m1, float m3, float end, float side, float g) Go(float press)
                {
                    var c = Rolling(kmh, mode); float hand = 0, st = 0, lat = 0, m1 = -1, m3 = -1, most = 0, h0 = c.h - c.Beta; bool let = false;
                    Run(c, 3, t =>
                    {
                        if (t >= press || press > 1 && lat <= -3) let = true; float v = c.Speed, psi = c.h - c.Beta - h0; hand = Aid.Hands(hand, let ? 0 : 1, share > 0, 0, v, DT);
                        float want = share > 0 ? Steady(hand, lat, psi, v, share, c) : hand; st = share > 0 ? st < want ? Min(want, st + (Aid.Rate + 3) * DT) : Max(want, st - (Aid.Rate + 3) * DT) : want; return new Pedals { steer = st, thr = .4f };
                    }, t => { lat -= Sin(c.h - c.Beta - h0) * c.Speed * DT; if (m1 < 0 && lat <= -1) m1 = t; if (m3 < 0 && lat <= -3) m3 = t; most = Max(most, Abs(c.ay) / 9.81f); }); return (m1, m3, -lat, Sin(c.h - c.Beta - h0) * c.Speed, most);
                }
                var a = Go(9); var b = Go(.1f); var d = Go(.2f);
                Console.WriteLine($"{mode,-6} {kmh,3:0} km/h, held until 3 m over: 1 m after {a.m1:0.00} s, 3 m after {a.m3:0.00} s, {a.g:0.0} g, 3 s later {a.end,5:0.0} m over, still going {a.side,4:0.0} m/s | tap .1 s: {b.end,4:0.0} m over, going {b.side,4:0.0} m/s | tap .2 s: {d.end,4:0.0} m, {d.side,4:0.0} m/s");
            }
        }
    }
    static Perf limit; static float Limit(float v) => (limit ??= new Perf(Car("rookie"), 1.08f, 1)).Turn(v);
    /// <summary>the help with the steering on a straight road, as in Sim.HelpSteer</summary>
    static float Steady(float u, float lat, float psi, float v, float share, Vehicle c)
    {
        float half = 7, lim = half - 1.7f, ahead = 8 + .45f * v, soon = lat - Sin(psi) * v * .6f, edge = Clamp01((Abs(soon) - (half - 3.5f)) / 2.5f), bend = 2 * (lat - Math.Clamp(lat, -lim, lim)) / (ahead * ahead) - 2 * Sin(psi) / ahead;
        float road = Math.Clamp(v * v * bend / Max(6, Limit(v)), -1, 1), ease = u * soon < 0 ? .5f * Clamp01((Abs(soon) - (half - 1)) / 2.5f) : 0; return Math.Clamp(road * (.45f + .45f * edge) * share + u * (1 - ease) * (1 - Aid.Soft * share * Clamp01((v - 15) / 35)), -1, 1);
    }
    static Vehicle Rolling(float kmh, string mode) { var c = Car(mode); c.buttons = true; c.u = kmh / 3.6f; for (int i = 0; i < 4; i++) c.W[i].w = c.u / c.W[i].r; Run(c, .5f, t => new Pedals { thr = .3f }); return c; }
    static float Clamp01(float v) => Math.Clamp(v, 0, 1);
    static (float, float, float, bool) Thumb(Vehicle c, bool helped, float kmh, string act)
    {
        c.buttons = true; c.u = kmh / 3.6f; for (int i = 0; i < 4; i++) c.W[i].w = c.u / c.W[i].r; float s = 0, most = 0, first = -1, late = 0, n = 0, held = 0; bool spun = false;
        Run(c, 5, t =>
        {
            bool react = first >= 0 && t > first + .25f; float want = 1, gas = 1, stop = 0; if (act == "lets go" && react) want = 0; if (act == "steers back" && react) want = Abs(c.Beta) > .05f ? -1 : 0; if (act == "brakes" && t > 1) { gas = 0; stop = 1; }
            s = Aid.Hands(s, want, helped, 1, c.Speed, DT); return new Pedals { steer = s, thr = gas, brk = stop };
        }, t => { float b = Abs(c.Beta); if (c.Speed > 4) most = Max(most, b); if (b > .1f && first < 0) first = t; if (b > .1f && c.Speed > 4) held += DT; if (b > 1.5f && c.Speed > 5) spun = true; if (t > 4) { late += b; n++; } });
        return (most, held, late / n, spun);
    }
    static (float, float, bool, float) Slide(Vehicle c, float kmh, float steer, float thr, float react)
    {
        c.u = kmh / 3.6f; for (int i = 0; i < 4; i++) c.W[i].w = c.u / c.W[i].r; float hold = 0, most = 0, s = 0; bool spun = false; var hist = new Queue<float>();
        Run(c, 5, t => { hist.Enqueue(c.Beta); float seen = hist.Count > react / DT ? hist.Dequeue() : 0, want = t < .8f ? steer * .8f : steer, th = t < .8f ? .3f : thr; if (react < 1 && Abs(seen) > .1f) { want = Math.Clamp(-seen * 3.5f, -1, 1); th = Min(th, .45f); } s = s < want ? Min(want, s + DT * 7) : Max(want, s - DT * 7); return new Pedals { steer = s, thr = th }; },
            t => { float b = Abs(c.Beta); most = Max(most, b); if (b > .12f) hold += DT; if (b > 1.5f && c.Speed > 5) spun = true; });
        return (most, hold, spun, c.Speed);
    }
    static void Mash()
    {
        var rnd = new Random(7); int bad = 0; float worst = 0; for (int run = 0; run < 24; run++)
        {
            var c = Car(run % 3 == 0 ? "pro" : run % 3 == 1 ? "rookie" : "easy"); var p = new Pedals(); float next = 0; string was = ""; Run(c, 60, t => { if (t > next) { next = t + (float)rnd.NextDouble() * 1.2f; p = new Pedals { thr = rnd.Next(3) == 0 ? 0 : 1, brk = rnd.Next(4) == 0 ? 1 : 0, steer = rnd.Next(3) - 1 + (float)rnd.NextDouble() * .2f, boost = rnd.Next(2) == 0, ers = rnd.Next(3), reverse = rnd.Next(12) == 0 && c.Speed < 2 }; for (int i = 0; i < 4; i++) { bool grass = rnd.Next(4) == 0; c.W[i].mu = grass ? .45f : 1; c.W[i].drag = grass ? .08f : 0; c.W[i].kerb = rnd.Next(5) == 0 ? 1 : 0; } } return p; },
                t => { if (!float.IsFinite(c.x + c.u + c.w + c.r + c.W[0].w + c.W[3].w + c.heave) && bad++ == 0) Console.WriteLine($"first bad step: run {run} t {t:0.000} {was}"); was = $"u {c.u} w {c.w} r {c.r} spin {c.W[0].w} {c.W[2].w} {c.W[3].w} heave {c.heave} pitch {c.pitch} roll {c.roll} fz {c.W[0].fz} {c.W[1].fz} {c.W[2].fz} kap {c.W[0].kap} {c.W[2].kap} gear {c.gear} rpm {c.rpm} rev {p.reverse}"; worst = Max(worst, Max(Abs(c.pitch), Abs(c.roll))); if (Abs(c.r) > 14 || c.Speed > 115) bad++; });
        }
        Console.WriteLine($"random pedals, 24 cars for a minute: {bad} bad steps, body tilts at most {worst * 57.3f:0.0} deg");
    }

    static void Trace(Circuit c, float secs)
    {
        float w = c.halfW - .75f; var L = new RaceLine(c.px, c.pz, c.nx, c.nz, _ => (-w, w)); var (lv, air) = Wings[c.id]; var car = Car("pro", lv); car.Setup(lv, air); var p = new Perf(car, 1, .6f); var v = L.Speeds(p, .95f); float s = 0; var at = new float[c.N]; for (int i = 0; i < c.N; i++) { at[i] = s; s += L.len[i]; }
        Console.WriteLine("corners: " + string.Join("  ", Enumerable.Range(0, c.N).Where(i => { for (int q = -12; q <= 12; q++) if (v[(i + q + c.N) % c.N] < v[i]) return false; return v[i] < 85; }).Select(i => $"{at[i]:0}m:{v[i] * 3.6f:0}kmh/R{1 / Abs(L.k[i]):0}/off{L.off[i]:0.0}")));
        var pilot = new Pilot(); car.Place(L.x[0], L.z[0], L.head[0]); car.u = v[0]; for (int i = 0; i < 4; i++) car.W[i].w = car.u / car.W[i].r; Pedals ped = default; int n = 0;
        for (float t = 0; t < secs; t += DT) { if (n % 4 == 0) ped = pilot.Drive(car, L, v, p, DT * 4); car.Step(ped, DT); if (n++ % 120 == 0) Console.WriteLine($"{t:0.00} at {at[pilot.at]:0} v {car.Speed * 3.6f:0}/{v[pilot.at] * 3.6f:0} err {pilot.err:0.00} steer {ped.steer:0.00} thr {car.thr:0.00} brk {car.brk:0.00} beta {car.Beta * 57.3f:0.0} g {car.ay / 9.81f:0.0} ax {car.ax / 9.81f:0.0} gear {car.gear} rho {car.W[0].rho:0.0} {car.W[1].rho:0.0} {car.W[2].rho:0.0} {car.W[3].rho:0.0} fz {car.W[0].fz / 1000:0.0} {car.W[1].fz / 1000:0.0} {car.W[2].fz / 1000:0.0} {car.W[3].fz / 1000:0.0} kap {car.W[0].kap:0.00} {car.W[2].kap:0.00}"); }
    }
    // ---------- circuits ----------
    static Circuit[] Load(string f)
    {
        var all = JsonSerializer.Deserialize<Circuit[]>(File.ReadAllText(f)); foreach (var c in all)
        {
            int N = c.N; c.nx = new float[N]; c.nz = new float[N]; c.y = new float[N]; for (int i = 0; i < N; i++) { int a = (i - 1 + N) % N, b = (i + 1) % N; float dx = c.px[b] - c.px[a], dz = c.pz[b] - c.pz[a], l = Sqrt(dx * dx + dz * dz); c.nx[i] = -dz / l; c.nz[i] = dx / l; }
            if (c.elev != null) for (int i = 0; i < N; i++) { float f0 = i / (float)N; int e = 0; while (e < c.elev.Length - 2 && c.elev[e + 1][0] <= f0) e++; var (p, q) = (c.elev[e], c.elev[e + 1]); float t = Vehicle.Clamp01((f0 - p[0]) / (q[0] - p[0])); t = t * t * (3 - 2 * t); c.y[i] = p[1] + (q[1] - p[1]) * t; }
        }
        return all;
    }
    static float Sec(string r) { var q = r.Split('·')[0].Trim().Split(':'); return float.Parse(q[0]) * 60 + float.Parse(q[1]); }
    static void Laps(Circuit[] all, string only)
    {
        var rows = new string[all.Length]; var sums = new float[all.Length, 3];
        Parallel.For(0, all.Length, new ParallelOptions { MaxDegreeOfParallelism = 4 }, n =>
        {
            var c = all[n]; if (only != "" && !only.Split(',').Contains(c.id)) return; float w = c.halfW - .75f; var sw = System.Diagnostics.Stopwatch.StartNew(); var L = new RaceLine(c.px, c.pz, c.nx, c.nz, _ => (-w, w)); float ms = sw.ElapsedMilliseconds;
            var (lv, air) = Wings[c.id]; float Slope(int i) => (c.y[(i + 1) % c.N] - c.y[(i - 1 + c.N) % c.N]) / (2 * c.ds); var out1 = ""; float rec = Sec(c.rec);
            { var car = Car("pro", lv); car.Setup(lv, air); var p = new Perf(car, 1, 1); var v = L.Speeds(p, 1, Slope); float t = L.Time(v); sums[n, 0] = t; sums[n, 2] = rec; out1 = $"{c.id} {c.L,5:0} m line {ms,3:0} ms | record {rec:0.0} | best possible {t:0.0} ({(t / rec - 1) * 100:+0.0;-0.0}%) top {v.Max() * 3.6f:0} slowest {v.Min() * 3.6f:0} km/h"; }
            foreach (var mode in new[] { "pro", "rookie" })
            {
                var car = Car(mode, lv); car.Setup(lv, air); var p = new Perf(car, 1, .6f); float use = .88f; var v = L.Speeds(p, use, Slope); var pilot = new Pilot { at = 0 }; car.Place(L.x[0], L.z[0], L.head[0]); car.u = v[0]; for (int i = 0; i < 4; i++) car.W[i].w = car.u / car.W[i].r;
                float t = 0, t0 = 0, worst = 0, off = 0, top = 0, low = 999, bmax = 0, energy = 0; int lap = 0, was = 0; string laps = ""; Pedals ped = default; int step = 0; float soc = 0;
                while (t < 420 && lap < 3)
                {
                    if (step++ % 4 == 0) { ped = pilot.Drive(car, L, v, p, DT * 4); int i = pilot.at; car.slope = Slope(i) * Cos(car.h - L.head[i]); }
                    car.Step(ped, DT); t += DT; if (lap > 0) { worst = Max(worst, Abs(pilot.err)); if (Abs(pilot.err) > 3) off += DT; top = Max(top, car.u); low = Min(low, car.u); bmax = Max(bmax, Abs(car.Beta)); }
                    int at = pilot.at; if (was > c.N * .9f && at < c.N * .1f) { lap++; laps += $" {t - t0:0.0}"; if (lap == 3 && mode == "pro") sums[n, 1] = t - t0; t0 = t; soc = car.soc; energy = car.spentJ; } was = at; if (car.Speed < 1 && t > 5) { laps += $" STOPPED at {at * 3} m"; break; }
                }
                out1 += $" | {mode} drives{laps} err {worst:0.0} m off {off:0.0} s top {top * 3.6f:0} low {low * 3.6f:0} slide {bmax * 57.3f:0} deg bat {soc:0.00}";
            }
            rows[n] = out1;
        });
        foreach (var r in rows) if (r != null) Console.WriteLine(r); float A = 0, B = 0; int k = 0; for (int i = 0; i < all.Length; i++) if (sums[i, 0] > 0) { A += sums[i, 0] / sums[i, 2]; B += sums[i, 1] / sums[i, 2]; k++; }
        Console.WriteLine($"average against the real records: best possible {(A / k - 1) * 100:+0.0;-0.0}%, driven {(B / k - 1) * 100:+0.0;-0.0}%");
    }
}
