using System;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.UIElements;

namespace Pitwall
{
    /// <summary>Formula 1 from zero, in ten chapters of one-screen pages.</summary>
    public class Learn
    {
        public static readonly (string id, string name)[] Chapters = { ("basics", "Basics"), ("car", "The Car"), ("tyres", "Tyres"), ("teams", "Teams"), ("tracks", "Tracks"), ("strategy", "Strategy"), ("reaction", "Reaction"), ("history", "History"), ("glossary", "Glossary"), ("quiz", "Quiz") };
        class Page { public string ch; public Func<VisualElement> make; public bool stage; public Action enter; }
        readonly App app; readonly List<Page> pages = new(); int at; float seen; Action<float> tick; Content C => Content.I; VisualElement menu;
        public static string Rank { get { int n = Chapters.Count(c => Store.Done(c.id)); return n >= 10 && PlayerPrefs.GetFloat("quiz", 0) >= .75f ? "Champion" : n >= 6 ? "Pro" : n >= 3 ? "Racer" : "Rookie"; } }

        public Learn(App a)
        {
            app = a; void P(string ch, Func<VisualElement> f, bool stage = false, Action enter = null) => pages.Add(new Page { ch = ch, make = f, stage = stage, enter = enter });
            P("basics", Basics); P("basics", Weekend); P("basics", Points); P("basics", () => Flags(0)); P("basics", () => Flags(5));
            P("car", Specs, true, () => app.stage.Pose(16, 0, -.2f, 0)); P("car", Parts, true, () => app.stage.Pose(12.6f, 0, -.55f, 1)); P("car", Power); P("tyres", Tyres); P("teams", Teams); P("teams", Compare); P("tracks", Tracks); P("tracks", Track_); P("strategy", Tips); P("strategy", Strategy); P("reaction", Reaction);
            for (int i = 0; i < C.timeline.Length; i += 6) { int n = i; P("history", () => History(n)); } P("history", Legends); P("glossary", Glossary); P("quiz", Quiz);
        }
        /// <summary>what a challenge asks for, with the keys of a PC</summary>
        public static string Told(Challenge c) => Desk.On ? c.desc.Replace("Tap BOX to box", "Press B to box") : c.desc;
        static VisualElement Head(int n, string t, string d) => Ui.Box("", Ui.Txt($"{n:00}", "cap"), Ui.Title(t), Ui.Txt(d, "p")); static VisualElement Sub(string t, string d) => Ui.Box("", Ui.Title(t), Ui.Txt(d, "p"));
        static VisualElement Card(string t, params string[] p) { var c = Ui.Box("card", Ui.Txt(t, "h3")); foreach (var x in p) c.Add(Ui.Txt(x, "p note")); c.style.width = Length.Percent(32.3f); return c; }
        static VisualElement Col(params VisualElement[] k) => Ui.Box("col grow", k);

        // ---------- moving around ----------
        public void Open(string ch) { if (ch == null) { at = Mathf.Clamp(PlayerPrefs.GetInt("learn-at", 0), 0, pages.Count - 1); if (at == pages.Count - 1) at = 0; } else at = Mathf.Max(0, pages.FindIndex(p => p.ch == ch)); Show(); }
        public int Count => pages.Count; public void Jump(int n) { at = Mathf.Clamp(n, 0, pages.Count - 1); Show(); }
        void Go(int d)
        {
            if (d > 0 && pages[at].ch != "quiz" && (at + 1 >= pages.Count || pages[at + 1].ch != pages[at].ch)) Mark(pages[at].ch); if (at + d < 0) { app.Home(); return; } if (at + d >= pages.Count) { app.Setup(); return; } at += d; Show();
        }
        void Mark(string ch) { if (Store.Done(ch)) return; var was = Rank; Store.SetDone(ch); app.Toast($"{Chapters.First(c => c.id == ch).name} done · {Chapters.Count(c => Store.Done(c.id))}/10"); if (Rank != was) app.StartCoroutine(Later()); } System.Collections.IEnumerator Later() { yield return new WaitForSeconds(2.3f); app.Toast($"Rank up: {Rank}!", true); }
        void Show()
        {
            tick = null; PlayerPrefs.SetInt("learn-at", at); var p = pages[at]; app.stage.flap = false; app.stage.Paint(null); p.enter?.Invoke(); var own = pages.Where(q => q.ch == p.ch).ToList(); var dots = Ui.Box("dots"); foreach (var q in own) dots.Add(Ui.Box(q == p ? "dot on" : "dot"));
            var bar = Ui.Box("bar", Ui.Tap("bar-i", app.Home, Ui.Icon("home")), Ui.Tap("row mid", Contents, Ui.Icon("book"), Ui.Txt(Chapters.First(c => c.id == p.ch).name, "strong gap"), dots), Ui.Box("grow"), Ui.Txt(Rank.ToUpper(), "cap"), Ui.Btn("Back", "", () => Go(-1)), Ui.Btn(at == pages.Count - 1 ? "Drive" : "Next", "red", () => Go(1)));
            var body = Ui.Box("full page", p.make()); if (p.stage) { body.pickingMode = PickingMode.Ignore; body[0].pickingMode = PickingMode.Ignore; } var root = Ui.Box("full", body, bar); if (p.stage) root.pickingMode = PickingMode.Ignore; app.Screen_(p.stage ? null : Ui.Box("full shade"), root, app.Home);
        }
        void Contents()
        {
            var g = Ui.Box("row wrap between"); for (int i = 0; i < Chapters.Length; i++) { var c = Chapters[i]; var b = Ui.Tap("team", () => Open(c.id), Ui.Box("row mid between", Ui.Txt($"{i + 1:00}   {c.name}", "strong"), Store.Done(c.id) ? Ui.Icon("check") : null)); b.EnableInClassList("on", pages[at].ch == c.id); b.style.borderLeftColor = U.Hex(Store.Done(c.id) ? "#3dff7a" : "#e10600"); g.Add(b); }
            void Shut() { menu.RemoveFromHierarchy(); app.OnBack(app.Home); } menu = Ui.Box("full sheet", Ui.Box("sheet-card", Ui.Box("row between mid", Ui.Txt($"Chapters · your rank: {Rank}", "h3"), Ui.Tap("bar-i", Shut, Ui.Icon("cross"))), Ui.Box("note", g))); app.safe.Add(menu); app.OnBack(Shut);
        }
        public void Tick(float dt) => tick?.Invoke(dt);

