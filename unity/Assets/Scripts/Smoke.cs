using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using static UnityEngine.Mathf;

namespace Pitwall
{
    /// <summary>Tyre smoke, dust, spray, stones and sparks. Every puff is a soft picture turned to the camera; all puffs are one mesh and all sparks another, rewritten each frame.</summary>
    public class Smoke
    {
        struct P { public Vector3 p, v; public Color c; public float life, max, size, grow, rot, spin, drag, fall, ground; }
        struct S { public Vector3 p, v; public float life, max; }
        /// <summary>how many puffs may hang in the air at once; set with the graphics level</summary>
        public static int Most = 140;
        readonly P[] ps; readonly S[] ss; readonly Mesh pm, sm; readonly Vector3[] pv, sv; readonly Color32[] pc, sc; readonly Vector2[] pg; int pn, sn; /// <summary>height of the ground where the next puffs start</summary>
        // a puff is round: with eight corners instead of four the empty ones are left out, which cost the graphics chip as much as the smoke itself
        const int Rim = 8; const float Edge = .87f; static readonly Vector2[] rim = System.Array.ConvertAll(new[] { 0, 1, 2, 3, 4, 5, 6, 7 }, k => new Vector2(Cos((k + .5f) * PI / 4), Sin((k + .5f) * PI / 4)) * (Edge / Cos(PI / 8)));
        float ground; Vector3 camWas; bool any, anyS; static float Rnd => Random.value; static float Any => Random.value * 2 - 1;

        public Smoke(System.Func<string, Mesh, Material, Transform> obj, Shader flat, List<Object> own)
        {
            Mesh New(string n, int q, out Vector3[] v, out Color32[] c, bool cells)
            {
                int e = cells ? Rim : 4, t = (e - 2) * 3; var m = new Mesh { name = n }; own.Add(m); m.MarkDynamic(); v = new Vector3[q * e]; c = new Color32[q * e]; var uv = new Vector2[q * e]; var id = new int[q * t];
                for (int i = 0; i < q; i++)
                {
                    int o = i * e; if (cells) { for (int k = 0; k < e; k++) uv[o + k] = (rim[k] + Vector2.one) * .25f + new Vector2(i % 4 % 2, i % 4 / 2) * .5f; for (int k = 0; k < e - 2; k++) { id[i * t + k * 3] = o; id[i * t + k * 3 + 1] = o + k + 1; id[i * t + k * 3 + 2] = o + k + 2; } continue; }
                    uv[o] = Vector2.zero; uv[o + 1] = Vector2.right; uv[o + 2] = Vector2.up; uv[o + 3] = Vector2.one; new[] { o, o + 2, o + 1, o + 1, o + 2, o + 3 }.CopyTo(id, i * t);
                }
                m.vertices = v; m.colors32 = c; m.uv = uv; m.triangles = id; m.bounds = new Bounds(Vector3.zero, Vector3.one * 40000); return m;
            }
            // the picture belonging to a puff never changes: every fourth one is a stone, the others are three kinds of puff
            pg = new Vector2[Most / 4 * 4 * Rim]; ps = new P[Most / 4 * 4]; ss = new S[Max(12, Most)]; pm = New("puffs", ps.Length, out pv, out pc, true); sm = New("sparks", ss.Length, out sv, out sc, false);
            var a = new Material(flat); own.Add(a); a.mainTexture = Picture(own); a.SetFloat("_Lit", 1); if (Film.On) a.SetFloat("_Glows", 1); a.renderQueue = 2990; obj("puffs", pm, a); var b = new Material(flat); own.Add(b); b.SetColor("_Color", Color.white); b.SetVector("_Boost", new Vector4(7, 1.8f, .2f, 1)); b.SetFloat("_Dst", 1); b.SetFloat("_Glows", 1); b.renderQueue = 2995; obj("sparks", sm, b);
        }
        /// <summary>three billows and a stone</summary>
        static Texture2D Picture(List<Object> own)
        {
            const int n = 64; var t = new Texture2D(n * 2, n * 2, TextureFormat.RGBA32, true) { name = "puff", wrapMode = TextureWrapMode.Clamp }; own.Add(t); var px = new Color32[n * n * 4];
            for (int c = 0; c < 4; c++) for (int y = 0; y < n; y++) for (int x = 0; x < n; x++)
            {
                float X = (x + .5f) / n * 2 - 1, Y = (y + .5f) / n * 2 - 1, r = Sqrt(X * X + Y * Y), a, l;
                if (c == 3) { a = Clamp01((.8f + .15f * PerlinNoise(X * 2 + 9, Y * 2 + 9) - r) * 6); l = .75f + .5f * (Y * .5f + .5f); }
                else { float f = 0, k = .5f, q = 2.1f; for (int o = 0; o < 4; o++) { f += k * PerlinNoise(X * q + c * 7.3f + 20, Y * q + c * 3.1f + 20); k *= .5f; q *= 2.1f; } float edge = Clamp01(1 - (r + (f - .47f) * .9f)); a = edge * edge * (3 - 2 * edge) * Clamp01((Edge - r) * 6) * (.55f + f * .8f); l = .80f + f * .42f; }
                byte L = (byte)(255 * Clamp01(l)); px[((c / 2) * n + y) * n * 2 + (c % 2) * n + x] = new Color32(L, L, L, (byte)(255 * Clamp01(a)));
            }
            t.SetPixels32(px); t.Apply(true, true); return t;
        }
        int Next(bool stone) { do pn = (pn + 1) % ps.Length; while ((pn % 4 == 3) != stone); return pn; }
        public void Puff(Vector3 at, Vector3 v, float size, float grow, float life, Color c, float drag = 1.6f, float fall = -.25f) => ps[Next(false)] = new P { p = at, v = v, c = c, life = life, max = life, size = size, grow = grow, rot = Rnd * 6.28f, spin = Any * .8f, drag = drag, fall = fall, ground = ground };
        public void Stone(Vector3 at, Vector3 v, float size, Color c) => ps[Next(true)] = new P { p = at, v = v, c = c, life = 1.1f, max = 1.1f, size = size, rot = Rnd * 6.28f, spin = Any * 14, drag = .15f, fall = 9.81f, ground = -9999 };
        public void Spark(Vector3 at, Vector3 v, float life) { sn = (sn + 1) % ss.Length; ss[sn] = new S { p = at, v = v, life = life, max = life }; }
        public void Clear() { System.Array.Clear(ps, 0, ps.Length); System.Array.Clear(ss, 0, ss.Length); }

