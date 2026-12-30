using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.UIElements;

namespace Pitwall
{
    /// <summary>Main screen, race setup, pause, results, replay and photo mode.</summary>
    public class Menus
    {
        readonly App app; Options O => Store.Opt; Race Race => app.race; Slide seek; VisualElement playBtn; bool wasPlaying; VisualElement layer;
        public Menus(App a) { app = a; }
        static string TrackMeta(TrackInfo t) => $"{t.circuit} · {t.turns} corners";

        // ---------- main screen ----------
        public void Home()
        {
            app.stage.Paint(null); app.stage.flap = false; app.stage.Pose(12.5f, 2.35f, .35f, 0); int done = Learn.Chapters.Count(c => Store.Done(c.id));
            var lamps = new VisualElement[5]; var g = Ui.Box("gantry"); for (int i = 0; i < 5; i++) g.Add(lamps[i] = Ui.Box("lamp"));
            var r = Ui.Box("home-r", g, Ui.Tap("go", () => app.OpenLearn(), Ui.Box("", Ui.Txt("Learn", "go-t"), Ui.Txt(done > 0 ? $"{done} of 10 chapters done" : "Formula 1, one step at a time", "go-s")), Ui.Icon("next")), Ui.Tap("go red", () => app.Setup(), Ui.Box("", Ui.Txt("Drive", "go-t"), Ui.Txt("24 circuits in 3D", "go-s")), Ui.Icon("next")));
            VisualElement snd = null; snd = Ui.Tap("bar-i", () => { Store.Sound = !Store.Sound; snd.Clear(); snd.Add(Ui.Icon(Store.Sound ? "sound" : "mute")); }, Ui.Icon(Store.Sound ? "sound" : "mute"));
            r.Add(Ui.Box("row mid", Ui.Btn("About & credits", "", About), Desk.On ? Ui.Btn("Quit", "", Desk.Quit) : null, snd)); var e = Ui.Box("full", Ui.Box("home-l", Ui.Logo(20), Ui.Txt("FORMULA <color=#ff3b30>1</color>", "home-title")), r); e.pickingMode = PickingMode.Ignore;
            app.Screen_(null, e, Out); for (int i = 0; i < 5; i++) { var l = lamps[i]; e.schedule.Execute(() => l.AddToClassList("on")).ExecuteLater(500 + i * 450); } e.schedule.Execute(() => { foreach (var l in lamps) l.RemoveFromClassList("on"); }).ExecuteLater(3500);
        }
        /// <summary>back on the main screen: Android goes to the phone's home screen, a PC asks first</summary>
        void Out()
        {
            if (!Desk.On) { Phone.Leave(); return; } void Shut() { layer?.RemoveFromHierarchy(); app.OnBack(Out); }
            var card = Ui.Box("sheet-card", Ui.Txt("Quit PITWALL?", "h3"), Ui.Txt("Your progress is saved.", "p note"), Ui.Box("row note", Ui.Btn("Quit", "red", Desk.Quit), Ui.Btn("Stay", "", Shut))); card.style.width = 300; card[2].style.marginTop = 14; layer = Ui.Box("full sheet", card); app.safe.Add(layer); app.OnBack(Shut);
        }
        internal void About()
        {
            VisualElement link(string t, string u) => Ui.Btn(t, "", () => { if (!DevTour.Monkey) Application.OpenURL(u); }); void Shut() { layer?.RemoveFromHierarchy(); app.OnBack(Out); }
            var links = Ui.Box("row wrap", link("Privacy policy", "https://dushyant91.github.io/Pitwall/privacy.html"), link("Car model", "https://sketchfab.com/3d-models/f1-2022-free-013c9e89d2244e37924031dfe4ccf4c3"), link("CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"), link("Recordings", "https://commons.wikimedia.org/wiki/User:Edvvc"), link("CC BY-SA 3.0", "https://creativecommons.org/licenses/by-sa/3.0/"), link("Poly Haven", "https://polyhaven.com"), link("ambientCG", "https://ambientcg.com")); foreach (var l in links.Children()) l.style.marginBottom = 6;
            layer = Ui.Box("full sheet", Ui.Box("sheet-card", Ui.Box("row between mid", Ui.Txt("About PITWALL", "h3"), Ui.Tap("bar-i", Shut, Ui.Icon("cross"))), Ui.Txt("An unofficial fan-made learning project. Not affiliated with Formula 1, the FIA or any team. Team names are used for identification only. Calendar and line-ups are those of 2027. Rules and race distances are those of 2026, and results run to the end of the 2026 season.", "p"), Ui.Txt("Sound: recordings by Edvvc (Ed Pond) on Wikimedia Commons (Red Bull RB1, Williams FW32, Toro Rosso STR1, Goodwood start), licensed CC BY-SA 3.0, cut into loops and pitch-shifted.", "small note"), Ui.Txt("Car: \"F1 2022 {FREE!!}\" by 3dblender_1 on Sketchfab, licensed CC BY 4.0. Changed for this app: slimmed down, repainted in team colours, with new tyres, rear end, moving wings and driver.", "small note"), Ui.Txt("Skies, ground, road surfaces and some of the trees: photographed by Poly Haven and ambientCG (CC0). Other trees grown with EZ-Tree by Daniel Greenheck, MIT licence. Spectators and crews: Microsoft Rocketbox, copyright 2020 Microsoft, MIT licence.", "small note"), Ui.Txt("Circuit layouts: f1-circuits by Tomislav Bacinger, MIT licence. Fonts: Orbitron and Titillium Web, SIL Open Font License.", "small note"), Ui.Txt($"PITWALL keeps your progress and lap times on this {Desk.Say("phone", "PC")} only. It collects nothing and works offline.", "small note"), Ui.Box("note"), links)); app.safe.Add(layer); app.OnBack(Shut);
        }

