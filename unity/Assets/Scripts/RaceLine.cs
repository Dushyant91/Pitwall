using System;
using static System.MathF;

namespace Pitwall
{
    /// <summary>What the car can do at each speed, worked out from the same tyres, wings and engine the driving uses.</summary>
    public sealed class Perf
    {
        const int Top = 120; readonly float[] ay = new float[Top + 1], ax = new float[Top + 1], br = new float[Top + 1], coast = new float[Top + 1];
        /// <param name="grip">tyre grip against a new medium on a dry road</param>
        /// <param name="k">how much of the electric power is used, 0..1</param>
        public Perf(Vehicle c, float grip, float k)
        {
            const float m = Vehicle.Mass, g = Vehicle.G; float R = c.W[2].r;
            float Cap(float load, float dl, bool front) { float a = Max(200, load / 2 + dl), b = Max(200, load / 2 - dl); return grip * (front ? 1.77f : 1.81f) * (a * Pow(a / 3000, -.13f) + b * Pow(b / 3000, -.13f)); }
            const float rf = (185e3f + 100e3f) * 1.6f * 1.6f, rr = (160e3f + 80e3f) * 1.53f * 1.53f, share = rf / (rf + rr);
            for (int i = 0; i <= Top; i++)
            {
                float v = Max(i, .5f), q = .5f * 1.2f * c.air * v * v, z = q * c.clZ, lf = m * g * Vehicle.B / Vehicle.WB + z * c.balance, lr = m * g * Vehicle.A / Vehicle.WB + z * (1 - c.balance), a = 15;
                for (int n = 0; n < 12; n++) { float t = m * a * Vehicle.Hcg, f = Cap(lf, share * t / Vehicle.TrackF, true) / (m * Vehicle.B / Vehicle.WB), b = Cap(lr, (1 - share) * t / Vehicle.TrackR, false) / (m * Vehicle.A / Vehicle.WB); a += (Min(f, b) - a) * .6f; }
                ay[i] = a * .965f; float roll = .013f * (lf + lr), d = 40;
                for (int n = 0; n < 8; n++) { float t = m * d * Vehicle.Hcg / Vehicle.WB; d = (Cap(lf + t, 0, true) + Cap(Max(400, lr - t), 0, false)) * 1.07f * .955f / m; }
                br[i] = d + (q * c.cdZ + roll) / m; coast[i] = (q * c.cdZ + roll) / m + 1.2f;
                float P = 0; for (int gear = 1; gear <= 8; gear++) { float n = v / R * RatioOf(gear) * 30 / PI; if (n <= 12800 || gear == 8) P = Max(P, n < 5500 ? Vehicle.IcePower(9000) * n / 9000 + 20e3f : Vehicle.IcePower(n)); }
                P = (P + (v > 14 ? k * Vehicle.KPower(v, false) : 0)) * .96f; bool open = v > 48; float x = 10; float dr = q * (open ? c.cdX : c.cdZ) + .013f * (m * g + q * (open ? c.clX : c.clZ));
                for (int n = 0; n < 8; n++) x = Min(Cap(lr + m * x * Vehicle.Hcg / Vehicle.WB, 0, false) * 1.07f * .97f, i < 12 ? 1e9f : P / v) / m - dr / m; ax[i] = x;
            }
        }
        static float RatioOf(int g) => 12800 * PI / 30 / (new[] { 0, 104, 143, 180, 216, 251, 286, 322, 362 }[g] / 3.6f / .36f);
        static float At(float[] t, float v) { v = Math.Clamp(v, 0, Top - .01f); int i = (int)v; return t[i] + (t[i + 1] - t[i]) * (v - i); }
        /// <summary>most sideways acceleration, m/s²</summary>
        public float Turn(float v) => At(ay, v);
        /// <summary>flat out on a straight, m/s²</summary>
        public float Go(float v) => At(ax, v);
        /// <summary>hardest braking, m/s²</summary>
        public float Stop(float v) => At(br, v);
        /// <summary>slowing down with both feet off</summary>
        public float Coast(float v) => At(coast, v);
        /// <summary>fastest speed for a curvature (1/m)</summary>
        public float CornerSpeed(float k, float use = 1) { k = Abs(k); if (k < 1e-5f) return Top - 1; float lo = 3, hi = Top - 1; if (hi * hi * k < use * Turn(hi)) return hi; for (int i = 0; i < 18; i++) { float m = (lo + hi) / 2; if (m * m * k < use * Turn(m)) lo = m; else hi = m; } return lo; }
    }

