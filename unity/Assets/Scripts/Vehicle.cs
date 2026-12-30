using System;
using static System.MathF;

namespace Pitwall
{
    /// <summary>What the driver asks of the car.</summary>
    public struct Pedals { public float thr, brk, steer; public bool boost, reverse; public int ers; }

    /// <summary>One wheel and its tyre.</summary>
    public struct Wheel
    {
        public float x, y, r;                 // where it sits from the centre of mass (forward, left) and its radius, m
        public float w, ang;                  // spin (rad/s) and how far it has turned, for drawing
        public float kap, tan;                // slip ratio and slip angle, after the lag of the rubber
        public float fz, fx, fy;              // load, and the push the tyre makes along and across the wheel, N
        public float rho, slide;              // share of the peak slip in use (1 = the limit) and the speed the rubber slides at, m/s
        public float mu, drag, bump, kerb;    // the ground: grip, how much it drags, its height, and 1 on a kerb
        public float comp, load0;             // suspension travel (m) and static load (N)
        public float temp, wear, grip;        // tread temperature (°C), wear 0..1 and what both leave of the grip
        public float locked;                  // how long it has been locked, s
    }

    /// <summary>
    /// A 2026 Formula 1 car: four sprung wheels, load-sensitive tyres that share their grip between cornering, braking and
    /// driving, a 1.6 V6 turbo with a fuel-flow limit, an electric motor on the rear axle, an 8-speed gearbox with a
    /// limited-slip differential, and wings that open on the straights. Nothing here knows about the track or the race;
    /// everything is SI units. x forward, y left, turning left is positive.
    /// </summary>
    public sealed class Vehicle
    {
        public const float G = 9.81f, Mass = 800, Iz = 1120, A = 1.87f, B = 1.53f, WB = A + B, Hcg = .27f, TrackF = 1.6f, TrackR = 1.53f;
        const float SprungP = 900, SprungR = 210;                                      // pitch and roll inertia
        const float Kf = 185e3f, Kr = 160e3f, Cf = 6.4e3f, Cr = 6e3f, ArbF = 100e3f, ArbR = 80e3f; // springs, dampers, anti-roll bars
        const float Fz0 = 3000, Sens = .13f;                                           // tyres lose some grip per newton as the load grows
        public const float TanF = .112f, TanR = .104f; const float MuF = 1.77f, MuR = 1.81f, MuLong = 1.07f, KapP = .1f, LagX = .13f, LagY = .3f;
        const float C = 1.44f, E = -.15f; static readonly float Bm; static readonly float[] Inv = new float[65];
        const float Jw = 1.35f, Je = .05f, Rho = 1.2f, Crr = .013f, Lock = .42f;

        // ---------- set for the race ----------
        public float modeGrip = 1, clZ, cdZ, clX, cdX, balance = .445f, air = 1;       // wings shut for corners (Z) or open on straights (X)
        public float tc = 1.25f, abs = 0, esc = 0, align = .8f, selfSteer = .35f, trail = .6f, calm = .08f, bite = 1, corner = 1, mix = 1, rescue = 0;            // driver aids
        internal static float Press = 60, Turn = 10; public bool buttons;                                                           // steering, gas and brake are on/off buttons: the driver's hands and feet do the fine work that a stick and triggers would allow
        public float wingLoss, wingBias, tow, dirty;                                   // front wing damage 0..1 and which side, slipstream
        // ---------- where it is ----------
        public float x, z, h, u, w, r;                                                 // position, heading; speed forward, speed left, turning rate
        public readonly Wheel[] W = new Wheel[4];                                      // front left, front right, rear left, rear right
        public float heave, heaveV, pitch, pitchV, roll, rollV;                        // the body on its springs (m, rad): down, nose down, right side down
        public float steer, delta, thr, brk, wing;                                     // steering input and front wheel angle, pedals after the driver's foot, wing opening 0..1
        // ---------- power unit ----------
        public int gear = 1; public float rpm = 4000, shiftT, shiftWait, clutch; public bool limiter, cut;
        public float soc = 1, deployW, harvestW, spentJ, iceW;                         // battery 0..1, electric power out and in, energy used
        public const float Battery = 4e6f, KMax = 350e3f;
        // ---------- results ----------
        public float ax, ay, downforce, slope, crest;                                  // accelerations felt (m/s²), wing load (N); set by the road: gradient and vertical curvature
        public float maxSteer = .3f, tcCut, lockF, lockR; float turnMax = 17;

