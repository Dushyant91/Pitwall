using System;
using System.Collections.Generic;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Rendering;

namespace Pitwall
{
    /// <summary>A baked file from unity/Tools/export.mjs: a JSON header, then blocks of numbers.</summary>
    public class Pack
    {
        public readonly string json; readonly byte[] raw; readonly int at;
        /// <summary>the packed bytes; only this part has to run on Unity's main thread</summary>
        public static byte[] Grab(string path) { var t = Resources.Load<TextAsset>(path) ?? throw new Exception("Missing " + path); var b = t.bytes; Resources.UnloadAsset(t); return b; }
        public Pack(byte[] packed)
        {
            using (var z = new System.IO.Compression.GZipStream(new System.IO.MemoryStream(packed), System.IO.Compression.CompressionMode.Decompress)) { var m = new System.IO.MemoryStream(1 << 24); z.CopyTo(m, 1 << 18); raw = m.GetBuffer(); }
            int n = BitConverter.ToInt32(raw, 0); json = System.Text.Encoding.UTF8.GetString(raw, 4, n); at = 4 + n;
        }
        public float[] F(int o, int n) { var a = new float[n]; Buffer.BlockCopy(raw, at + o, a, 0, n * 4); return a; }
        public int[] I(int o, int n) { var a = new int[n]; Buffer.BlockCopy(raw, at + o, a, 0, n * 4); return a; }
        public byte[] B(int o, int n) { var a = new byte[n]; Buffer.BlockCopy(raw, at + o, a, 0, n); return a; }
        public float[] F(Block b) => F(b.o, b.n);
        public byte[] B(Block b) => B(b.o, b.n);
        public void Upload(Mesh m, int vo, int bytes, int io, int ibytes)
        {
            m.SetVertexBufferData(raw, at + vo, 0, bytes, 0, MeshUpdateFlags.DontValidateIndices | MeshUpdateFlags.DontRecalculateBounds);
            m.SetIndexBufferData(raw, at + io, 0, ibytes, MeshUpdateFlags.DontValidateIndices | MeshUpdateFlags.DontRecalculateBounds);
        }
        internal (byte[] raw, int at) Raw => (raw, at);
        public Bounds BoundsOf(int vo, int count)
        {
            Vector3 lo = Vector3.one * 1e9f, hi = -lo;
            for (int i = 0, o = at + vo; i < count; i++, o += 32) { var p = new Vector3(BitConverter.ToSingle(raw, o), BitConverter.ToSingle(raw, o + 4), BitConverter.ToSingle(raw, o + 8)); lo = Vector3.Min(lo, p); hi = Vector3.Max(hi, p); }
            var b = new Bounds(); b.SetMinMax(lo, hi); return b;
        }
    }
    [Serializable] public class Block { public int o, n; }

    [Serializable] public class SkyDef { public float[] top, hor, sun, hemi; public float sunI, hemiI, fog0, fog1, exp; public int dusk, urban, sandy; }
    [Serializable] class MatDef { public string kind, map, em, blend; public int unlit, two, nofog, cast; public float[] size; }
    [Serializable] class MeshDef { public int m, vo, vn, io, @in, big; }
    [Serializable] class LineDef { public Block px, pz, tx, tz, nx, nz, k, ty, pe, off, wall, wall0, wall1, gap0, gap1, kerb, tunnel; }
    [Serializable] class CircuitDef
    {
        public string id, cloudTex; public int N, night, hilly; public float ds, L, halfW, kerbW, cloudOp; public float[] bbox, clouds, lights, floods, tv; public int[] cuts;
        public SkyDef sky; public MatDef[] mats; public MeshDef[] meshes; public LineDef line;
    }

