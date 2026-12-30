using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using static UnityEngine.Mathf;

namespace Pitwall
{
    public enum Phase { Grid, Race, Done }
    public enum Surface { Road, Kerb, Runoff, Grass, Gravel }
    public class Car { public float x, z, h, v, thr, brk, steer, slip, beta, ers = 1, spin; public Car Copy() => (Car)MemberwiseClone(); }
    public struct Controls { public float steer, thr, brk; public bool boost, digital, buttons; }     // digital: steered with arrows; buttons: gas and brake are on/off
    public class LapRec { public float t, ers, pen; public bool valid, ai, pit; public string tyre; public int medal = -1; public List<string> coach = new(); }
    public class Corner { public int brake, apex, n; public float vIn, vMin; }

    /// <summary>The race: what is under the wheels, walls, tyres, energy, pit stops, track limits, laps, medals and coaching.
    /// The car itself is in Vehicle.cs, the racing line and the lap times it makes possible in RaceLine.cs.</summary>
    public class Sim
    {
        // ---------- what the screen, sound and phone need to hear about ----------
        public Action<string, Color, float> Msg = delegate { }; public Action<string, float> Coach = delegate { }; public Action<float, float> Buzz = delegate { };
        public Action Thud = delegate { }, Launch = delegate { }; public Action<int> Pops = delegate { }; public Action<bool> Shift = delegate { }; public Action<bool, int> Debris = delegate { }; public Action Finished = delegate { };
        static readonly Color White = Color.white, Red = U.Hex("#ff5a50"), Yellow = U.Hex("#ffd400"), Green = U.Hex("#3dff7a"), Orange = U.Hex("#ff8a3d"), Purple = U.Hex("#b48cff"), Teal = U.Hex("#27f4d2");

        public readonly Track T; public readonly Options opt; public readonly Team team; public readonly bool wet, easy, rookie; public readonly Challenge challenge; public readonly bool aiStart; public Rivals rivals;
        readonly int N; readonly float ds; public Car car = new(); public Controls input;
        public int idx, prevIdx; public float lat, raceT, lapStart; public Phase phase; public bool paused, ai;
        public int lap, totalLaps, limits, offs, pits, wallHits, resets, ersMode, gear; public bool rev, spinning, straightMode, harvesting, boosting, cue, wingGone, lapInvalid, neutral; public string boxReq;
        public float rpm, front, yaw, ax, ay, bodyRoll, bodyPitch, heave, tow, shake, lockUp, deploy, dmgL, dmgR, noHit, scrape, scrapeX, scrapeZ, topSpeed, penTotal, penalty, best, lapPen, ersUsedLap, carY; public Surface surface;
        public string tyre; public float temp, wear; public readonly HashSet<string> compoundsUsed = new(); public readonly List<LapRec> laps = new(); public int raceMedal = -1; public string stopFor; public float stopT, stopTotal; bool nose; float boxT;
        /// <summary>metres to a pit stop near enough to be announced; from then on one press on BOX calls it off</summary>
        public float? BoxIn => boxReq != null && phase == Phase.Race && raceT - boxT > 2.5f && T.L - Progress() < 500 ? Max(0, T.L - Progress()) : null;
        /// <summary>what the crew does in this stop</summary>
        public string PitJob => nose ? "New tyres and a new front wing" : "New tyres";
        public bool InPit => stopFor != null; public float cd, cdOut; public int lit; bool jump;
        /// <summary>for each wheel (front left, front right, rear left, rear right): suspension travel, how far it has turned, how hard it slides</summary>
        public readonly float[] comp = new float[4], roll = new float[4], slide = new float[4];
        public readonly Vehicle V = new(); public readonly Perf perf; readonly Pilot pilot = new(); internal readonly float refGrip; readonly float[] easyVp; float spentAt;
        public float[] refVp, refT, standT, flyT; public List<Corner> corners = new();
        internal float shifted; bool halfway, aiLap, lapPit, wrongShown; float revT, kerbT, wallT, popT, lastThr, stuckT; (int i, float d, float t)? off;
        float[] logV, logB, logT; readonly List<(int i, string what)> inc = new(); readonly List<(float at, Action fn)> later = new(); float clock;
        public static readonly string[] ErsName = { "BALANCED", "OVERTAKE", "HARVEST" };
        static readonly string[] ErsTip = { "Deploys a little on full throttle, harvests under braking", "Deploys hard whenever you are on the throttle", "No deployment; harvests at the end of straights too" };

        public Sim(Track t, Options o, Challenge ch, bool demo)
        {
            T = t; opt = o; N = t.N; ds = t.ds; team = Content.I.teams[o.team]; wet = o.weather == "wet"; easy = o.mode == Mode.Easy; rookie = o.mode != Mode.Pro; challenge = ch; aiStart = demo; totalLaps = o.laps;
            // the reference lap: this car on this racing line, driven with a little in hand
            var (level, air) = Setups.Of(t.info.id); V.Setup(level, air); refGrip = wet ? Compound.All["W"].wet : 1; perf = new Perf(V, ModeMu * refGrip, .6f); refVp = t.line.Speeds(perf, Skill, i => t.slope[i]); refT = new float[N + 1];
            for (int i = 0; i < N; i++) refT[i + 1] = refT[i] + 2 * t.line.len[i] / (refVp[i] + refVp[(i + 1) % N]);
            if (easy) { var bend = new float[N]; for (int i = 0; i < N; i++) { float m = 0; for (int q = -3; q <= 3; q++) m += Abs(t.k[t.W(i + q)]) / 7; bend[i] = Max(m, Abs(t.line.k[i])); } easyVp = t.line.Speeds(perf, .8f, i => t.slope[i], bend); }
            guide = easy ? easyVp : t.line.Speeds(rookie ? new Perf(V, ModeMu * refGrip * (1 + Aid.Trust * ((wet ? Aid.CornerWet : Aid.Corner) - 1)), .6f) : perf, rookie ? .8f : .85f, i => t.slope[i]);      // the line counts on part of Rookie's extra grip and keeps the rest in hand
            for (int i = 0; i < N; i++)
            {
                if (!(refVp[i] >= refVp[t.W(i - 1)] && refVp[t.W(i + 1)] < refVp[i] - .01f)) continue;
                int j = i; while (refVp[(j + 1) % N] < refVp[j % N] - .001f && j - i < N / 2) j++;
                if (refVp[i] - refVp[j % N] >= 8) corners.Add(new Corner { brake = i, apex = j % N, vIn = refVp[i], vMin = refVp[j % N] });
            }
            corners.Sort((a, b) => a.apex.CompareTo(b.apex)); for (int i = 0; i < corners.Count; i++) corners[i].n = i + 1;
            standT = Medals.Targets(t.info, o.mode, wet, true); flyT = Medals.Targets(t.info, o.mode, wet, false);
            ghosts["stand"] = Ghost.Load(GhostKey("stand"), t); ghosts["fly"] = Ghost.Load(GhostKey("fly"), t);
        }
        /// <summary>in the rain a good driver keeps off the kerbs: metres from the line towards the middle of the road</summary>
        internal float Shy(int i) { if (!wet) return 0; float o = T.line.off[i], m = T.halfW - 1.7f; return Clamp(o, -m, m) - o; }
        internal float ModeMu => opt.mode == Mode.Pro ? 1 : 1.08f; string Aids => easy ? "easy" : rookie ? "rookie" : "pro";
        /// <summary>how much of the grip the reference lap and the demo driver use</summary>
        public const float Skill = .88f;
        /// <summary>the speed the coloured line asks for at each point: the reference lap with more in hand, for people</summary>
        public readonly float[] guide;
        /// <summary>how much slower than on fresh tyres and with a whole wing the car must take a corner, as a share</summary>
        public float Worn => Clamp(1 - Sqrt(TyreGrip() / refGrip), 0, .3f) + .12f * Min(1, dmgL + dmgR);
        void Later(float s, Action f) => later.Add((clock + s, f));

