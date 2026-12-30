using System;
using System.Collections.Generic;
using System.Linq;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;

namespace Pitwall
{
    /// <summary>What makes a building more than a box, for the best graphics on a PC: balconies with railings, ledges, roof edges, chimneys, machinery and awnings, as real 3D parts on the walls near the road.
    /// They follow the windows of the building's picture (Tools/kit.py): 8 windows and 8 storeys to a picture. What they are is worked out once while a circuit loads.</summary>
    public class Town
    {
        [StructLayout(LayoutKind.Sequential)] struct Point { public Vector3 p; public uint n, c, e; public Vector2 uv; }
        class Piece { public readonly List<Point> v = new(); public readonly List<int> id = new(); }
        readonly Dictionary<(int, int), Piece> pieces = new(); Piece now; uint seed = 77;
        /// <summary>small things, seen only from close by, and the larger ones</summary>
        public const int Fine = 11, Coarse = 12; const int Always = 0;
        /// <summary>a phone gets a lighter set: fewer leaves and bars, and less of it away from the track</summary>
        static bool Lite => !Film.On;
        float Rnd() { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return (seed & 0xffffff) / 16777216f; }
        static uint Pack(Vector3 n, float w) => (uint)(byte)(sbyte)(n.x * 127) | (uint)(byte)(sbyte)(n.y * 127) << 8 | (uint)(byte)(sbyte)(n.z * 127) << 16 | (uint)(byte)(sbyte)(w * 127) << 24;
        static uint Pack(Color c) => (uint)Mathf.Clamp(c.r * 255, 0, 255) | (uint)Mathf.Clamp(c.g * 255, 0, 255) << 8 | (uint)Mathf.Clamp(c.b * 255, 0, 255) << 16 | 255u << 24;
        /// <summary>a rectangle: its middle, half its height, the way it faces, half its width</summary>
        void Quad(Vector3 c, Vector3 f, Vector3 n, float w, Color col, float shine)
        {
            var e = Vector3.Cross(n, f.normalized) * w; int o = now.v.Count; uint a = Pack(n, shine), b = Pack(col); foreach (var p in new[] { c - e + f, c - e - f, c + e + f, c + e - f }) now.v.Add(new Point { p = p, n = a, c = b });
            now.id.Add(o); now.id.Add(o + 1); now.id.Add(o + 2); now.id.Add(o + 1); now.id.Add(o + 3); now.id.Add(o + 2);
        }
        /// <summary>a box on a wall: middle, along the wall, away from it, half sizes along, up and out. under: with an underside</summary>
        void Box(Vector3 c, Vector3 e, Vector3 n, float w, float h, float d, Color col, bool under = true, bool back = false, float shine = .1f)
        {
            var u = Vector3.up; Quad(c + n * d, u * h, n, w, col, shine); Quad(c + u * h, n * d, u, w, col, shine); if (under) Quad(c - u * h, n * d, -u, w, col, shine); Quad(c + e * w, u * h, e, d, col, shine); Quad(c - e * w, u * h, -e, d, col, shine); if (back) Quad(c - n * d, u * h, -n, w, col, shine);
        }
        static readonly Color[] Cloth = { new(.42f, .10f, .11f), new(.12f, .25f, .18f), new(.13f, .18f, .32f), new(.86f, .80f, .68f), new(.62f, .36f, .14f), new(.30f, .30f, .32f) };

