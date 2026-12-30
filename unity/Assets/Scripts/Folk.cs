using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;

namespace Pitwall
{
    /// <summary>Spectators and marshals as real 3D people, for the best graphics on a PC. A phone, and a PC from about 200 metres on, shows pictures of rows of people (surf/crowd.png). Here every one of them close enough is
    /// a body in the same place, in the same clothes, that breathes, claps or waves. The graphics chip puts them together from Tools/people3d.py's numbers (PWPeople.shader), in four levels of detail; each level is one draw.</summary>
    public class Folk
    {
        [Serializable] class Pose { public string kind; public int first, frames; public float dt, back; }
        [Serializable] class Person { public string name; public int corners, info, sleeves, bare; public int[] tris; public float shirt, legs, hem; public Pose[] poses; }
        [Serializable] class Plan { public int width, info, tris; public int[] lod, shirts, trousers; public Person[] folk; public float[] seats; }
        [StructLayout(LayoutKind.Sequential)] struct Fan { public Vector3 p; public float yaw; public uint who, first, shirt, legs; public float size; public uint more; }
        [StructLayout(LayoutKind.Sequential)] struct Kin { public uint info, t0, t1, t2, t3, corners, flags; public float shirt, legs, hem; }
        class Row { public int from, n; public Vector3 mid; public float r; public bool grass; }
        const int Levels = 4, Shade = 4; const float End = 210; static readonly float[] Upto = { 13, 34, 84, End };
        readonly List<Fan> list = new(); readonly List<Row> rows = new(); readonly Plan plan; readonly Plane[] view = new Plane[6]; readonly uint[][] pick = new uint[5][]; readonly int[] n = new int[5]; Fan[] fans; GraphicsBuffer all, shown, kin; Material mat; MaterialPropertyBlock props; bool sun;
        static readonly int First = Shader.PropertyToID("_First"), Level = Shader.PropertyToID("_Level"), Near = Shader.PropertyToID("_PWFolk"); uint seed = 4711;
        float Rnd() { seed ^= seed << 13; seed ^= seed >> 17; seed ^= seed << 5; return (seed & 0xffffff) / 16777216f; }