        // ---------- race flow ----------
        public const int GridBack = 7;
        public void Restart()
        {
            later.Clear(); int i = (N - GridBack) % N;
            car = new Car { x = T.px[i] - T.nx[i] * 2.8f, z = T.pz[i] - T.nz[i] * 2.8f, h = T.Heading(i) };
            idx = prevIdx = i; lat = -2.8f; phase = Phase.Grid; cd = 0; lit = 0; cdOut = 4.6f + UnityEngine.Random.value * 1.4f; raceT = lapStart = 0; lap = 1; laps.Clear();
            halfway = lapInvalid = false; off = null; limits = offs = 0; lapPen = penTotal = 0; revT = noHit = kerbT = wallT = tow = 0;
            jump = false; penalty = topSpeed = shake = 0; best = Store.Best(T.info.id); rec.Clear(); raceMedal = -1;
            tyre = Compound.All.ContainsKey(opt.tyre) ? opt.tyre : "M"; temp = Compound.All[tyre].start; wear = 0; ersMode = 0; ersUsedLap = deploy = 0; harvesting = false;
            dmgL = dmgR = 0; wingGone = false; boxReq = stopFor = null; pits = 0; lapPit = false; compoundsUsed.Clear(); compoundsUsed.Add(tyre); wallHits = resets = 0;
            wrongShown = false; popT = lastThr = stuckT = 0; replay.Clear(); replayAcc = 0; NewLog(); paused = false; ai = aiLap = aiStart; rpm = 4000; surface = Surface.Road; carY = T.ty[i]; Aid.Set(V, ai ? "rookie" : Aids); V.soc = 1; V.spentJ = spentAt = 0; Put(car.x, car.z, car.h); pilot.Find(T.line, V.x, V.z, true);
            Msg(ai ? $"AI DEMO LAP · {Desk.Say("TOUCH A PEDAL", "PRESS THE GAS")} TO TAKE OVER" : challenge != null ? $"CHALLENGE · {challenge.title.ToUpper()}" : "GET READY", White, ai ? 2.6f : 1.8f);
            if (challenge != null && !ai) Coach(Learn.Told(challenge), 5); rivals?.Reset();
        }
        public bool CanAct()
        {
            if (phase == Phase.Grid) Msg("WAIT FOR LIGHTS OUT", Yellow, 1); else if (phase == Phase.Race && ai) Msg("THE AI IS DRIVING · TAKE OVER FIRST", Yellow, 1.3f);
            return phase == Phase.Race && !ai;
        }
        public void Respawn()
        {
            if (paused || InPit || !CanAct()) return; int i = idx; int cut = EndOff();
            Put(T.px[i], T.pz[i], T.Heading(i)); noHit = 2.5f; Snap = true;
            if (easy) { Msg(cut > 0 ? $"CAR RESET · CORNER CUT +{cut} s" : "CAR RESET", Yellow, 1.2f); return; }
            AddPen(3); Msg($"CAR RESET · +{3 + cut} s", Yellow, 1.5f);
        }
        /// <summary>the camera should jump, not glide, on the next frame</summary>
        public bool Snap = true;
        /// <summary>Box at the end of this lap. Each press picks the next tyre; a last press cancels, and so does a single one once the screen announces the stop.</summary>
        public void CallBox()
        {
            if (paused || InPit || !CanAct()) return; if (lap >= totalLaps) { Msg("LAST LAP · NO PIT STOP", Yellow, 1.3f); return; }
            var o = (wet ? new[] { "I", "W", "M", "S", "H" } : new[] { "M", "H", "S", "I", "W" }).Where(c => c != tyre || wear > .15f).ToList();
            int k = BoxIn != null ? o.Count : boxReq != null ? o.IndexOf(boxReq) + 1 : 0; boxReq = k < o.Count ? o[k] : null; boxT = raceT;
            Msg(boxReq != null ? $"BOX THIS LAP · {Compound.All[boxReq].name.ToUpper()}" : "BOX CANCELLED", boxReq != null ? Compound.All[boxReq].color : White, 1.3f);
        }
        public void CycleErs() { ersMode = (ersMode + 1) % 3; Msg($"ERS · {ErsName[ersMode]}", Teal, 1.2f); Coach(ErsTip[ersMode], 2.6f); }

