using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Pitwall
{
    [Serializable] class CarMesh { public string n; public int vo, vn, io, @in, big; public float[] lo, hi, at; }
    [Serializable] class CarDef { public CarMesh[] meshes; public float[] axle, hand, shoulder, arm; public float wheelR, tcamY, tcamZ, cockpitY, cockpitZ; }

    /// <summary>The 3D car. Its body is "F1 2022 {FREE!!}" by 3dblender_1 (CC BY 4.0), slimmed down; the rear end, tyres, driver, paint and shading are made by Tools/car_*.py.
    /// Your own car is built of parts that move: wheels, steering wheel with the driver's hands and arms, flap, front wing. Opponents (<see cref="RivalView"/>) are one piece each and move in the shader.</summary>
    public class CarView
    {
        static CarDef def; static readonly Dictionary<string, (Mesh mesh, Vector3 at)> part = new(); static Texture2D tyre, spin;
        public static float CockpitY => def.cockpitY; public static float CockpitZ => def.cockpitZ; public static float TcamY => def.tcamY; public static float TcamZ => def.tcamZ; public static float WheelR => def.wheelR;
        public static readonly int Wheels = Shader.PropertyToID("_Wheel"), Lean = Shader.PropertyToID("_Lean"), Lamp = Shader.PropertyToID("_Lamp"); public static readonly Vector4 LampOn = new(6, 0, 0), LampOff = Vector4.zero;
        /// <summary>a lit red lamp: much stronger, or with any green in it, and the filmic colour curve washes it out to cream</summary>
        public static readonly Vector4 Lit = new(1.4f, 0, 0);
        /// <summary>the car behind the menus, when no team has been picked</summary>
        public static readonly Team House = new() { id = "pitwall", color = "#e10600", color2 = "#f2f2f2" };
        static Shader Sh => Resources.Load<Shader>("shaders/PWCar");
        static readonly VertexAttributeDescriptor[] Layout = { new(VertexAttribute.Position), new(VertexAttribute.Normal, VertexAttributeFormat.SNorm8, 4), new(VertexAttribute.Color, VertexAttributeFormat.UNorm8, 4), new(VertexAttribute.TexCoord0, VertexAttributeFormat.UNorm16, 2), new(VertexAttribute.TexCoord1, VertexAttributeFormat.UNorm8, 4) };
        static Vector3 V(float[] a) => new(a[0], a[1], a[2]);
        public static void Load()
        {
            if (def != null) return; var k = new Pack(Pack.Grab("car/car")); def = JsonUtility.FromJson<CarDef>(k.json); const MeshUpdateFlags quick = MeshUpdateFlags.DontRecalculateBounds | MeshUpdateFlags.DontValidateIndices;
            foreach (var m in def.meshes)
            {
                var x = new Mesh { name = m.n, hideFlags = HideFlags.DontSave }; x.SetVertexBufferParams(m.vn, Layout); x.SetIndexBufferParams(m.@in, m.big == 1 ? IndexFormat.UInt32 : IndexFormat.UInt16); k.Upload(x, m.vo, m.vn * 28, m.io, m.@in * (m.big == 1 ? 4 : 2));
                var b = new Bounds(); b.SetMinMax(V(m.lo), V(m.hi)); b.Expand(.12f); x.subMeshCount = 1; x.SetSubMesh(0, new SubMeshDescriptor(0, m.@in) { bounds = b, vertexCount = m.vn }, quick); x.bounds = b; x.UploadMeshData(true); part[m.n] = (x, V(m.at));
            }
            tyre = Resources.Load<Texture2D>("car/tyre"); spin = Resources.Load<Texture2D>("car/tyre_spin");
        }
        /// <summary>a plain material, for things that are not cars</summary>
        public static Material Paint(Color c, float smooth, float metal, float coat) { var m = new Material(Sh); m.SetColor("_Color", c); m.SetFloat("_Smooth", smooth); m.SetFloat("_Metal", metal); m.SetFloat("_Coat", coat); m.SetFloat("_Plain", 1); return m; }
        static Vector4 Rim(Team t) { var c = (t.C2.maxColorComponent < .35f || t.id == "mclaren" ? t.C : t.C2).linear; return c * .8f; }
        static void Wear(Material m, Team t, int level) { m.name = t.id + level; m.SetTexture("_Paint", Resources.Load<Texture2D>("car/paint/" + t.id + (level > 0 ? level : ""))); m.SetVector("_RimCol", Rim(t)); }
        internal static Material Skin(Team t, int level) { var m = new Material(Sh); Wear(m, t, level); m.SetTexture("_Tyre", tyre); m.SetTexture("_TyreSpin", spin); m.SetVector("_Axle", new Vector4(def.axle[0], def.axle[1], def.axle[2], def.axle[3])); return m; }
        internal static float Tread(string t) => t == "W" ? 2 : t == "I" ? 1 : 0;
        internal static void Rubber(Material m, string t) => m.SetVector("_TyreCol", (Vector4)Compound.All[t].color.linear * .85f);
        internal static Transform Piece(string name, Transform under, Material m, ShadowCastingMode shadow)
        {
            var (mesh, at) = part[name]; var o = new GameObject(name); o.transform.SetParent(under, false); o.transform.localPosition = at; o.AddComponent<MeshFilter>().sharedMesh = mesh; var r = o.AddComponent<MeshRenderer>(); r.sharedMaterial = m; r.shadowCastingMode = shadow; r.lightProbeUsage = LightProbeUsage.Off; r.reflectionProbeUsage = ReflectionProbeUsage.Off; return o.transform;
        }

        public readonly GameObject root; readonly Material skin; readonly Transform helmet, flap, nose, wheel; readonly Transform[] hub = new Transform[4], rim = new Transform[4], arm = new Transform[2], fore = new Transform[2]; readonly Dash dash; Team team; string rubber; float open;     // wheels in the order of Vehicle.W: front left, front right, rear left, rear right
        static readonly Quaternion Turned = Quaternion.Euler(0, 180, 0); static Quaternion Camber(int i) => Quaternion.Euler(0, 0, (i % 2 == 0 ? -1 : 1) * (i < 2 ? 2.8f : 1.2f));
        public Vector3 Wheel(int i) => new((i % 2 == 0 ? -1 : 1) * def.axle[i < 2 ? 0 : 2], def.wheelR, def.axle[i < 2 ? 1 : 3]);
        public CarView(Team t)
        {
            Load(); team = t; root = new GameObject("Car"); var r = root.transform; skin = Skin(t, 0); Transform P(string n, Transform u) => Piece(n, u, skin, ShadowCastingMode.Off);
            P("body", r); helmet = P("helmet", r); flap = P("flap", r); nose = P("fwing", r); wheel = P("steer", r); Piece("far2", r, skin, ShadowCastingMode.ShadowsOnly);        // a simpler copy throws the shadow
            for (int i = 0; i < 4; i++) { hub[i] = new GameObject("hub" + i).transform; hub[i].SetParent(r, false); hub[i].localPosition = Wheel(i); hub[i].localRotation = Camber(i); rim[i] = P(i < 2 ? "wheelF" : "wheelR", hub[i]); if (i < 2) P(i == 0 ? "hubL" : "hubR", hub[i]).localPosition = Vector3.zero; }
            for (int i = 0; i < 2; i++) { arm[i] = P("arm", r); fore[i] = P("fore", r); }
            dash = new Dash(wheel); Tyres("S"); Roll(0); Arms();
        }
        /// <summary>the same car in another team's colours</summary>
        public void Repaint(Team t) { if (t.id == team.id) return; team = t; Wear(skin, t, 0); }
        public void Tyres(string t) { if (t == rubber) return; rubber = t; Rubber(skin, t); skin.SetVector(Wheels, new Vector4(0, 0, 0, Tread(t))); }
        /// <summary>the red lamp at the back is on</summary>
        public bool lit;
        public void Drive(Sim s, float dt)
        {
            var c = s.car; Tyres(s.tyre); float blur = s.lockUp > .5f ? 0 : Mathf.SmoothStep(0, 1, (c.v - 7) / 22);
            for (int i = 0; i < 4; i++)
            {   // the body moves on its springs while the wheels follow the road: seen from the car, the wheels go up and down
                hub[i].localPosition = Wheel(i) + Vector3.up * Mathf.Clamp(s.comp[i], -.03f, .06f); if (i < 2) hub[i].localRotation = Quaternion.Euler(0, -s.front * Mathf.Rad2Deg, 0) * Camber(i); Turn(i, s.roll[i] * Mathf.Rad2Deg);
            }
            skin.SetVector(Wheels, new Vector4(0, -s.front, blur, Tread(rubber))); wheel.localRotation = Quaternion.Slerp(wheel.localRotation, Quaternion.Euler(0, 0, s.front * 9 * Mathf.Rad2Deg), 1 - Mathf.Exp(-dt * 20)); Arms();
            Flap(s.straightMode, dt); nose.gameObject.SetActive(!s.wingGone); nose.localRotation = Quaternion.Euler((s.dmgL + s.dmgR) * 7, 0, (s.dmgL - s.dmgR) * 12.6f);
            lit = (s.harvesting && c.v > 40 || s.phase == Phase.Grid || s.wet) && Mathf.FloorToInt(Time.unscaledTime * 8) % 2 == 0; skin.SetVector(Lamp, lit ? LampOn : LampOff); if (!helmet.gameObject.activeSelf) dash.Show(s);
        }
        void Turn(int i, float deg) => rim[i].localRotation = Quaternion.Euler(deg % 360, 0, 0) * (i % 2 == 0 ? Turned : Quaternion.identity);
        /// <summary>the hands stay on the wheel and the arms follow: shoulder, elbow, wrist</summary>
        void Arms()
        {
            for (int i = 0; i < 2; i++)
            {
                float side = i * 2 - 1, a = def.arm[0], b = def.arm[1]; Vector3 S = V(def.shoulder), H = V(def.hand); S.x *= side; H.x *= side; H = wheel.localPosition + wheel.localRotation * H; var d = H - S; float l = Mathf.Clamp(d.magnitude, .06f, a + b - .004f), k = (a * a + l * l - b * b) / (2 * l); d.Normalize();
                var down = new Vector3(side * .22f, -1, -.1f); down = (down - d * Vector3.Dot(down, d)).normalized; var E = S + d * k + down * Mathf.Sqrt(Mathf.Max(0, a * a - k * k)); arm[i].localPosition = S; arm[i].localRotation = Quaternion.LookRotation(E - S, Vector3.up); fore[i].localPosition = E; fore[i].localRotation = Quaternion.LookRotation(H - E, Vector3.up);
            }
        }
        /// <summary>straight mode: the upper part of the rear wing lies flat</summary>
        public void Flap(bool on, float dt) { open = Mathf.Lerp(open, on ? .50f : 0, 1 - Mathf.Exp(-dt * 12)); flap.localRotation = Quaternion.Euler(-open * Mathf.Rad2Deg, 0, 0); }
        public void Roll(float deg) { for (int i = 0; i < 4; i++) Turn(i, deg); }
        /// <summary>the cockpit camera sits where the helmet is; only it sees the live display on the steering wheel</summary>
        public void Helmet(bool on) { if (helmet.gameObject.activeSelf != on) helmet.gameObject.SetActive(on); dash.On(!on); }
        /// <summary>your best lap, as a see-through car</summary>
        public static GameObject Ghost(Material m) { Load(); var o = new GameObject("Ghost"); Piece("far2", o.transform, m, ShadowCastingMode.Off); return o; }
        /// <summary>the best graphics on a PC: clean mirrors that show what is behind the car (the surroundings filmed by Film.cs)</summary>
        public void Mirrors()
        {
            var v = new List<Vector3>(); var n = new List<Vector3>(); var glass = new List<int>(); var rim = new List<int>(); const int E = 28;
            for (int i = 0; i < 2; i++)
            {
                // the two housings are not quite alike
                float s = i * 2 - 1; var at = i == 0 ? new Vector3(-.3005f, .6875f, .7075f) : new Vector3(.3185f, .6875f, .7085f); var face = new Vector3(-s * .385f, 0, -.923f).normalized; var side = Vector3.Cross(Vector3.up, face).normalized; at += face * .009f;
                var seen = (new Vector3(0, def.cockpitY, def.cockpitZ) - at).normalized; var aim = (seen + new Vector3(s * .13f, -.035f, -1).normalized).normalized;       // how the driver has set them: along the side of the car, the horizon a little above the middle
                Vector2 Edge(int k, float x, float y) { float a = k * 2 * Mathf.PI / E, c = Mathf.Cos(a), q = Mathf.Sin(a); return new Vector2(Mathf.Sign(c) * Mathf.Pow(Mathf.Abs(c), .42f) * x, Mathf.Sign(q) * Mathf.Pow(Mathf.Abs(q), .42f) * y); }
                int m = v.Count; v.Add(at); n.Add(aim); for (int k = 0; k < E; k++) { var e = Edge(k, .0325f, .0205f); v.Add(at + side * e.x + Vector3.up * e.y); n.Add((aim + side * e.x * 3.2f + Vector3.up * e.y * 2.4f).normalized); }
                for (int k = 0; k < E; k++) { glass.Add(m); glass.Add(m + 1 + k); glass.Add(m + 1 + (k + 1) % E); }
                int r = v.Count; for (int k = 0; k < E; k++) { var a = Edge(k, .0325f, .0205f); var b = Edge(k, .0368f, .0245f); v.Add(at + side * a.x + Vector3.up * a.y + face * .0006f); n.Add((face - side * a.x * 14 - Vector3.up * a.y * 14).normalized); v.Add(at + side * b.x + Vector3.up * b.y - face * .0010f); n.Add((face + side * b.x * 14 + Vector3.up * b.y * 14).normalized); }
                for (int k = 0; k < E; k++) { int a = r + k * 2, b = r + (k + 1) % E * 2; rim.Add(a); rim.Add(a + 1); rim.Add(b); rim.Add(b); rim.Add(a + 1); rim.Add(b + 1); }
            }
            var x = new Mesh { name = "mirrors", subMeshCount = 2 }; x.SetVertices(v); x.SetNormals(n); var white = new Color[v.Count]; for (int k = 0; k < white.Length; k++) white[k] = Color.white; x.SetColors(white); x.SetTriangles(glass, 0); x.SetTriangles(rim, 1); x.RecalculateBounds(); looking = x;
            var o = new GameObject("mirrors"); o.transform.SetParent(root.transform, false); o.AddComponent<MeshFilter>().sharedMesh = x; var w = o.AddComponent<MeshRenderer>(); w.sharedMaterials = new[] { Paint(new Color(.93f, .94f, .95f), .985f, 1, 0), Paint(new Color(.03f, .03f, .032f), .42f, 0, 0) }; w.shadowCastingMode = ShadowCastingMode.Off; foreach (var q in w.sharedMaterials) q.SetFloat("_Plain", 2);
        }
        Mesh looking;
        public void Dispose() { UnityEngine.Object.Destroy(root); UnityEngine.Object.Destroy(skin); if (looking) { foreach (var q in root.transform.Find("mirrors").GetComponent<MeshRenderer>().sharedMaterials) UnityEngine.Object.Destroy(q); UnityEngine.Object.Destroy(looking); } dash.Dispose(); }
    }

    /// <summary>An opponent's car: one piece in three grades of detail. Wheels turn and steer and the body leans in the shader.</summary>
    public class RivalView
    {
        readonly GameObject root; readonly GameObject[] o = new GameObject[3]; readonly Material[] m = new Material[3]; readonly float tread, beat; int shown = -2;
        public RivalView(Team t, string tyre, Transform under)
        {
            CarView.Load(); root = new GameObject(t.id); root.transform.SetParent(under); tread = CarView.Tread(tyre); beat = UnityEngine.Random.value * 8;
            for (int i = 0; i < 3; i++) { m[i] = CarView.Skin(t, i + 1); CarView.Rubber(m[i], tyre); o[i] = CarView.Piece("far" + (i + 1), root.transform, m[i], i == 2 ? ShadowCastingMode.On : ShadowCastingMode.Off).gameObject; if (i < 2) CarView.Piece("far3", o[i].transform, m[i], ShadowCastingMode.ShadowsOnly); }
            Show(-1);
        }
        /// <summary>0 close up, 1 further on, 2 far away, -1 not at all</summary>
        public void Show(int level) { if (level == shown) return; shown = level; for (int i = 0; i < 3; i++) o[i].SetActive(i == level); }
        public bool lit;
        public void Pose(Rivals.R r, Quaternion q, bool flash)
        {
            if (shown < 0) return; root.transform.SetPositionAndRotation(r.pos - Vector3.up * .004f, q); var k = m[shown]; float blur = r.lockT > 0 ? 0 : Mathf.SmoothStep(0, 1, (r.v - 7) / 22);
            k.SetVector(CarView.Wheels, new Vector4(r.spin / CarView.WheelR % (2 * Mathf.PI), -r.turn, blur, tread)); k.SetVector(CarView.Lean, new Vector4(r.roll, r.dive, 0, 0)); lit = (flash || r.acc < -18) && Mathf.FloorToInt(Time.unscaledTime * 8 + beat) % 2 == 0; k.SetVector(CarView.Lamp, lit ? CarView.LampOn : CarView.LampOff);
        }
        public void Dispose() { UnityEngine.Object.Destroy(root); foreach (var x in m) UnityEngine.Object.Destroy(x); }
    }

    /// <summary>The live display on the steering wheel: gear, speed, battery and the row of rev lights.</summary>
    class Dash
    {
        readonly GameObject o; readonly Mesh mesh; readonly Material mat; readonly List<Vector3> v = new(); readonly List<Vector2> u = new(); readonly List<Color> c = new(); readonly List<int> f = new(); readonly List<Vector3> n = new(); int was = -1;
        public Dash(Transform wheel)
        {
            o = new GameObject("display"); o.transform.SetParent(wheel, false); mesh = new Mesh { name = "display" }; mesh.MarkDynamic(); mat = new Material(Resources.Load<Shader>("shaders/PWFlat")) { mainTexture = Resources.Load<Texture2D>("car/digits") }; mat.SetFloat("_NoFog", 1); mat.SetFloat("_Bias", -1); mat.SetVector("_Boost", Vector4.one * .85f);
            o.AddComponent<MeshFilter>().sharedMesh = mesh; var r = o.AddComponent<MeshRenderer>(); r.sharedMaterial = mat; r.shadowCastingMode = ShadowCastingMode.Off; o.SetActive(false);
        }
        public void On(bool on) { if (o.activeSelf != on) { o.SetActive(on); was = -1; } }
        void Quad(int cell, float x, float y, float w, float h, Color q)
        {
            int k = v.Count; float a = cell / 16f + .002f, b = (cell + 1) / 16f - .002f; for (int i = 0; i < 4; i++) { v.Add(new Vector3(x + (i % 2 - .5f) * w, y + (i / 2 - .5f) * h, -.0345f)); u.Add(new Vector2(i % 2 == 0 ? a : b, i / 2)); c.Add(q); n.Add(Vector3.back); }
            f.Add(k); f.Add(k + 2); f.Add(k + 1); f.Add(k + 1); f.Add(k + 2); f.Add(k + 3);
        }
        void Number(int q, float right, float y, float h, Color k) { float w = h * .62f; do { Quad(q % 10, right - w / 2, y, w, h, k); right -= w; q /= 10; } while (q > 0); }
        public void Show(Sim s)
        {
            int kmh = Mathf.RoundToInt(s.car.v * 3.6f), g = s.gear, lit = Mathf.Clamp(Mathf.RoundToInt((s.rpm - 9600) / 3100 * 15), 0, 15), bat = Mathf.RoundToInt(s.car.ers * 100); bool blink = lit == 15 && Mathf.FloorToInt(Time.unscaledTime * 14) % 2 == 0; int key = kmh * 100000 + g * 10000 + lit * 200 + bat + (blink ? 5000000 * 20 : 0); if (key == was) return; was = key;
            v.Clear(); u.Clear(); c.Clear(); f.Clear(); n.Clear(); Color w = Color.white, green = new(.1f, 1, .25f), red = new(1, .08f, .05f), blue = new(.25f, .3f, 1);
            Quad(g <= 0 ? 11 : g, .002f, .036f, .026f, .040f, w); Number(kmh, -.0165f, .048f, .0135f, w); Number(bat, .0435f, .048f, .0135f, bat > 25 ? green : red); Quad(12, -.029f, .026f, .028f, .0015f, new Color(.4f, .4f, .4f)); float k = .036f * Mathf.Clamp01(s.car.ers); Quad(12, .0135f + k / 2 - .0005f, .024f, k, .006f, bat > 25 ? green : red);
            for (int i = 0; i < 15; i++) { bool on = i < lit && !blink; var q = i < 5 ? green : i < 10 ? red : blue; Quad(12, (i - 7) * .0068f + .002f, .0765f, .0048f, .0048f, on ? q : new Color(.03f, .03f, .035f)); }
            mesh.Clear(); mesh.SetVertices(v); mesh.SetUVs(0, u); mesh.SetColors(c); mesh.SetNormals(n); mesh.SetTriangles(f, 0);
        }
        public void Dispose() { UnityEngine.Object.Destroy(mesh); UnityEngine.Object.Destroy(mat); }
    }
}