        static Vehicle()
        {
            float want = Tan(PI / (2 * C)), b = want; for (int i = 0; i < 30; i++) { float f = b - E * (b - Atan(b)) - want, d = 1 - E * (1 - 1 / (1 + b * b)); b -= f / d; }
            Bm = b;
            for (int i = 0; i <= 64; i++) { float t = i / 64f, lo = 0, hi = 1; for (int q = 0; q < 24; q++) { float m = (lo + hi) / 2; if (Shape(m) < t) lo = m; else hi = m; } Inv[i] = hi; }
        }
        /// <summary>the tyre curve: slip in shares of the peak slip in, grip in shares of the peak grip out</summary>
        public static float Shape(float s) { float b = Bm * s; return Sin(C * Atan(b - E * (b - Atan(b)))); }
        static float Unshape(float f) { f = Math.Clamp(f, 0, 1) * 64; int i = Math.Min(63, (int)f); return Inv[i] + (Inv[i + 1] - Inv[i]) * (f - i); }
        public static float Clamp01(float v) => v < 0 ? 0 : v > 1 ? 1 : v;
        static float Lerp(float a, float b, float t) => a + (b - a) * Clamp01(t);
        static float Approach(float v, float t, float d) => v < t ? Min(t, v + d) : Max(t, v - d);
        static float Sgn(float v) => v > 0 ? 1 : v < 0 ? -1 : 0;

        /// <summary>wings for the circuit: 0 = Monza, 1 = Monaco; air is the density against sea level</summary>
        public void Setup(float level, float density)
        {
            clZ = 3.55f + 1.15f * level; cdZ = 1.02f + .3f * level; clX = 1.75f + .55f * level; cdX = .72f + .16f * level; air = density;
        }
        public Vehicle()
        {
            Setup(.6f, 1);
            W[0] = new Wheel { x = A, y = TrackF / 2, r = .355f }; W[1] = new Wheel { x = A, y = -TrackF / 2, r = .355f }; W[2] = new Wheel { x = -B, y = TrackR / 2, r = .36f }; W[3] = new Wheel { x = -B, y = -TrackR / 2, r = .36f };
            for (int i = 0; i < 4; i++) { W[i].load0 = Mass * G * (i < 2 ? B : A) / WB / 2; W[i].fz = W[i].load0; W[i].mu = W[i].grip = 1; W[i].temp = 90; }
        }
        public void Place(float px, float pz, float heading)
        {
            x = px; z = pz; h = heading; u = w = r = 0; heave = heaveV = pitch = pitchV = roll = rollV = 0; steer = delta = thr = brk = wing = 0; gear = 1; rpm = 4000; shiftT = shiftWait = 0; ax = ay = 0; deployW = harvestW = 0;
            for (int i = 0; i < 4; i++) { ref var q = ref W[i]; q.w = q.kap = q.tan = q.fx = q.fy = q.rho = q.slide = q.comp = 0; q.fz = q.load0; }
        }
        public float Speed => Sqrt(u * u + w * w);
        /// <summary>how far the nose points away from where the car is going; + is nose to the left</summary>
        public float Beta => Speed > 1.5f ? -Atan2(w, u) : 0;

