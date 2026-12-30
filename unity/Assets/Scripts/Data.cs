using System;
using System.Collections.Generic;
using UnityEngine;

namespace Pitwall
{
    // ---------- texts and facts, exported from js/data.js by unity/Tools/export.mjs ----------
    [Serializable] public class Driver { public string n, f, note; }
    [Serializable] public class Team
    {
        public string id, name, full, color, color2, @base, pu, story; public int founded, wcc, wdc; public Driver[] drivers;
        public Color C => U.Hex(color); public Color C2 => U.Hex(color2);
    }
    [Serializable] public class TrackInfo
    {
        public bool sprint; public string date, id, gp, circuit, city, flag, rec, type, fact; public float len; public int laps, turns, first; public float[] pts, medals;
        public string Short => gp.EndsWith(" GP") ? gp.Substring(0, gp.Length - 3) : gp;
    }
    [Serializable] public class Part { public string id, name, basic, adv; public float x, y; }
    [Serializable] public class TyreInfo { public string id, name, color, desc; public float pace, deg, cliff; }
    [Serializable] public class FlagInfo { public string name, meaning; }
    [Serializable] public class Era { public int y; public string t, d; }
    [Serializable] public class Legend { public string n, f, wins, era; public int titles; }
    [Serializable] public class Term { public string t, d; public int l; }
    [Serializable] public class Question { public string q; public string[] a; public int c, lvl; }
    [Serializable] public class Session { public string day, title, d; }
    [Serializable] public class Challenge { public string id, title, desc, lesson, lessonName, track, weather, tyre; public int laps; }
    [Serializable] public class Content
    {
        public Team[] teams; public TrackInfo[] tracks; public Part[] anatomy; public TyreInfo[] tyres; public FlagInfo[] flags; public Era[] timeline;
        public Legend[] legends; public Term[] glossary; public Question[] quiz; public Session[] weekend; public Challenge[] challenges;
        static Content it;
        public static Content I => it ??= JsonUtility.FromJson<Content>(Resources.Load<TextAsset>("content").text);
        public int TrackIndex(string id) => Array.FindIndex(tracks, t => t.id == id);
    }

    // ---------- race options ----------
    public enum Mode { Easy, Rookie, Pro }
    [Serializable] public class Options
    {
        public string trackId = ""; public int track, team, laps = 3, rivals = 5, cam, ghost = 1, vibe = 1; public string tyre = "M", weather = "dry";
        public Mode mode = Mode.Easy; public int aids = 1;      // 0 off, 1 racing line, 2 line + brake markers
        public int steer;                                       // 0 buttons, 1 tilt, 2 slider
        public int gfx = 1;                                     // 0 battery saver, 1 balanced, 2 best
        public int pcLook;                                      // 0: the graphics level has not been picked for this PC yet
        public Options Copy() => (Options)MemberwiseClone();
    }
    /// <summary>Everything kept on the phone between visits.</summary>
    public static class Store
    {
        static Options opt;
        /// <summary>saves from before the 2027 calendar only kept the circuit's place in the list of 2026</summary>
        static readonly string[] Rounds2026 = { "aus", "chn", "jpn", "bhr", "sau", "mia", "can", "mco", "esp", "aut", "gbr", "bel", "hun", "ned", "ita", "mad", "aze", "sgp", "usa", "mex", "bra", "lvg", "qat", "abu" };
        public static Options Opt { get { if (opt == null) { opt = new Options(); JsonUtility.FromJsonOverwrite(PlayerPrefs.GetString("drive", "{}"), opt); if (Desk.On && opt.pcLook < 1) { opt.pcLook = 1; opt.gfx = Desk.Strong ? 2 : 0; } opt.track = Mathf.Max(0, Content.I.TrackIndex(opt.trackId != "" ? opt.trackId : PlayerPrefs.HasKey("drive") ? Rounds2026[Mathf.Clamp(opt.track, 0, 23)] : "")); opt.team = Mathf.Clamp(opt.team, 0, Content.I.teams.Length - 1); } return opt; } }
        public static void SaveOpt() { Opt.trackId = Content.I.tracks[Opt.track].id; PlayerPrefs.SetString("drive", JsonUtility.ToJson(Opt)); PlayerPrefs.Save(); }
        public static float Best(string id) => PlayerPrefs.GetFloat("best2-" + id, 0);       // 2: the full-size circuits. Times on the first, shorter ones do not compare
        public static void SetBest(string id, float t) { PlayerPrefs.SetFloat("best2-" + id, t); PlayerPrefs.Save(); }
        /// <summary>best medal won: 0 gold, 1 silver, 2 bronze, -1 none</summary>
        public static int Medal(string id, Mode m) => PlayerPrefs.GetInt($"medal-{id}-{m}", -1);
        public static void SetMedal(string id, Mode m, int r) { PlayerPrefs.SetInt($"medal-{id}-{m}", r); PlayerPrefs.Save(); }
        public static bool Done(string key) => PlayerPrefs.GetInt("done-" + key, 0) == 1;
        public static void SetDone(string key) { PlayerPrefs.SetInt("done-" + key, 1); PlayerPrefs.Save(); }
        public static bool Sound { get => PlayerPrefs.GetInt("sound", 1) == 1; set { PlayerPrefs.SetInt("sound", value ? 1 : 0); PlayerPrefs.Save(); } }
    }