        public void Tick(float dt, Transform cam, float floor)
        {
            Vector3 eye = cam.position, R = cam.right, U = cam.up, run = dt > 1e-4f ? (eye - camWas) / dt : Vector3.zero; if (run.sqrMagnitude > 130 * 130) run = Vector3.zero; camWas = eye; bool live = false;
            for (int i = 0; i < ps.Length; i++)
            {
                ref var p = ref ps[i]; int o = i * Rim; if (p.life <= 0) { if (p.max > 0) { for (int e = 0; e < Rim; e++) pv[o + e] = Vector3.zero; p.max = 0; } continue; } live = true;
                p.life -= dt; float k = Exp(-p.drag * dt); p.v = new Vector3(p.v.x * k, (p.v.y - p.fall * dt) * (p.fall > 5 ? 1 : k), p.v.z * k); p.p += p.v * dt; if (p.fall > 5 && p.p.y < floor + .02f) { p.p.y = floor + .02f; p.v = new Vector3(p.v.x * .5f, Abs(p.v.y) * .3f, p.v.z * .5f); }
                p.rot += p.spin * dt; float age = p.max - p.life, z = p.size + p.grow * (1 - Exp(-age * 1.9f)), left = Clamp01(p.life / p.max), far = Vector3.Distance(p.p, eye), al = i % 4 == 3 ? Clamp01(left * 4) : p.c.a * Clamp01(age * 14 + .25f) * left * Sqrt(left) * Clamp01((far - .6f - z * .35f) / (1.2f + z)); if (al < .008f) z = 0;
                var low = new Vector2(p.ground, 1 / (.10f + .38f * z));      // soft where it meets the ground
                float cs = Cos(p.rot), sn = Sin(p.rot); Vector3 r = R * cs + U * sn, u = U * cs - R * sn; float cr = p.c.r * 255, cg = p.c.g * 255, cb = p.c.b * 255; byte A = (byte)(255 * Clamp01(al));
                for (int e = 0; e < Rim; e++)
                {
                    var d = r * rim[e].x + u * rim[e].y; float lit = .80f + .15f * d.y; pv[o + e] = p.p + d * z; pg[o + e] = low;      // the top of a puff catches the light, its underside is darker
                    pc[o + e] = new Color32((byte)Min(255, cr * lit), (byte)Min(255, cg * lit), (byte)Min(255, cb * lit), A);
                }
            }
            if (live || any) { pm.vertices = pv; pm.colors32 = pc; pm.SetUVs(1, pg); any = live; } live = false;
            for (int i = 0; i < ss.Length; i++)
            {
                ref var p = ref ss[i]; int o = i * 4; if (p.life <= 0) { if (p.max > 0) { sv[o] = sv[o + 1] = sv[o + 2] = sv[o + 3] = Vector3.zero; p.max = 0; } continue; } live = true;
                p.life -= dt; p.v *= Exp(-1.1f * dt); p.v.y -= 9.81f * dt; p.p += p.v * dt; if (p.p.y < floor + .015f) { p.p.y = floor + .015f; p.v.y = Abs(p.v.y) * .42f; }
                Vector3 to = eye - p.p, d = (p.v - run) * .011f; float far = to.magnitude; if (d.magnitude < .05f) d = p.v.normalized * .05f; var w = Vector3.Cross(d, to).normalized * Max(.008f, far * .0013f); sv[o] = p.p - w; sv[o + 1] = p.p + w; sv[o + 2] = p.p - d - w * .3f; sv[o + 3] = p.p - d + w * .3f;
                byte a = (byte)(255 * Clamp01(p.life / p.max * 1.6f)); sc[o] = sc[o + 1] = new Color32(255, 255, 255, a); sc[o + 2] = sc[o + 3] = new Color32(255, 150, 90, (byte)(a / 5));
            }
            if (live || anyS) { sm.vertices = sv; sm.colors32 = sc; anyS = live; }
        }