        // ---------- race setup ----------
        static readonly string[] Tabs = { "Circuit", "Car", "Race", "Options", "Challenges" };
        public void Setup(int tab)
        {
            var body = tab switch { 0 => Circuits(), 1 => Cars(), 2 => RaceOpts(), 3 => MoreOpts(), _ => Challenges() }; app.stage.Paint(Content.I.teams[O.team]); app.stage.flap = false; if (tab == 1 && Desk.On) app.stage.Pose(17.5f, -3.3f, -.55f, 0); else if (tab == 1) app.stage.Pose(Mathf.Lerp(14.5f, 17, app.Narrow), Mathf.Lerp(-2.9f, -3.6f, app.Narrow), -.55f, 0); else app.stage.Pose(12, 0, 0, 0);
            var bar = Ui.Box("bar", Ui.Tap("bar-i", app.Home, Ui.Icon("home"))); for (int i = 0; i < Tabs.Length; i++) { int n = i; var t = Ui.Tap("tab", () => Setup(n), Ui.Txt(Tabs[i], "tab-t")); t.EnableInClassList("on", i == tab); bar.Add(t); }
            bar.Add(Ui.Box("grow")); bar.Add(Ui.Btn("AI demo lap", "", () => app.Drive(null, true))); bar.Add(Ui.Btn("LIGHTS OUT", "red", () => app.Drive())); app.Screen_(tab == 1 ? null : Ui.Box("full shade"), Ui.Box("full", Ui.Box("full page", body), bar), app.Home);
        }
        VisualElement Circuits()
        {
            var side = Ui.Box("card"); side.style.width = Desk.On ? 262 : Mathf.Lerp(262, 236, app.Narrow); side.style.marginLeft = 10; var grid = Ui.Box("row wrap grow"); grid.style.alignContent = Align.FlexStart;
            void Paint()
            {
                var t = Content.I.tracks[O.track]; side.Clear(); var m = Ui.Map(t, "", Color.white, 3); m.style.height = 118; side.Add(m); side.Add(Ui.Txt(t.gp, "h3")); side.Add(Ui.Txt(TrackMeta(t), "small")); var g = Medals.Targets(t, O.mode, O.weather == "wet", false); var row = Ui.Box("row between note");
                row.Add(Ui.Stat("YOUR BEST", U.Time(Store.Best(t.id)))); int won = Store.Medal(t.id, O.mode); row.Add(Ui.Stat("MEDAL · " + O.mode.ToString().ToUpper(), won < 0 ? "None yet" : Medals.Name[won])); side.Add(row); side.Add(Ui.Txt("FLYING-LAP TARGETS", "cap note")); for (int i = 0; i < 3; i++) { var q = Ui.Box("row mid", Ui.Medal(i), Ui.Txt(Medals.Name[i], "p gap"), Ui.Box("grow"), Ui.Txt(U.Time(g[i]), "strong")); side.Add(q); }
            }
            for (int i = 0; i < Content.I.tracks.Length; i++) { int n = i; var t = Content.I.tracks[i]; VisualElement b = null; b = Ui.Tap("trk", () => { O.track = n; Store.SaveOpt(); foreach (var k in grid.Children()) k.EnableInClassList("on", k == b); Paint(); }, Ui.Txt(t.Short, "trk-t"), Ui.Medal(Store.Medal(t.id, O.mode))); b.EnableInClassList("on", i == O.track); grid.Add(b); } Paint();
            return Ui.Box("col grow", Ui.Title("Pick a |circuit"), Ui.Box("row grow note", grid, side));
        }
        VisualElement Cars()
        {
            var grid = Ui.Box("row wrap between"); grid.style.width = 440; var info = Ui.Box("card"); info.style.width = 330; info.style.position = Position.Absolute; info.style.right = 0; info.style.bottom = 4;
            void Paint() { var t = Content.I.teams[O.team]; app.stage.Paint(t); info.Clear(); info.Add(Ui.Txt(t.full, "h3")); info.Add(Ui.Txt(string.Join(" · ", t.drivers.Select(d => d.n)), "p")); info.Add(Ui.Txt($"{t.pu} power unit · {t.@base}", "small")); }
            for (int i = 0; i < Content.I.teams.Length; i++) { int n = i; var t = Content.I.teams[i]; VisualElement b = null; b = Ui.Tap("team", () => { O.team = n; Store.SaveOpt(); foreach (var k in grid.Children()) k.EnableInClassList("on", k == b); Paint(); }, Ui.Txt(t.name, "strong")); b.style.borderLeftColor = t.C; b.EnableInClassList("on", i == O.team); grid.Add(b); } Paint(); var e = Ui.Box("col grow", Ui.Title("Pick a |car"), Ui.Box("note", grid), info); e.pickingMode = PickingMode.Ignore; return e;
        }
        Action<T> Pick<T>(Action<T> f, Action after = null) => v => { f(v); Store.SaveOpt(); after?.Invoke(); };
        VisualElement RaceOpts()
        {
            var note = Ui.Txt("", "p note"); void N() => note.text = Note(); N();
            return Ui.Box("col grow", Ui.Title("Set up the |race"), Ui.Box("row wrap between note",
                Ui.Field("DIFFICULTY", Ui.Seg(O.mode, Pick<Mode>(v => O.mode = v, N), (Mode.Easy, "Easy"), (Mode.Rookie, "Rookie"), (Mode.Pro, "Pro"))), Ui.Field("OTHER CARS", Ui.Seg(O.rivals, Pick<int>(v => O.rivals = v, N), (0, "Solo"), (3, "3"), (5, "5"), (9, "9"))),
                Ui.Field("LAPS", Ui.Seg(O.laps, Pick<int>(v => O.laps = v, N), (1, "1"), (3, "3"), (5, "5"), (10, "10"))), Ui.Field("WEATHER", Ui.Seg(O.weather, Pick<string>(v => O.weather = v, N), ("dry", "Dry"), ("wet", "Wet"))), Wide(Ui.Field("TYRES", Ui.Seg(O.tyre, Pick<string>(v => O.tyre = v, N), ("S", "Soft"), ("M", "Medium"), ("H", "Hard"), ("I", "Inter"), ("W", "Full wet"))))), note);
        }
        static VisualElement Wide(VisualElement e) { e.style.width = Length.Percent(100); return e; }
        string Note() => Desk.On ? Words().Replace("the arrows", "the arrow keys") : Words();
        string Words() => (O.mode switch { Mode.Easy => "<b>Easy:</b> the car brakes for corners and helps you steer. Hold the gas and guide it. Running wide costs no penalty.", Mode.Rookie => "<b>Rookie:</b> extra tyre grip, strong brakes, and the car helps you hold the road when you steer with the arrows. You still do all the braking.", _ => "<b>Pro:</b> real-world grip levels, with a little steering help on the arrows. Full power in a slow corner makes the tail slide, and a missed braking point puts you in the gravel." })
            + (O.mode != Mode.Easy && O.aids > 0 ? " The line on the road turns red when it is time to brake." : "")
            + (O.rivals > 0 ? $" <b>Opponents:</b> {O.rivals} cars race you for position. You start third." : " <b>Solo:</b> the track is all yours." + (O.ghost == 1 ? " <b>Ghost:</b> race a see-through copy of your best lap." : "")) + (O.laps >= 10 ? " <b>10 laps:</b> long enough for a pit stop to pay off." : "")
            + $" <b>{Compound.All[O.tyre].name} tyres:</b> " + O.tyre switch { "S" => "most grip, wears fastest.", "M" => "the all-rounder.", "H" => "least grip, lasts longest.", "I" => "for a damp or wet track; overheat in the dry.", _ => "for heavy rain; slow and overheating in the dry." } + (O.weather == "wet" ? " <b>Wet:</b> about half the grip on slicks. Use inters or full wets." : "");
        VisualElement MoreOpts() => Desk.On ? DeskOpts() : Ui.Box("col grow", Ui.Title("Your |controls"), Ui.Box("row wrap between note",
            Ui.Field("STEERING", Ui.Seg(O.steer, Pick<int>(v => O.steer = v), (0, "Arrows"), (2, "Slider"), (1, "Tilt the phone"))), Ui.Field("CAMERA", Ui.Seg(O.cam, Pick<int>(v => O.cam = v), (0, "Chase"), (1, "T-cam"), (3, "Cockpit"), (2, "Heli"))),
            Ui.Field("DRIVING AIDS", Ui.Seg(O.aids, Pick<int>(v => O.aids = v), (0, "Off"), (1, "Racing line"), (2, "Line + brake"))), Ui.Field("GRAPHICS", Ui.Seg(O.gfx, Pick<int>(v => O.gfx = v), (0, "Battery saver"), (1, "Balanced"), (2, "Best"))),
            Ui.Field("GHOST OF YOUR BEST LAP (SOLO)", Ui.Seg(O.ghost, Pick<int>(v => O.ghost = v), (1, "On"), (0, "Off"))), Ui.Field("VIBRATION", Ui.Seg(O.vibe, Pick<int>(v => { O.vibe = v; if (v == 1) Phone.Buzz(60, .6f); }), (1, "On"), (0, "Off"))), Ui.Field("SOUND", Ui.Seg(Store.Sound, v => Store.Sound = v, (true, "On"), (false, "Off")))),
            Ui.Txt("A Bluetooth gamepad works too: left stick steers, triggers are the pedals, A boosts, B calls the pit stop.", "small"));
        VisualElement DeskOpts()
        {
            VisualElement Keys(string t, (string key, string what)[] all) { var row = Ui.Box("row wrap"); foreach (var (key, what) in all) { var k = Ui.Box("row mid", Ui.Txt(key, "key"), Ui.Txt(what, "p gap")); k.style.marginRight = 16; k.style.marginTop = 6; row.Add(k); } var c = Ui.Box("card", Ui.Txt(t, "cap"), row); c.style.width = Length.Percent(48.5f); return c; }
            return Ui.Box("col grow", Ui.Title("Your |settings"), Ui.Box("row wrap between note",
                Ui.Field("SCREEN", Ui.Seg(Desk.Full, v => Desk.Full = v, (true, "Full screen"), (false, "Window"))), Ui.Field("GRAPHICS", Ui.Seg(O.gfx, Pick<int>(v => O.gfx = v), (0, "Fast"), (1, "Balanced"), (2, "Best"))),
                Ui.Field("CAMERA", Ui.Seg(O.cam, Pick<int>(v => O.cam = v), (0, "Chase"), (1, "T-cam"), (3, "Cockpit"), (2, "Heli"))), Ui.Field("DRIVING AIDS", Ui.Seg(O.aids, Pick<int>(v => O.aids = v), (0, "Off"), (1, "Racing line"), (2, "Line + brake"))),
                Ui.Field("GHOST OF YOUR BEST LAP (SOLO)", Ui.Seg(O.ghost, Pick<int>(v => O.ghost = v), (1, "On"), (0, "Off"))), Ui.Field("SOUND", Ui.Seg(Store.Sound, v => Store.Sound = v, (true, "On"), (false, "Off"))), Ui.Field("CONTROLLER VIBRATION", Ui.Seg(O.vibe, Pick<int>(v => O.vibe = v), (1, "On"), (0, "Off")))),
                Ui.Box("row between", Keys("KEYBOARD", Desk.Keyboard_), Keys("CONTROLLER", Desk.Pad_)));
        }
        VisualElement Challenges()
        {
            var row = Ui.Box("row wrap between note"); foreach (var c in Content.I.challenges)
            {
                bool ok = Store.Done("ch-" + c.id); var tr = c.track != "" ? Content.I.tracks[Content.I.TrackIndex(c.track)].Short : "Any circuit"; int l = c.laps > 0 ? c.laps : O.laps; var k = Ui.Box("card", Ui.Box("row between mid", Ui.Txt(c.title, "strong"), ok ? Ui.Icon("check") : null), Ui.Txt(Learn.Told(c), "small"), Ui.Box("grow"), Ui.Txt($"{tr} · {l} lap{(l > 1 ? "s" : "")}{(c.weather == "wet" ? " · Wet" : "")}", "cap"),
                    Ui.Box("row note", Ui.Btn("Start", "red", () => app.Drive(c)), Ui.Btn("Lesson", "", () => app.OpenLearn(c.lesson)))); k.style.width = Length.Percent(24.3f); k.style.height = 148; k.style.marginBottom = 7; k.style.paddingBottom = 7; foreach (var b in k.Query(className: "btn").ToList()) { b.style.height = 32; b.style.paddingLeft = b.style.paddingRight = 12; } row.Add(k);
            }
            var f = Ui.Box(""); f.style.width = Length.Percent(24.3f); row.Add(f); return Ui.Box("col grow", Ui.Title("Seven |challenges"), row);
        }