        // ---------- where the car is ----------
        void Locate()
        {
            float bd = float.MaxValue; int bi = idx;
            for (int q = -30; q <= 30; q++) { int i = T.W(idx + q); float a = T.px[i] - car.x, b = T.pz[i] - car.z, dd = a * a + b * b; if (dd < bd) { bd = dd; bi = i; } }
            if (bd > 3600) for (int i = 0; i < N; i++) { float a = T.px[i] - car.x, b = T.pz[i] - car.z, dd = a * a + b * b; if (dd < bd) { bd = dd; bi = i; } }
            prevIdx = idx; idx = bi; lat = (car.x - T.px[bi]) * T.nx[bi] + (car.z - T.pz[bi]) * T.nz[bi];
        }
        /// <summary>metres driven this lap (negative on the grid, before the line)</summary>
        public float Progress() => idx * ds + (car.x - T.px[idx]) * T.tx[idx] + (car.z - T.pz[idx]) * T.tz[idx] - (!halfway && idx > N * .8f ? T.L : 0);
        public float RoadY(float s)
        {
            float t = ((car.x + Sin(car.h) * s - T.px[idx]) * T.tx[idx] + (car.z + Cos(car.h) * s - T.pz[idx]) * T.tz[idx]) / ds; int f = FloorToInt(t); return T.YAt(idx + f, t - f);
        }
        internal float TyreGrip()
        {
            var C = Compound.All[tyre]; float tf = Clamp(1 - .006f * Max(0, C.lo - temp) - .004f * Max(0, temp - C.hi), .86f, 1);
            return (wet ? C.wet : C.dry) * tf * (1 - .16f * Min(wear, 1.4f));
        }
        float soonOut;      // 0 to 1: how far off the road the car will be in half a second
        /// <summary>Follow the road for the driver, more firmly near the edge; the driver still picks the line. Easy gets all of it, the arrow buttons in Rookie a share.</summary>
        float HelpSteer(float u, float share)
        {
            float v = car.v, lim = T.halfW - 1.7f, psi = U.Wrap(car.h - car.beta - T.Heading(idx)), ahead = 8 + .45f * v, soon = lat - Sin(psi) * v * .6f, edge = Clamp01((Abs(soon) - (T.halfW - 3.5f)) / 2.5f);
            float bend = -T.k[T.W(idx + RoundToInt(v * .12f / ds))] + 2 * (lat - Clamp(lat, -lim, lim)) / (ahead * ahead) - 2 * Sin(psi) / ahead, road = Clamp(v * v * bend / Max(6, perf.Turn(v) * V.corner), -1, 1);      // + is left, as in the car
            if (!rookie) road *= 1 - Clamp01((Abs(car.beta) - .09f) / .09f);      // Pro: a slide belongs to the driver
            float yield = rookie ? Aid.Yield : Aid.ProYield, ease = share > 0 && u * soon < 0 ? .5f * Clamp01((Abs(soon) - (T.halfW - 1)) / 2.5f) : 0; soonOut = Clamp01((Abs(soon) - (T.halfW - .8f)) / 3); float hold = road * (.45f + .45f * edge) * share; if (!easy) { float firm = Clamp01((pressT - .12f) / .2f); if (hold * u < 0) hold *= Lerp(1, yield, firm); ease *= Lerp(1, input.brk > .5f || !rookie ? yield : Aid.Edge, firm); }      // on the brakes the driver decides alone; on the gas the edge of the road keeps some of its pull      // a tap is straightened out again; an arrow that stays down means it, and the help gives way
            return Clamp(hold + u * (1 - ease) * Lerp(1, 1 - Aid.Soft * share, (v - 15) / 35), -1, 1);      // at speed a thumb on the arrow asks for less: enough for every corner together with the help, and no weaving on the straights
        }
        /// <summary>tests: the last second and a half, written to the log when the car spins</summary>
        internal static List<string> Watch; internal float lastHit, slidT; internal string touch = "";
        float pressT, pressed;      // how long the same arrow has been down
        float hand;         // how far the arrow buttons have turned the wheel, + is left
        /// <summary>how much of the steering the road asks for on one side (+1 left, -1 right) within the next half second, 0 to 1</summary>
        float Need(float side)
        {
            float v = car.v, k = 0, ahead = 8 + .45f * v, lim = T.halfW - 1.7f, psi = U.Wrap(car.h - car.beta - T.Heading(idx)); for (int q = 0; q < 5; q++) { int j = T.W(idx + RoundToInt(v * q * .14f / ds)); k = Max(k, side * T.line.k[j], -side * (T.k[T.W(j - 2)] + T.k[j] + T.k[T.W(j + 2)]) / 3); }
            return Clamp01(v * v * (k + side * (2 * (lat - Clamp(lat, -lim, lim)) / (ahead * ahead) - 2 * Sin(psi) / ahead)) / Max(6, perf.Turn(v)));
        }
        // ---------- one step ----------
        public void Tick(float frame) { int n = Max(2, CeilToInt(frame * 120)); for (int i = 0; i < n; i++) Step(frame / n); }
        void Step(float dt)
        {
            clock += dt; for (int q = later.Count - 1; q >= 0; q--) if (q < later.Count && later[q].at <= clock) { var f = later[q].fn; later.RemoveAt(q); f(); }
            var c = car; var P = input;
            if (phase == Phase.Grid)
            {
                cd += dt; lit = Clamp(FloorToInt((cd - .8f) / .8f) + 1, 0, 5);
                if (cd < cdOut)
                {
                    if (lit > 0 && P.thr > .2f && !jump && !ai) { jump = true; if (easy) Msg("WAIT FOR THE LIGHTS", Yellow, 1.4f); else { penalty = 5; Msg("JUMP START · +5s PENALTY", Yellow, 2); } }
                }
                else { phase = Phase.Race; lit = 0; Msg("GO GO GO!", Green, 1.2f); Launch(); }
                c.thr = V.thr = U.Approach(c.thr, P.thr, dt * 6); rpm = V.rpm = Lerp(rpm, 5000 + c.thr * 6300 + (c.thr > .5f ? 350 * Sin(clock * 34) : 0), 1 - Exp(-dt * 14)); gear = 1; neutral = c.thr < .1f; return;
            }
            bool racing = phase == Phase.Race;
            if (InPit) { stopT -= dt; raceT += dt; c.v = c.thr = 0; c.brk = 1; rpm = 5200; deploy = 0; if (stopT <= 0) FinishPit(); rivals?.Tick(dt); return; }
            // ---- what the driver asks for
            float thrIn = racing ? P.thr : 0, brkIn = racing ? P.brk : .35f, steerIn = racing ? P.steer : 0; bool arrows = racing && !ai && P.digital, assist = rookie || ai;
            Locate(); float absLat = Abs(lat); int i = idx; float worn = Worn;
            if (ai && racing)
            {
                aiLap = true;
                if (P.thr > .2f || P.brk > .2f || Abs(P.steer) > .3f) { ai = false; Aid.Set(V, Aids); Msg("YOU HAVE CONTROL", Green, 1.4f); if (App.Dev) Debug.Log($"PW takeover: throttle {P.thr} brake {P.brk} steering {P.steer} at {raceT:0.0} s"); }
                else { var (move, most) = rivals?.Dodge(dt) ?? (0, 999); if (Abs(move) < .1f) move = Shy(i); shifted = move; var q = pilot.Drive(V, T.line, refVp, perf, dt, move, worn + Abs(move) * .012f + (rivals?.Crowd ?? 0) * .035f); steerIn = q.steer; thrIn = c.v > most ? 0 : q.thr; brkIn = Max(q.brk, Clamp((c.v - most) * .22f, 0, 1));
                    stuckT = c.v < 2.5f || Abs(lat) > T.halfW + 4 && c.v < 9 || Sin(c.h) * T.tx[i] + Cos(c.h) * T.tz[i] < 0 ? stuckT + dt : 0; if (stuckT > 2.6f && raceT > 5) { stuckT = 0; Put(T.line.x[i], T.line.z[i], T.Heading(i)); noHit = 2.5f; Snap = true; EndOff(); resets++; }      // the marshals put the demo car back on the road
                }
            }
            else if (!racing) { var q = pilot.Drive(V, T.line, refVp, perf, dt, Shy(i), worn); steerIn = q.steer; thrIn = 0; brkIn = Max(q.brk, .12f); }      // over the line: the car rolls on along the road by itself, so nobody ends in the wall for letting go
            pressT = arrows && P.steer != 0 && P.steer == pressed ? pressT + dt : 0; pressed = P.steer; hand = arrows ? Aid.Hands(hand, P.steer, rookie || Aid.ProQuick, rookie || Aid.ProQuick || P.steer == 0 ? 0 : Need(Sign(P.steer)), c.v, dt) : c.steer; if (arrows) steerIn = hand;
            bool helped = racing && !ai && !rev && !spinning && c.v > 5 && (easy || arrows); if (helped) steerIn = HelpSteer(steerIn, easy ? 1 : rookie ? Aid.Help : Aid.ProHelp);
            if (helped && P.steer * V.ay > 0) thrIn *= 1 - (rookie ? Aid.Lift : Aid.ProLift * Clamp01(1 - (pressT - .5f) / .3f)) * Clamp01((Abs(V.ay) / Max(6, perf.Turn(c.v) * V.corner) - .75f) / .2f);      // the tyres have all they can take: the gas waits, so that the car goes round instead of wide. The brake stays the driver's
            if (helped && easy)
            {   // Easy: the car also slows down for the corners by itself
                var (t, b) = Pilot.Feet(T.line, easyVp, perf, i, c.v, worn); if (b > .02f) { brkIn = Max(brkIn, b); thrIn = 0; } else thrIn = Min(thrIn, Max(t + .1f, .2f)); if (soonOut > 0 && c.v > 18) { thrIn *= 1 - .8f * soonOut; brkIn = Max(brkIn, .35f * soonOut); }
            }
            if (racing && !ai) { stuckT = Abs(c.v) < 1.5f && P.thr > .5f && raceT > 6 ? stuckT + dt : Min(stuckT, 0); if (stuckT > 2.5f) { stuckT = -20; Coach($"Stuck? {Desk.Say("Tap <b>RESET</b>", $"Press <b>{Desk.Key("R", "X")}</b>")} to go back to the middle of the road, or hold the brake to reverse.", 5); } }
            // ---- reverse: stopped and still holding the brake
            if (racing && !ai) { if (!rev) { revT = brkIn > .5f && thrIn < .1f && c.v < .5f ? revT + dt : 0; if (revT > .6f) rev = true; } else if (V.u > -.25f && (thrIn > .1f || brkIn < .1f)) { rev = false; revT = 0; } } else if (rev) { rev = false; revT = 0; }
            c.steer = ai || arrows && !rookie ? steerIn : U.Approach(c.steer, steerIn, dt * (arrows ? steerIn == 0 ? 10 : Aid.Rate + 3 : Aid.Follow));
            var pd = new Pedals { steer = c.steer, thr = thrIn, brk = brkIn, boost = racing && P.boost, ers = ersMode, reverse = rev };
            if (rev) { pd.thr = V.u > -7 ? brkIn : 0; pd.brk = thrIn; } else if (c.v < .4f && thrIn < .05f) pd.brk = Max(pd.brk, .5f);      // standing still, also on a hill
            if (spinning && assist) { pd.thr = 0; pd.brk = Max(pd.brk, .6f); }
            // ---- the car
            Ground(i); float dmg = Min(1, dmgL + dmgR); V.modeGrip = ModeMu; bool sure = racing && !ai && rookie; V.bite = sure ? wet ? Aid.BiteWet : Aid.Bite : 1; V.corner = sure ? wet ? Aid.CornerWet : Aid.Corner : 1; V.mix = sure ? Aid.Mix : 1; V.rescue = sure ? Aid.Rescue : 0; V.buttons = P.buttons && racing && !ai; V.wingLoss = wingGone ? 1 : dmg * .7f; V.wingBias = dmg > 0 ? (dmgL - dmgR) / dmg : 0; V.soc = c.ers;
            tow = rivals?.TowFor() ?? 0; V.tow = tow; V.dirty = tow > .45f ? (tow - .45f) / .55f : 0; V.slope = T.slope[i] * (Sin(V.h) * T.tx[i] + Cos(V.h) * T.tz[i]); V.crest = Clamp(T.crest[i] * V.u * V.u, -8, 30);
            for (int q = 0; q < 4; q++) V.Step(pd, dt / 4); Walls(dt); Read(dt);
            if (Watch != null && !ai) { Watch.Add($"{clock:0.00}s {idx * ds:0}m v{c.v * 3.6f:0} nose{c.beta * 57.3f:0} yaw{V.r:0.0} thumb{input.steer:0} wheel{steerIn:0.0} gas{V.thr:0.0} brake{V.brk:0.0} side{lat:0.0} g{V.ax / 9.81f:0.0}/{V.ay / 9.81f:0.0} {surface} hit{lastHit:0.0} wheels{V.delta * 57.3f:0} {touch}"); lastHit = 0; touch = ""; if (Watch.Count > 180) Watch.RemoveAt(0); }
            if (Watch != null && !ai) { slidT = Abs(c.beta) > .35f && c.v > 15 ? slidT + dt : 0; if (slidT > .6f) { slidT = -9; for (int q = 0; q < Watch.Count; q += 6) Debug.Log("PW stuck " + Watch[q]); } }
            if (!spinning && Abs(c.beta) > 1.15f && c.v > 8) { if (Watch != null && !ai) { for (int q = 0; q < Watch.Count; q += 6) Debug.Log("PW spin " + Watch[q]); Watch.Clear(); } spinning = true; Msg("SPIN!", Red, 1.2f); inc.Add((idx, "spin")); Buzz(120, .7f); } else if (spinning && (c.v < 2.5f || Abs(c.beta) < .35f)) spinning = false;
            // ---- tyres: they warm up and wear with the work they do
            {
                var C = Compound.All[tyre]; float usage = 0; for (int q = 0; q < 4; q++) usage += Min(V.W[q].rho, 1.5f) * Clamp(V.W[q].fz / 3000, .2f, 1.6f) / 4;
                float heat = 7 * usage + 3.4f * c.v / 90 + (c.v > 5 ? 5 * c.slip : 0) + 9 * lockUp, cool = ((temp - (wet ? 14 : 30)) * .045f + Max(0, temp - C.hi) * .14f) * (1 + c.v / 70) * (wet ? 2.2f : 1);
                temp = Min(150, temp + (heat - cool) * dt); if (racing) wear += C.wear * (.1f + usage * .35f + c.slip * .6f + lockUp + Clamp((temp - C.hi) / 40, 0, .6f)) * dt;
            }
            // ---- track limits
            if (racing)
            {
                bool onRoad = absLat <= T.halfW || absLat <= T.halfW + T.kerbW && T.kerb[i] == 1;
                if (!onRoad && absLat > T.halfW + T.kerbW + .6f)
                {
                    if (off == null)
                    {
                        off = (i, 0, 0); limits++; offs++; inc.Add((i, "off"));
                        if (easy) Msg("OFF THE TRACK", Yellow, 1); else if (offs > 3) { lapInvalid = true; Msg("TRACK LIMITS · LAP DELETED", Red, 1.4f); } else { AddPen(1); Msg("TRACK LIMITS · +1 s", Yellow, 1.4f); }
                    }
                }
                else if (off != null && absLat < T.halfW) EndOff();
                if (off is { } o) off = (o.i, o.d + Abs(c.v) * dt, o.t + dt);
            }
            if (surface == Surface.Kerb && c.v > 12) { kerbT -= dt; if (kerbT <= 0) { kerbT = .12f; Buzz(18, .25f); } shake = Max(shake, .25f); }
            if (surface >= Surface.Grass && c.v > 8) shake = Max(shake, surface == Surface.Gravel ? .45f : .25f);
            // ---- laps
            if (racing)
            {
                raceT += dt; topSpeed = Max(topSpeed, c.v); int p = prevIdx, n = idx; if (n > N * .45f && n < N * .55f) halfway = true;
                LogLap(); if (p > N * .8f && n < N * .2f) { if (halfway) CompleteLap(); halfway = false; }
                if (phase == Phase.Race) { RecordGhost(); RecordReplay(dt); }
                if (Sin(c.h) * T.tx[n] + Cos(c.h) * T.tz[n] < -.4f && c.v > 5 && !wrongShown && !spinning) { wrongShown = true; Msg("WRONG WAY", Yellow, 1.5f); Later(2.5f, () => wrongShown = false); }
                cue = false;
                if (opt.aids == 2 && !ai)
                {
                    float need = 0; foreach (var cn in corners) { float d = T.W(cn.apex - i) * ds, vt = cn.vMin * 1.03f; if (d > 450 || d < 5 || c.v <= vt) continue; need = Max(need, (c.v * c.v - vt * vt) / (2 * d)); }
                    cue = need > perf.Stop(c.v) * .5f;
                }
            }
            noHit = Max(0, noHit - dt); rivals?.Tick(dt);
            // ---- revs and gears
            bool ntr = !rev && c.v < .5f && c.thr < .02f; int g = V.gear; if (!ntr && !neutral && !rev && g != gear) { Shift(g > gear); if (g < gear && c.thr < .3f && c.v > 25) Pops(1 + UnityEngine.Random.Range(0, 3)); }
            popT -= dt; if (lastThr > .9f && c.thr < .5f && c.v > 40 && popT <= 0) { Pops(3); popT = .7f; } lastThr = Max(c.thr, lastThr - dt * 4); gear = g; neutral = ntr; rpm = V.rpm;
        }
        /// <summary>the road, kerb, run-off, grass or gravel under each wheel</summary>
        void Ground(int i)
        {
            float sh = Sin(V.h), ch = Cos(V.h), grip = TyreGrip(), k = Clamp01(car.v / 30); int soft = 0, hard = 0, kerbs = 0; bool gravelly = false;
            for (int q = 0; q < 4; q++)
            {
                ref var w = ref V.W[q]; float x = V.x + sh * w.x + ch * w.y, z = V.z + ch * w.x - sh * w.y; int j = Near(i, x, z); float a = Abs((x - T.px[j]) * T.nx[j] + (z - T.pz[j]) * T.nz[j]); bool kerb = T.kerb[j] == 1;
                w.grip = grip; w.kerb = w.drag = w.bump = 0; w.mu = 1;
                if (a > T.halfW + .15f)
                {
                    if (kerb && a < T.halfW + T.kerbW) { w.kerb = 1; w.bump = .03f; w.mu = wet ? rookie ? .88f : .78f : .95f; kerbs++; }
                    else if (T.verge[j] == 2) { hard++; w.mu = .92f; w.bump = Sin(car.spin * 1.3f + q) * .002f * k; }      // run-off: asphalt with dust on it, where nobody lays any rubber
                    else { bool trap = T.verge[j] == 1; soft++; gravelly |= trap; w.mu = (trap ? .52f : wet ? .34f : .5f) * (rookie ? 1.6f : 1); w.drag = trap ? .3f : .07f; w.bump = (Sin(car.spin * 1.7f + q) + Sin(car.spin * 2.9f + q * 2.3f)) * (trap ? .014f : .009f) * k; }
                }
            }
            surface = soft >= 2 ? gravelly ? Surface.Gravel : Surface.Grass : kerbs > 0 || soft > 0 ? Surface.Kerb : hard > 1 ? Surface.Runoff : Surface.Road;
        }
        /// <summary>the point of the lap beside a place near point i</summary>
        internal int Near(int i, float x, float z) => T.W(i + RoundToInt(((x - T.px[i]) * T.tx[i] + (z - T.pz[i]) * T.tz[i]) / ds));
        /// <summary>The corners of the car against the barriers: they stop what goes into them, and scrape along the rest.</summary>
        void Walls(float dt)
        {
            float sh = Sin(V.h), ch = Cos(V.h), v0 = V.Speed, hard = 0; bool plusHit = false, nose = false; if (Abs(lat) < T.halfW - 3.5f) { wallT -= dt; return; }
            for (int q = 0; q < 4; q++)
            {
                float f = q < 2 ? 2.9f : -2.45f, l = q % 2 == 0 ? .95f : -.95f, x = V.x + sh * f + ch * l, z = V.z + ch * f - sh * l; int j = Near(idx, x, z); float o = (x - T.px[j]) * T.nx[j] + (z - T.pz[j]) * T.nz[j]; bool plus = o > 0; float deep = Abs(o) - T.Wall(j, plus) + .12f;
                if (deep <= 0 || T.Gap(j, plus)) continue; float s = plus ? -1 : 1, nx = T.nx[j] * s, nz = T.nz[j] * s; V.x += nx * deep; V.z += nz * deep;      // n points from the barrier back to the road
                float nf = nx * sh + nz * ch, nl = nx * ch - nz * sh; var (vf, vl) = V.At(f, l); float vn = vf * nf + vl * nl; if (vn >= 0) continue; float arm = f * nl - l * nf, jn = -vn * 1.2f / (1 / Vehicle.Mass + arm * arm / Vehicle.Iz);
                float tf = -nl, tl = nf, arm2 = f * tl - l * tf, jt = Clamp(-(vf * tf + vl * tl) / (1 / Vehicle.Mass + arm2 * arm2 / Vehicle.Iz), -.3f * jn, .3f * jn); V.Knock(f, l, jn * nf + jt * tf, jn * nl + jt * tl);
                if (v0 > 6) { scrape = .07f; scrapeX = x - nx * .1f; scrapeZ = z - nz * .1f; } if (-vn > hard) { hard = -vn; plusHit = plus; nose = q < 2; }
            }
            if (hard < .25f) { wallT -= dt; return; } bool first = wallT <= 0; wallT = .35f; if (!first || phase == Phase.Done) return;      // the race is over: nothing counts any more
            wallHits++; inc.Add((idx, "wall")); shake = Min(1, .25f + hard / 9); float sev = Clamp((hard - 1.6f) / 13, 0, .9f); if (nose && sev > .06f) DamageWing(plusHit, sev); else if (v0 > 3) Msg("CONTACT!", Red, .9f); if (v0 > 3) { Thud(); Buzz(40 + 160 * Min(1, hard / 10), Min(1, .4f + hard / 14)); }
        }
        /// <summary>half a hand ahead of the centre of mass: the middle of the wheelbase, which is what the 3D car turns around</summary>
        const float Mid = (Vehicle.A - Vehicle.B) / 2;
        void Read(float dt)
        {
            var c = car; c.h = V.h; c.x = V.x + Sin(V.h) * Mid; c.z = V.z + Cos(V.h) * Mid; c.v = rev ? -Abs(V.u) : V.Speed; c.beta = rev ? 0 : V.Beta; c.thr = V.thr; c.brk = V.brk; if (rev) (c.thr, c.brk) = (c.brk, c.thr); c.spin += V.u * dt; if (phase == Phase.Race) c.ers = V.soc;
            float most = 0; for (int q = 0; q < 4; q++) { most = Max(most, V.W[q].rho); comp[q] = V.W[q].comp; roll[q] = V.W[q].ang; slide[q] = V.W[q].rho > 1 && V.W[q].fz > 300 ? Min(1, V.W[q].slide / 9) : 0; } c.slip = c.v > 3 ? Clamp01((most - 1) / 1.6f) : Clamp01(V.W[2].slide / 14);
            yaw = V.r; ax = V.ax; ay = V.ay; lockUp = Max(V.lockF, V.lockR); straightMode = V.wing > .5f; deploy = V.deployW / 1e5f; harvesting = V.harvestW > 3e4f; boosting = input.boost && V.deployW > 3e4f; front = V.delta; bodyRoll = V.roll; bodyPitch = V.pitch; heave = V.heave; ersUsedLap = (V.spentJ - spentAt) / Vehicle.Battery;
        }
        /// <summary>puts the car somewhere, standing still</summary>
        internal void Put(float x, float z, float h) { V.Place(x - Sin(h) * Mid, z - Cos(h) * Mid, h); spinning = rev = false; revT = 0; car.steer = hand = 0; Read(0); }
        /// <summary>a knock from another car: a push in map directions (N s) at a point of this car (forward and left of its middle)</summary>
        public void Hit(float f, float l, float jx, float jz) { float sh = Sin(V.h), ch = Cos(V.h); V.Knock(f, l, jx * sh + jz * ch, jx * ch - jz * sh); }
        public void Nudge(float dx, float dz) { V.x += dx; V.z += dz; car.x += dx; car.z += dz; }
        /// <summary>how fast the car moves along and across the lap (+ right)</summary>
        public (float along, float side) Pace() { int i = idx; float sh = Sin(V.h), ch = Cos(V.h), x = V.u * sh + V.w * ch, z = V.u * ch - V.w * sh; return (x * T.tx[i] + z * T.tz[i], x * T.nx[i] + z * T.nz[i]); }
        public string GearText => rev ? "R" : neutral ? "N" : gear.ToString();
        void AddPen(float t) { lapPen += t; penTotal += t; }
        /// <summary>Back on the road: was it a short cut? A cut costs the time it gained, rounded up, plus 2 s.</summary>
        int EndOff()
        {
            if (off is not { } o) return 0; off = null; float adv = T.W(idx - o.i) * ds; if (adv >= T.L / 2 || adv - o.d <= 12) return 0;
            float rf = refT[idx] - refT[o.i] + (idx < o.i ? refT[N] : 0); int pen = 2 + CeilToInt(Max(rf - o.t, (adv - o.d) / Max(20, o.d / Max(o.t, .01f)))); AddPen(pen); Msg($"CORNER CUT · +{pen} s", Red, 1.8f); return pen;
        }
        public void DamageWing(bool right, float sev)
        {
            if (wingGone) { Msg("CONTACT!", Red, .9f); return; } if (easy) sev *= .4f; float was = dmgL + dmgR;
            if (right) dmgR = Min(1, dmgR + sev); else dmgL = Min(1, dmgL + sev); float tot = dmgL + dmgR;
            if (tot > .9f) { wingGone = true; bool last = lap >= totalLaps; Msg(last ? "FRONT WING GONE" : "FRONT WING GONE · BOX FOR A NEW NOSE", Red, 2.2f); if (!last) Coach($"No front wing: much less grip at the front. {Desk.Say("Tap <b>BOX</b>", "Press <b>B</b>")} to stop at the end of the lap for a new nose.", 6); }
            else Msg($"FRONT WING DAMAGE · {Min(100, RoundToInt(tot * 100))}%", Orange, 1.5f);
            Debris(right, Min(5, 1 + RoundToInt((tot - was) * 8)));
        }

