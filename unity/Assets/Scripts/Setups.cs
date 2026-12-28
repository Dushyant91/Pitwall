using System;
using System.Collections.Generic;

namespace Pitwall
{
    /// <summary>Wing level for each circuit (0 = Monza, 1 = Monaco) and how thick the air is there against sea level.</summary>
    public static class Setups
    {
        public static readonly Dictionary<string, (float level, float air)> All = new()
        {
            ["aus"] = (.5f, 1), ["chn"] = (.6f, 1), ["jpn"] = (.75f, 1), ["bhr"] = (.5f, 1), ["sau"] = (.3f, 1), ["mia"] = (.4f, 1), ["can"] = (.35f, 1), ["mco"] = (1, 1), ["esp"] = (.75f, .99f), ["aut"] = (.5f, .93f), ["gbr"] = (.65f, .99f), ["bel"] = (.3f, .96f),
            ["hun"] = (.95f, .98f), ["ned"] = (.9f, 1), ["ita"] = (0, .98f), ["mad"] = (.7f, .94f), ["por"] = (.7f, .99f), ["tur"] = (.65f, .99f), ["aze"] = (.15f, 1), ["sgp"] = (.95f, .98f), ["usa"] = (.7f, .98f), ["mex"] = (1, .79f), ["bra"] = (.65f, .92f), ["lvg"] = (.1f, .94f), ["qat"] = (.75f, 1), ["abu"] = (.6f, 1),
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
        /// <summary>Rookie: how much of Easy's help with the steering the arrow buttons get (0 to 1). With only full left and full right nobody keeps a car like this straight at 300 km/h.</summary>
        internal static float Help = .6f;
        /// <summary>How sharp the arrows and the brake feel in Rookie: how much of the first turn is held back at speed (Hold), how fast the hands turn (Rate), how much the help softens them at speed (Soft, in Easy too), and the extra grip of braking tyres in Easy and Rookie, on a dry (Bite) and on a wet road (BiteWet). The brake is at its strongest: more Bite hardly shortens the stop. With more Corner than this, a beginner leaves the road more often again.</summary>
        internal static float Hold = 0, Rate = 40, Soft = 0, Bite = 2.8f, BiteWet = 3.8f;
        /// <summary>how fast the wheel follows the tilted phone, the slider or a stick, full turns a second</summary>
        internal static float Follow = 30;
        /// <summary>Easy and Rookie: extra grip in corners on a dry (Corner) and a wet road (CornerWet); how much braking takes away from steering and the other way round (Mix, 1 as in a real tyre: thumbs hold the brake and an arrow together, and then neither did much); how far the gas waits while the tyres have all they can take in a corner (Lift); and how much of the extra grip the coloured line counts on (Trust).</summary>
        internal static float Corner = 1.7f, CornerWet = 2.1f, Mix = .25f, Lift = .9f, Trust = .7f;
        /// <summary>Rookie: how much of the steering help is left against an arrow that is held down (1: all of it, which turned the car straight again after half a second), and of the pull of the road's edge while on the gas (Edge; on the brakes it is Yield as well)</summary>
        internal static float Yield = .1f, Edge = 1;
        /// <summary>Rookie: how much of a knock from another car turns yours (1: all of it, as in Pro)</summary>
        internal static float Knock = .25f;
        /// <summary>Rookie: how much harder the car straightens itself once it is well sideways (0: as in a small slide). The tyres have extra grip there, which held it sideways with the right arrow already down.</summary>
        internal static float Rescue = 4;
        /// <summary>Easy and Rookie: the hardest shove another car can give, m/s</summary>
        internal static float Shove = 6;
        /// <summary>Pro on the arrow buttons: how much of the steering help it gets (ProHelp), what is left of that against an arrow held down (ProYield), how far the gas waits in a corner while the arrow is only tapped (ProLift), and whether the hands are as quick as in Rookie (ProQuick). Grip, brakes and drifts stay real: the help ends as soon as the tail is out.</summary>
        internal static float ProHelp = .8f, ProYield = .2f, ProLift = .9f; internal static bool ProQuick = true;
        /// <summary>An arrow button only says left (press 1), right (-1) or nothing (0), so the hands on the wheel do the rest. They turn it at once as far as a short tap should go and further while the arrow is held.
        /// A slow car gets full steering at once. When the car helps, so does a fast one, because it straightens itself after a tap (Hold keeps some of it back). Without help it is a third at 250 km/h and more, or what the corner ahead needs (need, 0 to 1).</summary>
        public static float Hands(float hand, float press, bool helped, float need, float v, float dt)
        {
            if (press == 0) return hand > 0 ? Math.Max(0, hand - 10 * dt) : Math.Min(0, hand + 10 * dt);
            float rate = helped ? Rate : 9, side = press > 0 ? 1 : -1, on = hand * side, fast = Math.Clamp((v - 20) / 50, 0, 1), first = Math.Min(1, Math.Max(1 - (helped ? Hold : .7f) * fast, need * 1.1f + .1f));
            return side * (on < first ? Math.Min(first, on + rate * dt) : Math.Min(1, on + (rate - (helped ? rate * Hold * 1.1f : 7.5f) * fast) * dt));
        }
    }
}