        // ---------- what a car throws up ----------
        /// <summary>a tyre at `at` sliding over the road: `hard` 0 to 1, `v` how the car moves, `back` how the rubber runs over the road</summary>
        public void Tyre(Vector3 at, Vector3 v, Vector3 back, float hard, float dt)
        {
            if (Rnd > dt * Lerp(8, 60, hard) * Most / 140f) return; ground = at.y; float g = Lerp(.72f, .86f, Rnd);
            Puff(at + new Vector3(Any * .12f, .14f, Any * .12f), v * (.30f + .15f * Rnd) + back * .18f + new Vector3(Any * .7f, .35f + Rnd * .8f, Any * .7f), .22f + .16f * Rnd, Lerp(1.1f, 2.9f, hard) * (.7f + .6f * Rnd), Lerp(.7f, 2.1f, hard) * (.7f + .6f * Rnd), new Color(g, g * 1.01f, g * 1.04f, Lerp(.10f, .42f, hard)));
        }
        /// <summary>a tyre running through grass, gravel or sand</summary>
        public void Dirt(Vector3 at, Vector3 v, bool gravel, bool sandy, float dt, float thick = 1)
        {
            float s = v.magnitude; if (s < 5) return; ground = at.y; Color c = gravel ? new Color(.50f, .44f, .34f) : sandy ? new Color(.56f, .43f, .27f) : new Color(.30f, .25f, .16f); float k = Most / 140f;
            if (Rnd < dt * Min(46, 6 + s * .8f) * k) { c.a = thick * (gravel || sandy ? .5f : .26f) * Clamp01(s / 30 + .25f); Puff(at + new Vector3(Any * .2f, .2f, Any * .2f), v * (.35f + .2f * Rnd) + new Vector3(Any * 1.6f, .7f + Rnd * 1.8f, Any * 1.6f), .3f + .25f * Rnd, 1.6f + 2.2f * Rnd, 1 + 1.3f * Rnd, c, 1.5f, .1f); }
            if (Rnd < dt * Min(40, s) * k) { var q = gravel ? new Color(.40f, .36f, .29f) * (.7f + .6f * Rnd) : Rnd < .5f ? new Color(.10f, .16f, .04f) : new Color(.13f, .09f, .05f); Stone(at + new Vector3(Any * .2f, .1f, Any * .2f), v * (.45f + .4f * Rnd) + new Vector3(Any * 3, 1.5f + Rnd * 4.5f, Any * 3), gravel ? .014f + .02f * Rnd : .02f + .035f * Rnd, q); }
        }
        /// <summary>water thrown up behind a car in the rain; `share` spreads the puffs over all the cars in sight</summary>
        public void Spray(Vector3 tail, Vector3 v, Vector3 side, float share, bool night, float dt)
        {
            float s = v.magnitude; if (s < 9) return; ground = tail.y; float g = night ? .5f : .74f;
            for (float n = dt * Min(60, s * .8f) * share * Most / 140f + Rnd; n >= 1; n--) Puff(tail + side * (Any * .85f) - v * (Rnd * dt) + Vector3.up * (.25f + Rnd * .3f), v * (.26f + .2f * Rnd) + side * (Any * 1.4f) + Vector3.up * (1 + Rnd * 2.2f) * Clamp01(s / 45), .35f + .3f * Rnd, 1.5f + 2.6f * Rnd * Clamp01(s / 50), .8f + .9f * Rnd, new Color(g, g * 1.02f, g * 1.05f, .10f + .13f * Clamp01(s / 60)), 1.3f, 1.2f);
        }
        /// <summary>titanium on the road: a shower of sparks from the floor of the car</summary>
        public void Grind(Vector3 at, Vector3 v, Vector3 side, float hard)
        {
            int n = RoundToInt(Lerp(7, 40, hard) * Min(1, Most / 140f + .15f)); for (int i = 0; i < n; i++) Spark(at + side * (Any * .28f) - v * (Rnd * .012f), v * (.45f + .5f * Rnd) + side * (Any * 3.4f) + Vector3.up * (Rnd * Rnd * 4.6f), .18f + .55f * Rnd * Rnd);
        }
    }
}