        // ---------- engine ----------
        static readonly float[] TopSpeed = { 0, 104, 143, 180, 216, 251, 286, 322, 362 };  // km/h in each gear at 12 800 rpm
        const float ShiftUp = 12800;
        static float Ratio(int g) => ShiftUp * PI / 30 / (TopSpeed[g] / 3.6f / .36f);
        /// <summary>the V6 at full throttle, W: the rules cap its fuel flow, so the power is flat from 10 500 rpm and falls with friction above 12 500</summary>
        public static float IcePower(float n) { n = Max(n, 3500); return 400e3f * Min(1, (.27f * n + 165) / 3000) * (n > 12500 ? 1 - (n - 12500) / 2500 * .16f : 1) * (n > 14800 ? Max(0, 1 - (n - 14800) / 300) : 1); }
        /// <summary>what the electric motor may give at a speed (m/s), W: it fades out above 290 km/h, later with the overtake button</summary>
        public static float KPower(float v, bool over) { float k = v * 3.6f; return 1000 * Math.Clamp(over ? 7100 - 20 * k : k < 340 ? 1800 - 5 * k : 6900 - 20 * k, 0, 350); }

        /// <summary>the gear and engine speed that go with a road speed (m/s), for replays</summary>
        public static (int gear, float rpm) Revs(float v) { int g = 1; while (g < 8 && v * 3.6f > TopSpeed[g] * .99f) g++; return (g, Math.Clamp(v / .36f * Ratio(g) * 30 / PI, 5200, 13000)); }

