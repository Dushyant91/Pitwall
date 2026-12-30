using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;

namespace Pitwall
{
    /// <summary>Blades of grass beside the road and leaves on the hedges, for the best graphics on a PC. Where they stand is worked out once while a circuit loads: tufts are strewn over the ground's own triangles,
    /// so they stand exactly on it, and what is paved, gravelled or built on stays free. The graphics chip draws the blades (PWGrass.shader), many close by, fewer and broader ones further off.</summary>
    public class Turf
    {
        [StructLayout(LayoutKind.Sequential)] struct Tuft { public Vector3 p; public uint a, c; }
        class Patch { public int mat, from, n; public bool leaf; public Bounds box; }
        const int Step = 6; readonly Tuft[] tufts; readonly List<Patch> patches = new(); readonly Dictionary<int, Material> look = new(); GraphicsBuffer buf; MaterialPropertyBlock props; readonly Plane[] view = new Plane[6]; static readonly int First = Shader.PropertyToID("_First"), Share = Shader.PropertyToID("_Share"), Few = Shader.PropertyToID("_Few"), Leaf = Shader.PropertyToID("_Leaf"), Zoom = Shader.PropertyToID("_Zoom");

        /// <summary>safe to run on a background thread</summary>
        internal Turf(Track T, CircuitDef d, Pack pack)
        {
            var (raw, at) = pack.Raw; bool bare = d.sky.sandy == 1, city = d.sky.urban == 1; uint seed = 12345; float Rnd() { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return (seed & 0xffffff) / 16777216f; }
            var near = new Dictionary<long, List<int>>(); const float Cell = 24; long Key(float x, float z) => ((long)Mathf.FloorToInt(x / Cell) << 32) ^ (uint)Mathf.FloorToInt(z / Cell);
            for (int i = 0; i < T.N; i += 3) for (int a = -4; a <= 4; a++) for (int b = -4; b <= 4; b++) { long k = Key(-T.px[i] + a * Cell, T.pz[i] + b * Cell); if (!near.TryGetValue(k, out var l)) near[k] = l = new List<int>(); l.Add(i); }
            int Near(float x, float z) { if (!near.TryGetValue(Key(x, z), out var l)) return -1; int best = -1; float m = 1e9f; foreach (int i in l) { float dx = x + T.px[i], dz = z - T.pz[i], q = dx * dx + dz * dz; if (q < m) { m = q; best = i; } } return best; }
            int Hone(int i, float x, float z) { int best = i; float m = 1e9f; for (int k = -5; k <= 5; k++) { int j = T.W(i + k); float dx = x + T.px[j], dz = z - T.pz[j], q = dx * dx + dz * dz; if (q < m) { m = q; best = j; } } return best; }
            Vector3 P(int o) => new(BitConverter.ToSingle(raw, o), BitConverter.ToSingle(raw, o + 4), BitConverter.ToSingle(raw, o + 8));
            // ---- what is paved or built on, in squares of half a metre
            var taken = new HashSet<int>(); int Sq(float x, float z) => (Mathf.FloorToInt(x * 2) + 16384) * 32768 + Mathf.FloorToInt(z * 2) + 16384;
            foreach (var m in d.meshes)
            {
                string k = d.mats[m.m].kind; int c = k.IndexOf(':'); if (c > 0) k = k[..c]; bool flat = k is "gravel" or "sand" or "apron" or "road" or "kerb" or "paint"; if (!flat && k is not ("world" or "plain" or "conc" or "gloss" or "garage" or "house")) continue; int size = m.big == 1 ? 4 : 2;
                for (int q = 0; q < m.@in; q += 3)
                {
                    int Ix(int e) => size == 4 ? BitConverter.ToInt32(raw, at + m.io + (q + e) * 4) : BitConverter.ToUInt16(raw, at + m.io + (q + e) * 2); Vector3 a = P(at + m.vo + Ix(0) * 32), b = P(at + m.vo + Ix(1) * 32), g = P(at + m.vo + Ix(2) * 32); var n = Vector3.Cross(b - a, g - a); float area = n.magnitude; if (area < .05f || Mathf.Abs(n.y) < area * .6f) continue;
                    float x0 = Mathf.Min(a.x, Mathf.Min(b.x, g.x)), x1 = Mathf.Max(a.x, Mathf.Max(b.x, g.x)), z0 = Mathf.Min(a.z, Mathf.Min(b.z, g.z)), z1 = Mathf.Max(a.z, Mathf.Max(b.z, g.z)); if (x1 - x0 > 400 || z1 - z0 > 400) continue; int t = Near((x0 + x1) / 2, (z0 + z1) / 2); if (t < 0 || !flat && (Mathf.Min(a.y, Mathf.Min(b.y, g.y)) > T.ty[t] + 1.2f || Mathf.Max(a.y, Mathf.Max(b.y, g.y)) < T.ty[t] - 2)) continue;
                    float s = Mathf.Sign(n.y); for (float x = Mathf.Floor(x0 * 2) / 2 + .25f; x < x1 + .25f; x += .5f) for (float z = Mathf.Floor(z0 * 2) / 2 + .25f; z < z1 + .25f; z += .5f) { bool In(Vector3 u, Vector3 v) => ((v.z - u.z) * (x - u.x) - (v.x - u.x) * (z - u.z)) * s > -.30f * (Mathf.Abs(v.x - u.x) + Mathf.Abs(v.z - u.z)); if (In(a, b) && In(b, g) && In(g, a)) taken.Add(Sq(x, z)); }
                }
            }
            // ---- the tufts
            var list = new List<(Tuft t, int patch, byte rank)>(1 << 20); var ids = new Dictionary<(int, int, int, bool), int>(); var stack = new Stack<(Vector3, Vector3, Vector3, float, float, float)>();
            foreach (var m in d.meshes)
            {
                string k = d.mats[m.m].kind; bool mown = k is "lawn" or "turf"; if (!mown && !(k is "terr" or "field" || k == "ground" && !bare && !city)) continue; int size = m.big == 1 ? 4 : 2;
                for (int q = 0; q < m.@in; q += 3)
                {
                    int Ix(int e) => at + m.vo + 32 * (size == 4 ? BitConverter.ToInt32(raw, at + m.io + (q + e) * 4) : BitConverter.ToUInt16(raw, at + m.io + (q + e) * 2)); int A = Ix(0), B = Ix(1), C = Ix(2); Vector3 a = P(A), b = P(B), g = P(C);
                    bool leaf = k == "terr" && Mathf.Abs(raw[A + 16] - 54) < 5 && Mathf.Abs(raw[A + 17] - 83) < 5 && Mathf.Abs(raw[A + 18] - 43) < 5; if (!mown && !leaf && bare) continue; if (!leaf && !mown && raw[A + 17] < raw[A + 16] * .92f && k != "field") continue;      // bare earth and rock
                    Vector3 N(int o) => new((sbyte)raw[o + 12] / 127f, (sbyte)raw[o + 13] / 127f, (sbyte)raw[o + 14] / 127f); Vector3 na = N(A), nb = N(B), ng = N(C); uint vc = raw[A + 16] | (uint)raw[A + 17] << 8 | (uint)raw[A + 18] << 16; float ua = BitConverter.ToSingle(raw, A + 28), ub = BitConverter.ToSingle(raw, B + 28), ug = BitConverter.ToSingle(raw, C + 28); if (!leaf && na.y < .55f) continue;
                    stack.Clear(); stack.Push((a, b, g, ua, ub, ug));
                    while (stack.Count > 0)
                    {
                        var (v0, v1, v2, u0, u1, u2) = stack.Pop(); var mid = (v0 + v1 + v2) / 3; float r = Mathf.Sqrt(Mathf.Max((v0 - mid).sqrMagnitude, Mathf.Max((v1 - mid).sqrMagnitude, (v2 - mid).sqrMagnitude)));
                        if (r > 9)
                        {   // cut large triangles until only the part near the road is left
                            if (r > 60 ? !Close(mid, r) : Near(mid.x, mid.z) < 0) continue; float e0 = (v1 - v0).sqrMagnitude, e1 = (v2 - v1).sqrMagnitude, e2 = (v0 - v2).sqrMagnitude;
                            if (e0 >= e1 && e0 >= e2) { var h = (v0 + v1) / 2; float uh = (u0 + u1) / 2; stack.Push((v0, h, v2, u0, uh, u2)); stack.Push((h, v1, v2, uh, u1, u2)); } else if (e1 >= e2) { var h = (v1 + v2) / 2; float uh = (u1 + u2) / 2; stack.Push((v0, v1, h, u0, u1, uh)); stack.Push((v0, h, v2, u0, uh, u2)); } else { var h = (v2 + v0) / 2; float uh = (u2 + u0) / 2; stack.Push((v0, v1, h, u0, u1, uh)); stack.Push((h, v1, v2, uh, u1, u2)); }
                            continue;
                        }
                        int i0 = Near(mid.x, mid.z); if (i0 < 0) continue; i0 = Hone(i0, mid.x, mid.z); float far = Mathf.Sqrt((mid.x + T.px[i0]) * (mid.x + T.px[i0]) + (mid.z - T.pz[i0]) * (mid.z - T.pz[i0])) - T.halfW, reach = leaf ? 95 : 60; if (far - r > reach) continue; float Thick(float e) => leaf ? e < 45 ? 40 : 18 : e < 7 ? 15 : e < 16 ? 9 : e < 28 ? 5 : 2.6f * Mathf.Clamp01((60 - e) / 26);
                        float area = Vector3.Cross(v1 - v0, v2 - v0).magnitude / 2, most = Thick(far - r), want = area * most; int count = (int)(want + Rnd());
                        for (int e = 0; e < count; e++)
                        {
                            float x = Rnd(), y = Rnd(); if (x + y > 1) { x = 1 - x; y = 1 - y; } var p = v0 + (v1 - v0) * x + (v2 - v0) * y; int i = Hone(i0, p.x, p.z); float side = -(p.x + T.px[i]) * T.nx[i] + (p.z - T.pz[i]) * T.nz[i], lat = Mathf.Abs(side); if (Rnd() * most > Thick(lat - T.halfW)) continue;
                            if (!leaf) { if (lat < T.halfW + (T.kerb[i] == 1 ? T.kerbW + .12f : .14f)) continue; float wall = T.Wall(i, side > 0); if (lat < wall + .5f ? T.verge[i] != 0 && !mown || lat > wall - .35f : false) continue; if (taken.Contains(Sq(p.x, p.z))) continue; }
                            var n = (na + nb + ng) / 3; float along = (u0 + (u1 - u0) * x + (u2 - u0) * y) * 3; var key = (m.m, i / Step, side > 0 ? 1 : 0, leaf); if (!ids.TryGetValue(key, out int id)) { ids[key] = id = patches.Count; patches.Add(new Patch { mat = m.m, leaf = leaf, box = new Bounds(p, Vector3.zero) }); }
                            var pt = patches[id]; pt.box.Encapsulate(p); pt.n++; byte rank = (byte)(Rnd() * 255.9f); uint kind = leaf ? 2u : mown && lat < T.Wall(i, side > 0) ? 0u : 1u;
                            list.Add((new Tuft { p = p, a = rank | (uint)Mathf.Clamp(n.x * 127.5f + 127.5f, 0, 255) << 8 | (uint)Mathf.Clamp(n.z * 127.5f + 127.5f, 0, 255) << 16 | kind << 24, c = vc | (uint)((along - Mathf.Floor(along)) * 255.9f) << 24 }, id, rank));
                        }
                    }
                }
            }
            bool Close(Vector3 c, float r) { for (int i = 0; i < T.N; i += 8) { float dx = c.x + T.px[i], dz = c.z - T.pz[i]; if (dx * dx + dz * dz < (r + 110) * (r + 110)) return true; } return false; }
            // ---- in order of the patches, and within a patch by rank: drawing only the first ones thins it out evenly
            int o_ = 0; foreach (var p in patches) { p.from = o_; o_ += p.n; p.box.Expand(1); } tufts = new Tuft[o_]; var slot = new int[patches.Count * 16]; foreach (var (_, p, r) in list) slot[p * 16 + (r >> 4)]++; for (int p = 0; p < patches.Count; p++) { int s = patches[p].from; for (int r = 0; r < 16; r++) { int n = slot[p * 16 + r]; slot[p * 16 + r] = s; s += n; } } foreach (var (t, p, r) in list) tufts[slot[p * 16 + (r >> 4)]++] = t;
        }
        internal void Load(Material[] ground, List<UnityEngine.Object> owned)
        {
            if (tufts.Length == 0) return; buf = new GraphicsBuffer(GraphicsBuffer.Target.Structured, tufts.Length, 20); buf.SetData(tufts); props = new MaterialPropertyBlock(); var sh = Resources.Load<Shader>("shaders/PWGrass");
            foreach (var p in patches) if (!look.ContainsKey(p.mat)) { var g = ground[p.mat]; var m = new Material(sh) { renderQueue = 2050 }; m.CopyMatchingPropertiesFromMaterial(g); m.renderQueue = 2050; foreach (var t in new[] { "_MainTex", "_Bump", "_Alt" }) m.SetTexture(t, g.GetTexture(t)); if (g.IsKeywordEnabled("HILL")) m.EnableKeyword("HILL"); m.SetBuffer("_Tufts", buf); owned.Add(m); look[p.mat] = m; }
            if (App.Dev) Debug.Log($"PW turf {tufts.Length / 1000}k tufts in {patches.Count} patches");
        }
        internal void Draw(Camera cam)
        {
            if (buf == null) return; GeometryUtility.CalculateFrustumPlanes(cam, view); var eye = cam.transform.position; float zoom = .6f / Mathf.Tan(cam.fieldOfView * .5f * Mathf.Deg2Rad);
            foreach (var p in patches)
            {
                float d = Mathf.Sqrt(p.box.SqrDistance(eye)) / zoom, end = p.leaf ? 170 : 78; if (d > end || !GeometryUtility.TestPlanesAABB(view, p.box)) continue; float share = p.leaf ? Mathf.Clamp(1.15f - d / 90, .30f, 1) : Mathf.Clamp(1.2f - d / 48, .16f, 1); bool few = d > (p.leaf ? 40 : 24);
                share *= Mathf.Clamp01((end - d) / (end * .25f)); int n = Mathf.Min(p.n, Mathf.CeilToInt(p.n * Mathf.Min(1, share + .07f))); if (n < 1) continue;
                props.SetFloat(Zoom, zoom); props.SetInteger(First, p.from); props.SetFloat(Share, share); props.SetInteger(Few, few ? 1 : 0); props.SetInteger(Leaf, p.leaf ? 1 : 0); var rp = new RenderParams(look[p.mat]) { camera = cam, worldBounds = p.box, shadowCastingMode = ShadowCastingMode.Off, receiveShadows = true, matProps = props }; Graphics.RenderPrimitives(rp, MeshTopology.Triangles, few ? 4 * 3 : 8 * 9, n);
            }
        }
        internal void Dispose() { buf?.Dispose(); buf = null; }
    }
}