        // ---------- boats ----------
        /// <summary>a curved surface through a grid of points, smooth, facing away from `core`</summary>
        void Skin(Vector3[][] g, Color col, float shine, Vector3 core, uint glow = 0)
        {
            int o = now.v.Count, w = g[0].Length, h = g.Length; uint c = Pack(col); bool flip = false; float side = 0;
            for (int i = 0; i < h; i++) for (int k = 0; k < w; k++)
            {
                var n = Vector3.Cross(g[i][Mathf.Min(k + 1, w - 1)] - g[i][Mathf.Max(k - 1, 0)], g[Mathf.Min(i + 1, h - 1)][k] - g[Mathf.Max(i - 1, 0)][k]).normalized; if (side == 0) { side = Vector3.Dot(n, g[i][k] - core); if (Mathf.Abs(side) < .02f) side = 0; }
                now.v.Add(new Point { p = g[i][k], n = Pack(n, shine), c = c, e = glow });
            }
            flip = side < 0; if (flip) for (int q = o; q < now.v.Count; q++) { var v = now.v[q]; v.n = Pack(-new Vector3((sbyte)(v.n & 255), (sbyte)(v.n >> 8 & 255), (sbyte)(v.n >> 16 & 255)) / 127f, shine); now.v[q] = v; }
            for (int i = 0; i + 1 < h; i++) for (int k = 0; k + 1 < w; k++) { int a = o + i * w + k; if (flip) { now.id.Add(a); now.id.Add(a + 1); now.id.Add(a + w); now.id.Add(a + 1); now.id.Add(a + w + 1); now.id.Add(a + w); } else { now.id.Add(a); now.id.Add(a + w); now.id.Add(a + 1); now.id.Add(a + 1); now.id.Add(a + w); now.id.Add(a + w + 1); } }
        }
        /// <summary>a motor yacht or a sailing boat of this length, afloat at `at`, instead of the plain boxes the circuit comes with</summary>
        void Boat(Vector3 at, Vector3 ahead, float L, bool night, Piece rails)
        {
            var right = Vector3.Cross(Vector3.up, ahead); Vector3 P(float x, float y, float z) => at + ahead * x + Vector3.up * y + right * z; bool sail = L < 30 && Rnd() < .4f; const int N = 18; float B = L * (L > 40 ? .098f : .125f), H = Mathf.Lerp(1.0f, 4.1f, (L - 10) / 62) * (sail ? .85f : 1); float tint = Rnd();
            Color white = new(.955f, .955f, .95f), hull = tint < .16f ? new Color(.30f, .36f, .48f) : tint < .26f ? new Color(.50f, .51f, .52f) : white, boot = tint < .55f ? new Color(.20f, .23f, .32f) : new Color(.48f, .20f, .18f), teak = new(.74f, .62f, .47f), dark = new(.17f, .20f, .235f), steel = new(.80f, .81f, .82f); uint lit = night ? 255u | 217u << 8 | 160u << 16 | 46u << 24 : 0;
            float Wide(float t) => B * (t < .5f ? Mathf.Lerp(.88f, 1, t * 2) : Mathf.Pow(Mathf.Max(0, 1 - Mathf.Pow((t - .5f) * 2, 2.3f)), .78f)); float Deck(float t) => H * (1 + .30f * t * t); var core = P(0, H * .4f, 0);
            foreach (int s in new[] { -1, 1 })
            {
                Vector3[] Row(float up, float rake, float share) { var r = new Vector3[N]; for (int i = 0; i < N; i++) { float t = i / (N - 1f), y = up < 0 ? up : up * Deck(t); r[i] = P((-.5f + t * Mathf.Lerp(.90f, 1, rake)) * L, y, s * (Wide(t) * share * (1 - .16f * (1 - rake) * t) + .01f)); } return r; }
                Skin(new[] { Row(-1.1f, 0, .62f), Row(.13f, .16f, .86f) }, boot, .35f, core); Skin(new[] { Row(.13f, .16f, .86f), Row(.45f, .52f, .955f), Row(.78f, .82f, .99f), Row(1, 1, 1) }, hull, .62f, core);
                var a = Row(1, 1, 1); var b = Row(1, 1, .955f); for (int i = 0; i < N; i++) { a[i] += Vector3.up * .14f; b[i] += Vector3.up * .14f; } Skin(new[] { a, b }, sail ? teak : white, .3f, P(0, -99, 0));
                if (L > 30 && !sail) { var c = new Vector3[9]; var e = new Vector3[9]; for (int i = 0; i < 9; i++) { float t = .16f + .50f * i / 8; c[i] = P((-.5f + t * .985f) * L, Deck(t) * .52f, s * (Wide(t) * .972f + .035f)); e[i] = P((-.5f + t * .99f) * L, Deck(t) * .66f, s * (Wide(t) * .985f + .035f)); } Skin(new[] { c, e }, dark, .92f, core, lit); }
                // a rail around the foredeck
                var was = now; now = rails; for (int i = N / 3; i < N; i++) { float t = i / (N - 1f), x = (-.5f + t) * L; var p = P(x, Deck(t), s * Wide(t) * .97f); Quad(p + Vector3.up * .55f, Vector3.up * .45f, right * s, .018f, steel, .5f); Quad(p + Vector3.up * .55f, Vector3.up * .45f, ahead, .018f, steel, .5f); if (i + 1 < N) { float t2 = (i + 1) / (N - 1f); var q = P((-.5f + t2) * L, Deck(t2), s * Wide(t2) * .97f); var d = q - p; foreach (float y in new[] { .55f, 1.0f }) Skin(new[] { new[] { p + Vector3.up * (y - .02f), q + Vector3.up * (y - .02f) }, new[] { p + Vector3.up * (y + .02f), q + Vector3.up * (y + .02f) } }, steel, .5f, core); } } now = was;
            }
            Vector3[] Across(float share, int from, int to) { var r = new Vector3[to - from + 1]; for (int i = from; i <= to; i++) { float t = i / (N - 1f); r[i - from] = P((-.5f + t) * L, Deck(t) + .02f, share * Wide(t)); } return r; }
            int cut = N / 3; Skin(new[] { Across(-1, 0, cut), Across(1, 0, cut) }, teak, .1f, P(0, -99, 0)); Skin(new[] { Across(-1, cut, N - 1), Across(1, cut, N - 1) }, sail ? teak : white, .2f, P(0, -99, 0));
            Skin(new[] { new[] { P(-.5f * L, -1.1f, -Wide(0) * .62f), P(-.5f * L, -1.1f, Wide(0) * .62f) }, new[] { P(-.5f * L, H * .5f, -Wide(0) * .96f), P(-.5f * L, H * .5f, Wide(0) * .96f) }, new[] { P(-.5f * L, H + .1f, -Wide(0)), P(-.5f * L, H + .1f, Wide(0)) } }, hull, .5f, core);
            float top = H * 1.06f;
            void Storey(float x0, float x1, float W, float high, float rake, float over)
            {
                const int K = 12; Vector3[] Ring(float f, float grow, float aft) { var r = new Vector3[K * 2 + 1]; for (int i = 0; i <= K * 2; i++) { int k = i <= K ? i : K * 2 - i; float t = k / (float)K, z = W * grow * (t < .55f ? 1 : Mathf.Lerp(1, .42f, Mathf.Pow((t - .55f) / .45f, 2))), x = Mathf.Lerp(x0 - aft, x1, t) - rake * f * t * t; r[i] = P(x, top + high * f, i <= K ? -z : z); if (k == K) r[i] = P(x + W * .22f, top + high * f, 0); } return r; }
                var mid = P((x0 + x1) / 2, top + high / 2, 0); Skin(new[] { Ring(0, 1, 0), Ring(.30f, .99f, 0) }, white, .55f, mid); Skin(new[] { Ring(.30f, .985f, 0), Ring(.80f, .955f, 0) }, dark, .93f, mid, lit); Skin(new[] { Ring(.80f, .965f, 0), Ring(1, .95f, 0) }, white, .55f, mid);
                Skin(new[] { new[] { P(x0, top, -W), P(x0, top, W) }, new[] { P(x0, top + high, -W * .95f), P(x0, top + high, W * .95f) } }, dark, .85f, mid, lit);
                var lo = Ring(.985f, 1.07f, over); var hi = Ring(1.07f, 1.05f, over); Skin(new[] { lo, hi }, white, .5f, mid); Vector3[] Half(Vector3[] r, bool far) { var q = new Vector3[K + 1]; for (int i = 0; i <= K; i++) q[i] = far ? r[K * 2 - i] : r[i]; return q; } Skin(new[] { Half(hi, false), Half(hi, true) }, white, .35f, P(0, -99, 0)); Skin(new[] { Half(lo, false), Half(lo, true) }, white * .9f, .2f, P(0, 999, 0));
                top += high * 1.07f;
            }
            if (sail)
            {
                Storey(-.10f * L, .20f * L, B * .52f, .62f, .5f, .2f); float mast = L * 1.18f, x = .06f * L; void Pole(Vector3 a, Vector3 b, float r, Color c) { var d = (b - a).normalized; var e = Vector3.Cross(d, Mathf.Abs(d.y) > .7f ? ahead : Vector3.up).normalized; var f = Vector3.Cross(d, e); var g = new Vector3[2][]; for (int k = 0; k < 2; k++) { g[k] = new Vector3[7]; for (int i = 0; i < 7; i++) { float q = i * Mathf.PI / 3; g[k][i] = (k == 0 ? a : b) + (e * Mathf.Cos(q) + f * Mathf.Sin(q)) * r; } } Skin(g, c, .45f, (a + b) / 2); }
                Pole(P(x, H, 0), P(x, H + mast, 0), .10f, steel); Pole(P(x, H + 1.9f, 0), P(x - .42f * L, H + 1.9f, 0), .08f, steel); Pole(P(x - .3f, H + 2.12f, 0), P(x - .40f * L, H + 2.08f, 0), .19f, new Color(.40f, .47f, .60f)); Pole(P(x, H + mast * .97f, 0), P(.495f * L, H * 1.3f, 0), .05f, white); Pole(P(x, H + mast * .97f, 0), P(-.495f * L, H + .2f, 0), .014f, dark); foreach (int s in new[] { -1, 1 }) { Pole(P(x, H + mast * .95f, 0), P(x - .02f * L, H, s * B * .93f), .014f, dark); Pole(P(x, H + mast * .55f, s * .02f), P(x, H + mast * .55f, s * B * .55f), .03f, steel); }
                return;
            }
            float k_ = Mathf.Clamp01((L - 12) / 30); Storey(-.29f * L, .20f * L, B * .80f, Mathf.Lerp(1.4f, 2.4f, k_), L * .05f, L * .07f); if (L > 17) Storey(-.23f * L, .10f * L, B * .66f, Mathf.Lerp(1.1f, 2.3f, k_), L * .05f, L * .06f); if (L > 40) Storey(-.17f * L, .035f * L, B * .52f, 2.15f, L * .035f, L * .04f);
            float arch = Mathf.Lerp(.8f, 2.4f, k_); foreach (int s in new[] { -1, 1 }) Box(P(-.10f * L, top + arch / 2, s * B * .30f), ahead, right * s, L * .012f + .06f, arch / 2, .05f, white, false, true, .4f); Box(P(-.10f * L, top + arch, 0), ahead, right, L * .016f + .08f, .07f, B * .33f, white, true, true, .4f); Box(P(-.10f * L, top + arch * 1.5f, 0), ahead, right, .04f, arch * .5f, .04f, white, false, true, .4f); Box(P(-.10f * L, top + arch * 1.35f, 0), ahead, right, .10f, .05f, B * .16f + .2f, white, true, true, .4f);
            foreach (int s in new[] { -1, 1 }) { float r = Mathf.Lerp(.16f, .52f, k_); var c = P(-.10f * L, top + arch + r, s * B * .2f); var g = new Vector3[5][]; for (int i = 0; i < 5; i++) { g[i] = new Vector3[9]; float a = (i / 4f - .5f) * 2.7f; for (int q = 0; q < 9; q++) { float b = q * Mathf.PI / 4; g[i][q] = c + new Vector3(Mathf.Cos(b) * Mathf.Cos(a), Mathf.Sin(a), Mathf.Sin(b) * Mathf.Cos(a)) * r; } } Skin(g, white, .4f, c); }
        }
        /// <summary>Monaco: the part of the lap that runs through the tunnel; to &lt; 0: there is none</summary>
        internal readonly int from = 0, to = -1;
        /// <summary>finds the boats among the plain shapes of a circuit, takes them out and builds real ones; and finds the lamps of the tunnel</summary>
        void Harbour(Track T, CircuitDef d, Pack pack, ref int from, ref int to)
        {
            var (raw, at) = pack.Raw; Vector3 P(int o) => new(BitConverter.ToSingle(raw, o), BitConverter.ToSingle(raw, o + 4), BitConverter.ToSingle(raw, o + 8)); var boats = new List<(Vector3 at, Vector3 ahead, float L)>(); int lo = int.MaxValue, hi = -1;
            foreach (var m in d.meshes)
            {
                if (d.mats[m.m].kind != "world") continue; int s = at + m.vo;
                for (int q = 0; q < m.vn; q++)
                {
                    int o = s + q * 32; if (T.info.id == "mco" && raw[o + 20] == 255 && raw[o + 21] == 227 && raw[o + 22] == 168) { var p = P(o); int best = 0; float near = 1e9f; for (int i = 0; i < T.N; i++) { float dx = p.x + T.px[i], dz = p.z - T.pz[i], e = dx * dx + dz * dz; if (e < near) { near = e; best = i; } } if (near < 40 && p.y - T.ty[best] is > 5.5f and < 6.8f) { lo = Mathf.Min(lo, best); hi = Mathf.Max(hi, best); } continue; }
                    if (q + 3 >= m.vn || raw[o + 16] != 236 || raw[o + 17] != 238 || raw[o + 18] != 240) continue; bool flat = true; float roof = BitConverter.ToSingle(raw, o + 4); for (int k = 1; k < 4; k++) flat &= Mathf.Abs(BitConverter.ToSingle(raw, o + k * 32 + 4) - roof) < .012f; if (!flat || roof < 2) continue;      // the roof of a cabin: 3.5 m above the water, and 3.97 times as long as wide
                    var a = P(o); var e1 = P(o + 32) - a; var e2 = P(o + 64) - a; var e3 = P(o + 96) - a; if (e1.sqrMagnitude > e2.sqrMagnitude) (e1, e2) = (e2, e1); if (e2.sqrMagnitude > e3.sqrMagnitude) (e2, e3) = (e3, e2); if (e1.sqrMagnitude > e2.sqrMagnitude) (e1, e2) = (e2, e1); float w = e1.magnitude, l = e2.magnitude; if (w < 1 || Mathf.Abs(l / w - 3.974f) > .07f || (e1 + e2 - e3).sqrMagnitude > .01f) continue;
                    var mid = a + e3 / 2; mid.y -= 3.5f; if (boats.Exists(b => (b.at - mid).sqrMagnitude < 9)) continue; boats.Add((mid, e2 / l, l / .62f)); q += 3;
                }
            }
            if (hi >= 0) { from = T.W(lo - 3); to = hi + 3; }
            if (App.Dev) Debug.Log($"PW boats {boats.Count}"); if (boats.Count == 0) return;
            foreach (var m in d.meshes)
            {
                if (d.mats[m.m].kind != "world") continue; int s = at + m.vo;
                for (int q = 0; q < m.vn; q++) { int o = s + q * 32; var p = P(o); foreach (var b in boats) { if (p.y > b.at.y + 6.2f || p.y < b.at.y - 3) continue; float dx = p.x - b.at.x, dz = p.z - b.at.z; if (Mathf.Abs(dx * b.ahead.x + dz * b.ahead.z) > b.L * .505f || Mathf.Abs(dx * b.ahead.z - dz * b.ahead.x) > b.L * .104f) continue; Buffer.BlockCopy(BitConverter.GetBytes(b.at.x), 0, raw, o, 4); Buffer.BlockCopy(BitConverter.GetBytes(b.at.y - 4), 0, raw, o + 4, 4); Buffer.BlockCopy(BitConverter.GetBytes(b.at.z), 0, raw, o + 8, 4); break; } }
            }
            int n = 0; foreach (var b in boats) { seed = (uint)(Mathf.Abs(Mathf.RoundToInt(b.at.x * 7)) * 7919 + Mathf.Abs(Mathf.RoundToInt(b.at.z * 7)) * 104729 + 13); for (int r = 0; r < 4; r++) Rnd(); Piece For(int layer) { var key = (10000 + n / 6, layer); if (!pieces.TryGetValue(key, out var p)) pieces[key] = p = new Piece(); return p; } now = For(Always); Boat(b.at, Rnd() < .5f ? b.ahead : -b.ahead, b.L, T.night, For(Fine)); n++; }
        }