    public class Compound
    {
        public string id, name; public Color color; public float dry, wet, lo, hi, wear, start;
        Compound(string i, string n, string c, float d, float w, float l, float h, float we, float s) { id = i; name = n; color = U.Hex(c); dry = d; wet = w; lo = l; hi = h; wear = we; start = s; }
        // grip on a dry or a wet track, working temperature window, wear per second, starting temperature
        public static readonly Dictionary<string, Compound> All = new()
        {
            ["S"] = new("S", "Soft", "#ff2d2d", 1.03f, .42f, 80, 105, .0067f, 75),
            ["M"] = new("M", "Medium", "#ffd400", 1, .42f, 90, 115, .0042f, 82),
            ["H"] = new("H", "Hard", "#f2f2f2", .975f, .4f, 100, 125, .0026f, 90),
            ["I"] = new("I", "Intermediate", "#2fd35a", .86f, .66f, 55, 85, .0036f, 50),
            ["W"] = new("W", "Full wet", "#2f8cff", .78f, .71f, 45, 75, .005f, 45),
        };
        public static bool IsDry(string c) => c == "S" || c == "M" || c == "H";
    }
    public static class Medals
    {
        public static readonly string[] Name = { "Gold", "Silver", "Bronze" };
        public static readonly Color[] Col = { U.Hex("#ffd400"), U.Hex("#d8dde6"), U.Hex("#e0915a") };
        /// <summary>target times for a circuit: [gold, silver, bronze], for lap 1 (from the grid) or a flying lap</summary>
        public static float[] Targets(TrackInfo t, Mode m, bool wet, bool stand)
        {
            int o = (int)m * 12 + (wet ? 6 : 0) + (stand ? 3 : 0);
            return new[] { t.medals[o], t.medals[o + 1], t.medals[o + 2] };
        }
    }

    public static class U
    {
        public static Color Hex(string h) => ColorUtility.TryParseHtmlString(h, out var c) ? c : Color.white;
        public static float Approach(float v, float t, float d) => v < t ? Mathf.Min(t, v + d) : Mathf.Max(t, v - d);
        public static float Wrap(float a) { while (a > Mathf.PI) a -= 2 * Mathf.PI; while (a < -Mathf.PI) a += 2 * Mathf.PI; return a; }
        public static string Time(float s) { if (s <= 0 || float.IsInfinity(s)) return "-:--.---"; int ms = Mathf.RoundToInt(s * 1000); return $"{ms / 60000}:{ms / 1000 % 60:00}.{ms % 1000:000}"; }
        public static string Nth(int n) => n + (n % 10 == 1 && n % 100 != 11 ? "st" : n % 10 == 2 && n % 100 != 12 ? "nd" : n % 10 == 3 && n % 100 != 13 ? "rd" : "th");
        /// <summary>The driving maths keeps the web version's right-handed map (north-up). Unity is left-handed, so x is mirrored on the way to the screen.</summary>
        public static Vector3 V(float x, float y, float z) => new(-x, y, z);
    }
}
