using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using static UnityEngine.Mathf;

namespace Pitwall
{
    /// <summary>AI opponents: each follows the lap as a distance (s) and a sideways offset (lat), on the same racing line and with the
    /// same engine, brakes and grip as your car, slowed by its own pace. Nobody is sped up or held back to match you.</summary>
    public class Rivals
    {
        public class R { public Team team; public float s, lat, latV, v, pace, react, wob, pit, fresh, hitT, lane, laneV; public float? t; public int pitLap; public bool pitDone, gone; public Vector3 pos; public float heading, tilt, acc, roll, dive, turn, spin, lockT; public bool braking; }
        const float LEN = 5.4f, WID = 1.95f; const int AHEAD = 2;
        static readonly float[,] Pace = { { 1.15f, 1.4f }, { 1.05f, 1.22f }, { 1, 1.12f } };      // fastest and slowest car in Easy, Rookie and Pro: lap time against the reference lap
        readonly Sim g; readonly Track T; readonly float[] vp, line, ahead; readonly float L, ds; readonly int N; public readonly List<R> cars; float? youEnd; int lastPos; float posT; List<R> live; static float Rnd => UnityEngine.Random.value;

        public Rivals(Sim sim, int n)
        {
            g = sim; T = sim.T; N = T.N; L = T.L; ds = T.ds; vp = sim.refVp; line = T.line.off; ahead = new float[N]; for (int i = 0; i < N; i++) ahead[i] = ds / T.line.len[i];      // the inside of a corner is the shorter way round
            cars = Content.I.teams.Where(t => t != sim.team).OrderBy(_ => Rnd).Take(n).Select(t => new R { team = t }).ToList();
        }
        public void Reset()
        {
            youEnd = null; live = null; int n = cars.Count, m = (int)g.opt.mode;
            for (int i = 0; i < n; i++)
            {
                var r = cars[i]; int slot = i < AHEAD ? AHEAD - i : -(i - AHEAD + 1);
                r.s = -Sim.GridBack * ds + slot * 8; r.lat = Clamp(slot % 2 != 0 ? 2.8f : -2.8f, 1.2f - T.halfW, T.halfW - 1.2f); r.latV = r.v = 0; r.pace = Lerp(Pace[m, 0], Pace[m, 1], n > 1 ? i / (n - 1f) : .4f) + (Rnd - .5f) * .02f;
                r.lane = r.laneV = 0; r.react = .12f + Rnd * .3f; r.wob = Rnd * 100; r.t = null; r.pit = 0; r.pitDone = r.gone = false; r.hitT = 0; r.fresh = 0; r.pitLap = g.totalLaps >= 8 ? RoundToInt(g.totalLaps / 2f) + UnityEngine.Random.Range(0, 3) - 1 : 0;
            }
            lastPos = Position; posT = over = 0;
        }
        float You => youEnd ?? (g.lap - 1) * L + g.Progress();
        public int Position { get { float y = You; return 1 + cars.Count(r => r.s > y); } }
        float Gap(float a, float b) { float d = (b - a) % L; if (d > L / 2) d -= L; if (d < -L / 2) d += L; return d; }