        // ---------- 1 basics ----------
        VisualElement Basics() => Col(Head(1, "What is |Formula 1?", "The pinnacle of motorsport. 22 of the best drivers in the world race the fastest circuit cars ever built, at up to 24 Grands Prix a year across the globe."), Ui.Box("grow"), Ui.Box("row between", Card("Two championships", "The <b>Drivers'</b> title goes to the best individual. The <b>Constructors'</b> title goes to the best team, adding up both drivers' points."), Card("Teams build their own cars", "Every team designs and builds its own chassis. The car matters as much as the driver.", "Teams can buy a power unit and some parts, but the aerodynamics must be their own."), Card("A global show", "Races run from March to December on 5 continents: street circuits, desert night races and historic tracks from the 1950s.")), Ui.Box("grow"));
        VisualElement Weekend() { var r = Ui.Box("row wrap between note"); foreach (var w in C.weekend) { var c = Ui.Box("card", Ui.Box("row mid", Ui.Txt(w.day, "h3"), Ui.Txt(w.title, "strong gap")), Ui.Txt(w.d, "p note")); c.style.width = Length.Percent(49.2f); c.style.marginBottom = 9; c.style.minHeight = 118; r.Add(c); } return Col(Sub("A race |weekend", "How a Grand Prix weekend unfolds."), r); }
        VisualElement Points()
        {
            int[] p = { 25, 18, 15, 12, 10, 8, 6, 4, 2, 1 }; var r = Ui.Box("row between"); r.style.height = 190; r.style.alignItems = Align.FlexEnd; for (int i = 0; i < 10; i++) { var b = Ui.Box("center", Ui.Txt(p[i].ToString(), "h3")).Bg(i < 3 ? Medals.Col[i] * new Color(1, 1, 1, .85f) : U.Hex("#3a3a4c")); if (i < 3) b[0].style.color = Color.black; b.style.height = 24 + p[i] * 5.2f; b.style.borderTopLeftRadius = b.style.borderTopRightRadius = 6; var c = Ui.Box("", b, Ui.Txt("P" + (i + 1), "cap")); c[1].style.unityTextAlign = TextAnchor.MiddleCenter; c.style.width = Length.Percent(9.2f); r.Add(c); }
            return Col(Sub("How |points| work".Replace("| work", " work"), "The top 10 finishers score. These are each position's points."), Ui.Box("grow"), r, Ui.Box("grow"), Ui.Txt("Sprint races (10 weekends in 2027) pay 8-7-6-5-4-3-2-1 to the top 8. The bonus point for the fastest lap was scrapped from 2025.", "small"), Ui.Txt("Tie-break: if drivers finish level on points, the one with more wins ranks higher, then more 2nd places, and so on.", "small note"));
        }
        static Art Flag(string n) => new("flagart", (p, r) =>
        {
            void B(Color c, float x, float y, float w, float h) => p.Fill(c, new(r.x + x * r.width, r.y + y * r.height), new(r.x + (x + w) * r.width, r.y + y * r.height), new(r.x + (x + w) * r.width, r.y + (y + h) * r.height), new(r.x + x * r.width, r.y + (y + h) * r.height)); Color bk = U.Hex("#111118"), re = U.Hex("#e10600"), ye = U.Hex("#ffd400");
            switch (n) { case "Green": B(U.Hex("#22b34b"), 0, 0, 1, 1); break; case "Yellow": B(ye, 0, 0, 1, 1); break; case "Red": B(re, 0, 0, 1, 1); break; case "Blue": B(U.Hex("#2060ff"), 0, 0, 1, 1); break; case "Black": B(bk, 0, 0, 1, 1); break; case "White": B(Color.white, 0, 0, 1, 1); break; case "Chequered": for (int y = 0; y < 4; y++) for (int x = 0; x < 6; x++) B((x + y) % 2 == 0 ? Color.white : bk, x / 6f, y / 4f, 1 / 6f, .25f); break;
                case "Black & White": p.Fill(bk, new(r.x, r.y), new(r.xMax, r.y), new(r.x, r.yMax)); p.Fill(Color.white, new(r.xMax, r.y), new(r.xMax, r.yMax), new(r.x, r.yMax)); break; case "Black & Orange": B(bk, 0, 0, 1, 1); p.Dot(U.Hex("#ff7a00"), r.center, r.height * .3f); break; default: for (int i = 0; i < 6; i++) B(i % 2 == 0 ? ye : re, i / 6f, 0, 1 / 6f, 1); break; }
            p.Line(new Color(1, 1, 1, .35f), 1, true, new(r.x, r.y), new(r.xMax, r.y), new(r.xMax, r.yMax), new(r.x, r.yMax));
        });
        VisualElement Flags(int o) { var c = Col(Sub("Flags: the language of the |track", "Marshals talk to drivers with flags."), Ui.Box("note")); foreach (var f in C.flags.Skip(o).Take(5)) { var k = Ui.Box("card row mid", Flag(f.name), Ui.Box("grow", Ui.Txt(f.name, "strong"), Ui.Txt(f.meaning, "p"))); k.style.marginBottom = 5; k.style.paddingTop = k.style.paddingBottom = 5; c.Add(k); } return c; }