        // ---------- pause ----------
        public void Pause()
        {
            app.sound.quiet = true; var t = Race.track.info; var b = Ui.Box("row note", Ui.Btn("Resume", "red", Resume), Ui.Btn("Restart", "", Again)); if (Race.sim.replay.Count > 30) b.Add(Ui.Btn("Instant replay", "", () => Replay(false, false))); b.Add(Ui.Btn("Photo mode", "", Photo)); b.Add(Ui.Btn("Exit to setup", "", () => app.Setup()));
            var snd = Ui.Seg(Store.Sound, v => Store.Sound = v, (true, "Sound on"), (false, "Sound off")); snd.style.width = 210; snd.style.marginTop = 16; app.Screen_(Ui.Box("full").Bg(new Color(.02f, .02f, .04f, .72f)), Ui.Box("full center", Ui.Txt("PAUSED", "h2"), Ui.Txt($"{t.gp} · {Race.sim.team.name}", "p"), Ui.Box("note"), b, snd), Resume);
        }
        void Resume() { Race.paused = false; app.Resume(); } void Again() { Race.Restart(); app.Resume(); }

        // ---------- results ----------
        public void Result()
        {
            if (Race == null || Race.replay != null) return; Race.paused = true; var s = Race.sim; var t = s.T.info; var human = s.laps.Where(l => !l.ai).ToList(); var left = Ui.Scroll("grow"); var right = Ui.Scroll("grow"); left.style.marginRight = 18; string title = "CHEQUERED FLAG";
            if (s.challenge != null && human.Count > 0) { var bad = s.CheckChallenge(); if (bad == null) Store.SetDone("ch-" + s.challenge.id); left.Add(Ui.Box("card", Ui.Txt(bad == null ? $"Challenge complete: {s.challenge.title}" : $"Challenge not complete: {s.challenge.title}", "strong"), Ui.Txt(bad ?? "Saved on the Challenges screen.", "small")).Edge(U.Hex(bad == null ? "#3dff7a" : "#ff5a50"))); }
            if (s.rivals != null) { var r = s.rivals.Result(); int p = r.FindIndex(q => q.you) + 1; title = p == 1 ? "YOU WON" : $"YOU FINISHED {U.Nth(p).ToUpper()}"; for (int i = 0; i < r.Count; i++) { var q = r[i]; var e = Ui.Box("res-row mid", Ui.Box("medal").Bg(q.team.C), Ui.Txt($"P{i + 1}  {q.team.name}{(q.you ? " (you)" : "")}", "strong gap"), Ui.Box("grow"), Ui.Txt(i == 0 ? U.Time(q.t) : $"+{q.t - r[0].t:0.0} s", "p")); if (q.you) e.AddToClassList("you"); left.Add(e); } }
            if (human.Count > 0)
            {
                int m = s.raceMedal; var tg = s.flyT; right.Add(Ui.Box("card row mid", Ui.Medal(m), Ui.Box("gap", Ui.Txt((m < 0 ? "No medal this time" : $"{Medals.Name[m]} medal"), "strong"), Ui.Txt((m == 0 ? "Top of the timesheet. Can you go even faster?" : m > 0 ? $"Next: {Medals.Name[m - 1]}, {U.Time(tg[m - 1])} on a flying lap" : $"Bronze needs {U.Time(tg[2])} on a flying lap ({U.Time(s.standT[2])} on lap 1)"), "small"))));
            }
            foreach (var (l, i) in s.laps.Select((l, i) => (l, i))) left.Add(Ui.Box("res-row mid", Ui.Txt($"Lap {i + 1}", "p"), Ui.Txt(l.tyre, "strong gap"), Ui.Box("grow"), Ui.Txt(l.ai ? "AI driven" : l.pit ? "pit stop" : !l.valid ? "deleted" : (l.medal >= 0 ? Medals.Name[l.medal] : "") + (l.pen > 0 ? $" +{l.pen:0} s" : ""), "small"), Ui.Txt(U.Time(l.t), "strong gap")));
            float tot = s.laps.Sum(l => l.t); var st = Ui.Box("row wrap note", Ui.Stat("BEST LAP", Race.BestLapText()), Ui.Stat("TOP SPEED", $"{s.topSpeed * 3.6f:0} km/h"), Ui.Stat("AVERAGE", $"{s.T.L * s.laps.Count / Mathf.Max(1, tot) * 3.6f:0} km/h"), Ui.Stat("TRACK LIMITS", s.limits.ToString()), Ui.Stat("WALLS", s.wallHits.ToString()), Ui.Stat("TYRE WEAR", $"{s.wear * 100:0}%")); foreach (var q in st.Children()) q.style.marginBottom = 5; right.Add(st);
            var tips = human.LastOrDefault(l => l.coach.Count > 0)?.coach; if (tips != null) { var c = Ui.Box("card", Ui.Txt("COACH", "cap")); foreach (var x in tips) c.Add(Ui.Txt(x, "p note")); right.Add(c); }
            if (s.penalty > 0) right.Add(Ui.Txt($"Jump start: +{s.penalty:0} s added to lap 1.", "small note")); if (s.penTotal > 0) right.Add(Ui.Txt($"Time penalties: +{s.penTotal:0} s. Those laps don't become your ghost.", "small note")); if (s.pits > 0) right.Add(Ui.Txt("Pit laps don't count for medals, best laps or the ghost.", "small note"));
            right.Add(Ui.Txt($"Real lap record: {t.rec}. The circuit has its real length" + (s.opt.mode == Mode.Pro ? ", so you can compare." : $"; {s.opt.mode} gives you a little extra grip."), "small note"));
            app.Screen_(null, Ui.Box("full panel", Ui.Box("row between mid", Ui.Box("", Ui.Txt(title, "h2"), Ui.Txt($"{t.gp} · {s.team.full} · {s.opt.mode}{(s.wet ? " · Wet" : "")}", "small")), Ui.Box("row", Ui.Btn("Race again", "red", Again), Ui.Btn("Watch replay", "", () => Replay(true, true)), Ui.Btn("Change car or track", "", () => app.Setup()))), Ui.Box("row grow note", left, right)), () => app.Setup());
        }

