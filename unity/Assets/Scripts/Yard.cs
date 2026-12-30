using System;
using System.Collections.Generic;
using UnityEngine;

namespace Pitwall
{
    /// <summary>The lawns of the desert circuits, for the best graphics on a PC: a map that tells the ground (PWGroundLook.hlsl) how far every spot is from the edge of the lawn, from the barrier and from the nearest palm, and where spectators
    /// stand. From that it makes mowing stripes, ragged sandy edges, a sandy track behind the barrier, beds round the palms and trampled spots.</summary>
    public class Yard
    {
        readonly byte[] px; readonly int W, H; readonly Vector4 at; Texture2D map;
        /// <summary>safe to run on a background thread</summary>
        internal Yard(Track T, CircuitDef d, Pack pack, Town town)
        {
            var (raw, o0) = pack.Raw; float F(int o) => BitConverter.ToSingle(raw, o); float x0 = 1e9f, x1 = -1e9f, z0 = 1e9f, z1 = -1e9f; const float Far = 25.5f;
            foreach (var m in d.meshes) if (d.mats[m.m].kind == "turf") for (int o = o0 + m.vo, e = o + m.vn * 32; o < e; o += 32) { float x = F(o), z = F(o + 8); x0 = Mathf.Min(x0, x); x1 = Mathf.Max(x1, x); z0 = Mathf.Min(z0, z); z1 = Mathf.Max(z1, z); }
            x0 -= 4; z0 -= 4; x1 += 4; z1 += 4; float s = Mathf.Max(.5f, Mathf.Max(x1 - x0, z1 - z0) / 2048); W = Mathf.CeilToInt((x1 - x0) / s); H = Mathf.CeilToInt((z1 - z0) / s); at = new Vector4(x0, z0, 1 / (W * s), 1 / (H * s)); int n = W * H; px = new byte[n * 4]; float gx = x0 + s / 2, gz = z0 + s / 2;
            // ---- how far inside the lawn
            var edge = new float[n];
            foreach (var m in d.meshes)
            {
                if (d.mats[m.m].kind != "turf") continue; int size = m.big == 1 ? 4 : 2;
                for (int q = 0; q < m.@in; q += 3)
                {
                    int Ix(int e) => o0 + m.vo + 32 * (size == 4 ? BitConverter.ToInt32(raw, o0 + m.io + (q + e) * 4) : BitConverter.ToUInt16(raw, o0 + m.io + (q + e) * 2)); int A = Ix(0), B = Ix(1), C = Ix(2); float ax = F(A), az = F(A + 8), bx = F(B), bz = F(B + 8), cx = F(C), cz = F(C + 8), turn = Mathf.Sign((bx - ax) * (cz - az) - (bz - az) * (cx - ax));
                    int i0 = Mathf.Max(0, Mathf.FloorToInt((Mathf.Min(ax, Mathf.Min(bx, cx)) - gx) / s)), i1 = Mathf.Min(W - 1, Mathf.CeilToInt((Mathf.Max(ax, Mathf.Max(bx, cx)) - gx) / s)), k0 = Mathf.Max(0, Mathf.FloorToInt((Mathf.Min(az, Mathf.Min(bz, cz)) - gz) / s)), k1 = Mathf.Min(H - 1, Mathf.CeilToInt((Mathf.Max(az, Mathf.Max(bz, cz)) - gz) / s));
                    for (int k = k0; k <= k1; k++) for (int i = i0; i <= i1; i++) { float x = gx + i * s, z = gz + k * s; if (((bx - ax) * (z - az) - (bz - az) * (x - ax)) * turn >= -.02f && ((cx - bx) * (z - bz) - (cz - bz) * (x - bx)) * turn >= -.02f && ((ax - cx) * (z - cz) - (az - cz) * (x - cx)) * turn >= -.02f) edge[k * W + i] = Far; }
                }
            }
            float dg = s * 1.4142f; for (int k = 0; k < H; k++) for (int i = 0; i < W; i++) { int c = k * W + i; if (edge[c] == 0) continue; float v = edge[c]; if (i > 0) v = Mathf.Min(v, edge[c - 1] + s); if (k > 0) { v = Mathf.Min(v, edge[c - W] + s); if (i > 0) v = Mathf.Min(v, edge[c - W - 1] + dg); if (i < W - 1) v = Mathf.Min(v, edge[c - W + 1] + dg); } edge[c] = v; }
            for (int k = H - 1; k >= 0; k--) for (int i = W - 1; i >= 0; i--) { int c = k * W + i; if (edge[c] == 0) continue; float v = edge[c]; if (i < W - 1) v = Mathf.Min(v, edge[c + 1] + s); if (k < H - 1) { v = Mathf.Min(v, edge[c + W] + s); if (i < W - 1) v = Mathf.Min(v, edge[c + W + 1] + dg); if (i > 0) v = Mathf.Min(v, edge[c + W - 1] + dg); } edge[c] = v; }
            // ---- how far behind the barrier
            var road = new float[n]; var lies = new float[n]; Array.Fill(road, 1e9f); Array.Fill(lies, 60);
            for (int t = 0; t < T.N; t++)
            {
                float X = -T.px[t], Z = T.pz[t]; int r = Mathf.CeilToInt(74 / s), ci = Mathf.RoundToInt((X - gx) / s), ck = Mathf.RoundToInt((Z - gz) / s);
                for (int k = Mathf.Max(0, ck - r); k <= Mathf.Min(H - 1, ck + r); k++) for (int i = Mathf.Max(0, ci - r); i <= Mathf.Min(W - 1, ci + r); i++)
                {
                    int c = k * W + i; if (edge[c] == 0) continue; float dx = gx + i * s - X, dz = gz + k * s - Z, along = -dx * T.tx[t] + dz * T.tz[t]; if (Mathf.Abs(along) > T.ds) continue; float q = dx * dx + dz * dz; if (q >= road[c]) continue; road[c] = q; float side = -dx * T.nx[t] + dz * T.nz[t]; lies[c] = Mathf.Abs(side) - T.Wall(t, side > 0);
                }
            }
            // ---- palms, and spectators on the grass
            var palm = new float[n]; Array.Fill(palm, 12.75f); var worn = new float[n]; var seen = new HashSet<(int, int)>();
            void Spot(float X, float Z, float reach, Action<int, float> set) { int r = Mathf.CeilToInt(reach / s), ci = Mathf.RoundToInt((X - gx) / s), ck = Mathf.RoundToInt((Z - gz) / s); for (int k = Mathf.Max(0, ck - r); k <= Mathf.Min(H - 1, ck + r); k++) for (int i = Mathf.Max(0, ci - r); i <= Mathf.Min(W - 1, ci + r); i++) { float dx = gx + i * s - X, dz = gz + k * s - Z; set(k * W + i, Mathf.Sqrt(dx * dx + dz * dz)); } }
            foreach (var m in d.meshes)
            {
                string kind = d.mats[m.m].kind;
                if (kind == "tree:palm") for (int o = o0 + m.vo, e = o + m.vn * 32; o < e; o += 32) { float X = F(o), Z = F(o + 8); if (!seen.Add((Mathf.RoundToInt(X * 4), Mathf.RoundToInt(Z * 4)))) continue; int ci = Mathf.RoundToInt((X - gx) / s), ck = Mathf.RoundToInt((Z - gz) / s); if (ci < 0 || ck < 0 || ci >= W || ck >= H || edge[ck * W + ci] < 2) continue; Spot(X, Z, 12.75f, (c, q) => { if (q < palm[c]) palm[c] = q; }); town?.Bed(new Vector3(X, F(o + 4) + .08f, Z), 1.72f); }
                else if (kind == "crowd") for (int q = 0; q + 3 < m.vn; q += 4) { int o = o0 + m.vo + q * 32; float ax = F(o), az = F(o + 8), bx = F(o + 64), bz = F(o + 72), len = Mathf.Sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az)); if (len < 1 || len is > 28.4f and < 29.6f) continue; for (float e = 0; e <= len; e += 1.5f) Spot(Mathf.Lerp(ax, bx, e / len), Mathf.Lerp(az, bz, e / len), 4.5f, (c, r) => { float v = Mathf.Clamp01((4.5f - r) / 2.8f); if (v > worn[c]) worn[c] = v; }); }
            }
            for (int c = 0, o = 0; c < n; c++) { px[o++] = (byte)(Mathf.Min(edge[c], Far) * 10); px[o++] = (byte)Mathf.Clamp((lies[c] + 4) / 64 * 255, 0, 255); px[o++] = (byte)(palm[c] * 20); px[o++] = (byte)(worn[c] * 255); }
        }
        internal void Load(Material[] ground, List<UnityEngine.Object> owned)
        {
            map = new Texture2D(W, H, TextureFormat.RGBA32, false, true) { name = "yard", wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Bilinear }; owned.Add(map); map.SetPixelData(px, 0); map.Apply(false, true); Shader.SetGlobalTexture("_PWYard", map); Shader.SetGlobalVector("_PWYardAt", at); foreach (var m in ground) if (m && m.name.StartsWith("turf")) { m.SetFloat("_Yard", 1); if (Application.isMobilePlatform) m.EnableKeyword("YARD"); }
        }
    }
}