    /// <summary>The racing line of a circuit: the smoothest curve that fits between the edges of the road, and the best speed along it.</summary>
    public sealed class RaceLine
    {
        public readonly int N; public readonly float[] off, x, z, k, len, head;     // sideways from the middle of the road (+ right), place, curvature (+ left), metres to the next point, heading
        public RaceLine(float[] px, float[] pz, float[] nx, float[] nz, Func<int, (float lo, float hi)> room)
        {
            N = px.Length; off = new float[N]; x = new float[N]; z = new float[N]; k = new float[N]; len = new float[N]; head = new float[N]; var lo = new float[N]; var hi = new float[N]; for (int i = 0; i < N; i++) (lo[i], hi[i]) = room(i);
            for (int st = 16; st >= 1; st /= 2)
            {   // the least bending in total (curvature squared times length): rough first, then finer and finer
                int n = N / st; var id = new int[n]; for (int j = 0; j < n; j++) id[j] = (int)((long)j * N / n); if (st < 16) Fill(off, id, N, n, st);
                var X = new float[n]; var Z = new float[n]; var vx = new float[n]; var vz = new float[n]; var sc = new float[n]; var ds = new float[n]; for (int j = 0; j < n; j++) { int i = id[j]; X[j] = px[i] + nx[i] * off[i]; Z[j] = pz[i] + nz[i] * off[i]; }
                float Bend(int j) { int a = j == 0 ? n - 1 : j - 1, b = j == n - 1 ? 0 : j + 1; return (vx[j] * (X[a] - 2 * X[j] + X[b]) + vz[j] * (Z[a] - 2 * Z[j] + Z[b])) * sc[j]; }
                for (int it = 0, its = st > 1 ? 420 : 240; it < its; it++)
                {
                    if (it % 12 == 0) for (int j = 0; j < n; j++) { int a = j == 0 ? n - 1 : j - 1, b = j == n - 1 ? 0 : j + 1; float dx = X[b] - X[a], dz = Z[b] - Z[a], l = Sqrt(dx * dx + dz * dz) + 1e-4f; vx[j] = -dz / l; vz[j] = dx / l; ds[j] = l / 2; sc[j] = 1 / (ds[j] * ds[j]); }
                    float wide = it < its * 3 / 4 ? 1.6f : 1;
                    for (int j = 0; j < n; j++)
                    {
                        int a = j == 0 ? n - 1 : j - 1, b = j == n - 1 ? 0 : j + 1, i = id[j]; float da = (vx[a] * nx[i] + vz[a] * nz[i]) * sc[a], dj = -2 * (vx[j] * nx[i] + vz[j] * nz[i]) * sc[j], db = (vx[b] * nx[i] + vz[b] * nz[i]) * sc[b];
                        float g = Bend(a) * ds[a] * da + Bend(j) * ds[j] * dj + Bend(b) * ds[b] * db, q = da * da * ds[a] + dj * dj * ds[j] + db * db * ds[b], o = Math.Clamp(off[i] - wide * g / q, lo[i], hi[i]); off[i] = o; X[j] = px[i] + nx[i] * o; Z[j] = pz[i] + nz[i] * o;
                    }
                }
                last = id;
            }
            for (int i = 0; i < N; i++) { x[i] = px[i] + nx[i] * off[i]; z[i] = pz[i] + nz[i] * off[i]; }
            for (int i = 0; i < N; i++) { int j = (i + 1) % N; float dx = x[j] - x[i], dz = z[j] - z[i]; len[i] = Sqrt(dx * dx + dz * dz); }
            var raw = new float[N]; for (int i = 0; i < N; i++) { int a = (i - 2 + N) % N, b = (i + 2) % N; float h0 = Atan2(x[i] - x[a], z[i] - z[a]), h1 = Atan2(x[b] - x[i], z[b] - z[i]), dh = h1 - h0; if (dh > PI) dh -= 2 * PI; if (dh < -PI) dh += 2 * PI; raw[i] = dh / ((len[a] + len[(a + 1) % N] + len[i] + len[(i + 1) % N]) / 2); int p = (i - 1 + N) % N, q = (i + 1) % N; head[i] = Atan2(x[q] - x[p], z[q] - z[p]); }
            for (int i = 0; i < N; i++) k[i] = (raw[(i - 1 + N) % N] + 2 * raw[i] + raw[(i + 1) % N]) / 4;
        }
        int[] last;
        void Fill(float[] o, int[] id, int N, int n, int st) { var l = last; int m = l.Length; for (int q = 0; q < m; q++) { int a = l[q], b = q + 1 < m ? l[q + 1] : N, e = l[(q + 1) % m]; float v0 = o[a], v1 = o[e]; for (int i = a + 1; i < b; i++) o[i] = v0 + (v1 - v0) * (i - a) / (b - a); } }