        // ---------- replay ----------
        void Replay(bool all, bool fromEnd)
        {
            Race.StartReplay(all, fromEnd); if (Race.replay == null) return; Label cam = null, sp = null; var r = Race.replay; seek = new Slide("grow", 0, v => { r.t = Mathf.Lerp(r.t0, r.t1, v); Race.sim.Snap = true; }); wasPlaying = true; playBtn = Ui.Tap("bar-i", () => { if (r.t >= r.t1) r.t = r.t0; r.playing = !r.playing; }, Ui.Icon("pause"));
            var sb = Ui.Btn("1x", "", () => { r.speed = r.speed == 1 ? .5f : r.speed == .5f ? .25f : r.speed == .25f ? 2 : 1; sp.text = r.speed + "x"; }); sp = sb.Q<Label>(); var cb = Ui.Btn("TV cameras", "", () => { r.cam = (r.cam + 1) % 4; cam.text = new[] { "TV cameras", "Chase", "Onboard", "Helicopter" }[r.cam]; Race.sim.Snap = true; }); cam = cb.Q<Label>(); cb.style.width = 112; sb.style.marginLeft = 10;
            app.Resume(Ui.Box("strip", Ui.Txt("REPLAY", "logo"), Ui.Tap("bar-i", () => { r.t = r.t0; r.playing = true; Race.sim.Snap = true; }, Ui.Icon("start")), playBtn, seek, sb, cb, Ui.Btn("Exit", "red", EndReplay)), EndReplay);
        }
        void EndReplay() { bool end = Race.replay.fromEnd; Race.EndReplay(); if (end) Result(); else Pause(); }
        public void Tick()
        {
            if (Race?.replay is { } r && seek != null) { if (!seek.Held) seek.Set((r.t - r.t0) / Mathf.Max(.01f, r.t1 - r.t0)); if (r.playing != wasPlaying) { wasPlaying = r.playing; playBtn.Clear(); playBtn.Add(Ui.Icon(r.playing ? "pause" : "play")); } }
        }
        // ---------- photo mode ----------
        void Photo()
        {
            Race.StartPhoto(); var p = Race.photo; var pts = new Dictionary<int, Vector2>(); var pad = Ui.Box("full"); float Gap() { var v = pts.Values.ToArray(); return (v[0] - v[1]).magnitude; }
            pad.RegisterCallback<PointerDownEvent>(e => { pts[e.pointerId] = e.position; pad.CapturePointer(e.pointerId); }); pad.RegisterCallback<PointerUpEvent>(e => { pts.Remove(e.pointerId); pad.ReleasePointer(e.pointerId); }); pad.RegisterCallback<PointerCancelEvent>(e => pts.Remove(e.pointerId));
            pad.RegisterCallback<PointerMoveEvent>(e => { if (!pts.TryGetValue(e.pointerId, out var was)) return; Vector2 now = e.position; float g = pts.Count == 2 ? Gap() : 0; pts[e.pointerId] = now; if (pts.Count == 2) { p.dist = Mathf.Clamp(p.dist * g / Mathf.Max(10, Gap()), 3, 60); return; } p.yaw += (now.x - was.x) * .008f; p.pitch = Mathf.Clamp(p.pitch + (now.y - was.y) * .006f, .03f, 1.45f); });
            pad.RegisterCallback<WheelEvent>(e => p.dist = Mathf.Clamp(p.dist * Mathf.Pow(1.12f, Mathf.Sign(e.delta.y)), 3, 60));
            var z = new Slide("", .4f, v => p.fov = Mathf.Lerp(15, 90, v)); z.style.width = 170; z.style.marginRight = 12; Label hl = null; var hb = Ui.Btn("Show HUD", "", () => { p.hud = !p.hud; app.HudLive(p.hud); hl.text = p.hud ? "Hide HUD" : "Show HUD"; }); hl = hb.Q<Label>(); var strip = Ui.Box("strip", Ui.Txt("PHOTO", "logo"), Ui.Txt(Desk.Say("Drag to turn, pinch to zoom", "Drag to turn, scroll to zoom"), "small gap"), Ui.Box("grow"), Ui.Txt("LENS  ", "cap"), z, hb, Ui.Btn(Desk.Say("Save and share", "Save photo"), "red", () => app.StartCoroutine(Snap())), Ui.Btn("Exit", "", EndPhoto)); var all = Ui.Box("full", pad, strip); app.Resume(all, EndPhoto);
        }
        void EndPhoto() { Race.EndPhoto(); Pause(); }
        IEnumerator Snap()
        {
            var ui = app.safe; ui.Show(false); yield return null; yield return new WaitForEndOfFrame(); var x = ScreenCapture.CaptureScreenshotAsTexture(); ui.Show(true); var png = x.EncodeToPNG(); UnityEngine.Object.Destroy(x); app.Toast(!DevTour.Monkey && Phone.Share(png, $"pitwall-{Race.track.info.id}-{DateTime.Now:yyyyMMdd-HHmmss}.png") ? Desk.Say("Photo saved", "Saved in Pictures, in the folder PITWALL") : "The photo could not be saved");
        }
    }
}