        float phaseBump;
        /// <summary>One small step of time (at most 1/400 s).</summary>
        public void Step(in Pedals p, float dt)
        {
            float v = Speed, au = Abs(u), cb2 = v > 3 ? u * u / (v * v) : 1;
            // ---------- wings
            bool open = !p.reverse && p.thr > .9f && p.brk < .02f && u > 44 && Abs(steer) < .22f && Abs(Beta) < .05f && W[0].drag + W[1].drag + W[2].drag + W[3].drag < .05f;
            wing = Approach(wing, open ? 1 : 0, dt * (open ? 2.6f : 6));
            float q = .5f * Rho * air * u * u * (u > 0 ? 1 : .2f), cl = Lerp(clZ, clX, wing) * (.35f + .65f * cb2 * cb2), cd = Lerp(cdZ, cdX, wing) * (1 - .27f * tow) + .5f * (1 - cb2);
            float dfF = q * cl * balance * (1 - .62f * wingLoss) * (1 - .22f * dirty), dfR = q * cl * (1 - balance) * (1 - .06f * wingLoss) * (1 - .08f * dirty); downforce = dfF + dfR;

            // ---------- springs: the load on each tyre
            float gExtra = Mass * crest, sumK = 0, sumP = 0, sumR = 0;
            for (int i = 0; i < 4; i++)
            {
                ref var t = ref W[i]; bool f = i < 2; float bump = t.bump;
                if (t.kerb > 0) bump += .012f * t.kerb * (1 + Sin((phaseBump + t.x) * 6.9f + i));
                float c = heave + pitch * t.x - roll * t.y + bump, cv = (c - t.comp) / dt; t.comp = c; cv = Math.Clamp(cv, -1.2f, 1.2f);
                t.fz = (f ? Kf : Kr) * c + (f ? Cf : Cr) * cv;
            }
            float arbF = ArbF * (W[0].comp - W[1].comp) / 2, arbR = ArbR * (W[2].comp - W[3].comp) / 2; W[0].fz += arbF; W[1].fz -= arbF; W[2].fz += arbR; W[3].fz -= arbR;
            for (int i = 0; i < 4; i++) { ref var t = ref W[i]; float el = Max(t.fz, -t.load0); sumK += el; sumP += el * t.x; sumR -= el * t.y; t.fz = el + t.load0; }
            phaseBump += u * dt; if (phaseBump > 1000) phaseBump -= 1000;

            // ---------- steering: the wheel asks for a share of the front tyres' grip, measured from where the front of the car is going
            steer = p.steer; float tail = Abs(Beta); if (buttons && v > 7 && Beta * steer > 0) steer *= 1 - Clamp01((tail - .16f) / .24f);      // an arrow button held into a slide: the hands unwind as the tail comes round, which holds the drift instead of spinning
            float bf = au > 1 ? Atan2(w + A * r, Max(au, 3)) : 0, s = Abs(steer), want = s < .97f ? Unshape(s) : Lerp(Unshape(.97f), 1.14f, (s - .97f) / .03f);
            float bias = wingBias * wingLoss * .18f, slow = Clamp01((au - 2) / 5), geo = Sgn(steer) * want * TanF + bias * TanF;
            float hold = Math.Clamp(WB * steer * turnMax / Max(9, v * v) - Sgn(steer) * Unshape(s * .9f) * TanR * .8f, -.4f, .4f), pull = Lerp(selfSteer, buttons ? 1 : align, (tail - .05f) / .07f), self = Lerp(1, pull, (au - 12) / 15);
            float d = p.reverse || u < .5f ? steer * .38f : Lerp(steer * .38f, geo + hold + (bf - hold) * self, slow); d += Math.Clamp(steer * turnMax / Max(9, v) - r, -1.5f, 1.5f) * (buttons ? Max(calm, .14f) : calm) * Clamp01((au - 8) / 12);   // hands that calm the nose when it swings faster than asked
            d = Math.Clamp(d, -Lock, Lock); delta = Approach(delta, d, dt * Turn); maxSteer = Max(.12f, Abs(geo + hold));
            float cs = Cos(delta), sn = Sin(delta);

            // ---------- tyres
            float grab = 1 + (bite - 1) * brk, fxB = 0, fyB = 0, mz = 0, capR = 0, capF = 0;
            for (int i = 0; i < 4; i++)
            {
                ref var t = ref W[i]; bool f = i < 2; float vx = u - r * t.y, vy = w + r * t.x, vl = f ? vx * cs + vy * sn : vx, vt = f ? -vx * sn + vy * cs : vy, al = Abs(vl), slip = t.w * t.r - vl;
                float lx = LagX, ly = LagY; t.kap = Math.Clamp((t.kap + slip * dt / lx) / (1 + Max(al, .4f) * dt / lx), -3, 3); t.tan = Math.Clamp((t.tan + vt * dt / ly) / (1 + Max(al, .4f) * dt / ly), -3, 3);
                float damp = Clamp01(1 - al / 8) * .05f, sx = (t.kap + slip * damp) / KapP, sy = (t.tan + vt * damp) / (f ? TanF : TanR), rho = Sqrt(sx * sx + sy * sy) + 1e-6f, m2 = mix * mix, rx = Sqrt(sx * sx + sy * sy * m2) + 1e-6f, ry = Sqrt(sx * sx * m2 + sy * sy) + 1e-6f;      // mix 1: a real tyre, which shares one grip between braking and steering; less than 1: Easy and Rookie can do both at once
                t.rho = rho; t.slide = Sqrt(slip * slip + vt * vt);
                float mu = (f ? MuF : MuR) * modeGrip * t.mu * t.grip * Pow(Max(t.fz, 200) / Fz0, -Sens) / (1 + .0025f * Max(0, rho - 1) * Min(t.slide, 60)), D = mu * t.fz;
                t.fx = Shape(rx) * D / rx * sx * MuLong * (sx * u < 0 ? grab : 1); t.fy = -Shape(ry) * D / ry * sy * corner; if (f) capF += D; else capR += D;
                float X = f ? t.fx * cs - t.fy * sn : t.fx, Y = f ? t.fx * sn + t.fy * cs : t.fy;
                float dragF = (Crr + t.drag) * t.fz, vw = Sqrt(vx * vx + vy * vy); if (vw > .05f) { float k = dragF * Clamp01(vw / 1.5f) / vw; X -= k * vx; Y -= k * vy; }
                fxB += X; fyB += Y; mz += t.x * Y - t.y * X;
            }

            float can = Min(capF * WB / B, capR * WB / A) / Mass * corner; turnMax += (can - turnMax) * Min(1, dt * 12);

            // ---------- pedals and power
            Power(p, dt, v, capF, capR, grab);

            // ---------- the car moves
            float drag = q * cd, gx = -Mass * G * slope; float side = -.5f * Rho * air * 1.4f * w * v;
            if (esc > 0 && v > 8)
            {   // Easy and Rookie: the car brakes single wheels to hold its line
                float need = Math.Clamp(-fyB / Mass / Max(v, 8) + r, -2, 2), beta = -Atan2(w, Max(au, 1)), over = Max(0, Abs(beta) - .045f) * Sgn(beta), most = 9e3f * (1 + rescue * Math.Clamp((Abs(beta) - .12f) / .15f, 0, 1)); mz += Math.Clamp(-(over * 95e3f + need * Abs(over) * 40e3f + (Abs(beta) > .03f ? (r - ay / Max(v, 8)) * 5e3f : 0)), -most, most) * esc;
            }
            float aX = (fxB - Sgn(u) * drag + gx) / Mass, aY = (fyB + side) / Mass; u += (aX + r * w) * dt; w += (aY - r * u) * dt; r += mz / Iz * dt;
            if (thr < .02f && brk > .3f && v < .35f) { u *= .9f; w *= .9f; r *= .9f; }
            float k8 = 1 - Exp(-dt * 30); ax += (aX - ax) * k8; ay += (aY - ay) * k8;
            h += r * dt; if (h > PI) h -= 2 * PI; else if (h < -PI) h += 2 * PI; float sh = Sin(h), ch = Cos(h); x += (u * sh + w * ch) * dt; z += (u * ch - w * sh) * dt;

            // ---------- the body on its springs
            float ms = Mass * .9f; heaveV += (dfF + dfR + gExtra - sumK) / ms * dt; pitchV += (-fxB * Hcg + dfF * A - dfR * B - sumP) / SprungP * dt; rollV += (fyB * Hcg - sumR) / SprungR * dt;
            heave += heaveV * dt; pitch += pitchV * dt; roll += rollV * dt;
        }