        // ---------- laps ----------
        public bool Wing => dmgL + dmgR > .001f; string GhostKind => lap == 1 ? "stand" : "fly"; string GhostKey(string kind) => $"{T.info.id}-{kind}{(wet ? "-wet" : "")}";
        void NewLog() { logV = new float[N]; logB = new float[N]; logT = new float[N]; Array.Fill(logT, -1); inc.Clear(); }
        void LogLap() { float t = raceT - lapStart; int d = T.W(idx - prevIdx); if (d > 40) d = 0; for (int q = d; q >= 0; q--) { int j = T.W(idx - q); logV[j] = car.v; logB[j] = car.brk; logT[j] = t; } }
        void CompleteLap()
        {
            float t = raceT - lapStart + (lap == 1 ? penalty : 0) + lapPen; bool valid = !lapInvalid, byAi = aiLap, pit = lapPit; var g = ghosts[GhostKind];
            var rl = new LapRec { t = t, valid = valid, ai = byAi, tyre = tyre, ers = ersUsedLap, pit = pit, pen = lapPen }; laps.Add(rl); float? vs = g != null && !byAi ? t - g.t : null;
            if (!byAi && !pit)
            {
                var (rf, tips) = Analyze(g); if (easy) tips = tips.Where(x => x.inc != null).ToList();     // the car does the braking: only talk about mistakes
                rl.coach = tips.Take(3).Where(x => x.loss > .05f).Select(x => Tip(x, rf)).ToList(); var w = tips.FirstOrDefault(x => x.loss > .08f); if (w != null) { var s = Tip(w, rf); Later(2.2f, () => Coach("Coach: " + s, 6.5f)); }
            }
            bool clean = valid && !byAi && !pit, pb = false; if (clean && (best <= 0 || t < best)) { pb = true; best = t; Store.SetBest(T.info.id, t); }
            if (clean && lapPen == 0 && (g == null || t < g.t)) { var q = Ghost.From(rec, t, T); if (q != null) { ghosts[GhostKind] = q; q.Save(GhostKey(GhostKind)); } }
            int medal = -1; bool fresh = false;
            if (clean)
            {
                medal = Array.FindIndex(lap == 1 ? standT : flyT, x => t <= x);
                if (medal >= 0) { rl.medal = medal; if (raceMedal < 0 || medal < raceMedal) raceMedal = medal; int won = Store.Medal(T.info.id, opt.mode); if (won < 0 || medal < won) { fresh = true; Store.SetMedal(T.info.id, opt.mode, medal); } }
            }
            string tag = byAi ? " · AI LAP" : pit ? " · PIT LAP" : !valid ? " · DELETED" : fresh ? $" · {Medals.Name[medal].ToUpper()} MEDAL" : pb ? " · PERSONAL BEST" : "";
            Msg($"LAP {lap} · {U.Time(t)}{(vs is { } d ? $" · {(d < 0 ? "-" : "+")}{Abs(d):0.000}" : "")}{tag}", !valid ? Red : fresh ? Medals.Col[medal] : pb ? Purple : Green, 2.6f);
            lapStart = raceT; lapInvalid = false; lapPen = 0; offs = 0; aiLap = ai; rec.Clear(); spentAt = V.spentJ; ersUsedLap = 0; lapPit = false; NewLog();
            if (lap >= totalLaps) { phase = Phase.Done; cue = rev = false; pilot.Find(T.line, V.x, V.z, true); Later(1.2f, () => Finished()); return; }
            lap++; if (boxReq != null) StartPit();
        }
        void StartPit()
        {
            nose = dmgL + dmgR > .05f; stopTotal = 2.2f + UnityEngine.Random.value * .6f + (nose ? 3.5f : 0); stopT = stopTotal + 6.5f; stopFor = boxReq; boxReq = null; rev = false; lapPit = true; pits++; Put(car.x, car.z, T.Heading(idx));
            Msg($"PIT STOP · {Compound.All[stopFor].name.ToUpper()}{(nose ? " + NEW NOSE" : "")}", Compound.All[stopFor].color, 1.8f);
        }
        void FinishPit()
        {
            tyre = stopFor; stopFor = null; temp = Compound.All[tyre].start; wear = 0; compoundsUsed.Add(tyre); if (nose) { dmgL = dmgR = 0; wingGone = false; }
            Msg($"GO GO GO · {stopTotal:0.0} s STOP", Green, 1.4f); Coach($"Pit stop: {stopTotal:0.0} s stationary plus 6.5 s in the pit lane. Fresh {Compound.All[tyre].name}s start cold: build temperature before you push.", 6); noHit = 2.5f;
        }
        /// <summary>null when the challenge is met, else what went wrong</summary>
        public string CheckChallenge()
        {
            bool Clean(LapRec l) => l.valid && l.pen == 0 && !l.ai;
            return challenge.id switch
            {
                "ers" => laps.Any(l => Clean(l) && l.ers < .5f) ? null : "No clean lap under 50% battery use",
                "monaco" => wallHits == 0 ? null : $"{wallHits} wall contact{(wallHits > 1 ? "s" : "")}",
                "strategy" => compoundsUsed.Count(Compound.IsDry) >= 2 ? null : "Only one dry compound used",
                "rain" => laps.Any(l => Clean(l) && (l.tyre == "I" || l.tyre == "W")) ? null : "No clean lap on wet-weather tyres",
                "limits" => limits == 0 ? null : $"{limits} track-limit warning{(limits > 1 ? "s" : "")}",
                "whisper" => pits == 0 && wear < .9f ? null : pits > 0 ? "You pitted" : $"Tyres {RoundToInt(wear * 100)}% worn",
                _ => raceMedal == 0 ? null : "No gold medal this race",
            };
        }
        public string ChallengeLive() => challenge.id switch
        {
            "ers" => $"Battery used {RoundToInt(ersUsedLap * 100)}%", "monaco" => $"Wall contacts {wallHits}", "strategy" => "Compounds used: " + string.Join(" + ", compoundsUsed), "rain" => $"On {Compound.All[tyre].name}s",
            "limits" => $"Track-limit warnings {limits}", "whisper" => $"Tyre wear {RoundToInt(wear * 100)}%", _ => raceMedal < 0 ? "No medal yet" : $"{Medals.Name[raceMedal]} so far",
        };

