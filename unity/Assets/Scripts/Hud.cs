using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.InputSystem;
using UnityEngine.UIElements;
using Touch = UnityEngine.InputSystem.EnhancedTouch.Touch;
using static UnityEngine.Mathf;

namespace Pitwall
{
    /// <summary>What you see and touch while driving. Fingers are read directly, so steering, pedals and buttons all work at the same time.</summary>
    public class Hud
    {
        public readonly VisualElement root; readonly Race race; Sim s => race.sim; readonly bool tilt, slider;
        readonly Dictionary<string, VisualElement> pads = new(); readonly List<(VisualElement e, Action a)> taps = new(); readonly Dictionary<int, string> fingers = new(); readonly VisualElement touch, live; float slideAt, tiltZero; string turn = "";
        readonly Label pos, lap, time, last, best, delta, target, speed, gear, ersT, aero, tyC, tyT, tyW, dmg, box, msg, coachT, chal, boxT, pitN, pitT, pitS; readonly VisualElement posBox, thr, brk, ers, coach, cue, lights, meDot, pit; readonly Art leds; readonly List<VisualElement> dots = new(); int lit; float msgT, coachTm, hudT; readonly VisualElement[] lamps = new VisualElement[5];
        Rect map; float mapS;

        public Hud(Race r)
        {
            race = r; tilt = r.opt.steer == 1 && !Desk.On; slider = r.opt.steer == 2 && !Desk.On; root = Ui.Box("full"); root.pickingMode = PickingMode.Ignore; live = Ui.Box("full"); live.pickingMode = PickingMode.Ignore; root.Add(live);
            (VisualElement, Label) H(string cap) { var v = Ui.Txt("-", "hbox-v"); return (Ui.Box("hbox", Ui.Txt(cap, "cap"), v), v); }
            VisualElement b1, b2, b3, b4; (posBox, pos) = H("POS"); (b1, lap) = H("LAP"); (b2, time) = H("TIME"); (b3, last) = H("LAST"); (b4, best) = H("BEST"); posBox.Show(r.opt.rivals > 0); b2.style.width = 112; delta = Ui.Txt("", "delta"); target = Ui.Txt("", "target");
            live.Add(Ui.Box("h-top", Ui.Box("row", posBox, b1, b2, b3, b4), Ui.Box("row mid", delta, target)));
            // small map
            var mp = Ui.Box("h-map"); live.Add(mp); var T = r.track; var bb = T.bbox; map = new Rect(8, 8, 88, 88); mapS = Min(map.width / (bb[1] - bb[0]), map.height / (bb[3] - bb[2])); mp.Add(new Art("full", (p, _) => { var v = new List<Vector2>(); for (int i = 0; i < T.N; i += Max(1, T.N / 260)) v.Add(M(T.px[i], T.pz[i])); p.Line(new Color(0, 0, 0, .6f), 5.5f, true, v.ToArray()); p.Line(U.Hex("#e2e2ea"), 2.4f, true, v.ToArray()); p.Dot(U.Hex("#ff3b30"), v[0], 3); }));
            if (s.rivals != null) foreach (var q in s.rivals.cars) { var d = Ui.Box("mapdot").Bg(q.team.C); dots.Add(d); mp.Add(d); } meDot = Ui.Box("mapdot me").Bg(s.team.C); mp.Add(meDot);
            // buttons
            VisualElement B(string ic, string t, Action a, string key, string pd) { var e = Ui.Box("h-btn", Ui.Icon(ic), t != "" ? Ui.Txt(t, "h-btn-t") : null); taps.Add((e, a)); if (Desk.On) { var k = Ui.Txt(key, "key h-key"); e.Add(k); keys.Add((k, key, pd)); } return e; }
            live.Add(Ui.Box("h-side", B("pause", "", () => race.Pause(true), "Esc", "Menu"), B("cam", "VIEW", race.CycleCam, "C", "Y"), B("reset", "RESET", () => s.Respawn(), "R", "X")));
            a1 = Ui.Box("h-act", B("tyre", "BOX", () => s.CallBox(), "B", "B"), B("bolt", "ERS", () => s.CycleErs(), "Q", "LB")); live.Add(a1); a1.style.left = 14; boxT = a1.Q<Label>();
            // dash
            leds = new Art("leds", (p, q) => { float w = q.width / 15; for (int i = 0; i < 15; i++) p.Dot(i < lit ? U.Hex(i < 5 ? "#3dff7a" : i < 10 ? "#ff3b30" : "#5a8cff") : new Color(1, 1, 1, .14f), new Vector2(w * (i + .5f), q.height / 2), 3); });
            speed = Ui.Txt("0", "speed"); gear = Ui.Txt("N", "gear"); brk = Ui.Box("").Bg(U.Hex("#ff3b30")); thr = Ui.Box("").Bg(U.Hex("#3dff7a")); ers = Ui.Box("ers-in"); ersT = Ui.Txt("BALANCED", "mini"); aero = Ui.Txt("", "mini"); tyC = Ui.Txt("M", "strong"); tyT = Ui.Txt("", "mini gap"); tyW = Ui.Txt("", "mini gap"); dmg = Ui.Txt("", "mini"); box = Ui.Txt("", "mini"); dmg.style.color = U.Hex("#ff8a3d"); box.style.color = U.Hex("#ffd400");
            live.Add(Ui.Box("dash", leds, Ui.Box("row mid between", Ui.Box("pedal", brk), speed, Ui.Txt("KM/H", "cap"), gear, Ui.Box("pedal", thr)), Ui.Box("row mid", Ui.Txt("ERS", "mini"), Ui.Box("ers", ers), ersT), Ui.Box("row mid between", Ui.Box("row mid", tyC, tyT, tyW), box, dmg, aero)));
            // messages
            msg = Ui.Txt("", "msg"); coachT = Ui.Txt("", "p"); coach = Ui.Box("coach", coachT); cue = Ui.Txt("BRAKE", "cue"); lights = Ui.Box("lights"); for (int i = 0; i < 5; i++) lights.Add(lamps[i] = Ui.Box("lamp")); chal = Ui.Txt("", "target"); live.Add(chal); chal.style.position = Position.Absolute; chal.style.top = 78; chal.style.left = 14; chal.Show(s.challenge != null); pit = Ui.Box("pit", pitN = Ui.Txt("", "pit-n"), Ui.Box("", pitT = Ui.Txt("", "pit-t"), pitS = Ui.Txt("", "pit-s"))); foreach (var e in new[] { msg, coach, cue, lights, pit }) { live.Add(e); e.Show(false); }
            s.Msg = (t, c, d) => { msg.text = t; msg.style.color = c; msg.Show(true); msgT = d; }; s.Coach = (t, d) => { coachT.text = t; coach.Show(true); coachTm = d; };
            // steering and pedals
            touch = Ui.Box("full"); touch.pickingMode = PickingMode.Ignore; live.Add(touch);
            void P(string k, string cls, float l, float rt, float w, float h, float bt, VisualElement inner) { var e = Ui.Box("pad " + cls, inner); if (l >= 0) e.style.left = l; else e.style.right = rt; e.style.width = w; e.style.height = h; e.style.bottom = bt; pads[k] = e; touch.Add(e); }
            if (slider) { P("slide", "", 14, 0, 232, 82, 14, null); knob = Ui.Box("pad"); knob.style.width = 58; knob.style.height = 62; knob.style.bottom = 8; pads["slide"].Add(knob); knob.style.left = 85; }
            else if (!tilt) { P("left", "", 14, 0, 104, 82, 14, Ui.Icon("left")); P("right", "", 126, 0, 104, 82, 14, Ui.Icon("right")); }
            P("down", "brake", -1, 124, 104, 82, 14, Ui.Txt("BRAKE", "pad-t")); P("up", "gas", -1, 12, 104, 82, 14, Ui.Txt("GAS", "pad-t")); P("boost", "boost", -1, 12, 104, 60, 104, Ui.Box("center", Ui.Txt("BOOST", "pad-t"), Ui.Txt("+ GAS", "mini"))); a1.style.bottom = tilt ? 14 : 286;      // well away from the arrows: a thumb that steers in a hurry must not call a pit stop
            Hints();
        }
        readonly VisualElement a1; readonly List<(Label l, string key, string pad)> keys = new(); Desk.By? shown;
        /// <summary>on a PC: which key does what, on the buttons themselves. The buttons for thumbs only come up on a touchscreen.</summary>
        void Hints()
        {
            if (!Desk.On || shown == Desk.Hands) return; shown = Desk.Hands; bool thumbs = shown == Desk.By.Touch; touch.Show(thumbs); a1.style.bottom = thumbs ? 286 : 14; foreach (var (l, key, pad) in keys) { l.text = Desk.Key(key, pad); l.Show(!thumbs); }
        }
        readonly VisualElement knob; Vector2 M(float x, float z) { var b = race.track.bbox; return new Vector2(map.center.x + (x - (b[0] + b[1]) / 2) * mapS, map.center.y + (z - (b[2] + b[3]) / 2) * mapS); }
        public void Live(bool on) => live.Show(on);