    /// <summary>One circuit: the centreline the driving uses, and its 3D scenery.</summary>
    public class Track
    {
        public readonly TrackInfo info; public readonly int N; public readonly float ds, L, halfW, kerbW; public readonly bool night;
        public readonly float[] px, pz, tx, tz, nx, nz, k, ty, pe, off, wall0, wall1, bbox, floods, tv, lights; public readonly byte[] gap0, gap1, kerb;
        /// <summary>what lies between the kerb and the barrier: 0 grass or sand, 1 gravel, 2 asphalt</summary>
        public readonly byte[] verge;
        public readonly SkyDef sky; public readonly RaceLine line; public readonly float[] slope, crest; public GameObject root; public Material roadMat;
        internal readonly float[] wall; readonly Bounds[] bounds; readonly CircuitDef d; Pack pack; readonly List<UnityEngine.Object> owned = new();

        /// <summary>reads the circuit; safe to run on a background thread</summary>
        public Track(TrackInfo t, byte[] packed)
        {
            info = t; pack = new Pack(packed); d = JsonUtility.FromJson<CircuitDef>(pack.json);
            N = d.N; ds = d.ds; L = d.L; halfW = d.halfW; kerbW = d.kerbW; night = d.night == 1; sky = d.sky; bbox = d.bbox; floods = d.floods; tv = d.tv; lights = d.lights;
            var l = d.line; px = pack.F(l.px); pz = pack.F(l.pz); tx = pack.F(l.tx); tz = pack.F(l.tz); nx = pack.F(l.nx); nz = pack.F(l.nz); k = pack.F(l.k); ty = pack.F(l.ty); pe = pack.F(l.pe);
            wall = pack.F(l.wall); wall0 = pack.F(l.wall0); wall1 = pack.F(l.wall1); gap0 = pack.B(l.gap0); gap1 = pack.B(l.gap1); kerb = pack.B(l.kerb);
            // how steep the road is, and how much it curves over crests and through dips (1/m, + in a dip)
            slope = new float[N]; crest = new float[N]; for (int i = 0; i < N; i++) { slope[i] = (ty[W(i + 1)] - ty[W(i - 1)]) / (2 * ds); crest[i] = (ty[W(i + 5)] - 2 * ty[i] + ty[W(i - 5)]) / (25 * ds * ds); }
            float wide = 0; foreach (float q in wall) wide = Mathf.Max(wide, q); bool traps = false; foreach (var m in d.mats) traps |= m.kind == "gravel";
            verge = new byte[N]; for (int i = 0; i < N; i++) verge[i] = (byte)(wide < halfW + kerbW + 3.1f || wall[i] < wide - .1f ? 2 : kerb[i] == 1 && wall[i] > halfW + kerbW + 3 ? traps ? 1 : 2 : 0);
            line = new RaceLine(px, pz, nx, nz, i => (Mathf.Max(.75f - halfW, 1.3f - Wall(i, false)), Mathf.Min(halfW - .75f, Wall(i, true) - 1.3f))); off = line.off;
            bounds = new Bounds[d.meshes.Length]; for (int i = 0; i < bounds.Length; i++) { bounds[i] = pack.BoundsOf(d.meshes[i].vo, d.meshes[i].vn); if (d.mats[d.meshes[i].m].kind.StartsWith("tree")) { bounds[i].Expand(new Vector3(24, 0, 24)); bounds[i].Encapsulate(bounds[i].max + Vector3.up * 26); } }
            if (Film.Rich) { if (Film.On) turf = new Turf(this, d, pack); foreach (var m in d.mats) if (m.kind.StartsWith("facade:") || m.kind == "water") { town = new Town(this, d, pack); break; } if (Film.On) folk = new Folk(this, d, pack, town); foreach (var m in d.mats) if (m.kind == "turf") { yard = new Yard(this, d, pack, town); break; } }
        }
        /// <summary>blades of grass and leaves of hedges, only for the best graphics on a PC</summary>
        internal readonly Turf turf; internal readonly Town town; internal readonly Folk folk; readonly Yard yard; internal bool Water { get { foreach (var m in d.mats) if (m.kind == "water") return true; return false; } }
        public int W(int i) { i %= N; return i < 0 ? i + N : i; }
        /// <summary>the TV camera that films point i of the road; the plan comes with the circuit (Tools/tvcams.py)</summary>
        public int CamAt(int i) { int c = -1; for (int q = 0; d.cuts != null && q < d.cuts.Length && (d.cuts[q] <= i || c < 0); q += 2) c = d.cuts[q + 1]; return c; }
        /// <summary>distance from the middle of the road to the barrier, on the + or - side</summary>
        public float Wall(int i, bool plus) => Mathf.Min(wall[i], plus ? wall0[i] : wall1[i]);
        public bool Gap(int i, bool plus) => (plus ? gap0 : gap1)[i] == 1;
        public float YAt(int i, float t) => Mathf.LerpUnclamped(ty[W(i)], ty[W(i + 1)], t);
        public float Heading(int i) => Mathf.Atan2(tx[i], tz[i]);