        internal Folk(Track T, CircuitDef d, Pack pack, Town town)
        {
            var text = Resources.Load<TextAsset>("people3d"); if (!text) return; plan = JsonUtility.FromJson<Plan>(text.text); var (raw, at) = pack.Raw; Vector3 P(int o) => new(BitConverter.ToSingle(raw, o), BitConverter.ToSingle(raw, o + 4), BitConverter.ToSingle(raw, o + 8)); float U(int o) => BitConverter.ToSingle(raw, o + 24); float V(int o) => BitConverter.ToSingle(raw, o + 28);
            var seats = new List<int>[4]; for (int r = 0; r < 4; r++) seats[r] = new List<int>(); for (int i = 0; i < plan.seats.Length; i += 10) if (plan.seats[i + 1] == 1) seats[(int)plan.seats[i]].Add(i);      // the ones in front; those behind them are only there to fill the picture
            foreach (var m in d.meshes)
            {
                string kind = d.mats[m.m].kind; bool crew = kind == "crew"; if (!crew && kind != "crowd") continue;
                for (int q = 0; q + 3 < m.vn; q += 4)
                {
                    int o = at + m.vo + q * 32, a = -1, b = -1; float low = 9; for (int k = 0; k < 4; k++) low = Mathf.Min(low, V(o + k * 32)); for (int k = 0; k < 4; k++) { int e = o + k * 32; if (V(e) > low + .1f) continue; if (a < 0) a = e; else b = e; } if (b < 0) continue; if (U(a) > U(b)) (a, b) = (b, a);
                    Vector3 A = P(a), B = P(b), f = new Vector3((sbyte)raw[o + 12], 0, (sbyte)raw[o + 14]).normalized, mid = (A + B) / 2; float ua = U(a), ub = U(b), len = (B - A).magnitude; if (len < .5f || ub - ua < .01f) continue;
                    int i0 = 0; float near = 1e12f; for (int i = 0; i < T.N; i++) { float dx = mid.x + T.px[i], dz = mid.z - T.pz[i], e = dx * dx + dz * dz; if (e < near) { near = e; i0 = i; } } var road = new Vector3(-T.px[i0], 0, T.pz[i0]) - mid; if (road.x * f.x + road.z * f.z < 0) f = -f; float yaw = Mathf.Atan2(f.x, f.z); int from = list.Count; bool grass = false;
                    if (crew)
                    {   // the last picture of crew.png: four marshals, shown from the knees up
                        if ((ua + ub) / 2 < .83f || low > .4f) continue;
                        for (int k = 0; k < 2; k++) { int w = 4 + (int)(Rnd() * 8.99f); var s = plan.folk[w].poses[Rnd() < .5f ? 6 : 7]; Add(Vector3.Lerp(A, B, (k + .5f + (Rnd() - .5f) * .25f) / 2) - Vector3.up * .40f, yaw + (Rnd() - .5f) * .9f, w, s, Rnd() < .5f, .97f + .06f * Rnd(), 0xf0641cu | 254u << 24, 0xf0641cu | 254u << 24, .98f, .1f); }
                    }
                    else
                    {
                        bool stand = len is > 28.4f and < 29.6f, roof = !stand && A.y > T.ty[i0] + 6; grass = !stand && !roof; float away = Mathf.Sqrt(near), lift = 0; if (grass) { float wall = T.Wall(i0, -(mid.x + T.px[i0]) * T.nx[i0] + (mid.z - T.pz[i0]) * T.nz[i0] > 0); lift = .05f - .28f * Mathf.Clamp(Mathf.Round((away - wall - 4.2f) / 1.5f), 0, 2); }
                        foreach (int s in seats[Mathf.Clamp(3 - Mathf.FloorToInt(low * 4 + .02f), 0, 3)]) for (int turn = Mathf.FloorToInt(ua) - 1; turn <= ub; turn++)
                        {
                            float t = (plan.seats[s + 2] / 32 + turn - ua) / (ub - ua); if (t < .006f || t > .994f) continue; int w = (int)plan.seats[s + 3], pose = (int)plan.seats[s + 4], shirt = (int)plan.seats[s + 8], legs = (int)plan.seats[s + 9]; bool turned = plan.seats[s + 6] == 1; float look = plan.seats[s + 5] * Mathf.Deg2Rad * (turned ? -1 : 1), light = .86f + .24f * Rnd(); var man = plan.folk[w]; bool sit = man.poses[pose].kind == "sit"; var p = Vector3.Lerp(A, B, t);
                            if (grass && Rnd() < .3f) continue; if (sit && (roof || grass && Rnd() < .62f)) { pose = Rnd() < .55f ? 6 : 7; sit = false; } var act = man.poses[pose];
                            if (stand) p += f * (sit ? -act.back - .10f : .12f) + Vector3.up * .02f; else if (grass) { p += (B - A) / len * ((Rnd() - .5f) * .5f) + f * ((Rnd() - .5f) * .9f) + Vector3.up * lift; look = look * .7f + (Rnd() - .5f) * .7f; }
                            uint Col(int[] c, int i) => i < 0 || c == plan.trousers && i == 0 ? 0 : (uint)c[i] | 255u << 24; Add(p, yaw + look, w, act, turned, plan.seats[s + 7], Col(plan.shirts, shirt), Col(plan.trousers, legs), light, stand ? 1 : roof ? .35f : .15f, stand ? sit ? 1 : 2 : 0);
                            if (grass && sit) { var g = new Vector3(Mathf.Sin(yaw + look), 0, Mathf.Cos(yaw + look)); town?.Chair(p + g * (act.back + .19f), g, Rnd()); }
                        }
                    }
                    int c = list.Count - from; if (c > 0) rows.Add(new Row { from = from, n = c, mid = mid + Vector3.up, r = len / 2 + 2, grass = grass || crew });
                }
            }
            fans = list.ToArray(); list.Clear();
        }
        void Add(Vector3 p, float yaw, int who, Pose s, bool turned, float size, uint shirt, uint legs, float light, float dark, int tight = 0) => list.Add(new Fan
        {
            p = p, yaw = yaw, who = (uint)who | (uint)s.frames << 4 | (turned ? 1u : 0) << 8 | (uint)(Rnd() * 255.9f) << 16 | (uint)Mathf.Clamp(Mathf.Round(s.dt * (.85f + .3f * Rnd()) * 100), 1, 255) << 24, first = (uint)s.first, shirt = shirt, legs = legs, size = size, more = (uint)(light * 200) | (uint)(dark * 255) << 8 | (uint)tight << 16
        });
        internal void Load(List<UnityEngine.Object> owned, bool day)
        {
            if (fans == null || fans.Length == 0) return; sun = day; int cap = fans.Length; all = new GraphicsBuffer(GraphicsBuffer.Target.Structured, cap, 40); all.SetData(fans); shown = new GraphicsBuffer(GraphicsBuffer.Target.Structured, cap * 5, 4); for (int i = 0; i < 5; i++) pick[i] = new uint[cap];
            var k = new Kin[plan.folk.Length]; for (int i = 0; i < k.Length; i++) { var q = plan.folk[i]; k[i] = new Kin { info = (uint)(plan.info + q.info * 2), t0 = (uint)q.tris[0], t1 = (uint)q.tris[1], t2 = (uint)q.tris[2], t3 = (uint)q.tris[3], corners = (uint)q.corners, flags = (uint)(q.sleeves | q.bare << 1), shirt = q.shirt, legs = q.legs, hem = q.hem }; } kin = new GraphicsBuffer(GraphicsBuffer.Target.Structured, k.Length, 40); kin.SetData(k);
            mat = new Material(Resources.Load<Shader>("shaders/PWPeople")) { renderQueue = 2440 }; owned.Add(mat); mat.SetTexture("_Body", Resources.Load<Texture2D>("surf/people3d")); mat.SetTexture("_Skin", Resources.Load<Texture2D>("surf/people3d_skin")); mat.SetBuffer("_Fans", all); mat.SetBuffer("_Shown", shown); mat.SetBuffer("_Kin", kin); mat.SetInteger("_Tris", plan.tris); props = new MaterialPropertyBlock();
            if (App.Dev) Debug.Log($"PW folk {cap} people in {rows.Count} rows");
        }
        internal void Draw(Camera cam)
        {
            if (mat == null) return; GeometryUtility.CalculateFrustumPlanes(cam, view); var eye = cam.transform.position; float zoom = .6f / Mathf.Tan(cam.fieldOfView * .5f * Mathf.Deg2Rad); Shader.SetGlobalFloat(Near, End * zoom); Array.Clear(n, 0, 5); float z2 = zoom * zoom, a0 = Upto[0] * Upto[0] * z2, a1 = Upto[1] * Upto[1] * z2, a2 = Upto[2] * Upto[2] * z2, a3 = End * End * z2;
            foreach (var r in rows)
            {
                float far = (r.mid - eye).magnitude; if (far - r.r > End * zoom) continue; bool seen = true; for (int i = 0; i < 6 && seen; i++) seen = view[i].GetDistanceToPoint(r.mid) > -r.r; bool dark = sun && r.grass && far - r.r < 60; if (!seen && !dark) continue;
                for (int i = r.from, e = r.from + r.n; i < e; i++)
                {
                    float x = fans[i].p.x - eye.x, y = fans[i].p.y + 1 - eye.y, z = fans[i].p.z - eye.z, q = x * x + y * y + z * z; if (dark && q < 3600) pick[Shade][n[Shade]++] = (uint)i; if (!seen || q > a3) continue;
                    int l = q < a0 ? 0 : q < a1 ? 1 : q < a2 ? 2 : 3; pick[l][n[l]++] = (uint)i;
                }
            }
            for (int l = 0, o = 0; l < 5; l++)
            {
                if (n[l] == 0) continue; shown.SetData(pick[l], 0, o, n[l]); int level = l == Shade ? 2 : l; props.SetInteger(First, o); props.SetInteger(Level, level);
                var rp = new RenderParams(mat) { camera = cam, worldBounds = new Bounds(eye, Vector3.one * 4000), shadowCastingMode = l == Shade ? ShadowCastingMode.ShadowsOnly : ShadowCastingMode.Off, receiveShadows = true, matProps = props }; Graphics.RenderPrimitives(rp, MeshTopology.Triangles, plan.lod[level] * 3, n[l]); o += n[l];
            }
        }
        /// <summary>for the speed check: how many people are drawn at each level right now</summary>
        internal string Now => string.Join(" ", n);
        internal void Dispose() { Shader.SetGlobalFloat(Near, 0); all?.Dispose(); shown?.Dispose(); kin?.Dispose(); all = shown = kin = null; mat = null; }
    }
}