        // ---------- hands ----------
        Vector2 Panel(Vector2 p) => RuntimePanelUtils.ScreenToPanel(root.panel, new Vector2(p.x, Screen.height - p.y));
        static float Dist(Rect r, Vector2 p) => new Vector2(Max(r.xMin - p.x, 0, p.x - r.xMax), Max(r.yMin - p.y, 0, p.y - r.yMax)).magnitude;
        /// <summary>the small buttons: pause, view, reset, pit stop, battery</summary>
        bool Press(Vector2 p) { var b = taps.FirstOrDefault(q => Dist(q.e.worldBound, p) < 4); if (b.e == null) return false; b.e.AddToClassList("on"); b.e.schedule.Execute(() => b.e.RemoveFromClassList("on")).ExecuteLater(140); Ui.Click(); b.a(); return true; }
        string PadAt(Vector2 p, float slop) { string b = null; float bd = slop + .01f; foreach (var (k, e) in pads) { float d = Dist(e.worldBound, p); if (d < bd) { bd = d; b = k; } } return b; }
        string Steer(string k, Vector2 p)
        {
            if (k == "slide") { var r = pads[k].worldBound; slideAt = Clamp((p.x - r.center.x) / (r.width * .38f), -1, 1); return k; }
            float m = (pads["left"].worldBound.xMax + pads["right"].worldBound.xMin) / 2, stay = k == "left" ? 6 : -6; return p.x < m + stay ? "left" : "right";      // the same everywhere on an arrow; a thumb between the two must really move over to change sides
        }
        /// <summary>touch, tilt, gamepad and keyboard, as one set of controls (steer: + is left)</summary>
        public Controls Read(float dt)
        {
            var c = new Controls(); if (root.panel == null) return c; void Put(int id, string k) { if (k is "left" or "right" && !(fingers.TryGetValue(id, out var was) && was == k)) turn = k; fingers[id] = k; }
            Hints(); if (Desk.On && Touch.activeTouches.Count == 0 && Mouse.current is { } mouse && mouse.leftButton.wasPressedThisFrame) Press(Panel(mouse.position.ReadValue()));
            foreach (var t in Touch.activeTouches)
            {
                int id = t.touchId; var p = Panel(t.screenPosition); if (t.ended) { fingers.Remove(id); continue; }
                if (t.began) { if (Press(p)) { if (race.paused) break; continue; } var k = PadAt(p, 26); if (k != null) Put(id, k is "left" or "right" or "slide" ? Steer(k, p) : k); }
                else if (fingers.TryGetValue(id, out var k)) { if (k is "left" or "right" or "slide") Put(id, Steer(k, p)); else { var n = PadAt(p, 0); if (n is "up" or "down" or "boost" && !(k == "down" && n == "boost")) fingers[id] = n; } }
                else if (PadAt(p, 0) is { } late) Put(id, late is "left" or "right" or "slide" ? Steer(late, p) : late);      // came down beside the button and slid onto it
            }
            if (race.paused) { Release(); return c; } if (fingers.Count > 0 && Touch.activeTouches.Count == 0) fingers.Clear();
            bool H(string k) => fingers.ContainsValue(k); foreach (var (k, e) in pads) e.EnableInClassList("on", H(k)); if (!H("slide")) slideAt = 0; if (knob != null) knob.style.left = 85 + slideAt * 78;
            c.boost = H("boost"); c.thr = H("up") || c.boost ? 1 : 0; c.brk = H("down") ? 1 : 0; c.digital = c.buttons = true;
            if (H("left") || H("right")) { c.steer = (H("left") && H("right") ? turn : H("left") ? "left" : "right") == "left" ? 1 : -1; } else if (slider && H("slide")) { c.steer = -Sign(slideAt) * Pow(Abs(slideAt), 1.25f); c.digital = false; }
            else if (tilt && Tilt() is { } a) { float q = Abs(a) - 1; c.steer = q <= 0 ? 0 : -Sign(a) * Pow(Min(1, q / 10), 1.1f); c.digital = false; }      // nothing within 1 degree, everything at 11
            var g = Gamepad.current; bool fresh = Desk.Used != Time.frameCount;      // not the press that just closed the pause page
            if (g != null)
            {
                float x = g.leftStick.x.ReadValue(), v = Max(0, (Abs(x) - .1f) / .9f); if (v > 0) { c.steer = -Sign(x) * Pow(v, 1.4f); c.digital = false; } if (g.dpad.left.isPressed) c.steer = 1; if (g.dpad.right.isPressed) c.steer = -1; float gt = g.rightTrigger.ReadValue(), bt = g.leftTrigger.ReadValue(); if (gt > .05f || bt > .05f) c.buttons = false; c.thr = Max(c.thr, gt); c.brk = Max(c.brk, bt); c.boost |= g.buttonSouth.isPressed; if (g.buttonSouth.isPressed) c.thr = 1;
                if (fresh) { if (g.buttonEast.wasPressedThisFrame) s.CallBox(); if (g.buttonWest.wasPressedThisFrame) s.Respawn(); if (g.buttonNorth.wasPressedThisFrame) race.CycleCam(); if (g.leftShoulder.wasPressedThisFrame) s.CycleErs(); if (g.startButton.wasPressedThisFrame) race.Pause(true); }
            }
            var q2 = Keyboard.current;
            if (q2 != null)
            {
                if (q2.leftArrowKey.isPressed || q2.aKey.isPressed) c.steer = 1; if (q2.rightArrowKey.isPressed || q2.dKey.isPressed) c.steer = -1; if (q2.upArrowKey.isPressed || q2.wKey.isPressed) c.thr = 1; if (q2.downArrowKey.isPressed || q2.sKey.isPressed || q2.spaceKey.isPressed) c.brk = 1; if (q2.shiftKey.isPressed) { c.boost = true; c.thr = 1; }
                if (fresh) { if (q2.cKey.wasPressedThisFrame) race.CycleCam(); if (q2.bKey.wasPressedThisFrame) s.CallBox(); if (q2.qKey.wasPressedThisFrame) s.CycleErs(); if (q2.rKey.wasPressedThisFrame) s.Respawn(); if (q2.pKey.wasPressedThisFrame) race.Pause(true); }
            }
            return c;
        }
        internal Rect Pad(string k) => pads[k].worldBound;      // for tests
        public void Release() { fingers.Clear(); slideAt = 0; foreach (var e in pads.Values) e.RemoveFromClassList("on"); }
        internal static float? Tilt()
        {
            var a = (InputSystem.GetDevice<GravitySensor>() is { enabled: true } g ? g.gravity.ReadValue() : Accelerometer.current?.acceleration.ReadValue()) ?? Vector3.zero; if (a.sqrMagnitude < .01f) return null; return Asin(Clamp(a.normalized.x, -1, 1)) * Rad2Deg;
        }
        /// <summary>the tilt sensors, at 60 readings a second, one for every frame</summary>
        public static void Sensors(bool on) { foreach (var d in new InputDevice[] { InputSystem.GetDevice<GravitySensor>(), Accelerometer.current }) if (d != null) { if (on) { InputSystem.EnableDevice(d); if (d is Sensor q) q.samplingFrequency = 60; } else InputSystem.DisableDevice(d); } }