        // ---------- scenery ----------
        static readonly VertexAttributeDescriptor[] Layout =
        {
            new(VertexAttribute.Position, VertexAttributeFormat.Float32, 3), new(VertexAttribute.Normal, VertexAttributeFormat.SNorm8, 4), new(VertexAttribute.Color, VertexAttributeFormat.UNorm8, 4),
            new(VertexAttribute.TexCoord0, VertexAttributeFormat.UNorm8, 4), new(VertexAttribute.TexCoord1, VertexAttributeFormat.Float32, 2),
        };
        /// <summary>Makes the scenery in slices, so the loading screen keeps moving. Yields 0 to 1.</summary>
        public IEnumerable<float> Build(bool wet)
        {
            root = new GameObject("Circuit " + info.id); var mats = new Material[d.mats.Length]; for (int i = 0; i < mats.Length; i++) { mats[i] = Make(d.mats[i], wet); mats[i].name = d.mats[i].kind + i; owned.Add(mats[i]); } yard?.Load(mats, owned); turf?.Load(mats, owned); folk?.Load(owned, !(night && sky.dusk != 1)); var looks = new Dictionary<(int, string), Material>(); if (town != null) { var plain = Make(new MatDef { kind = "plain", map = "", em = "", blend = "opaque" }, wet); owned.Add(plain); town.Load(plain, root.transform, owned, !(night && sky.dusk != 1)); }
            yield return .1f;
            float slice = Time.realtimeSinceStartup;
            for (int i = 0; i < d.meshes.Length; i++)
            {
                var q = d.meshes[i]; var def = d.mats[q.m]; var mesh = new Mesh { name = "piece" + i }; owned.Add(mesh);
                mesh.SetVertexBufferParams(q.vn, Layout); mesh.SetIndexBufferParams(q.@in, q.big == 1 ? IndexFormat.UInt32 : IndexFormat.UInt16);
                pack.Upload(mesh, q.vo, q.vn * 32, q.io, q.@in * (q.big == 1 ? 4 : 2));
                var b = bounds[i]; mesh.subMeshCount = 1;
                mesh.SetSubMesh(0, new SubMeshDescriptor(0, q.@in) { bounds = b, vertexCount = q.vn }, MeshUpdateFlags.DontRecalculateBounds | MeshUpdateFlags.DontValidateIndices); mesh.bounds = b;
                var go = new GameObject(def.kind) { layer = def.kind is "kerb" or "paint" ? 8 : def.kind is "steel" or "fence" or "gloss" || def.kind.StartsWith("wall") ? 9 : 0 }; go.transform.SetParent(root.transform, false); go.AddComponent<MeshFilter>().sharedMesh = mesh;
                var r = go.AddComponent<MeshRenderer>(); r.sharedMaterial = mats[q.m];
                if (town != null && town.looks.TryGetValue(i, out var parts))
                {   // Monaco: the houses of this piece have different fronts
                    var ms = new Material[parts.Count]; mesh.subMeshCount = parts.Count;
                    for (int e = 0; e < ms.Length; e++) { var (style, from, n) = parts[e]; mesh.SetSubMesh(e, new SubMeshDescriptor(from, n) { bounds = b, vertexCount = q.vn }, MeshUpdateFlags.DontRecalculateBounds | MeshUpdateFlags.DontValidateIndices); var key = (q.m, style); if (!looks.TryGetValue(key, out var x)) { x = Make(new MatDef { kind = "facade:" + style, map = def.map, em = def.em, blend = def.blend, unlit = def.unlit, two = def.two, nofog = def.nofog, cast = def.cast, size = def.size }, wet); x.name = style; owned.Add(x); looks[key] = x; } ms[e] = x; } r.sharedMaterials = ms;
                }
                mesh.UploadMeshData(true); r.receiveShadows = true; r.shadowCastingMode = def.cast == 1 && def.blend is "opaque" or "cut" && !(night && sky.dusk != 1) ? ShadowCastingMode.On : ShadowCastingMode.Off;      // at night light comes from lamps on every side
                r.lightProbeUsage = LightProbeUsage.Off; r.reflectionProbeUsage = ReflectionProbeUsage.Off; r.motionVectorGenerationMode = MotionVectorGenerationMode.ForceNoMotion;
                if (Time.realtimeSinceStartup - slice > .012f) { yield return .1f + .85f * i / d.meshes.Length; slice = Time.realtimeSinceStartup; }
            }
            pack = null; yield return 1;
        }
        static readonly float[] reach = new float[32]; static float zoom;
        /// <summary>Kerbs and painted lines (layer 8), barriers, posts, fences and parked cars (layer 9) are left out where they would be about a pixel high. The TV cameras zoom in, so they see them from further away.</summary>
        public static void Reach(Camera cam)
        {
            float k = (Store.Opt.gfx == 0 ? .75f : Store.Opt.gfx == 1 ? 1 : 1.6f) * .64f / Mathf.Tan(cam.fieldOfView * .5f * Mathf.Deg2Rad); if (Mathf.Abs(k - zoom) < zoom * .08f) return;
            zoom = k; reach[8] = 420 * k; reach[9] = 620 * k; if (!Film.On && Store.Opt.gfx > 1) k /= 1.4f; reach[Town.Fine] = (Film.On ? 75 : 50) * k; reach[Town.Coarse] = (Film.On ? 420 : 250) * k; cam.layerCullDistances = reach; cam.layerCullSpherical = true;
        }
        public GameObject Quads(string name, List<Vector3> v, List<Vector2> uv, List<Color> c, List<int> id, Material m)
        {
            var mesh = new Mesh { name = name, indexFormat = v.Count > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16 }; owned.Add(mesh); mesh.SetVertices(v); if (uv != null) mesh.SetUVs(0, uv);
            if (c == null) { c = new List<Color>(v.Count); for (int i = 0; i < v.Count; i++) c.Add(Color.white); }
            mesh.SetColors(c); mesh.SetTriangles(id, 0); mesh.RecalculateNormals();
            var go = new GameObject(name); go.transform.SetParent(root.transform, false); go.AddComponent<MeshFilter>().sharedMesh = mesh; var r = go.AddComponent<MeshRenderer>(); r.sharedMaterial = m; r.shadowCastingMode = ShadowCastingMode.Off; r.receiveShadows = false; return go;
        }
        /// <summary>a flat strip along the lap between two sideways offsets</summary>
        public GameObject Ribbon(string name, Func<int, float> a, Func<int, float> b, float y, Func<int, Color> col, Func<int, bool> mask, Material m)
        {
            var v = new List<Vector3>(); var c = new List<Color>(); var id = new List<int>();
            for (int i = 0; i < N; i++)
            {
                if (mask != null && !mask(i)) continue; int j = W(i + 1), o = v.Count; Color c0 = col(i), c1 = col(j);
                foreach (var (q, s, cc) in new[] { (i, a(i), c0), (i, b(i), c0), (j, a(j), c1), (j, b(j), c1) }) { v.Add(U.V(px[q] + nx[q] * s, ty[q] + y, pz[q] + nz[q] * s)); c.Add(cc); }
                id.AddRange(new[] { o, o + 1, o + 2, o + 1, o + 3, o + 2 });
            }
            return Quads(name, v, null, c, id, m);
        }
        static Texture2D Surf(string n) { var t = Resources.Load<Texture2D>("surf/" + n); if (!t) Debug.LogWarning("Missing surface " + n); else fine.TryAdd(t, t.anisoLevel); return t; }
        /// <summary>how sharp surfaces stay when you look along them; costs a phone's graphics chip half a millisecond, so only the best graphics level takes all of it</summary>
        static readonly Dictionary<Texture2D, int> fine = new(); public static void Filter(int most) { foreach (var (t, own) in fine) if (t) t.anisoLevel = Mathf.Min(own, most); }
        static Shader Sh(string n) => Resources.Load<Shader>("shaders/PW" + n);
        /// <summary>the finish for one kind of surface. Kinds come from the exporter (Tools/export.mjs, Tools/kit.js): "wall:tec", "facade:riviera", "tree:oak" and so on</summary>
        Material Make(MatDef m, bool wet)
        {
            int c = m.kind.IndexOf(':'); string k = c < 0 ? m.kind : m.kind[..c], sub = c < 0 ? "" : m.kind[(c + 1)..]; Material x;
            switch (k)
            {
                case "water": return new Material(Sh("Water"));
                case "road": x = roadMat = new Material(Sh("Road")); x.SetTexture("_Bump", Surf("asphalt_n")); x.SetFloat("_Half", halfW); x.SetFloat("_Lap", 15 / (N * ds)); x.SetFloat("_Wet", wet ? 1 : 0); break;
                case "ground": case "gravel": case "lawn": case "turf": case "sand": case "floor": case "terr": case "field": case "apron":
                    x = new Material(Sh("Ground")); Ground(x, k != "ground" ? k : d.sky.sandy == 1 ? "sand" : d.sky.urban == 1 ? "pave" : info.id is "esp" or "por" or "mad" or "usa" or "mex" ? "dry" : "grass");
                    if (k == "turf") x.SetFloat("_Keep", 0);
                    if (d.sky.sandy == 1 && k is "ground" or "sand" or "terr") { var q = x.GetVector("_Tint"); q.w = night && d.sky.dusk != 1 ? .45f : .2f; if (d.sky.dusk == 1) { q.x *= 1.28f; q.y *= 1.1f; q.z *= .86f; } x.SetVector("_Tint", q); }
                    if (k == "ground" && d.sky.urban == 1 && night) x.SetVector("_Tint", new Vector4(10, 9.2f, 7));        // the web game paints the ground of its night cities nearly black; here the lamps do that
                    if (k is "terr" or "field") { x.EnableKeyword("HILL"); x.SetFloat("_Hill", k == "terr" ? 1 : .35f); var q = x.GetVector("_TintB"); q.w = k == "field" ? 0 : info.id == "ned" ? 1 : info.id is "bhr" or "qat" or "lvg" or "sau" or "abu" ? .15f : .7f; x.SetVector("_TintB", q); } break;
                case "kerb": case "wall":
                    x = new Material(Sh("Wall")); x.SetTexture("_Grain", Surf("concrete_n")); if (k == "kerb") { x.EnableKeyword("KERB"); if (info.id == "abu") x.SetVector("_A", new Vector4(.02f, .10f, .42f, 1)); } else if (sub == "armco") x.EnableKeyword("ARMCO"); else if (sub == "tec") x.EnableKeyword("TEC"); break;
                case "tree":
                    x = new Material(Sh("Tree")); x.SetTexture("_MainTex", Resources.Load<Texture2D>("tree/" + sub)); x.SetTexture("_Bump", Resources.Load<Texture2D>("tree/" + sub + "_n")); x.SetVector("_Size", new Vector4(m.size[0], m.size[1], m.size[2], 0)); x.renderQueue = 2460;
                    x.SetVector("_Tint", sub switch { "spruce" => new Vector4(.56f, .74f, .74f, .8f), "pine" => new Vector4(1, 1.18f, 1.08f, .8f), "broad" => new Vector4(1.8f, 1.4f, 1.5f, .8f), "oak" => new Vector4(2.1f, 1.66f, 1.9f, .8f), "poplar" => new Vector4(2.05f, 1.65f, 1.95f, .8f), "umbrella" => new Vector4(1.35f, 1.46f, 1.6f, .8f), "eucalyptus" => new Vector4(1.85f, 1.28f, 2.05f, .8f), _ => new Vector4(1, 1, 1, .8f) });
                    x.SetVector("_Bark", sub is "palm" or "shrub" or "marram" ? new Vector4(1, 1, 1, .75f) : new Vector4(1.5f, 1.5f, 1.5f, .5f)); if (Film.On) x.SetFloat("_SrcA", 1); return x;
                case "garage":
                    x = new Material(Sh("Garage")); x.SetTexture("_MainTex", Surf("garage")); x.SetTexture("_GlowTex", Surf("garage_lit")); x.SetTexture("_Front", Surf("garage_men")); x.SetFloat("_Lamps", night ? 1 : .9f); break;
                default:
                    x = new Material(Sh("World")); if (m.map != "") x.SetTexture("_MainTex", Tex(m.map)); if (m.em != "" && m.em != "lit") { x.SetTexture("_GlowTex", Tex(m.em)); x.EnableKeyword("GLOWMAP"); } x.SetFloat("_NoFog", m.nofog); x.SetTexture("_Grain", Surf("concrete_n"));
                    void Lit(string n) { if (m.em == "") return; x.SetTexture("_GlowTex", Surf(n)); x.EnableKeyword("GLOWMAP"); }
                    void Deep(string n) { if (!Film.Rich) return; if (Film.On) { x.SetTexture("_High", Surf("f_" + n + "_h")); x.SetTexture("_ShopHigh", Surf("f_shops_h")); } x.SetTexture("_Shop", Surf("f_shops")); x.SetFloat("_Street", n is "riviera" or "old" or "mixed" or "stone" or "terrace" or "grid" or "pastel" or "belle" ? 1 : 0); x.SetFloat("_Look", n == "pastel" ? 1 : 0); }      // for the best graphics on a PC: how far windows sit back, and shops at street level
                    if (k == "facade") { x.SetTexture("_MainTex", Surf("f_" + sub)); x.EnableKeyword("FACADE"); Lit("f_" + sub + "_lit"); Deep(sub); }
                    else if (k == "house") { x.SetTexture("_MainTex", Surf("f_house")); x.EnableKeyword("FACADE"); Lit("f_house_lit"); Deep("house"); }
                    else if (k == "board") x.SetTexture("_MainTex", Surf(sub == "gp" ? "gp/" + info.id : "boards"));
                    else if (k == "fence") { x.SetTexture("_MainTex", Surf("fence")); x.EnableKeyword("WIRE"); }
                    else if (k is "crowd" or "crew") { x.SetTexture("_MainTex", Surf(k)); if (Film.On) x.SetFloat("_Street", k == "crowd" ? 2 : 3); } else if (k == "people") { x.SetTexture("_MainTex", Surf("crowd")); x.EnableKeyword("SEATS"); }
                    else if (m.unlit == 1) x.EnableKeyword("KIND_UNLIT"); else if (m.map == "" && k != "gloss") x.EnableKeyword("PLAIN"); break;
            }
            x.SetFloat("_Cull", m.two == 1 ? 0 : 1);     // the baked triangles run the web's way round, so what Unity calls the front is the inside
            if (m.blend == "cut") { x.EnableKeyword("CUTOUT"); x.renderQueue = 2450; }
            else if (m.blend != "opaque") { x.SetFloat("_Src", 5); x.SetFloat("_Dst", m.blend == "add" ? 1 : 10); x.SetFloat("_SrcA", Film.On ? 1 : 0); x.SetFloat("_DstA", m.blend == "add" ? 1 : 10); x.SetFloat("_ZW", 0); x.renderQueue = k == "floor" ? 2150 : 2900; }
            else x.renderQueue = k == "ground" ? 2100 : 2000;                 // the ground last: most of it is hidden
            return x;
        }
        /// <summary>which photographs a kind of ground is mixed from: first, second, metres per picture, where the second one shows, relief</summary>
        static void Ground(Material x, string kind)
        {
            // tint: takes the photographs to how grass, sand and gravel really look at midday (they were taken in shade, or with strong colours)
            var (a, b, size, deep, tint) = kind switch
            {
                "sand" => ("sand", "earth", new Vector4(9, 7, .55f, .8f), .8f, new Vector4(.78f, .84f, .92f)), "pave" => ("pave", "earth", new Vector4(5, 6, .7f, .95f), .4f, new Vector4(1, 1, 1)), "apron" => ("pave", "pave", new Vector4(4, 9, .3f, .9f), .4f, Film.Rich ? new Vector4(7.2f, 6.95f, 6.5f) : new Vector4(7.4f, 7.3f, 7.4f)),
                "gravel" => ("gravel", "gravel", new Vector4(1.5f, 4.1f, .3f, .8f), 1.1f, new Vector4(.72f, .76f, .86f)), "dry" => ("dry", "grass", new Vector4(3, 3.4f, .42f, .72f), .7f, new Vector4(.66f, .68f, .82f)),
                "lawn" or "turf" => ("lawn", "grass", new Vector4(2.6f, 3.1f, .5f, .85f), .6f, new Vector4(1.02f, .76f, 1.65f)), "floor" => ("forest", "earth", new Vector4(3.4f, 5.1f, .62f, .95f), .9f, new Vector4(1.5f, 1.2f, 2.1f)),
                "terr" or "field" => ("grass", "grass", new Vector4(3.1f, 11, .3f, .8f), .5f, new Vector4(8.6f, 6.2f, 22)), _ => ("grass", "dry", new Vector4(2.9f, 3.7f, .56f, .88f), .7f, new Vector4(1.06f, .86f, 1.55f)),
            };
            x.SetTexture("_MainTex", Surf(a)); x.SetTexture("_Bump", Surf(a + "_n")); x.SetTexture("_Alt", Surf(b)); x.SetVector("_Size", size); x.SetFloat("_Deep", deep); x.SetVector("_Tint", tint); x.SetVector("_TintB", kind switch { "grass" => new Vector4(.61f, .64f, .66f), "dry" => new Vector4(1.06f, .86f, 1.55f), _ => tint }); x.SetFloat("_Mow", kind == "lawn" ? 1 : 0);
        }
        /// <summary>tells the road where the cars run, where they brake and where they corner hard: rubber and tyre marks build up there</summary>
        public void Rubber(float[] v, float corner)
        {
            var px = new ushort[N * 4]; var br = new float[N]; var co = new float[N]; for (int i = 0; i < N; i++) { float a = (v[W(i + 1)] * v[W(i + 1)] - v[i] * v[i]) / (2 * ds); br[i] = Mathf.Clamp01(-a / 35); co[i] = Mathf.Clamp01(v[i] * v[i] * Mathf.Abs(line.k[i]) / corner); }
            for (int i = 0; i < N; i++) { float b = 0, c = 0; for (int q = -4; q <= 4; q++) { b += br[W(i + q)] / 9; c += co[W(i + q)] / 9; } px[i * 4] = Mathf.FloatToHalf(off[i] / halfW * .5f + .5f); px[i * 4 + 1] = Mathf.FloatToHalf(b); px[i * 4 + 2] = Mathf.FloatToHalf(c); }
            var t = new Texture2D(N, 1, TextureFormat.RGBAHalf, false, true) { name = "rubber", wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Bilinear }; t.SetPixelData(px, 0); t.Apply(false, true); owned.Add(t); roadMat.SetTexture("_Line", t);
        }
        static Texture2D Tex(string n) { var t = Resources.Load<Texture2D>("tex/" + n); if (!t) Debug.LogWarning("Missing texture " + n); return t; }
        public void Own(UnityEngine.Object o) => owned.Add(o);
        public void Dispose() { turf?.Dispose(); folk?.Dispose(); if (root) UnityEngine.Object.Destroy(root); owned.ForEach(UnityEngine.Object.Destroy); owned.Clear(); Resources.UnloadUnusedAssets(); }
    }
}
