using System.Collections.Generic;

namespace Pitwall
{
    /// <summary>Wing level for each circuit (0 = Monza, 1 = Monaco) and how thick the air is there against sea level.</summary>
    public static class Setups
    {
        public static readonly Dictionary<string, (float level, float air)> All = new()
        {
            ["aus"] = (.5f, 1), ["chn"] = (.6f, 1), ["jpn"] = (.75f, 1), ["bhr"] = (.5f, 1), ["sau"] = (.3f, 1), ["mia"] = (.4f, 1), ["can"] = (.35f, 1), ["mco"] = (1, 1), ["esp"] = (.75f, .99f), ["aut"] = (.5f, .93f), ["gbr"] = (.65f, .99f), ["bel"] = (.3f, .96f),
            ["hun"] = (.95f, .98f), ["ned"] = (.9f, 1), ["ita"] = (0, .98f), ["mad"] = (.7f, .94f), ["aze"] = (.15f, 1), ["sgp"] = (.95f, .98f), ["usa"] = (.7f, .98f), ["mex"] = (1, .79f), ["bra"] = (.65f, .92f), ["lvg"] = (.1f, .94f), ["qat"] = (.75f, 1), ["abu"] = (.6f, 1),
        };
        public static (float level, float air) Of(string id) => All.TryGetValue(id, out var s) ? s : (.6f, 1);
    }

    /// <summary>What the car does for the driver in each mode. Pro keeps only what a driver's own feet do without thinking.</summary>
    public static class Aid
    {
        public static void Set(Vehicle c, string mode)
        {
            (c.tc, c.abs, c.esc, c.align, c.trail, c.calm) = mode switch { "easy" => (1.1f, 1f, .95f, .95f, .9f, .14f), "rookie" => (1.8f, 1f, .5f, .9f, .85f, .12f), _ => (2.4f, 0f, 0f, .8f, .6f, .07f) };
        }
    }
}