        // ---------- 2 the car ----------
        VisualElement Specs() { var r = Ui.Box("row between"); foreach (var (v, t) in new[] { ("768 kg", "minimum weight (2026)"), ("3,400 mm", "maximum wheelbase"), ("1,900 mm", "maximum width"), ("15,000", "maximum RPM") }) { var c = Ui.Box("card center", Ui.Txt(v, "h2"), Ui.Txt(t, "small")); c.style.width = Length.Percent(24); r.Add(c); } return Col(Head(2, "Anatomy of a |rocket", "An F1 car has about 14,500 parts and is assembled to within ±0.1 mm."), Ui.Box("grow"), r); }
        static readonly Dictionary<string, Vector3> Spots = new() { ["fw"] = new(0, .28f, 2.75f), ["halo"] = new(0, .9f, .55f), ["wheel"] = new(0, .70f, .56f), ["pu"] = new(0, .75f, -.75f), ["side"] = new(-.7f, .42f, .1f), ["floor"] = new(-.7f, .08f, -.75f), ["rw"] = new(0, .93f, -2.12f), ["tyre"] = new(-.95f, .45f, 1.8f), ["brakes"] = new(-.95f, .36f, -1.69f) };
        VisualElement Parts()
        {
            var layer = Ui.Box("full"); var info = Ui.Box("card"); info.style.position = Position.Absolute; info.style.left = 22; info.style.right = 22; info.style.bottom = 58; info.style.minHeight = 96; var hots = new List<(VisualElement e, Vector3 p)>(); float px = 0; bool drag = false;
            void Pick(Part a, VisualElement h) { foreach (var (e, _) in hots) e.EnableInClassList("on", e == h); info.Clear(); info.Add(Ui.Txt(a.name, "h3")); info.Add(Ui.Box("row", Ui.Box("grow", Ui.Txt("IN SHORT", "cap note"), Ui.Txt(a.basic, "p")), Ui.Box("grow", Ui.Txt("TECHNICAL", "cap note"), Ui.Txt(a.adv, "small")))); info[1][1].style.marginLeft = 18; }
            layer.RegisterCallback<PointerDownEvent>(e => { drag = true; px = e.position.x; layer.CapturePointer(e.pointerId); }); layer.RegisterCallback<PointerMoveEvent>(e => { if (!drag) return; app.stage.turn -= (e.position.x - px) * .45f; px = e.position.x; }); layer.RegisterCallback<PointerUpEvent>(e => { drag = false; layer.ReleasePointer(e.pointerId); });
            foreach (var a in C.anatomy) { VisualElement h = null; h = Ui.Tap("hot", () => Pick(a, h), Ui.Box("hot-i")); h[0].pickingMode = PickingMode.Ignore; hots.Add((h, Spots[a.id])); layer.Add(h); } Pick(C.anatomy[0], hots[0].e);
            tick = _ => { if (layer.panel == null) return; foreach (var (e, p) in hots) { var w = app.stage.Car.TransformPoint(p); var q = RuntimePanelUtils.CameraTransformWorldToPanel(layer.panel, w, app.cam); q = layer.WorldToLocal(q); e.style.left = q.x; e.style.top = q.y; } };
            var seg = Ui.Seg(false, v => app.stage.flap = v, (false, "Corner mode"), (true, "Straight mode")); seg.style.width = 230; seg.style.marginLeft = 12; var top = Ui.Box("row between mid", Ui.Box("", Ui.Title(Desk.Say("Tap a |part", "Click a |part")), Ui.Txt("Drag to turn the car.", "small")), Ui.Box("row mid", Ui.Txt("ACTIVE AERO", "cap"), seg)); top.style.position = Position.Absolute; top.style.left = 22; top.style.right = 22; top.style.top = 12; top.pickingMode = PickingMode.Ignore; var all = Ui.Box("full", layer, top, info); return all;
        }
        VisualElement Power()
        {
            float bat = .5f, flow = 0; int mode = 0; Label kw = Ui.Txt("0 kW", "h3"), md = Ui.Txt("IDLE", "h3"), bt = Ui.Txt("50%", "strong"); var fill = Ui.Box("bar-in").Bg(U.Hex("#27f4d2")); var bb = Ui.Box("bar-bg", fill); bb.style.height = 14; fill.style.height = 14; Art art = null;
            art = new Art("grow", (p, r) =>
            {
                float X(float x) => r.x + x * r.width / 700; float Y(float y) => r.y + y * r.height / 290; Color fuel = U.Hex("#ff7a00"), el = U.Hex("#27c8ff"), dim = new(1, 1, 1, .14f); void Pipe(Color c, bool on, bool rev, params float[] a)
                {
                    var v = new Vector2[a.Length / 2]; for (int i = 0; i < v.Length; i++) v[i] = new(X(a[i * 2]), Y(a[i * 2 + 1])); p.Line(dim, 5, false, v); if (!on) return; if (rev) Array.Reverse(v); float len = 0; for (int i = 1; i < v.Length; i++) len += (v[i] - v[i - 1]).magnitude; for (float d = flow * 60 % 22; d < len; d += 22) { float q = d; for (int i = 1; i < v.Length; i++) { float l = (v[i] - v[i - 1]).magnitude; if (q <= l) { p.Dot(c, Vector2.Lerp(v[i - 1], v[i], q / l), 4); break; } q -= l; } }
                }
                Pipe(fuel, mode == 1, false, 110, 70, 260, 70); Pipe(fuel, mode == 1, false, 460, 70, 585, 70, 585, 120); Pipe(el, mode == 1 && bat > .01f || mode == 2, mode == 2, 230, 240, 585, 240, 585, 200); void Bx(float x, float y, float w, float h, Color c) { var v = new Vector2[] { new(X(x), Y(y)), new(X(x + w), Y(y)), new(X(x + w), Y(y + h)), new(X(x), Y(y + h)) }; p.Fill(U.Hex("#1c1c2a"), v); p.Line(c, 2, true, v); } Bx(20, 35, 90, 70, fuel); Bx(260, 30, 200, 80, U.Hex("#e10600")); Bx(110, 200, 120, 80, el); Bx(500, 120, 170, 80, Color.white); Bx(335, 200, 130, 80, U.Hex("#a06bff"));
            }); void T(string t, string s, float x, float y, float w) { var b = Ui.Box("center", Ui.Txt(t, "strong"), Ui.Txt(s, "cap")); b.style.position = Position.Absolute; b.style.left = Length.Percent(x / 7); b.style.width = Length.Percent(w / 7); b.style.top = Length.Percent(y / 2.9f); b.style.height = Length.Percent(24); art.Add(b); }
            T("FUEL", "SUSTAINABLE", 20, 35, 90); T("1.6L V6 TURBO", "ABOUT 400 kW", 260, 35, 200); T("BATTERY", "ENERGY STORE", 110, 205, 120); T("MGU-K", "ABOUT 350 kW", 335, 205, 130); var wh = Ui.Box("center", Ui.Txt("REAR WHEELS", "strong"), kw); wh.style.position = Position.Absolute; wh.style.left = Length.Percent(500 / 7f); wh.style.width = Length.Percent(170 / 7f); wh.style.top = Length.Percent(41.4f); wh.style.height = Length.Percent(27.6f); art.Add(wh);
            VisualElement Hold(string t, string cls, int m) { var b = Ui.Box("btn " + cls, Ui.Txt(t, "btn-t")); b.style.height = 46; b.style.marginTop = 8; b.style.marginRight = 0; b.RegisterCallback<PointerDownEvent>(e => { mode = m; b.CapturePointer(e.pointerId); }); b.RegisterCallback<PointerUpEvent>(e => { mode = 0; b.ReleasePointer(e.pointerId); }); b.RegisterCallback<PointerCaptureOutEvent>(_ => mode = 0); return b; }
            tick = dt => { bat = Mathf.Clamp01(bat + (mode == 1 ? -.13f : mode == 2 ? .22f : 0) * dt); bool e = mode == 1 && bat > .01f; md.text = mode == 1 ? e ? "FULL POWER" : "ENGINE ONLY" : mode == 2 ? "HARVESTING" : "IDLE"; kw.text = mode == 1 ? e ? "750 kW" : "400 kW" : mode == 2 ? "-350 kW" : "0 kW"; fill.style.width = Length.Percent(bat * 100); bt.text = $"Battery {bat * 100:0}%"; if (mode != 0) { flow += dt; art.MarkDirtyRepaint(); } else if (flow > 0) { flow = 0; art.MarkDirtyRepaint(); } };
            var side = Ui.Box("card", md, Hold("HOLD: THROTTLE", "red", 1), Hold("HOLD: BRAKE", "", 2), Ui.Box("note"), bt, bb, Ui.Txt("The battery drains as the electric motor helps accelerate and refills under braking. The MGU-K can harvest up to 8.5 MJ per lap. At high speed the electric power tapers off, so where you spend it matters.", "small note")); side.style.width = 270; side.style.marginLeft = 16; return Col(Sub("Half fire, half |lightning", "Hold the throttle and watch energy flow. Brake to harvest it back."), Ui.Box("row grow note", art, side));
        }
        // ---------- 3 tyres ----------
        int tyre; VisualElement Tyres()
        {
            int[][] S = { new[] { 95, 35, 95, 100 }, new[] { 78, 65, 70, 105 }, new[] { 58, 95, 40, 110 }, new[] { 50, 60, 80, 70 }, new[] { 36, 62, 85, 55 } }; var box = Ui.Box("card grow"); float rot = 0; var art = new Art("", (p, r) => { var c = r.center; float R = Mathf.Min(r.width, r.height) / 2 - 4; var col = U.Hex(C.tyres[tyre].color); p.Dot(U.Hex("#16161c"), c, R); p.Ring(col, c, R * .84f, R * .07f, rot + 20, rot + 160); p.Ring(col, c, R * .84f, R * .07f, rot + 200, rot + 340); p.Dot(U.Hex("#2a2a34"), c, R * .6f); for (int i = 0; i < 6; i++) { float a = (rot + i * 60) * Mathf.Deg2Rad; p.Line(U.Hex("#565664"), R * .09f, false, c, c + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * R * .55f); } p.Dot(U.Hex("#b9b9c4"), c, R * .1f); }); art.style.width = 215; art.style.height = 215; art.style.alignSelf = Align.Center; art.style.marginRight = 24;
            void Paint() { var t = C.tyres[tyre]; var s = S[tyre]; box.Clear(); var n = Ui.Txt(t.name, "h2"); n.style.color = U.Hex(t.color); box.Add(n); box.Add(Ui.Txt(t.desc, "p")); string[] l = { "GRIP", "DURABILITY", "WARM-UP" }; for (int i = 0; i < 3; i++) { var f = Ui.Box("bar-in").Bg(U.Hex(t.color)); f.style.width = Length.Percent(s[i]); box.Add(Ui.Txt(l[i], "cap note")); box.Add(Ui.Box("bar-bg", f)); } box.Add(Ui.Txt($"Best at about {s[3]}°C.", "strong note")); }
            Paint(); tick = dt => { rot += dt * new[] { 300, 200, 138, 112, 112 }[tyre]; art.MarkDirtyRepaint(); }; return Col(Head(3, "Rubber |makes the race", "Five tyre types, one supplier, and endless strategy. Choose a compound."), Ui.Box("note", Ui.Seg(tyre, v => { tyre = v; Paint(); }, C.tyres.Select((t, i) => (i, t.name)).ToArray())), Ui.Box("row grow mid note", art, box), Ui.Txt("Pirelli brings three dry compounds to each race from a wider range (C1 is the hardest). They are always labelled Soft, Medium and Hard on the weekend.", "small"));
        }
        // ---------- 4 teams ----------
        VisualElement Teams() { var g = Ui.Box("row wrap between note"); foreach (var t in C.teams) { var b = Ui.Tap("team", () => Garage(t), Ui.Txt(t.name, "strong"), Ui.Txt($"{t.pu.Split('(')[0].Trim()} power · {t.wcc} team titles", "small")); b.style.borderLeftColor = t.C; b.style.width = Length.Percent(32.6f); b.style.height = 56; b.style.marginBottom = 7; g.Add(b); } var f = Ui.Box(""); f.style.width = Length.Percent(32.6f); g.Add(f); return Col(Head(4, "The |2027| grid".Replace("| grid", " grid"), $"11 teams, 22 drivers. {Desk.Say("Tap", "Click")} a team to open its garage."), g); }
        void Garage(Team t)
        {
            app.stage.Paint(t); app.stage.Pose(Mathf.Lerp(12.5f, 15.5f, app.Narrow), Mathf.Lerp(2.3f, 3.75f, app.Narrow), .1f, 0); void Shut() => Show(); var d = Ui.Box("row between note"); foreach (var q in t.drivers) { var k = Ui.Box("card", Ui.Box("row mid between", Ui.Txt(q.n, "strong"), Ui.Txt(q.f, "cap")), Ui.Txt(q.note, "small")); k.style.width = Length.Percent(49); d.Add(k); }
            var c = Ui.Box("card", Ui.Box("row between mid", Ui.Txt(t.name, "h2"), Ui.Tap("bar-i", Shut, Ui.Icon("cross"))), Ui.Txt(t.full, "small"), Ui.Box("row wrap note", Ui.Stat("BASE", t.@base), Ui.Stat("POWER UNIT", t.pu), Ui.Stat("FIRST ENTRY", t.founded.ToString()), Ui.Stat("TEAM TITLES", t.wcc.ToString()), Ui.Stat("DRIVERS' TITLES", t.wdc.ToString())), Ui.Txt(t.story, "p note"), d, Ui.Box("row note", Ui.Btn("Drive this car", "red", () => { Store.Opt.team = Array.IndexOf(C.teams, t); Store.SaveOpt(); app.Setup(1); }))); c.Edge(t.C); c.style.width = 460; var h = Ui.Box("full page", Ui.Box("row grow mid", Ui.Box("grow"), c)); h.style.paddingBottom = 12; app.Screen_(null, h, Shut);
        }
        int cmpA, cmpB = 1; VisualElement Compare()
        {
            var body = Ui.Box("card note"); int mw = C.teams.Max(t => t.wcc), md = C.teams.Max(t => t.wdc); void Paint()
            {
                body.Clear(); Team a = C.teams[cmpA], b = C.teams[cmpB]; VisualElement Bar(int v, int m, Color c, bool l) { var f = Ui.Box("bar-in").Bg(c); f.style.width = Length.Percent(100f * v / m); f.style.alignSelf = l ? Align.FlexEnd : Align.FlexStart; return Ui.Box("grow", Ui.Box("bar-bg", f)); }
                void Row(string n, string x, string y, VisualElement bx = null, VisualElement by = null) { var l = Ui.Txt(x, "strong"); var r = Ui.Txt(y, "strong"); l.style.width = r.style.width = bx == null ? 330 : 44; l.style.unityTextAlign = TextAnchor.MiddleRight; var cp = Ui.Txt(n, "cap"); cp.style.width = 150; cp.style.unityTextAlign = TextAnchor.MiddleCenter; var k = Ui.Box("row mid", bx ?? Ui.Box("grow"), l, cp, r, by ?? Ui.Box("grow")); k.style.height = 34; body.Add(k); }
                Row("TEAM", a.name, b.name); Row("TEAM TITLES", a.wcc.ToString(), b.wcc.ToString(), Bar(a.wcc, mw, a.C, true), Bar(b.wcc, mw, b.C, false)); Row("DRIVERS' TITLES", a.wdc.ToString(), b.wdc.ToString(), Bar(a.wdc, md, a.C, true), Bar(b.wdc, md, b.C, false)); Row("FIRST ENTRY", a.founded.ToString(), b.founded.ToString()); Row("POWER UNIT", a.pu, b.pu); Row("DRIVERS", string.Join(", ", a.drivers.Select(q => q.n)), string.Join(", ", b.drivers.Select(q => q.n)));
            }
            VisualElement Pick(Func<int> get, Action<int> set) { var l = Ui.Txt(C.teams[get()].name, "strong"); l.style.width = 150; l.style.unityTextAlign = TextAnchor.MiddleCenter; void Mv(int d) { set((get() + d + C.teams.Length) % C.teams.Length); l.text = C.teams[get()].name; Paint(); } return Ui.Box("row mid", Ui.Tap("bar-i", () => Mv(-1), Ui.Icon("back")), l, Ui.Tap("bar-i", () => Mv(1), Ui.Icon("next"))); }
            Paint(); return Col(Sub("Head to |head", "Pick two teams to compare them side by side."), Ui.Box("row between mid note", Pick(() => cmpA, v => cmpA = v), Ui.Txt("VS", "h3"), Pick(() => cmpB, v => cmpB = v)), body);
        }
        // ---------- 5 tracks ----------
        int trk; VisualElement Tracks() { var g = Ui.Box("row wrap note"); for (int i = 0; i < C.tracks.Length; i++) { int n = i; g.Add(Ui.Tap("trk", () => { trk = n; Go(1); }, Ui.Txt($"{i + 1}  {C.tracks[i].Short}", "trk-t"))); } return Col(Head(5, "24 battlegrounds, |one season", "The 2027 calendar, with ten Sprint weekends. Pick a circuit and watch a lap unfold."), g); }
        VisualElement Track_()
        {
            var t = C.tracks[trk]; var car = Ui.Box("mapdot me").Bg(U.Hex("#ff3b30")); var m = Ui.Map(t, "grow", Color.white, 4); m.Add(car); var clock = Ui.Txt("0:00.000", "h3"); float at2 = 0, rec = 80; var q = t.rec.Split(' ')[0].Split(':'); var ci = System.Globalization.CultureInfo.InvariantCulture; if (q.Length == 2 && float.TryParse(q[1], System.Globalization.NumberStyles.Float, ci, out var sec)) rec = int.Parse(q[0]) * 60 + sec; Vector2[] v = null; float w = 0;
            tick = dt => { if (m.contentRect.width < 2) return; if (v == null || w != m.contentRect.width) { w = m.contentRect.width; v = Ui.Outline(t, m.contentRect, 4); } at2 = (at2 + dt / 12) % 1; float f = at2 * v.Length; int i = (int)f % v.Length; var p = Vector2.Lerp(v[i], v[(i + 1) % v.Length], f - (int)f); car.style.translate = new Translate(p.x, p.y); clock.text = U.Time(Mathf.Max(.001f, at2 * rec)); };
            void Mv(int d) { trk = (trk + d + C.tracks.Length) % C.tracks.Length; Show(); } var st = Ui.Box("row wrap note", Ui.Stat("LENGTH", $"{t.len:0.000} km"), Ui.Stat("LAPS", t.laps.ToString()), Ui.Stat("CORNERS", t.turns.ToString()), Ui.Stat("FIRST GP", t.first.ToString()), Ui.Stat("DISTANCE", $"{t.len * t.laps:0} km"), Ui.Stat("TYPE", t.type)); foreach (var x in st.Children()) x.style.marginBottom = 6;
            var side = Ui.Box("card", Ui.Txt($"ROUND {trk + 1} · {t.city.ToUpper()} · {t.date.ToUpper()} 2027{(t.sprint ? " · SPRINT" : "")}", "cap"), Ui.Txt(t.gp, "h2"), Ui.Txt(t.circuit, "p"), st, Ui.Txt(t.fact.Replace(" (上)", ""), "p"), Ui.Txt("LAP RECORD", "cap note"), Ui.Txt(t.rec, "strong"), Ui.Box("grow"), Ui.Box("row note", Ui.Btn("Drive this track", "red", () => { Store.Opt.track = trk; Store.SaveOpt(); app.Setup(0); }), Ui.Btn("Previous", "", () => Mv(-1)), Ui.Btn("Next", "", () => Mv(1)))); side.style.width = 440; side.style.marginLeft = 14; return Ui.Box("row grow", Ui.Box("grow", Ui.Txt("LAP TIME", "cap"), clock, m), side);
        }
        // ---------- 6 strategy ----------
        VisualElement Tips() => Col(Head(6, "Become the |strategist", "Races are won on the pit wall. Three things to know before you plan a 57-lap race."), Ui.Box("grow"), Ui.Box("row between", Card("The rule", "In a dry race you must use at least <b>two different compounds</b>. That forces at least one pit stop."), Card("The trade-off", "A pit stop costs about 20 to 25 s. New tyres are faster, but is the gain worth the time lost?"), Card("Fuel effect", "Cars start heavy with fuel and get lighter, gaining about 0.05 s per lap. Lap times fall even as the tyres wear.")), Ui.Box("grow"));
        const int LAPS = 57; const float PIT = 22; class Plan { public (int c, int from)[] st; public float total; public float[] lt = new float[LAPS]; public int[] c = new int[LAPS]; } static Plan best; readonly int[] ty = { 1, 2, 0 }; int p1 = 20, p2 = 40; bool two;
        static Plan Run(params (int c, int from)[] st)
        {
            var r = new Plan { st = st }; for (int lap = 1; lap <= LAPS; lap++) { int si = 0; for (int s = 0; s < st.Length; s++) if (lap >= st[s].from) si = s; var t = Content.I.tyres[st[si].c]; int age = lap - st[si].from + 1; float v = 92 + t.pace + t.deg * age + (age > t.cliff ? .22f * Mathf.Pow(age - t.cliff, 1.45f) : 0) + (LAPS - lap) * .055f; r.lt[lap - 1] = v; r.c[lap - 1] = st[si].c; r.total += v + (si > 0 && lap == st[si].from ? PIT : 0); } return r;
        }
        static Plan Best() { if (best != null) return best; best = new Plan { total = 1e9f }; void Try(Plan p) { if (p.total < best.total) best = p; } for (int a = 0; a < 3; a++) for (int b = 0; b < 3; b++) { if (a != b) for (int p = 5; p <= 52; p++) Try(Run((a, 1), (b, p))); for (int d = 0; d < 3; d++) if (a != b || b != d) for (int p = 8; p <= 40; p += 2) for (int q = p + 6; q <= 54; q += 2) Try(Run((a, 1), (b, p), (d, q))); } return best; }
        static string Clock(float s) => $"{(int)s / 3600}:{(int)s % 3600 / 60:00}:{s % 60:00.000}";
        VisualElement Strategy()
        {
            var b = Best(); Plan me = null; float prog = 1; var res = Ui.Txt("The dashed line is the computer's best strategy. Try to match it.", "p"); var chart = new Art("grow", (p, r) =>
            {
                float lo = Mathf.Min(b.lt.Min(), me?.lt.Min() ?? 999) - .5f, hi = Mathf.Min(Mathf.Max(b.lt.Max(), me?.lt.Max() ?? 0) + .5f, lo + 12); Vector2 At(int l, float v) => new(r.x + 6 + l * (r.width - 12) / (LAPS - 1), r.yMax - 6 - Mathf.Clamp01((v - lo) / (hi - lo)) * (r.height - 12)); for (int i = 0; i < 5; i++) { float y = r.y + 6 + i * (r.height - 12) / 4; p.Line(new Color(1, 1, 1, .07f), 1, false, new(r.x, y), new(r.xMax, y)); }
                for (int i = 1; i < LAPS; i += 2) if (b.c[i] == b.c[i - 1]) p.Line(U.Hex("#b48cff"), 2, false, At(i - 1, b.lt[i - 1]), At(i, b.lt[i])); if (me == null) return; int n = Mathf.Max(1, (int)(prog * LAPS)); for (int i = 1; i < n; i++) if (me.c[i] == me.c[i - 1] && !me.st.Any(q => q.from == i + 1)) p.Line(U.Hex(C.tyres[me.c[i]].color), 3, false, At(i - 1, me.lt[i - 1]), At(i, me.lt[i])); foreach (var q in me.st.Skip(1)) if (q.from <= n) p.Line(U.Hex("#00e0ff"), 2, false, At(q.from - 1, lo), At(q.from - 1, hi)); p.Dot(Color.white, At(n - 1, me.lt[n - 1]), 4);
            }); tick = dt => { if (prog >= 1) return; prog = Mathf.Min(1, prog + dt / 1.8f); chart.MarkDirtyRepaint(); };
            VisualElement T3(int k) => Ui.Seg(ty[k], v => ty[k] = v, (0, "Soft"), (1, "Medium"), (2, "Hard")); var l1 = Ui.Txt("", "cap note"); var l2 = Ui.Txt("", "cap note"); void L() { l1.text = $"FIRST STOP: LAP {p1}"; l2.text = $"SECOND STOP: LAP {p2}"; } L(); var s2 = new Slide("", (p2 - 10) / 45f, v => { p2 = Mathf.Max(p1 + 3, Mathf.RoundToInt(10 + v * 45)); L(); }); var s1 = new Slide("", (p1 - 5) / 47f, v => { p1 = Mathf.RoundToInt(5 + v * 47); p2 = Mathf.Min(55, Mathf.Max(p2, p1 + 3)); s2.Set((p2 - 10) / 45f); L(); }); foreach (var s in new[] { s1, s2 }) { s.style.height = 26; s[1].style.top = 3; }
            var more = Ui.Box("", l2, s2, T3(2)); more.Show(two); var go = Ui.Btn("Simulate race", "red", () => { var st = new List<(int, int)> { (ty[0], 1), (ty[1], p1) }; if (two) st.Add((ty[2], p2)); me = Run(st.ToArray()); prog = 0; float d = me.total - b.total; var bd = string.Join(", then ", b.st.Select((q, i) => C.tyres[q.c].name + (i > 0 ? $" (lap {q.from})" : ""))); res.text = st.Select(q => q.Item1).Distinct().Count() < 2 ? "<b>Disqualified.</b> You must use at least two different dry compounds." : d < .5f ? $"<b>Perfect call.</b> {Clock(me.total)}: you matched the best strategy!" : $"<b>+{d:0.0} s</b> ({Clock(me.total)}). {(d < 8 ? "Close!" : "Watch for the tyre \"cliff\".")} Best: {bd}."; }); go.style.marginRight = 0; go.style.marginTop = 8;
            var side = Ui.Box("card", Ui.Txt("START ON", "cap"), T3(0), l1, s1, T3(1), Ui.Box("note", Ui.Seg(two, v => { two = v; more.Show(v); }, (false, "One stop"), (true, "Two stops"))), more, go); side.style.width = 270; side.style.marginRight = 16; side.style.paddingTop = 7; side.style.paddingBottom = 8; foreach (var q in side.Query(className: "seg-b").ToList()) q.style.height = 29; return Ui.Box("row grow", side, Ui.Box("col grow", Ui.Title("Plan the |race"), Ui.Txt("Lap time over 57 laps. Lower is faster. A pit stop costs 22 s.", "small"), Ui.Box("note"), chart, Ui.Box("note", res)));
        }
        // ---------- 7 reaction ----------
        const float Guess = .1f;      // s: a tap this soon after the lights was already on its way before they went out
        VisualElement Reaction()
        {
            string tap = Desk.Say("Tap", "Click"); var lamps = new VisualElement[5]; var g = Ui.Box("row center"); for (int i = 0; i < 5; i++) { var l = lamps[i] = Ui.Box("lamp"); l.style.width = l.style.height = 62; l.style.borderTopLeftRadius = l.style.borderTopRightRadius = l.style.borderBottomLeftRadius = l.style.borderBottomRightRadius = 31; l.style.marginRight = l.style.marginLeft = 7; g.Add(l); }
            var msg = Ui.Txt(Desk.Say("TAP HERE TO START", "CLICK HERE TO START"), "h2"); var sub = Ui.Txt(" ", "p"); float bst = PlayerPrefs.GetFloat("react", 0); if (bst < Guess) bst = 0; float t = 0, outAt = 0, wait = 0; int st = 0; var lb = Ui.Stat("LAST", "-"); var bb = Ui.Stat("BEST", bst > 0 ? $"{bst:0.000}" : "-"); void Lit(int n) { for (int i = 0; i < 5; i++) lamps[i].EnableInClassList("on", i < n); }
            var box = Ui.Box("card grow center", g, Ui.Box("note"), msg, sub); box.style.marginTop = 8; box.style.marginBottom = 8; box.RegisterCallback<PointerDownEvent>(_ =>
            {
                if (st == 0) { st = 1; t = 0; wait = 4.8f + UnityEngine.Random.value * 2.8f; msg.text = "WAIT FOR IT..."; sub.text = "Hold back until the lights go out"; } else if (st == 1) { st = 0; Lit(0); msg.text = "JUMP START!"; sub.text = $"That's a 5-second penalty. {tap} to try again."; Phone.Buzz(120, .8f); }
                else if (Time.realtimeSinceStartup - outAt < Guess) { st = 0; msg.text = "JUMP START!"; sub.text = $"Under 0.1 seconds is a lucky guess: nobody reacts that fast. {tap} to try again."; Phone.Buzz(120, .8f); }
                else { float r = Time.realtimeSinceStartup - outAt; st = 0; if (bst <= 0 || r < bst) { bst = r; PlayerPrefs.SetFloat("react", r); } ((Label)lb[1]).text = $"{r:0.000}"; ((Label)bb[1]).text = $"{bst:0.000}"; msg.text = $"{r:0.000} s"; sub.text = (r < .2f ? "World champion reflexes" : r < .26f ? "F1 grade" : r < .35f ? "F2 material" : r < .5f ? "Good road driver" : "Still on the grid") + $". {tap} to go again."; }
            });
            tick = dt => { if (st != 1) return; t += Time.unscaledDeltaTime; Lit(Mathf.Min(5, (int)(t / .9f))); if (t >= wait) { st = 2; Lit(0); outAt = Time.realtimeSinceStartup; msg.text = "GO!"; } }; return Col(Head(7, "Are you |F1 fast?", $"F1 drivers react to the start lights in about 0.2 seconds. {tap} when the lights go out."), box, Ui.Box("row", lb, bb, Ui.Stat("F1 AVERAGE", "0.200")));
        }
        // ---------- 8 history ----------
        VisualElement History(int o) { var g = Ui.Box("row wrap between note"); foreach (var e in C.timeline.Skip(o).Take(6)) { var k = Ui.Box("card", Ui.Txt(e.y.ToString(), "h3"), Ui.Txt(e.t, "strong"), Ui.Txt(e.d, "small")); k[0].style.color = U.Hex("#ff3b30"); k.style.width = Length.Percent(32.5f); k.style.height = 128; k.style.marginBottom = 8; k.style.paddingTop = 8; g.Add(k); } if (C.timeline.Length - o < 6 && (C.timeline.Length - o) % 3 == 2) { var f = Ui.Box(""); f.style.width = Length.Percent(32.5f); g.Add(f); } return Col(Head(8, "75+ years of |legend", "The moments that shaped the sport."), g); }
        VisualElement Legends() { var g = Ui.Box("row wrap between note"); foreach (var l in C.legends) { var k = Ui.Box("card", Ui.Txt(l.n, "strong"), Ui.Txt($"{l.f} · {l.era}", "small"), Ui.Box("row note", Ui.Stat("TITLES", l.titles.ToString()), Ui.Stat("WINS", l.wins))); k.style.width = Length.Percent(24.3f); k.style.marginBottom = 8; g.Add(k); } return Col(Sub("The champions' |club", "The most decorated drivers ever."), g); }
        // ---------- 9 glossary ----------
        VisualElement Glossary()
        {
            var list = Ui.Scroll("grow note"); var f = new TextField { label = null }; f.AddToClassList("search"); f.textEdition.placeholder = "Search, e.g. undercut"; f.textEdition.hidePlaceholderOnFocus = true; f.textEdition.autoCorrection = false; void Fill(string q) { list.Clear(); var g = Ui.Box("row wrap between"); int n = 0; foreach (var t in C.glossary.Where(t => q == "" || (t.t + t.d).IndexOf(q, StringComparison.OrdinalIgnoreCase) >= 0)) { var k = Ui.Box("card", Ui.Txt(t.t, "strong"), Ui.Txt(t.d, "small")); k.style.width = Length.Percent(49.3f); k.style.marginBottom = 7; g.Add(k); n++; } if (n == 0) g.Add(Ui.Txt("No terms match. Try a shorter word.", "p")); list.Add(g); }
            f.RegisterValueChangedCallback(e => Fill(e.newValue.Trim())); Fill(""); return Col(Ui.Box("row between mid", Head(9, "Speak |paddock", "Every term you'll hear on the broadcast."), f), list);
        }
        // ---------- 10 quiz ----------
        VisualElement Quiz()
        {
            var box = Ui.Box("col grow note"); int i = 0, score = 0; Question[] qs = null; void Start() { qs = C.quiz.OrderBy(q => q.lvl).ThenBy(_ => UnityEngine.Random.value).ToArray(); i = score = 0; Ask(); }
            void Ask()
            {
                box.Clear(); if (i >= qs.Length) { End(); return; } var q = qs[i]; var f = Ui.Box("bar-in").Bg(U.Hex("#e10600")); f.style.width = Length.Percent(100f * i / qs.Length); box.Add(Ui.Box("row between", Ui.Txt($"QUESTION {i + 1} / {qs.Length} · {new[] { "", "EASY", "MEDIUM", "HARD" }[q.lvl]}", "cap"), Ui.Txt($"SCORE {score}", "cap"))); box.Add(Ui.Box("bar-bg", f)); var t = Ui.Txt(q.q, "h3"); t.style.marginTop = t.style.marginBottom = 14; box.Add(t); var g = Ui.Box("row wrap between"); bool done = false; var all = new List<VisualElement>();
                for (int j = 0; j < q.a.Length; j++) { int n = j; var b = Ui.Tap("answer", () => { if (done) return; done = true; all[q.c].AddToClassList("right"); if (n == q.c) score++; else { all[n].AddToClassList("wrong"); Phone.Buzz(60, .5f); } box.schedule.Execute(() => { i++; Ask(); }).ExecuteLater(1100); }, Ui.Txt($"{(char)('A' + j)}.  {q.a[j]}", "strong")); b.style.width = Length.Percent(49.2f); b.style.height = 54; all.Add(b); g.Add(b); } box.Add(g);
            }
            void End()
            {
                float p = (float)score / qs.Length; PlayerPrefs.SetFloat("quiz", Mathf.Max(PlayerPrefs.GetFloat("quiz", 0), p)); Mark("quiz"); var m = Ui.Box("center grow", Ui.Txt($"{score}/{qs.Length}", "home-title"), Ui.Txt(p == 1 ? "WORLD CHAMPION" : p >= .75f ? "RACE WINNER" : p >= .5f ? "POINTS FINISH" : "BACK TO THE SIMULATOR", "h2"), Ui.Txt(p < 1 ? "Revisit the chapters you have not finished, then try again." : "You truly speak paddock.", "p"), Ui.Box("note"), Ui.Box("row", Ui.Btn("Try again", "", Start), Ui.Btn("Take the wheel", "red", () => app.Setup()))); box.Add(m);
            }
            Start(); return Col(Head(10, "Chequered flag |quiz", "Test what you've learned, from easy questions to hard ones."), box);
        }
    }
}