        public void Tick(float dt)
        {
            if (g.phase == Phase.Grid) return; float lim = T.halfW - 1.15f; var c = g.car; bool solid = !g.InPit && g.noHit <= 0 && g.phase == Phase.Race;
            float yS = You, yV = Max(0, g.Pace().along), yLat = g.lat;
            foreach (var r in cars)
            {
                if (r.react > 0) { r.react -= dt; continue; }
                if (r.pit > 0) { r.pit -= dt; r.gone = r.pit > 0; if (!r.gone) { r.v = 18; r.fresh = r.s / L; } continue; }
                float lp = (r.s % L + L) % L; int i = Min(N - 1, FloorToInt(lp / ds)); float f = lp / ds - i; r.wob += dt;
                float worn = 1 + .0045f * Max(0, r.s / L - r.fresh), form = 1 + .012f * Sin(r.wob * .21f) + .006f * Sin(r.wob * .9f), vt = Lerp(vp[i], vp[(i + 1) % N], f) / (r.pace * worn * form), want = line[(i + RoundToInt(r.v * .35f / ds)) % N]; bool brake = false;
                // beside the racing line, not across the road: cars side by side sweep through a corner together
                float now = Lerp(line[i], line[(i + 1) % N], f), lo = -lim - want, hi = lim - want; near.Clear(); foreach (var o in cars) if (o != r && !o.gone) See(r.s, r.v, o.s, o.lat, o.v, 2.6f, lo, hi); if (solid) See(r.s, r.v, yS, yLat, yV, 2.9f, lo, hi);
                float most; (r.lane, most) = Way(r.lat - now, r.lane, vt, lo, hi); if (most < vt) { vt = most; brake = true; }
                r.laneV = U.Approach(r.laneV, Clamp((r.lane - (r.lat - now)) * 1.6f, -1, 1) * Min(4.2f, .4f + r.v * .16f), dt * 9); r.latV = (line[(i + 1) % N] - line[i]) / ds * r.v * ahead[i] + r.laneV; r.lat = Clamp(r.lat + r.latV * dt, -lim, lim);
                bool hard = r.v > 45 && r.v > vt + 1; if (hard && !r.braking && Rnd < .07f) r.lockT = .25f + Rnd * .7f; r.braking = hard; r.lockT = Max(0, r.lockT - dt); float v0 = r.v; r.v = r.v < vt ? Min(vt, r.v + Max(.5f, g.perf.Go(r.v)) * .96f * dt) : Max(vt, r.v - g.perf.Stop(r.v) * (brake ? 1 : .92f) * dt); float before = r.s; r.s += Max(0, r.v) * dt * ahead[i]; r.spin += r.v * dt;
                // what the body does: it leans out of the corner and dives under braking
                float kE = 1 - Exp(-dt * 7), turn = r.v * r.v * T.line.k[i]; r.acc += ((r.v - v0) / dt - r.acc) * kE; r.roll += (Clamp(turn * .00033f, -.017f, .017f) - r.roll) * kE; r.dive += (Clamp(-r.acc * .0003f, -.006f, .014f) - r.dive) * kE; r.turn += (Clamp(3.4f * T.line.k[i] * 1.15f, -.4f, .4f) - r.turn) * kE; if (r.t == null && r.s >= g.totalLaps * L) r.t = g.raceT;
                if (r.pitLap > 0 && !r.pitDone && before < r.pitLap * L && r.s >= r.pitLap * L) { r.pitDone = true; r.pit = 9 + Rnd * .8f; r.gone = true; r.v = 0; }
            }
            Separate(dt); if (solid) Contacts(dt);
            if (g.phase == Phase.Race && g.raceT > 4) { int p = Position; posT = p == lastPos ? 0 : posT + dt; if (posT > .8f) { bool up = p < lastPos; g.Msg(up ? $"UP TO P{p}" : $"DOWN TO P{p}", U.Hex(up ? "#3dff7a" : "#ff8a3d"), 1.1f); lastPos = p; posT = 0; } }
        }
        // ---------- driving among others ----------
        struct Other { public float d, off, v, room; }      // how far ahead, how far beside the racing line, its speed, and the space it needs
        readonly List<Other> near = new();
        void See(float s, float v, float os, float oLat, float ov, float room, float lo, float hi)
        {
            float d = Gap(s, os); if (d < -LEN - 1.5f || d > Max(14, 9 + Max(0, v - ov) * .7f + Max(0, v * v - ov * ov) / 60)) return;
            float u = (os % L + L) % L / ds; int i = Min(N - 1, (int)u); near.Add(new Other { d = d, v = ov, room = room, off = Clamp(oLat - Lerp(line[i], line[(i + 1) % N], u - i), lo, hi) });
        }
        /// <summary>The way through the cars around: on the racing line when it is free, else beside whoever is there; never through a car alongside.</summary>
        /// <param name="off">metres beside the line now, and the lane chosen before</param>
        /// <param name="free">the speed the car could go alone</param>
        /// <returns>the lane to take, and the most speed it allows</returns>
        (float lane, float most) Way(float off, float was, float free, float lo, float hi)
        {
            float best = Clamp(off, lo, hi), cost = 1e9f, most = 999;
            void Try(float c)
            {
                if (c < lo - .01f || c > hi + .01f) return; float k = Abs(c) * .35f + Abs(c - off) * .6f + Abs(c - was) * .5f;
                foreach (var n in near)
                {
                    bool tight = Abs(c - n.off) < n.room - .05f; if (Abs(n.d) < LEN + 1.5f) { if (tight || (c - n.off) * (off - n.off) < 0) return; }
                    else if (n.d > 0 && tight) k += free > n.v + .5f ? 7 : 1;
                }
                if (k < cost) { cost = k; best = c; }
            }
            Try(0); Try(best); foreach (var n in near) { Try(n.off + n.room); Try(n.off - n.room); }
            foreach (var n in near)
            {
                if (cost > 1e8f && Abs(n.d) < LEN + 1.5f && n.d > -1.5f) most = Min(most, n.v - 2);      // no room for both: the one behind gives way
                if (n.d <= 0 || Abs(n.off - off) > 2.15f && Abs(n.off - best) > 2.15f) continue; float keep = LEN + n.room - 1.4f; most = Min(most, n.d < keep + .3f ? n.v * .96f : Sqrt(n.v * n.v + 28 * (n.d - keep)));
            }
            return (best, Max(0, most));
        }
        void Separate(float dt)
        {
            float lim = T.halfW - 1.15f;
            for (int i = 0; i < cars.Count; i++) for (int j = 0; j < i; j++)
            {
                R a = cars[i], b = cars[j]; if (a.gone || b.gone) continue; float d = Gap(a.s, b.s), dl = b.lat - a.lat, ox = LEN + .3f - Abs(d), oy = WID + .15f - Abs(dl); if (ox <= 0 || oy <= 0) continue;
                float side = dl != 0 ? Sign(dl) : i % 2 != 0 ? 1 : -1, mv = Min(oy, 5 * dt) / 2; a.lat = Clamp(a.lat - side * mv, -lim, lim); b.lat = Clamp(b.lat + side * mv, -lim, lim);
                if (oy > .5f) { R back = d > 0 ? a : b, front = d > 0 ? b : a; back.v = Min(back.v, front.v * .96f); back.s -= Min(ox, 4 * dt); }
            }
        }
        /// <summary>where a car stands on the map and which way it points</summary>
        (float x, float z, float h) Spot(R r)
        {
            float u = (r.s % L + L) % L / ds; int i = Min(N - 1, (int)u), j = (i + 1) % N; float f = u - i, tx = Lerp(T.tx[i], T.tx[j], f), tz = Lerp(T.tz[i], T.tz[j], f), v = Max(8, r.v);
            return (Lerp(T.px[i], T.px[j], f) - tz * r.lat, Lerp(T.pz[i], T.pz[j], f) + tx * r.lat, Atan2(tx * v - tz * r.latV, tz * v + tx * r.latV));
        }
        /// <summary>Your car against the others: two boxes of the same weight. They stop closing in and slide apart, and a knock off centre turns yours (in Easy and Rookie the car catches most of that).</summary>
        void Contacts(float dt)
        {
            const float M = Vehicle.Mass, HL = LEN / 2, HW = WID / 2; var V = g.V; var c = g.car; float turn = g.ai ? .55f : g.easy ? Min(.2f, Aid.Knock) : g.rookie ? Aid.Knock : 1, px = Sin(V.h), pz = Cos(V.h), y = You;
            foreach (var r in cars)
            {
                r.hitT = Max(0, r.hitT - dt); if (r.gone || Abs(Gap(y, r.s)) > LEN + 3) continue; var (rx, rz, rh) = Spot(r); float ux = Sin(rh), uz = Cos(rh), X = c.x - rx, Z = c.z - rz, deep = 99, nx = 0, nz = 0;
                // the shortest way to push the two boxes apart; n points from the other car to yours
                void Apart(float ax, float az) { float far = X * ax + Z * az, over = HL * (Abs(ux * ax + uz * az) + Abs(px * ax + pz * az)) + HW * (Abs(uz * ax - ux * az) + Abs(pz * ax - px * az)) - Abs(far); if (over < deep) { deep = over; float k = far < 0 ? -1 : 1; nx = ax * k; nz = az * k; } }
                Apart(ux, uz); Apart(uz, -ux); Apart(px, pz); Apart(pz, -px); if (deep <= 0) continue;
                // where they touch: the middle of the corners that are inside the other box
                float cx = 0, cz = 0; int count = 0;
                void Corners(float ox, float oz, float fx, float fz, float qx, float qz, float gx, float gz) { for (int k = 0; k < 4; k++) { float a = k < 2 ? HL : -HL, b = k % 2 == 0 ? HW : -HW, x = ox + fx * a + fz * b, z = oz + fz * a - fx * b; if (Abs((x - qx) * gx + (z - qz) * gz) < HL + .02f && Abs((x - qx) * gz - (z - qz) * gx) < HW + .02f) { cx += x; cz += z; count++; } } }
                Corners(c.x, c.z, px, pz, rx, rz, ux, uz); Corners(rx, rz, ux, uz, c.x, c.z, px, pz); if (count > 0) { cx /= count; cz /= count; } else { cx = (c.x + rx) / 2; cz = (c.z + rz) / 2; }
                float f = (cx - V.x) * px + (cz - V.z) * pz, l = (cx - V.x) * pz - (cz - V.z) * px, nf = nx * px + nz * pz, nl = nx * pz - nz * px; var (vf, vl) = V.At(f, l); float hit = Max(0, (ux * nx + uz * nz) * r.v - (vf * nf + vl * nl)), arm = (f * nl - l * nf) * turn, j = 1.1f * (g.rookie && !g.ai ? Min(hit, Aid.Shove) : hit) / (2 / M + arm * arm / Vehicle.Iz);
                g.lastHit = Max(g.lastHit, hit); if (Sim.Watch != null) g.touch = $"touching at {f:0.0} ahead {l:0.0} left, push {nf:0.0}/{nl:0.0}, deep {deep:0.00}, them {r.v * 3.6f:0}"; V.Knock(f * turn, l * turn, j * nf, j * nl); int i = g.idx; float along = nx * T.tx[i] + nz * T.tz[i], side = nx * T.nx[i] + nz * T.nz[i], lim = T.halfW - 1.15f; r.v = Max(0, r.v - j / M * along); r.laneV = Clamp(r.laneV - j / M * side, -5, 5);
                g.Nudge(nx * deep / 2, nz * deep / 2); r.s -= deep / 2 * along; r.lat = Clamp(r.lat - deep / 2 * side, -lim, lim);
                if (r.hitT == 0) { bool soft = hit < 2.5f, front = f > 2 && nf < -.5f; if (front && hit > 5) g.DamageWing(l < 0, Clamp((hit - 3) / 26, .08f, .8f)); g.shake = Max(g.shake, soft ? .2f : .5f); g.Buzz(soft ? 25 : 60, soft ? .25f : .5f); if (!soft) { g.Thud(); if (hit <= 5 || !front) g.Msg("CONTACT", U.Hex("#ff8a3d"), .7f); } }
                r.hitT = .5f;
            }
        }
        float over;
        /// <summary>1 with another car right beside the demo driver, 0 with nobody within 25 m: it brakes a little earlier in company</summary>
        public float Crowd { get { float y = You, c = 0; foreach (var r in cars) if (!r.gone) c = Max(c, 1 - (Abs(Gap(y, r.s)) - 7) / 18); return Clamp01(c); } }
        /// <summary>how the demo driver gets round the others: metres to the right of the racing line, and the most speed it may carry</summary>
        public (float shift, float most) Dodge(float dt)
        {
            if (g.phase != Phase.Race) { over = 0; return (0, 999); } int i = g.idx; float lim = T.halfW - 1.25f, y = You, v = g.car.v, to = line[(i + RoundToInt(v * .35f / ds)) % N], lo = -lim - to, hi = lim - to;
            near.Clear(); foreach (var r in cars) if (!r.gone) See(y, v, r.s, r.lat, r.v, 2.9f, lo, hi); var (lane, most) = Way(g.lat - line[i], over, vp[i], lo, hi); over = U.Approach(over, lane, dt * Lerp(1, 3.4f, v / 40)); return (over, most);
        }
        /// <summary>slipstream, 0 to 1, from the car you are tucked in behind</summary>
        public float TowFor()
        {
            if (g.car.v < 40) return 0; float t = 0, y = You; foreach (var r in cars) { float d = Gap(y, r.s); if (!r.gone && d > 4 && d < 38 && Abs(r.lat - g.lat) < 1.8f) t = Max(t, 1 - (d - 4) / 34); } return t;
        }
        /// <summary>works out where each car stands on the road, in Unity space</summary>
        public void Pose()
        {
            foreach (var r in cars)
            {
                float u = (r.s % L + L) % L / ds; var (x, z, h) = Spot(r); float Y(float m) { float q = u + m / ds; int a = FloorToInt(q); return T.YAt(a, q - a); } float yF = Y(1.7f), yR = Y(-1.7f);
                r.pos = U.V(x, (yF + yR) / 2, z); r.heading = h; r.tilt = Atan((yF - yR) / 3.4f);
            }
        }
        // ---------- replay ----------
        public float[] Snap() { var a = new float[cars.Count * 3]; for (int i = 0; i < cars.Count; i++) { a[i * 3] = cars[i].s; a[i * 3 + 1] = cars[i].lat; a[i * 3 + 2] = cars[i].gone ? 1 : 0; } return a; }
        public void Save() => live = cars.Select(r => new R { s = r.s, lat = r.lat, gone = r.gone, v = r.v, latV = r.latV }).ToList();
        public void Restore() { if (live == null) return; for (int i = 0; i < cars.Count; i++) { var (r, l) = (cars[i], live[i]); r.s = l.s; r.lat = l.lat; r.gone = l.gone; r.v = l.v; r.latV = l.latV; } live = null; }
        public void Show(float[] a, float[] b, float u, float span) { for (int i = 0; i < cars.Count; i++) { var r = cars[i]; r.s = Lerp(a[i * 3], b[i * 3], u); r.lat = Lerp(a[i * 3 + 1], b[i * 3 + 1], u); r.gone = a[i * 3 + 2] > 0; r.v = (b[i * 3] - a[i * 3]) / Max(.01f, span); r.latV = (b[i * 3 + 1] - a[i * 3 + 1]) / Max(.01f, span); r.spin = r.s; r.roll = r.dive = 0; int q = Min(N - 1, (int)((r.s % L + L) % L / ds)); r.turn = Clamp(3.9f * T.line.k[q], -.4f, .4f); } }
        /// <summary>Final order. Cars still running are placed by the time they are on course for.</summary>
        public List<(Team team, float t, bool you)> Result()
        {
            float end = g.totalLaps * L; var list = cars.Select(r => (r.team, r.t ?? g.raceT + (end - r.s) / Max(15, Max(0, r.s) / Max(1, g.raceT)), false)).ToList(); list.Add((g.team, g.raceT + g.penTotal + g.penalty, true)); youEnd = end; return list.OrderBy(q => q.Item2).ToList();
        }
    }
}