        // ---------- coach ----------
        class Slip { public int n; public float loss, apex; public float? late; public string inc; }
        (string, List<Slip>) Analyze(Ghost G)
        {
            var list = new List<Slip>();
            for (int ci = 0; ci < corners.Count; ci++)
            {
                var cn = corners[ci]; var prev = corners[(ci - 1 + corners.Count) % corners.Count]; int back = Min(RoundToInt(140 / ds), Max(2, T.W(cn.brake - prev.apex) - RoundToInt(30 / ds))), i0 = T.W(cn.brake - back), i1 = (cn.apex + RoundToInt(80 / ds)) % N, r25 = RoundToInt(25 / ds);
                if (i1 <= i0 || logT[i0] < 0 || logT[i1] < 0) continue; float tMe = logT[i1] - logT[i0], tRef, vRef; float? bRef = cn.brake * ds, bMe = null; float vMe = float.MaxValue;
                if (G != null) { if (G.TimeAt(i0 * ds) is not { } a || G.TimeAt(i1 * ds) is not { } b) continue; tRef = b - a; bRef = G.BrakeIn(i0 * ds, cn.apex * ds); vRef = G.MinV(cn.brake * ds, (cn.apex + r25) * ds); } else { tRef = refT[i1] - refT[i0]; vRef = cn.vMin; }
                for (int j = i0; j <= cn.apex; j++) if (logB[j] > .3f) { bMe = j * ds; break; } for (int j = cn.brake; j <= Min(N - 1, cn.apex + r25); j++) vMe = Min(vMe, logV[j]);
                var ics = inc.Where(x => T.W(x.i - i0) <= T.W(i1 - i0)).Select(x => x.what).ToList();
                list.Add(new Slip { n = cn.n, loss = tMe - tRef, late = bMe - bRef, apex = (vMe - vRef) * 3.6f, inc = new[] { "wall", "spin", "off" }.FirstOrDefault(ics.Contains) });
            }
            return (G != null ? "your best lap" : "the reference lap", list.OrderByDescending(x => x.loss).ToList());
        }
        string Tip(Slip t, string rf)
        {
            int ap = RoundToInt(t.apex); float? late = easy ? null : t.late; int l = RoundToInt(Abs(late ?? 0)); string w;
            if (t.inc == "wall") w = late > 8 ? $"you hit the wall after braking {l} m late. Brake earlier and turn in a little later." : "you hit the wall. Turn in a little later and take less speed in.";
            else if (t.inc == "spin") w = "you spun. Squeeze the throttle on as you straighten up."; else if (t.inc == "off") w = late > 8 ? $"you braked {l} m late and ran off the track. Brake earlier." : "you ran off the track. Take a little less speed in and aim for the inside kerb.";
            else if (ap < -40) w = $"you nearly stopped here ({-ap} km/h slower than {rf}). Brake less: the car can take this corner much faster."; else if (late > 12 && ap < -4) w = $"braked {l} m later than {rf} and ran out of grip: {-ap} km/h slower at the apex. Brake a little earlier.";
            else if (late < -15) w = $"braked {l} m earlier than {rf}. You can brake later."; else if (ap < -5) w = $"{-ap} km/h slower than {rf} through the apex. Carry more speed in.";
            else if (ap > 5) w = $"{ap} km/h faster at the apex but slower out. Get the car turned, then go to full throttle."; else w = "lost time on the way out. Straighten the wheel and go to full throttle sooner.";
            return $"<b>Corner {t.n}</b>: {w} ({(t.loss >= 0 ? "lost" : "gained")} {Abs(t.loss):0.00} s)";
        }