        /// <summary>the best speed at every point (m/s) for a car, using a share of its grip</summary>
        /// <param name="bend">the curvature to drive, when it is not that of the line itself</param>
        public float[] Speeds(Perf p, float use = 1, Func<int, float> slope = null, float[] bend = null)
        {
            bend ??= k; var v = new float[N]; for (int i = 0; i < N; i++) v[i] = p.CornerSpeed(bend[i], use); float Left(int i, float s) { float a = s * s * Abs(bend[i]) / (use * p.Turn(s)); return Sqrt(Max(0, 1 - a * a)); }
            for (int pass = 0; pass < 2; pass++)
            {
                for (int q = 2 * N - 1; q >= 0; q--) { int i = q % N, j = (i + 1) % N; float n = v[j], a = p.Coast(n) + (p.Stop(n) - p.Coast(n)) * Left(j, n) * use + (slope?.Invoke(i) ?? 0) * 9.81f; v[i] = Min(v[i], Sqrt(n * n + 2 * Max(1, a) * len[i])); }
                for (int q = 0; q < 2 * N; q++) { int i = q % N, j = (i + 1) % N; float n = v[i], a = p.Go(n) * Left(i, n) - (slope?.Invoke(i) ?? 0) * 9.81f; v[j] = Min(v[j], Sqrt(Max(9, n * n + 2 * a * len[i]))); }
            }
            return v;
        }
        /// <summary>lap time at those speeds; from a standstill at point `from` when it is given</summary>
        public float Time(float[] v, Perf p = null, int from = -1)
        {
            float t = 0; if (from < 0) { for (int i = 0; i < N; i++) t += 2 * len[i] / (v[i] + v[(i + 1) % N]); return t; }
            float s = 0; for (int q = 0, i = from; q < N + (N - from); q++) { int j = (i + 1) % N; float n = Min(v[j], Sqrt(s * s + 2 * Max(.5f, p.Go(s)) * len[i])); t += 2 * len[i] / Max(.5f, s + n); s = n; i = j; } return t;
        }
    }