        // ---------- Monaco: every house its own ----------
        struct House { public string style; public Color cloth; public float deep; public int kind, no; public bool tiled; }
        /// <summary>which houses of a piece have which front: the order of the piece's triangles</summary>
        internal readonly Dictionary<int, List<(string style, int from, int n)>> looks = new();
        static readonly Dictionary<string, int[]> Paint = new()
        {
            ["terrace"] = new[] { 0xfbfbf9, 0xf7f3ea, 0xf1e9d8, 0xe9e3d8, 0xf5edde, 0xe2dfd8, 0xf9f6f0 }, ["grid"] = new[] { 0xece2d0, 0xe4ded4, 0xf0e8dc, 0xdfd1bb, 0xd6cec4, 0xf2eee6 }, ["pastel"] = new[] { 0xf4d7a2, 0xf0c5a2, 0xecb6a0, 0xf6e5bc, 0xe3aa8e, 0xf4ecdc, 0xefd0c6, 0xe8d8be, 0xf2c98c },
            ["belle"] = new[] { 0xf6ecd6, 0xf4e3c0, 0xf0d8c6, 0xeee8de, 0xe6d4b6, 0xf6f0e6, 0xf3dcb0 }, ["hotel"] = new[] { 0xffffff, 0xf6f0e6, 0xf4e8d4 }, ["old"] = new[] { 0xf0e0c4, 0xecd2b8, 0xe6dccb },
        };
        static readonly int[] Tiles = { 0xb1603f, 0xa8583c, 0xbb6c48, 0x9c5a44, 0xb87a56, 0xa04c34, 0xc08058 };
        Dictionary<int, House[]> Quarter(CircuitDef d, Pack pack)
        {
            var all = new Dictionary<int, House[]>(); var (raw, at) = pack.Raw; Vector3 P(int o) => new(BitConverter.ToSingle(raw, o), BitConverter.ToSingle(raw, o + 4), BitConverter.ToSingle(raw, o + 8)); const float Cell = 40; long Key(float x, float z) => ((long)Mathf.FloorToInt(x / Cell) << 32) ^ (uint)Mathf.FloorToInt(z / Cell);
            var near = new Dictionary<long, List<(int mesh, int house)>>(); var box = new Dictionary<(int, int), (Vector3 mid, Vector3 a, Vector3 b, float la, float lb)>(); if (!d.meshes.Any(m => d.mats[m.m].kind == "facade:riviera")) return all;
            for (int i = 0; i < d.meshes.Length; i++)
            {   // a house is a box: front, back, top, bottom, two sides
                var m = d.meshes[i]; if (d.mats[m.m].kind != "facade:riviera") continue; if (m.vn % 24 != 0) return new(); var h = new House[m.vn / 24]; all[i] = h;
                for (int q = 0; q < h.Length; q++) { int o = at + m.vo + (q * 24 + 8) * 32; Vector3 a = P(o), b = P(o + 32), c = P(o + 64), g = P(o + 96), mid = (a + g) / 2; if (raw[o + 13] < 100 || raw[o + 13] > 127) return new(); box[(i, q)] = (mid, (b - a).normalized, (c - a).normalized, (b - a).magnitude / 2, (c - a).magnitude / 2); long k = Key(mid.x, mid.z); if (!near.TryGetValue(k, out var l)) near[k] = l = new(); l.Add((i, q)); }
            }
            // tiled roofs: which house they are on, and tiles of a different age on each
            foreach (var m in d.meshes)
            {
                if (d.mats[m.m].kind != "world") continue;
                for (int o = at + m.vo, e = o + m.vn * 32; o < e; o += 32)
                {
                    int r = raw[o + 16], g = raw[o + 17], b = raw[o + 18]; if (r < 150 || r < g * 1.4f || b > 110) continue; var p = P(o); (int, int) best = (-1, 0); float least = 1.6f;
                    for (int x = -1; x <= 1; x++) for (int z = -1; z <= 1; z++) if (near.TryGetValue(Key(p.x + x * Cell, p.z + z * Cell), out var l)) foreach (var h in l) { var q = box[h]; if (p.y < q.mid.y - 1 || p.y > q.mid.y + 9) continue; var v = p - q.mid; v.y = 0; float over = Mathf.Max(Mathf.Abs(Vector3.Dot(v, q.a)) - q.la, Mathf.Abs(Vector3.Dot(v, q.b)) - q.lb); if (over < least) { least = over; best = h; } }
                    if (best.Item1 < 0) continue; all[best.Item1][best.Item2].tiled = true; int t = Tiles[(best.Item1 * 31 + best.Item2 * 7) % Tiles.Length]; float w = r / 177f; raw[o + 16] = (byte)((t >> 16) * w); raw[o + 17] = (byte)((t >> 8 & 255) * w); raw[o + 18] = (byte)((t & 255) * w);
                }
            }
            foreach (var (i, list) in all)
            {
                var m = d.meshes[i];
                for (int q = 0; q < list.Length; q++)
                {
                    int o = at + m.vo + q * 24 * 32; var (mid, _, _, _, _) = box[(i, q)]; float high = mid.y - P(o + 32).y; seed = (uint)(Mathf.Abs(Mathf.RoundToInt(mid.x * 7)) * 7919 + Mathf.Abs(Mathf.RoundToInt(mid.z * 7)) * 104729 + 29); for (int r = 0; r < 4; r++) Rnd();
                    ref var h = ref list[q]; float x = Rnd(); string s = h.tiled ? x < .44f ? "pastel" : x < .70f ? "belle" : x < .90f ? "riviera" : "old" : high > 26 ? x < .52f ? "terrace" : x < .76f ? "grid" : x < .86f ? "hotel" : x < .94f ? "belle" : "riviera" : x < .28f ? "terrace" : x < .52f ? "belle" : x < .70f ? "riviera" : x < .84f ? "pastel" : "grid";
                    h.style = s; h.kind = (int)(Rnd() * 2.99f); h.deep = 1.15f + .55f * Rnd(); h.no = (int)(Rnd() * 249.9f); h.cloth = Cloth[(int)(Rnd() * 5.99f)]; int turn = (int)(Rnd() * 3.99f) * 2; int paint = Paint.TryGetValue(s, out var c) ? c[(int)(Rnd() * (c.Length - .01f))] : 0; float light = .93f + .07f * Rnd();
                    for (int v = 0; v < 24; v++) { int e = o + v * 32; if (paint != 0) { raw[e + 16] = (byte)((paint >> 16) * light); raw[e + 17] = (byte)((paint >> 8 & 255) * light); raw[e + 18] = (byte)((paint & 255) * light); } raw[e + 19] = (byte)h.no; if (v is < 8 or >= 16) Buffer.BlockCopy(BitConverter.GetBytes(BitConverter.ToSingle(raw, e + 24) + turn / 8f), 0, raw, e + 24, 4); }
                }
                // the triangles in the order of the fronts
                int size = m.big == 1 ? 4 : 2, start = at + m.io; var old = new byte[m.@in * size]; Buffer.BlockCopy(raw, start, old, 0, old.Length); int put = 0; var parts = new List<(string, int, int)>();
                foreach (string s in list.Select(h => h.style).Distinct().OrderBy(s => s))
                {
                    int from = put; for (int t = 0; t < m.@in; t += 3) { int v = size == 4 ? BitConverter.ToInt32(old, t * 4) : BitConverter.ToUInt16(old, t * 2); if (list[v / 24].style != s) continue; Buffer.BlockCopy(old, t * size, raw, start + put * size, 3 * size); put += 3; }
                    parts.Add((s, from, put - from));
                }
                looks[i] = parts;
            }
            return all;
        }
        /// <summary>what is on a flat roof: a top storey set back behind a terrace, or a steep slate roof with dormers</summary>
        void Top(Vector3 a, Vector3 ea, Vector3 eb, float la, float lb, Color w, House h, bool near)
        {
            var up = Vector3.up; var mid = a + ea * (la / 2) + eb * (lb / 2); Color glass = new(.20f, .235f, .27f), slate = h.kind == 0 ? new Color(.40f, .42f, .45f) : h.kind == 1 ? new Color(.50f, .53f, .55f) : new Color(.33f, .33f, .36f), leaf = new(.27f, .38f, .19f);
            if (h.style is "belle" or "old" && h.no % 10 < 7)
            {
                float t = 2.9f, rake = 1.15f; Vector3[] Ring(float inset, float y) { Vector3 x = ea * (la / 2 - inset), z = eb * (lb / 2 - inset), c = mid + up * y; return new[] { c - x - z, c + x - z, c + x + z, c - x + z, c - x - z }; }
                Vector3[] lo = Ring(.15f, .1f), hi = Ring(rake, t), cap = Ring(rake + .1f, t + .25f); for (int i = 0; i < 4; i++) { Skin(new[] { new[] { lo[i], lo[i + 1] }, new[] { hi[i], hi[i + 1] } }, slate, .35f, mid); Skin(new[] { new[] { hi[i], hi[i + 1] }, new[] { cap[i], cap[i + 1] } }, w * .9f, .1f, mid - up * 3); }
                Skin(new[] { new[] { cap[0], cap[1] }, new[] { cap[3], cap[2] } }, slate * .8f, .1f, mid - up * 99);
                foreach (var (e, n, l, r) in new[] { (ea, eb, la, lb), (ea, -eb, la, lb), (eb, ea, lb, la), (eb, -ea, lb, la) }) { int c = Mathf.Max(1, (int)(l / 3.3f) - 1); for (int i = 0; i < c; i++) { var p = mid + n * (r / 2 - .75f) + e * ((i - (c - 1) / 2f) * 3.3f) + up * 1.35f; Box(p, e, n, .72f, .95f, .55f, w, false); Quad(p + n * .57f - up * .05f, up * .70f, n, .46f, glass, .9f); Box(p + up * 1.02f, e, n, .88f, .08f, .70f, slate, true); } }
                for (int i = 0; i < 3; i++) Box(mid + ea * (la * (Rnd() - .5f) * .7f) + eb * (lb * (Rnd() - .5f) * .4f) + up * (t + .8f), ea, eb, .35f + .5f * Rnd(), .9f, .3f, new Color(.72f, .58f, .48f), false, true); return;
            }
            // a parapet round the edge: a wall, or a glass rail
            bool rail = h.style == "terrace" && h.kind != 0; foreach (var (e, n, l, r) in new[] { (ea, eb, la, lb), (ea, -eb, la, lb), (eb, ea, lb, la), (eb, -ea, lb, la) }) { if (rail) { Box(mid + n * (r / 2 - .08f) + up * .22f, e, n, l / 2, .22f, .08f, w, false, true); Box(mid + n * (r / 2 - .08f) + up * .75f, e, n, l / 2, .30f, .012f, new Color(.42f, .49f, .51f), false, true, .93f); } else Box(mid + n * (r / 2 - .10f) + up * .45f, e, n, l / 2, .45f, .10f, w, false, true); }
            float back = Mathf.Min(la, lb) * (.13f + .10f * Rnd()), x0 = la / 2 - back, z0 = lb / 2 - back; if (h.no % 10 < (h.style == "terrace" ? 8 : 5) && x0 > 3 && z0 > 3)
            {
                float t = 1.5f; var c = mid + up * t; Box(c, ea, eb, x0, t, z0, glass, false, true, .92f); foreach (var (e, n, l, r) in new[] { (ea, eb, x0, z0), (ea, -eb, x0, z0), (eb, ea, z0, x0), (eb, -ea, z0, x0) }) { int k = Mathf.Max(2, (int)(l * 2 / 3.6f)); for (int i = 0; i <= k; i++) Box(c + n * r + e * (l * (2f * i / k - 1)), e, n, i % 3 == 0 ? .55f : .09f, t, .07f, w, false); }
                Box(mid + up * (2 * t + .13f), ea, eb, x0 + 1.1f, .13f, z0 + 1.1f, w * 1.02f, true, true); Box(mid + up * (2 * t + 1.3f) + ea * (x0 * .3f), ea, eb, 2.0f, 1.1f, 1.7f, w * .95f, false, true); for (int i = 0; i < 4; i++) Box(mid + up * (2 * t + .7f) + ea * (x0 * (Rnd() * 1.6f - .8f)) + eb * (z0 * (Rnd() * 1.6f - .8f)), ea, eb, .5f + .6f * Rnd(), .45f, .45f, new Color(.72f, .73f, .73f), false, true, .3f);
                for (int i = 0; i < 9; i++) { bool along = Rnd() < .5f; float s = Rnd() < .5f ? -1 : 1, u = Rnd() * 1.7f - .85f; var p = mid + (along ? ea * (la / 2 * u) + eb * (s * (lb / 2 - .75f)) : eb * (lb / 2 * u) + ea * (s * (la / 2 - .75f))); float g = .45f + .5f * Rnd(); Bush(p + up * (g + .3f), ea, eb, along ? .6f + 1.4f * Rnd() : .45f, g, along ? .45f : .6f + 1.4f * Rnd(), leaf * (1.0f + .5f * Rnd())); }
                if (near && back > 2) for (int i = 0; i < 3; i++) { var p = mid + ea * (la / 2 * (Rnd() * 1.6f - .8f)) + eb * ((Rnd() < .5f ? -1 : 1) * (lb / 2 - back * .5f)); Box(p + up * 1.15f, ea, eb, .03f, 1.15f, .03f, new Color(.85f, .85f, .83f), false, true); var q = p + up * 2.55f; for (int s = 0; s < 4; s++) { Vector3 f = s == 0 ? ea : s == 1 ? eb : s == 2 ? -ea : -eb, g = s % 2 == 0 ? eb : ea; Skin(new[] { new[] { q + f * 1.35f - g * 1.35f - up * .45f, q + f * 1.35f + g * 1.35f - up * .45f }, new[] { q, q } }, h.cloth * 1.05f, 0, q - up * 3); } }
            }
            else { int many = Mathf.Min(8, 2 + (int)(la * lb / 80)); for (int i = 0; i < many; i++) { float t = .35f + .6f * Rnd(); Box(mid + ea * (la * (Rnd() - .5f) * .75f) + eb * (lb * (Rnd() - .5f) * .75f) + up * (t + .1f), ea, eb, .5f + .9f * Rnd(), t, .45f + .5f * Rnd(), new Color(.72f, .73f, .73f) * (.8f + .25f * Rnd()), false, true, .3f); } Box(mid + ea * (la * .2f) + up * 1.35f, ea, eb, 1.8f, 1.35f, 1.4f, w * .95f, false, true); }
        }
        /// <summary>a plant: a heap of leaves within these half sizes</summary>
        void Bush(Vector3 p, Vector3 e, Vector3 n, float w, float h, float d, Color c)
        {
            int many = Mathf.Clamp((int)((w + d) * h * 26), 12, 40); float big = 1; if (Lite) { many = Mathf.Clamp(many / 2, 12, 18); big = 1.3f; } for (int i = 0; i < many; i++)
            {
                float a = Rnd() * 6.283f, y = Rnd() * 1.5f - .5f, r = Mathf.Sqrt(Mathf.Max(0, 1 - y * y * .8f)); var o = e * (Mathf.Cos(a) * r) + n * (Mathf.Sin(a) * r) + Vector3.up * y; var f = (o + new Vector3(Rnd() - .5f, Rnd() * .8f, Rnd() - .5f) * .9f).normalized; var t = Vector3.Cross(f, new Vector3(Rnd() - .5f, Rnd() - .5f, Rnd() - .5f)).normalized; float s = (.10f + .12f * Rnd()) * Mathf.Min(1.5f, .6f + h) * big, k = .72f + .28f * Rnd();
                Quad(p + e * (Mathf.Cos(a) * r * w * k) + n * (Mathf.Sin(a) * r * d * k) + Vector3.up * (y * h * k), t * s, f, s * .7f, c * ((.45f + .45f * (y + .5f) / 1.5f) * (.75f + .6f * Rnd())), .05f);
            }
        }
        /// <summary>balconies all along a wall, storey by storey, with walls between the flats</summary>
        void Terraces(Vector3 b, Vector3 e, Vector3 n, float wide, float sh, int ns, float bw, float lead, int nb, int odd, Color w, House h, float away, bool front, bool low, Func<Vector3, bool> filmed)
        {
            float dp = h.deep; var up = Vector3.up; Color white = w * 1.03f, glass = new(.40f, .47f, .49f), steel = new(.78f, .79f, .80f); var leaf = new Color(.25f, .36f, .17f); bool full = front && away < (Lite ? 60 : 130);
            for (int s = 1; s <= ns; s++)
            {
                float y = s * sh; var c = b + e * (wide / 2) + up * y + n * (dp / 2); if (low && y < 8 || filmed(c + n * dp)) continue; if (s == ns) { Box(c, e, n, wide / 2 + dp, .11f, dp / 2 + .1f, white); continue; } now = PieceOf(Coarse); Box(c, e, n, wide / 2 + dp, .10f, dp / 2, white); var edge = c + n * (dp / 2 - .05f);
                if (h.kind == 0) Box(edge + up * .50f, e, n, wide / 2 + dp, .42f, .05f, white, false, true); else if (h.kind == 1) { Box(edge + up * .55f, e, n, wide / 2 + dp, .40f, .012f, glass, false, true, .93f); if (away < (Lite ? 40 : 90)) for (int x = 0; x <= nb * 2; x++) Quad(edge + e * (x * bw / 2 - wide / 2) + n * .02f + up * .55f, up * .45f, n, .02f, steel, .5f); Box(edge + up * 1.0f, e, n, wide / 2 + dp, .025f, .03f, steel, false, true, .5f); } else { Box(edge + up * .28f, e, n, wide / 2 + dp, .20f, .05f, white, false, true); Box(edge + up * 1.0f, e, n, wide / 2 + dp, .025f, .025f, steel, false, true, .5f); if (away < 110) Box(edge + up * .74f, e, n, wide / 2 + dp, .015f, .015f, steel, false, true, .5f); }
                if (!full && away > (Lite ? 90 : 190)) continue;
                for (int x = 0; x <= nb; x++) if (((x + odd) & 1) == 0) Box(b + e * ((lead + x) * bw) + up * (y + sh / 2) + n * (dp * .42f), e, n, .07f, sh / 2, dp * .42f, white, false);
                if (!full) continue;
                for (int x = 0; x < nb; x++)
                {
                    float r = Rnd(); var f = b + e * ((lead + x + .5f) * bw) + up * y; if (r < .13f) { Vector3 hi = f + up * (sh * .93f) + n * .15f, lo = f + up * (sh * .62f) + n * (dp + .15f), slope = (hi - lo) / 2, q = Vector3.Cross(slope.normalized, e); if (q.y < 0) q = -q; Quad((hi + lo) / 2, slope, q, bw * .45f, h.cloth, 0); Quad((hi + lo) / 2 - q * .01f, slope, -q, bw * .45f, h.cloth * .8f, 0); Quad(lo - up * .10f, up * .10f, n, bw * .45f, h.cloth * 1.05f, 0); }
                    else if (r < .32f) { float g = .30f + .35f * Rnd(); Bush(f + n * (dp - .34f) + up * (.80f + g) + e * ((Rnd() - .5f) * bw * .4f), e, n, .3f + bw * .3f * Rnd(), g, .26f, leaf * (.9f + .5f * Rnd())); } else if (r < .50f && away < 90) Box(f + n * (dp * .5f) + up * .45f + e * ((Rnd() - .5f) * bw * .5f), e, n, .3f + .3f * Rnd(), .38f, .25f, Rnd() < .5f ? new Color(.80f, .78f, .73f) : new Color(.42f, .33f, .26f), false, true);
                }
            }
        }
        Func<int, Piece> PieceOf_; Piece PieceOf(int layer) => PieceOf_(layer);
        /// <summary>a folding chair for a spectator on the grass: middle of its seat on the ground, the way it faces</summary>
        internal void Chair(Vector3 p, Vector3 f, float r)
        {
            int key = 1000000 + Mathf.FloorToInt(p.x / 90) * 1000 + Mathf.FloorToInt(p.z / 90); if (!pieces.TryGetValue((key, Fine), out now)) pieces[(key, Fine)] = now = new Piece(); var e = Vector3.Cross(f, Vector3.up); var up = Vector3.up; var cloth = Cloth[(int)(r * 5.99f)]; Color steel = new(.55f, .56f, .57f);
            Box(p + up * .40f, e, f, .27f, .02f, .22f, cloth, true, true, 0); Box(p + up * .64f - f * .23f, e, f, .27f, .22f, .015f, cloth * 1.05f, false, true, 0); foreach (int s in new[] { -1, 1 }) { Box(p + up * .20f + e * (.27f * s) + f * .20f, e, f, .012f, .20f, .012f, steel, false, true, .4f); Box(p + up * .42f + e * (.27f * s) - f * .22f, e, f, .012f, .42f, .012f, steel, false, true, .4f); Box(p + up * .62f + e * (.28f * s), e, f, .025f, .012f, .23f, steel * .6f, true, true, .2f); }
        }
        /// <summary>a low kerb round the bed of a palm</summary>
        internal void Bed(Vector3 p, float r)
        {
            int key = 1000000 + Mathf.FloorToInt(p.x / 90) * 1000 + Mathf.FloorToInt(p.z / 90); if (!pieces.TryGetValue((key, Coarse), out now)) pieces[(key, Coarse)] = now = new Piece(); const int K = 18; var g = new[] { new Vector3[K + 1], new Vector3[K + 1], new Vector3[K + 1] }; for (int i = 0; i <= K; i++) { float a = i * 2 * Mathf.PI / K; var d = new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a)); g[0][i] = p + d * (r + .15f) - Vector3.up * .05f; g[1][i] = p + d * (r + .14f) + Vector3.up * .13f; g[2][i] = p + d * r + Vector3.up * .13f; }
            var c = new Color(.74f, .70f, .63f); Skin(new[] { g[0], g[1] }, c, .1f, p); Skin(new[] { g[1], g[2] }, c * 1.03f, .1f, p - Vector3.up * 99);
        }

        /// <summary>safe to run on a background thread</summary>
        internal Town(Track T, CircuitDef d, Pack pack)
        {
            var (raw, at) = pack.Raw; var iron = new Color(.17f, .175f, .18f); Vector3 P(int o) => new(BitConverter.ToSingle(raw, o), BitConverter.ToSingle(raw, o + 4), BitConverter.ToSingle(raw, o + 8)); Vector2 Uv(int o) => new(BitConverter.ToSingle(raw, o + 24), BitConverter.ToSingle(raw, o + 28));
            int Near(Vector3 p, int step, int from, int to) { int best = from; float m = 1e12f; for (int i = from; i < to; i += step) { int j = T.W(i); float dx = p.x + T.px[j], dz = p.z - T.pz[j], q = dx * dx + dz * dz; if (q < m) { m = q; best = j; } } return best; }
            bool Filmed(Vector3 p) { for (int i = 0; i + 2 < d.tv.Length; i += 3) { float dx = p.x + d.tv[i], dy = p.y - d.tv[i + 1], dz = p.z - d.tv[i + 2]; if (dx * dx + dz * dz < 196 && dy > -9 && dy < 5) return true; } return false; }      // nothing hangs into the view of a TV camera
            float Side(Vector3 p, int i) => -(p.x + T.px[i]) * T.nx[i] + (p.z - T.pz[i]) * T.nz[i];
            Harbour(T, d, pack, ref from, ref to);
            if (to >= 0) foreach (int s in new[] { -1, 1 }) for (int i = from; i < to; i++)
            {   // the walls of the tunnel end above the barriers: close them
                int j = T.W(i); Vector3 At(int q, float y) => new(-(T.px[q] + T.nx[q] * s * (T.halfW + 2.46f)), T.ty[q] + y, T.pz[q] + T.nz[q] * s * (T.halfW + 2.46f)); var key = (20000 + i / 32, Always); if (!pieces.TryGetValue(key, out now)) pieces[key] = now = new Piece(); int j2 = T.W(i + 1); Skin(new[] { new[] { At(j, 0), At(j2, 0) }, new[] { At(j, 1.9f), At(j2, 1.9f) } }, new Color(.79f, .77f, .73f), .1f, new Vector3(-(T.px[j] + T.nx[j] * s * 40), T.ty[j] + 1, T.pz[j] + T.nz[j] * s * 40));
            }
            var houses = Quarter(d, pack);
            for (int mi = 0; mi < d.meshes.Length; mi++)
            {
                var m = d.meshes[mi]; string k0 = d.mats[m.m].kind; if (!k0.StartsWith("facade:")) continue; k0 = k0[7..]; houses.TryGetValue(mi, out var own);
                static Color WallOf(string k) => k switch { "terrace" => new Color(.95f, .95f, .93f), "grid" => new Color(.87f, .85f, .81f), "pastel" => new Color(.955f, .935f, .90f), "belle" => new Color(.95f, .925f, .865f), "riviera" => new Color(.90f, .87f, .81f), "old" => new Color(.88f, .85f, .79f), "mixed" => new Color(.82f, .80f, .75f), "stone" => new Color(.82f, .77f, .65f), "villa" => new Color(.89f, .84f, .74f), "hotel" => new Color(.90f, .90f, .89f), "modern" => new Color(.85f, .84f, .82f), "strip" => new Color(.80f, .78f, .73f), "gold" => new Color(.60f, .47f, .18f), "mbs" => new Color(.68f, .70f, .73f), _ => new Color(.34f, .38f, .42f) };
                for (int q = 0; q + 3 < m.vn; q += 4)
                {
                    var house = own != null ? own[q / 24] : default; string k = own != null ? house.style : k0; bool stone = k is "riviera" or "old" or "mixed" or "stone" or "villa" or "pastel" or "belle", hotel = k == "hotel"; Color wall = WallOf(k);
                    int o = at + m.vo + q * 32; Vector3 a = P(o), b = P(o + 32), c = P(o + 64), g = P(o + 96), n = new Vector3((sbyte)raw[o + 12], (sbyte)raw[o + 13], (sbyte)raw[o + 14]) / 127f, mid = (a + g) / 2; if (n.y < -.5f) continue; if ((a + g - b - c).sqrMagnitude > .3f) continue;
                    int i0 = Near(mid, 8, 0, T.N); i0 = Near(mid, 1, i0 - 8, i0 + 9); float away = Mathf.Sqrt((mid.x + T.px[i0]) * (mid.x + T.px[i0]) + (mid.z - T.pz[i0]) * (mid.z - T.pz[i0])); if (away > 330) continue; var tint = new Color(raw[o + 16] / 255f, raw[o + 17] / 255f, raw[o + 18] / 255f); var w = wall * tint;
                    Piece For(int layer) { var key = (i0 / 16, layer); if (!pieces.TryGetValue(key, out var p)) pieces[key] = p = new Piece(); return p; } PieceOf_ = For;
                    seed = (uint)(Mathf.Abs(Mathf.RoundToInt(mid.x * 7)) * 7919 + Mathf.Abs(Mathf.RoundToInt(mid.z * 7)) * 104729 + 13); for (int r = 0; r < 4; r++) Rnd();
                    if (n.y > .7f)
                    {   // ---- the roof
                        if (away > 260) continue; Vector3 A = b - a, B = c - a; float la = A.magnitude, lb = B.magnitude; if (la < 4 || lb < 4 || la > 160 || lb > 160) continue; now = For(Coarse); if (own != null && !house.tiled) { Top(a, A / la, B / lb, la, lb, w, house, away < 90); continue; } int many = Mathf.Min(9, 1 + (int)(la * lb / 70 * (.5f + Rnd())));
                        for (int e = 0; e < many; e++)
                        {
                            float s = .14f + .72f * Rnd(), t = .14f + .72f * Rnd(); var p = a + A * s + B * t; Vector3 ea = A / la, eb = B / lb; float kind = Rnd();
                            if (stone && kind < .45f) { float h = .6f + .5f * Rnd(); Box(p + Vector3.up * h, ea, eb, .26f + .5f * Rnd(), h, .24f, new Color(.70f, .55f, .45f) * tint, false, true); }
                            else if (kind < .72f) { float h = .35f + .55f * Rnd(); Box(p + Vector3.up * (h + .12f), ea, eb, .5f + .8f * Rnd(), h, .45f + .4f * Rnd(), new Color(.70f, .71f, .71f) * (.8f + .25f * Rnd()), false, true, .3f); }
                            else if (kind < .86f && la > 9 && lb > 9) Box(p + Vector3.up * 1.35f, ea, eb, 1.6f, 1.35f, 1.3f, w * .95f, false, true);
                            else { float h = 1 + 1.6f * Rnd(); Box(p + Vector3.up * h, ea, eb, .03f, h, .03f, iron, false, true, .3f); Box(p + Vector3.up * (h * 1.7f), ea, eb, .55f, .02f, .02f, iron, true, true, .3f); }
                        }
                        continue;
                    }
                    if (Mathf.Abs(n.y) > .2f) continue;
                    // ---- a wall: a upper left, b lower left, c upper right, g lower right
                    Vector2 ub = Uv(o + 32), uc = Uv(o + 64); float bays = (uc.x - ub.x) * 8, floors = (uc.y - ub.y) * 8, wide = (g - b).magnitude, high = a.y - b.y; if (Mathf.Abs(bays) < .5f || Mathf.Abs(floors) < .5f || wide < 1.5f || high < 2) continue; float bw = wide / Mathf.Abs(bays), sh = high / Mathf.Abs(floors); var e_ = (g - b) / wide; n = new Vector3(n.x, 0, n.z).normalized; if ((Vector3.Cross(n, Vector3.up) - e_).sqrMagnitude > .1f) continue;
                    var to = new Vector3(-T.px[i0], 0, T.pz[i0]) - mid; to.y = 0; bool front = Vector3.Dot(to, n) > 0; Vector3 top = (a + c) / 2; bool low = Mathf.Abs(Side(mid + n * .8f, i0)) < T.Wall(i0, Side(mid, i0) > 0) + 1.2f;
                    now = For(Coarse); if (stone) { Box(top + n * .16f + Vector3.up * .02f, e_, n, wide / 2 + .34f, .13f, .24f, w * 1.04f, true, true); Box(top + n * .08f - Vector3.up * .25f, e_, n, wide / 2 + .16f, .14f, .12f, w); } else Box(top + n * .05f + Vector3.up * .1f, e_, n, wide / 2 + .12f, .28f, .12f, w * .92f, true, true, .3f);
                    if (k == "terrace") { if (away < (Lite ? 200 : 260)) { float l0 = Mathf.Ceil(ub.x * 8 - .001f) - ub.x * 8; Terraces(b, e_, n, wide, sh, Mathf.FloorToInt(Mathf.Abs(floors) + .001f), bw, l0, Mathf.FloorToInt(Mathf.Abs(bays) - l0 + .001f), Mathf.RoundToInt(ub.x * 8 + l0), w, house, away, front, low, Filmed); } continue; }
                    if (away > 95) continue; if (!low && stone && floors > 1.5f) Box(b + (g - b) / 2 + n * .06f + Vector3.up * (sh * 1.0f + .02f), e_, n, wide / 2 + .08f, .10f, .10f, w * 1.03f);
                    if (!front || away > 75) continue; float lead = Mathf.Ceil(ub.x * 8 - .001f) - ub.x * 8; int nb = Mathf.FloorToInt(Mathf.Abs(bays) - lead + .001f), ns = Mathf.FloorToInt(Mathf.Abs(floors) + .001f);
                    if (!stone && !hotel && k != "grid")
                    {   // glass fronts: posts and floor edges stand out a hand's width
                        if (low) continue; for (int x = 0; x <= nb; x++) Box(b + e_ * ((lead + x) * bw) + n * .05f + Vector3.up * (high / 2), e_, n, .035f, high / 2, .07f, w * .85f, false, false, .35f); if (away < 55) for (int s = 1; s < ns; s++) Box((b + g) / 2 + n * .04f + Vector3.up * (s * sh + .02f), e_, n, wide / 2, .05f, .05f, w * .9f, true, false, .3f); continue;
                    }
                    float share = k == "riviera" ? .60f : hotel ? 1 : k == "belle" ? .82f : k == "pastel" ? .14f : k == "grid" ? 0 : k is "old" or "stone" ? .26f : .30f; var cloth = Cloth[(int)(Rnd() * 5.99f)]; bool café = Rnd() < .5f;
                    for (int x = 0; x < nb; x++)
                    {
                        bool has = Rnd() < share, box = !hotel && !has && k is "mixed" or "grid" or "pastel" && Rnd() < (k == "mixed" ? .35f : .22f); var foot = b + e_ * ((lead + x + .5f) * bw); float hw = hotel ? bw * .5f : bw * (k == "riviera" ? .40f : .30f), dp = hotel ? 1.1f : .82f;
                        if (Filmed(foot + Vector3.up * 3)) continue; if (café && !low && away < 60 && Rnd() < .55f)
                        {   // an awning over a shop
                            Vector3 hi = foot + Vector3.up * (sh * .80f) + n * .08f, lo = foot + Vector3.up * (sh * .66f) + n * 1.25f, slope = (hi - lo) / 2, up = Vector3.Cross(slope.normalized, e_); if (up.y < 0) up = -up; now = For(Coarse); Quad((hi + lo) / 2, slope, up, bw * .46f, cloth, 0); Quad((hi + lo) / 2 - up * .01f, slope, -up, bw * .46f, cloth * .8f, 0); Quad(lo - Vector3.up * .11f, Vector3.up * .11f, n, bw * .46f, cloth * 1.06f, 0);
                        }
                        for (int s = 1; s < ns; s++)
                        {
                            float y = s * sh; if (low && y < 7 || Filmed(foot + Vector3.up * y)) continue; if (box && Rnd() < .45f) { now = For(Coarse); Box(foot + e_ * (bw * .36f) + Vector3.up * (y + sh * .22f) + n * .2f, e_, n, .40f, .27f, .17f, new Color(.80f, .80f, .78f), true, false, .25f); continue; }
                            if (!has || k == "belle" && (s & 1) == 1) continue; now = For(Coarse); var c0 = foot + Vector3.up * (y + sh * .03f) + n * (dp / 2); Box(c0, e_, n, hw, .065f, dp / 2, w * 1.02f); float rh = 1.0f; now = For(Fine); var edge = foot + Vector3.up * (y + sh * .03f + rh) + n * (dp - .04f);
                            Box(edge, e_, n, hw, .022f, .022f, iron, true, true, .3f); foreach (int sg in new[] { -1, 1 }) Box(foot + e_ * (sg * (hw - .02f)) + Vector3.up * (y + sh * .03f + rh) + n * (dp / 2), n, -e_ * sg, dp / 2, .022f, .022f, iron, true, true, .3f);
                            if (hotel) { for (int r = 0; r <= 2; r++) Quad(edge + e_ * (hw * (r - 1)) - Vector3.up * (rh / 2), Vector3.up * (rh / 2), n, .02f, iron, .3f); continue; }
                            int bars = Lite ? 7 : 13; for (int r = 0; r < bars; r++) Quad(edge + e_ * (hw * (2f * r / (bars - 1) - 1) * .985f) - Vector3.up * (rh / 2), Vector3.up * (rh / 2), n, .011f, iron, .3f);
                            if (!Lite) for (int r = 1; r < 6; r++) foreach (int sg in new[] { -1, 1 }) Quad(foot + e_ * (sg * hw) + n * (dp * r / 6) + Vector3.up * (y + sh * .03f + rh / 2), Vector3.up * (rh / 2), e_ * sg, .011f, iron, .3f);
                            float extra = Rnd(); if (extra < .16f) { now = For(Coarse); Box(edge - Vector3.up * .16f + n * .12f, e_, n, hw * .8f, .10f, .09f, new Color(.45f, .28f, .20f)); for (int r = 0; r < 7; r++) Box(edge + e_ * (hw * .8f * (r / 3f - 1)) + Vector3.up * (.02f + .05f * Rnd()) + n * .12f, e_, n, .11f, .10f, .10f, Rnd() < .35f ? new Color(.72f, .20f, .28f) : new Color(.24f, .38f, .16f)); }
                            else if (extra < .30f) { now = For(Coarse); Box(foot + e_ * (hw * .5f) + Vector3.up * (y + .5f) + n * .5f, e_, n, .24f, .38f, .22f, new Color(.55f, .42f, .30f) * (.7f + .5f * Rnd())); }
                        }
                    }
                }
            }
        }
        internal void Load(Material mat, Transform root, List<UnityEngine.Object> owned, bool shade)
        {
            var layout = new VertexAttributeDescriptor[] { new(VertexAttribute.Position, VertexAttributeFormat.Float32, 3), new(VertexAttribute.Normal, VertexAttributeFormat.SNorm8, 4), new(VertexAttribute.Color, VertexAttributeFormat.UNorm8, 4), new(VertexAttribute.TexCoord0, VertexAttributeFormat.UNorm8, 4), new(VertexAttribute.TexCoord1, VertexAttributeFormat.Float32, 2) }; int tris = 0;
            var many = new Dictionary<int, int>();
            foreach (var ((at, layer), p) in pieces)
            {
                if (p.id.Count == 0) continue; many[layer] = many.GetValueOrDefault(layer) + p.id.Count / 3; var mesh = new Mesh { name = "town" + at }; owned.Add(mesh); mesh.SetVertexBufferParams(p.v.Count, layout); mesh.SetVertexBufferData(p.v, 0, 0, p.v.Count); mesh.SetIndexBufferParams(p.id.Count, IndexFormat.UInt32); mesh.SetIndexBufferData(p.id, 0, 0, p.id.Count); mesh.subMeshCount = 1; mesh.SetSubMesh(0, new SubMeshDescriptor(0, p.id.Count)); mesh.RecalculateBounds(); mesh.UploadMeshData(true); tris += p.id.Count / 3;
                var go = new GameObject("town") { layer = layer }; go.transform.SetParent(root, false); go.AddComponent<MeshFilter>().sharedMesh = mesh; var r = go.AddComponent<MeshRenderer>(); r.sharedMaterial = mat; r.shadowCastingMode = shade && Film.On && layer is Coarse or Always ? ShadowCastingMode.On : ShadowCastingMode.Off; r.lightProbeUsage = LightProbeUsage.Off; r.reflectionProbeUsage = ReflectionProbeUsage.Off; r.motionVectorGenerationMode = MotionVectorGenerationMode.ForceNoMotion;
            }
            if (App.Dev) Debug.Log($"PW town {tris / 1000}k triangles in {pieces.Count} pieces: {string.Join(", ", many.Select(m => $"layer {m.Key} {m.Value / 1000}k"))}"); pieces.Clear();
        }
    }
}