        // ---------- ghost and live delta ----------
        public readonly Dictionary<string, Ghost> ghosts = new(); readonly List<float> rec = new(); public Ghost CurGhost => ghosts[GhostKind];
        void RecordGhost() { if (rec.Count / 7f > (raceT - lapStart) * 20) return; rec.Add(car.x); rec.Add(car.z); rec.Add(U.Wrap(car.h)); rec.Add(carY); rec.Add(Progress()); rec.Add(car.v); rec.Add(car.brk); }
        public float? Delta() => phase == Phase.Race && !InPit && !lapPit && CurGhost?.TimeAt(Progress()) is { } r ? raceT - lapStart - r : null;
        public float LapTime => phase == Phase.Race ? raceT - lapStart + lapPen : phase == Phase.Done && laps.Count > 0 ? laps[^1].t : 0;

        // ---------- replay ----------
        public class Shot { public float t, x, z, h, v, be, st, br, th, fr, ro, pi, he, sl, sf, sr; public float[] rv; }      // sf, sr: how much the front and the rear tyres slide
        public readonly List<Shot> replay = new(); float replayAcc;
        void RecordReplay(float dt) { replayAcc += dt; if (replayAcc < 1 / 30f || replay.Count > 27000) return; replayAcc = 0; replay.Add(new Shot { t = raceT, x = car.x, z = car.z, h = car.h, v = car.v, be = car.beta, st = car.steer, br = car.brk, th = car.thr, fr = front, ro = bodyRoll, pi = bodyPitch, he = heave, sl = car.slip, sf = Max(slide[0], slide[1]), sr = Max(slide[2], slide[3]), rv = rivals?.Snap() }); }
        Car liveCar; int liveIdx, livePrev; float liveLat;
        public void BeginReplay() { liveCar = car; liveIdx = idx; livePrev = prevIdx; liveLat = lat; car = car.Copy(); rivals?.Save(); Snap = true; }
        public void EndReplay() { car = liveCar; idx = liveIdx; prevIdx = livePrev; lat = liveLat; rivals?.Restore(); Snap = true; }
        public void ShowReplay(float t, float dt)
        {
            int lo = 0, hi = replay.Count - 1; while (hi - lo > 1) { int m = (lo + hi) >> 1; if (replay[m].t <= t) lo = m; else hi = m; }
            Shot a = replay[lo], b = replay[hi]; float u = b.t > a.t ? Clamp01((t - a.t) / (b.t - a.t)) : 0; var c = car;
            c.x = Lerp(a.x, b.x, u); c.z = Lerp(a.z, b.z, u); c.h = a.h + U.Wrap(b.h - a.h) * u; c.v = Lerp(a.v, b.v, u); c.steer = Lerp(a.st, b.st, u); c.brk = Lerp(a.br, b.br, u); c.thr = Lerp(a.th, b.th, u); c.beta = a.be + U.Wrap(b.be - a.be) * u; c.spin += c.v * dt; c.slip = b.sl; front = Lerp(a.fr, b.fr, u); bodyRoll = Lerp(a.ro, b.ro, u); bodyPitch = Lerp(a.pi, b.pi, u); heave = Lerp(a.he, b.he, u);
            for (int q = 0; q < 4; q++) { ref var w = ref V.W[q]; comp[q] = heave + bodyPitch * w.x - bodyRoll * w.y; roll[q] = c.spin / w.r; slide[q] = q < 2 ? b.sf : b.sr; }
            if (rivals != null && a.rv != null) rivals.Show(a.rv, b.rv, u, b.t - a.t); Locate(); straightMode = c.v > 45 && c.thr > .9f && Abs(c.steer) < .12f && c.brk < .05f; (gear, rpm) = Vehicle.Revs(Abs(c.v)); neutral = false; yaw = 0;
        }
    }