    /// <summary>Drives a car along a racing line: the demo lap, and the test bench.</summary>
    public sealed class Pilot
    {
        public int at; public float err; float lastBrk;
        public void Find(RaceLine L, float x, float z, bool all = false)
        {
            int N = L.N, best = at; float bd = float.MaxValue; int r = all ? N / 2 : 14; for (int q = -r; q <= r; q++) { int i = ((at + q) % N + N) % N; float a = L.x[i] - x, b = L.z[i] - z, d = a * a + b * b; if (d < bd) { bd = d; best = i; } } at = best;
        }
        /// <summary>the pedals that follow a table of speeds from point i on</summary>
        public static (float thr, float brk) Feet(RaceLine L, float[] vs, Perf p, int i, float v, float less = 0)
        {
            int N = L.N, a = (i + 1 + (int)(v * .05f / 3)) % N, b = (a + 1) % N; float acc = (vs[b] * vs[b] - vs[a] * vs[a]) / (2 * L.len[a]) + (vs[a] * (1 - less) - v) * 3.2f, slow = p.Coast(v);
            if (acc > -slow * .35f) return (acc >= p.Go(v) * .75f ? 1 : Vehicle.Clamp01((acc + slow * .8f) / (p.Go(v) + slow * .8f) + .05f), 0); return (0, Vehicle.Clamp01((-acc - slow * .7f) / Max(5, p.Stop(v) - slow * .7f)));
        }
        /// <param name="vs">the speed to hold at every point</param>
        /// <param name="shift">metres to the right of the line to drive</param>
        /// <param name="less">slower than the table by this share: worn tyres, a broken wing</param>
        public Pedals Drive(Vehicle c, RaceLine L, float[] vs, Perf p, float dt, float shift = 0, float less = 0)
        {
            Find(L, c.x, c.z); int N = L.N, i = at; float v = Max(c.Speed, 1), hd = L.head[i], dx = c.x - L.x[i], dz = c.z - L.z[i]; err = -(dx * Cos(hd) - dz * Sin(hd)) - shift;      // + is right of the line
            float psi = c.h - c.Beta - hd; while (psi > PI) psi -= 2 * PI; while (psi < -PI) psi += 2 * PI;
            // steering: the bend a moment ahead, plus what brings the car back to the line
            int j = (i + (int)Round(v * .11f / 3)) % N, j2 = (j + 1) % N; float ld = 7 + .42f * v, kc = (L.k[j] + L.k[j2]) / 2 + 2 * err / (ld * ld) - 2 * Sin(psi) / ld, st = v < 12 ? kc * 9 : v * v * kc / Max(6, p.Turn(v)); var o = new Pedals { steer = Math.Clamp(st, -1, 1) };
            // speed: what the line asks for, a little less when the front already gives all it has
            (o.thr, o.brk) = Feet(L, vs, p, i, v, less + (v > 12 ? Math.Clamp((Abs(st) - .97f) * .5f, 0, .12f) : 0));
            // the pedals only get the grip that the corner leaves: judged by the push in the driver's back and by how far the rear tyres already slip
            float use = Min(1, Max(Abs(o.steer), Abs(c.ay) / p.Turn(v))), rear = Max(Abs(c.W[2].tan), Abs(c.W[3].tan)) / Vehicle.TanR, slide = Abs(c.Beta);
            o.thr = Min(o.thr, .2f + 1.1f * Sqrt(1 - use * use)) * Math.Clamp((1.5f - rear) / .6f, .15f, 1); if (slide > .14f) { o.thr = Min(o.thr, .3f); o.brk = Min(o.brk, .3f); }
            // a good driver feels a slide coming: off the brake as the tail steps out, hands back towards where the car is going; and a lighter foot when a front wheel is about to lock
            if (v > 12) { o.brk *= Math.Clamp((1.9f - rear) / .7f, 0, 1) * Math.Clamp(2.2f - Max(-c.W[0].kap, -c.W[1].kap) * 10, .35f, 1); if (slide > .1f && c.Beta * o.steer > 0) o.steer = Math.Clamp(o.steer - Sign(c.Beta) * (slide - .1f) * 5, -1, 1); }
            o.brk = lastBrk = o.brk > lastBrk ? Min(o.brk, lastBrk + dt * 14) : o.brk; return o;
        }
    }
}