        /// <summary>a pit stop is announced before the line and then counted down, so that nobody wonders why the car stands still</summary>
        void Pit(bool rep)
        {
            float? near = rep ? null : s.BoxIn; bool stop = s.InPit && !rep; pit.Show(stop || near != null); pitN.Show(stop); if (!stop && near == null) return;
            var C = Compound.All[stop ? s.stopFor : s.boxReq]; pitT.style.color = C.color; if (stop) msg.Show(false);
            Set(pitN, stop ? CeilToInt(Max(0, s.stopT)).ToString() : ""); Set(pitT, stop ? $"PIT STOP · {C.name.ToUpper()}" : $"PIT STOP IN {CeilToInt(near.Value / 50) * 50} m"); Set(pitS, stop ? $"{s.PitJob}\nHold the gas to drive off at 0" : $"{C.name} tyres. {Desk.Say("Tap <b>BOX</b>", "Press <b>B</b>")} to cancel.");
        }
        // ---------- numbers ----------
        static void Set(Label l, string t) { if (l.text != t) l.text = t; }
        public void Tick(float dt)
        {
            bool rep = race.replay != null; if (msgT > 0 && (msgT -= dt) <= 0) msg.Show(false); if (coachTm > 0 && (coachTm -= dt) <= 0) coach.Show(false); lights.Show(s.phase == Phase.Grid && !rep); for (int i = 0; i < 5; i++) lamps[i].EnableInClassList("on", i < s.lit); cue.Show(s.cue && !rep); Pit(rep);
            var me = M(s.car.x, s.car.z); meDot.style.translate = new Translate(me.x, me.y); hudT += dt; if (hudT < .05f) return; hudT = 0;
            var c = s.car; Set(speed, RoundToInt(Abs(c.v) * 3.6f).ToString()); Set(gear, s.GearText); thr.style.height = Length.Percent(c.thr * 100); brk.style.height = Length.Percent(c.brk * 100); ers.style.width = Length.Percent(c.ers * 100); ers.style.backgroundColor = s.boosting ? U.Hex("#ffd400") : U.Hex("#27f4d2"); Set(ersT, Sim.ErsName[s.ersMode] + (s.harvesting ? " +" : s.deploy > 0 ? " -" : ""));
            Set(aero, s.tow > .15f ? "SLIPSTREAM" : s.straightMode ? "STRAIGHT MODE" : ""); int l = RoundToInt(Clamp01((s.rpm - 9600) / 3100) * 15); if (l >= 15 && FloorToInt(Time.unscaledTime * 12) % 2 == 1) l = 0; if (l != lit) { lit = l; leds.MarkDirtyRepaint(); }
            if (s.rivals != null) { if (s.phase != Phase.Done) Set(pos, $"{s.rivals.Position}/{s.rivals.cars.Count + 1}"); for (int i = 0; i < dots.Count; i++) { var q = s.rivals.cars[i]; var d = M(-q.pos.x, q.pos.z); dots[i].style.translate = new Translate(d.x, d.y); dots[i].Show(!q.gone); } }
            Set(lap, $"{Min(s.lap, s.totalLaps)}/{s.totalLaps}"); Set(time, s.LapTime > 0 ? U.Time(s.LapTime) : "0:00.000"); time.style.color = s.lapInvalid ? U.Hex("#ff5a50") : Color.white; Set(last, s.laps.Count > 0 ? U.Time(s.laps[^1].t) : "-"); Set(best, s.best > 0 ? U.Time(s.best) : "-");
            var C = Compound.All[s.tyre]; Set(tyC, s.tyre); tyC.style.color = C.color; Set(tyT, RoundToInt(s.temp) + "°"); tyT.style.color = s.temp < C.lo ? U.Hex("#6fb6ff") : s.temp > C.hi ? U.Hex("#ff6a5e") : U.Hex("#3dff7a"); Set(tyW, $"{RoundToInt(s.wear * 100)}% worn"); tyW.style.color = s.wear > .75f ? U.Hex("#ff6a5e") : U.Hex("#d6d6e0");
            Set(dmg, s.wingGone ? "NO FRONT WING" : s.Wing ? $"WING {Min(100, RoundToInt((s.dmgL + s.dmgR) * 100))}%" : ""); Set(box, s.InPit ? $"PIT {Max(0, s.stopT):0.0}s" : s.boxReq != null ? $"BOX {s.boxReq}" : ""); Set(boxT, s.boxReq != null ? $"BOX {s.boxReq}" : "BOX"); boxT.parent.EnableInClassList("called", s.boxReq != null);
            var dl = rep ? null : s.Delta(); Set(delta, dl is { } v ? $"{(v < 0 ? "-" : "+")}{Abs(v):0.00}" : ""); delta.Show(dl != null); if (dl is { } w) delta.style.color = w < 0 ? U.Hex("#3dff7a") : U.Hex("#ff8a3d");
            var tg = s.lap == 1 ? s.standT : s.flyT; int m = Array.FindIndex(tg, x => s.LapTime <= x); Set(target, s.ai ? "AI DEMO" : m < 0 ? "" : $"{Medals.Name[m]} {U.Time(tg[m])}"); target.Show(target.text != ""); if (m >= 0) target.style.color = Medals.Col[m]; if (s.challenge != null) Set(chal, $"{s.challenge.title}: {s.ChallengeLive()}");
        }
    }
}