        void Power(in Pedals p, float dt, float v, float capF, float capR, float grab)
        {
            float wm = (W[2].w + W[3].w) / 2, R = W[2].r, ratio = Ratio(gear), nWheel = Abs(wm) * ratio * 30 / PI, au = Abs(u); bool rev = p.reverse; float kmh = au * 3.6f;
            // the feet: pedals take a moment to move. With buttons they also ease off when the tail comes round too far to catch
            float slide = Abs(Beta), gas = p.thr, stop = p.brk; if (buttons && !rev && abs < .5f && v > 7 && slide < 1.3f) { gas *= 1 - .85f * Clamp01((slide - .24f) / (r * Beta > 0 ? .22f : .4f)); stop *= 1 - .8f * Clamp01((slide - .09f) / .16f); }
            thr = Approach(thr, gas, dt * (gas > thr ? 5.5f : 14)); brk = Approach(brk, stop, dt * (stop > brk ? buttons ? Press : 9 : 14));
            // gearbox: a shift cuts the drive for a few hundredths of a second
            shiftT = Max(0, shiftT - dt); shiftWait = Max(0, shiftWait - dt); float nRoad = au / R * ratio * 30 / PI;
            if (!rev && shiftWait <= 0)
            {
                if (gear < 8 && nRoad > ShiftUp * (thr > .5f ? 1 : .94f)) { gear++; shiftT = .035f; shiftWait = .1f; }
                else if (gear > 1 && nRoad < (brk > .1f ? 9800 : thr > .6f ? 8600 : 7600) && au * 3.6f < TopSpeed[gear - 1] * .955f) { gear--; shiftT = .05f; shiftWait = .11f; }
            }
            if (rev) gear = 1; ratio = Ratio(gear); nWheel = Abs(wm) * ratio * 30 / PI;
            float launch = thr > .1f ? 5200 + 4300 * thr : 4000, n = Max(nWheel, launch * Clamp01(1.3f - au / 24)); clutch = nWheel >= n - 1 ? 1 : 0; float nT = Math.Clamp(n, 3500, 15000); rpm += (nT - rpm) * (1 - Exp(-dt * (shiftT > 0 ? 60 : 45))); limiter = nWheel > 14700;
            // battery
            float K = 0, H = 0, cap = KPower(au, p.boost || p.ers == 1), eta = .96f, firm = Clamp01(((W[2].mu * W[2].grip + W[3].mu * W[3].grip) / 2 - .62f) / .33f);      // 1 on a dry road, 0 in heavy rain or on grass
            if (soc > .002f && !rev && kmh > 50 && brk < .05f)
            {
                if (p.boost && thr > .5f) K = cap; else if (p.ers == 1 && thr > .5f) K = cap * .95f; else if (p.ers == 0 && thr > .75f) K = cap * Clamp01((soc - .06f) / .5f) * .9f;
                K *= Clamp01(soc * 40);
            }
            float torque = shiftT > 0 ? 0 : IcePower(n) / (Max(n, 3500) * PI / 30) * thr; float tk = Min(500, K / (Max(n, 3500) * PI / 30)); K = tk * Max(n, 3500) * PI / 30;
            if (p.ers == 2 && !p.boost && thr > .9f && kmh > 235 && soc < .995f) { H = 200e3f * Clamp01((kmh - 235) / 40); tk = -H / (Max(n, 3500) * PI / 30); }    // the engine charges the battery at the end of the straight
            if (thr < .03f && kmh > 60 && soc < .995f && !rev) H = 90e3f * (.3f + .7f * firm);                                                               // lifting off charges it too, gently in the rain
            float drive = (torque + tk) * ratio * eta, syR = Max(Abs(W[2].tan), Abs(W[3].tan)) / TanR * mix; iceW = torque * n * PI / 30;
            if (thr < .03f && !rev && brk < .02f)
            {   // off the gas the engine and the charging motor slow the rear wheels, but never more than the tyres can carry
                float turns = Max(8, Abs(wm)), coast = (38 + n * .0035f) * ratio * Clamp01(au / 8) + H / turns, most = .35f * capR * R * Sqrt(Max(.12f, 1 - Min(1, syR * syR * .8f))); if (coast > most) { H = Max(0, H - (coast - most) * turns); coast = most; } drive -= coast;
            }
            if (rev) drive = -900 * thr;
            // traction control: Easy and Rookie keep a margin, Pro lets the tyres go past their peak. On a wet road or on grass every foot is more careful
            float loose = buttons ? Min(tc, Lerp(1.06f, tc, Clamp01((40 - au) / 16) * Max(Abs(steer) * 1.4f - .5f, (slide - .06f) / .1f))) : tc, tgt = 1.15f + (loose - 1.15f) * firm; tcCut = 0;
            if (drive > 0 && !rev)
            {
                float free = tgt * tgt - syR * syR * Lerp(1.35f, .8f, (tgt - 1.06f) / .04f), sx = Sqrt(Max(free, .06f)), rho = Sqrt(sx * sx + syR * syR), room = Shape(rho) * sx / rho * capR * MuLong * R; float have = (W[2].kap + W[3].kap) / 2 / KapP, lim = room * Math.Clamp(1.12f + (sx - have) * 1.6f, .12f, 2.2f);
                if (drive > lim) { tcCut = 1 - lim / drive; float cut = drive - lim; drive = lim; float kWas = tk * ratio * eta; if (tk > 0) { float less = Min(cut, kWas); tk -= less / (ratio * eta); K = tk * Max(n, 3500) * PI / 30; } }
            }
            // differential: shares the drive, and holds the wheels together under load
            float dw = W[2].w - W[3].w, hold = 70 + .38f * Abs(drive), lk = Math.Clamp(dw * 160, -hold, hold), J = Jw + (clutch > 0 && shiftT <= 0 ? .5f * Je * ratio * ratio : 0);
            float tl = drive / 2 - W[2].r * W[2].fx - lk, tr = drive / 2 - W[3].r * W[3].fx + lk, m = (tl + tr) / (2 * J) * dt, df = (tl - tr) / (2 * Jw) * dt; W[2].w += m + df; W[3].w += m - df;
            for (int i = 0; i < 2; i++) W[i].w -= W[i].r * W[i].fx / Jw * dt;
            // brakes: the pressure follows the load the wings give, a little more at the front; the motor slows the rear axle and charges the battery
            lockF = lockR = 0; float back = 0;
            if (brk > .01f)
            {
                float fz = W[0].fz + W[1].fz, rz = W[2].fz + W[3].fz, turn = Min(1, Max(Abs(ay) / Max(8, turnMax), buttons && abs < .5f ? Abs(steer) * .85f : 0)), ease = Sqrt(1 - turn * turn * mix * mix * (buttons ? Max(trail, .85f) : trail)), share = Math.Clamp(fz / (fz + rz + 100) + .02f + .05f * turn, .4f, .8f), total = brk * Min(capF / share, capR / (1 - share)) * MuLong * grab * .97f * ease;
                for (int i = 0; i < 4; i++)
                {
                    ref var t = ref W[i]; bool f = i < 2; float T = total * (f ? share : 1 - share) / 2 * t.r, k = -t.kap * Sgn(u) / KapP; if (abs > 0) T *= Lerp(1, Min(1, 2 * t.fz / ((f ? fz : rz) + 1)), abs);      // the anti-lock gives the light wheel on the inside of a corner no more than it can hold
                    if (abs > 0) { float sy = t.tan / (f ? TanF : TanR) * mix, room = Sqrt(Max(.05f, 1 - Min(.96f, sy * sy * .8f))); T = Lerp(T, Min(T, T * room * 1.02f) * Math.Clamp(1.1f - (k - .85f) * 2.4f, .05f, 1.1f), abs); }
                    else { t.locked = k > 2.2f && au > 3 ? t.locked + dt : k < 1.1f ? Max(0, t.locked - dt * 6) : t.locked; if (t.locked > .22f) T *= .3f; }     // a locked wheel: the driver feels it and eases off
                    float J2 = f ? Jw : J, dW = T / J2 * dt; if (!f) back += T * Abs(t.w); if (Abs(t.w) <= dW) t.w = 0; else t.w -= Sgn(t.w) * dW;
                    if (au > 6 && k > 2.2f) { if (f) lockF = Max(lockF, Clamp01((k - 2.2f) / 4)); else lockR = Max(lockR, Clamp01((k - 2.2f) / 4)); }
                }
                if (soc < .995f && kmh > 40) H += Min(back, KMax - Min(H, KMax));
            }
            if (H > 0) K = 0; deployW = K; harvestW = H; float use = K / .95f * dt; spentJ += use; soc = Clamp01(soc + (H * .9f * dt - use) / Battery);
            for (int i = 0; i < 4; i++) { W[i].ang += W[i].w * dt; if (W[i].ang > 6283.185f) W[i].ang -= 6283.185f; }
        }

        /// <summary>a knock at a point of the car (forward, left of the centre of mass), as a push in the car's own directions (N s)</summary>
        public void Knock(float px, float py, float jx, float jy) { u += jx / Mass; w += jy / Mass; r += (px * jy - py * jx) / Iz; }
        /// <summary>speed of a point of the car, forward and left</summary>
        public (float, float) At(float px, float py) => (u - r * py, w + r * px);
    }
}