    /// <summary>Your best lap, 20 samples a second: x, z, heading, height, distance, speed, brake.</summary>
    public class Ghost
    {
        public float t; public int n; public float[] d; float At(int i, int k) => d[i * 7 + k];
        static string Path(string key) => System.IO.Path.Combine(Application.persistentDataPath, $"ghost-{key}.bin");
        public static Ghost From(List<float> rec, float t, Track T)
        {
            if (rec.Count < 14) return null; var g = new Ghost { t = t, d = rec.ToArray(), n = rec.Count / 7 }; for (int i = 1; i < g.n; i++) g.d[i * 7 + 4] = Max(g.d[i * 7 + 4], g.d[i * 7 - 3]); g.N = T.N; return g;     // distance only ever grows
        }
        int N;
        public void Save(string key)
        {
            try { using var w = new System.IO.BinaryWriter(System.IO.File.Create(Path(key))); w.Write(2); w.Write(N); w.Write(t); w.Write(d.Length); foreach (var f in d) w.Write(f); } catch (Exception e) { Debug.LogWarning("Could not save the ghost lap: " + e.Message); }
        }
        public static Ghost Load(string key, Track T)
        {
            try { if (!System.IO.File.Exists(Path(key))) return null; using var r = new System.IO.BinaryReader(System.IO.File.OpenRead(Path(key))); if (r.ReadInt32() != 2 || r.ReadInt32() != T.N) return null; var g = new Ghost { N = T.N, t = r.ReadSingle() }; g.d = new float[r.ReadInt32()]; for (int i = 0; i < g.d.Length; i++) g.d[i] = r.ReadSingle(); g.n = g.d.Length / 7; return g.n > 1 ? g : null; } catch (Exception) { return null; }
        }
        public float? TimeAt(float s)
        {
            if (s <= At(0, 4)) return 0; if (s > At(n - 1, 4)) return null; int lo = 0, hi = n - 1; while (hi - lo > 1) { int m = (lo + hi) >> 1; if (At(m, 4) < s) lo = m; else hi = m; }
            float a = At(lo, 4), b = At(hi, 4); return (lo + (b > a ? (s - a) / (b - a) : 0)) / 20;
        }
        public float MinV(float s0, float s1) { float m = float.MaxValue; for (int i = 0; i < n; i++) if (At(i, 4) >= s0 && At(i, 4) <= s1) m = Min(m, At(i, 5)); return m; }
        public float? BrakeIn(float s0, float s1) { for (int i = 0; i < n; i++) if (At(i, 4) >= s0 && At(i, 4) <= s1 && At(i, 6) > .3f) return At(i, 4); return null; }
        /// <summary>false once the ghost has finished its lap</summary>
        public bool Pose(float time, out Vector3 p, out float h)
        {
            float f = Max(0, time) * 20; int i = FloorToInt(f), j = i + 1; p = default; h = 0; if (j >= n) return false; float u = f - i;
            p = U.V(Lerp(At(i, 0), At(j, 0), u), Lerp(At(i, 3), At(j, 3), u), Lerp(At(i, 1), At(j, 1), u)); h = At(i, 2) + U.Wrap(At(j, 2) - At(i, 2)) * u; return true;
        }
    }
}
