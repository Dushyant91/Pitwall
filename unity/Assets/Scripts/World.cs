using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using static UnityEngine.Mathf;

namespace Pitwall
{
    /// <summary>Everything that moves around the cars: shadows under them, skid marks, rain, spray, debris, driving line, start lights, ghost.</summary>
    public class Fx
    {
        readonly Sim s; readonly Track T; readonly GameObject root; readonly List<Object> own = new(); static Shader Flat => Resources.Load<Shader>("shaders/PWFlat");
        readonly Transform shade; readonly Material shadeMat; readonly Mesh shadeMesh; readonly Material[] lamp = new Material[5]; readonly CarView car;
        readonly List<(Rivals.R r, RivalView view, Transform shade)> riv = new();
        GameObject ghost; readonly Material ghostMat; readonly Smoke smoke;

        Material Mat(Color c, float bias, int queue) { var m = new Material(Flat); own.Add(m); m.SetColor("_Color", c); m.SetFloat("_Bias", bias); if (Film.On) m.SetFloat("_Glows", 1); m.renderQueue = queue; return m; }
        public Fx(Sim sim, CarView cv)
        {
            s = sim; T = s.T; car = cv; root = new GameObject("Effects"); own.Add(root);
            // soft dark patch under each car
            shadeMat = Mat(new Color(0, 0, 0, .88f), -1, 2950); shadeMat.mainTexture = Resources.Load<Texture2D>("car/shade");
            shadeMesh = ShadeMesh(); own.Add(shadeMesh);
            shade = Shade(); if (s.rivals != null) foreach (var r in s.rivals.cars) riv.Add((r, new RivalView(r.team, s.wet ? "I" : new[] { "S", "M", "M", "H" }[Random.Range(0, 4)], root.transform), Shade()));
            // start lights
            var bm = Object.Instantiate(Resources.GetBuiltinResource<Mesh>("Sphere.fbx")); own.Add(bm); var wh = new Color[bm.vertexCount]; System.Array.Fill(wh, Color.white); bm.colors = wh;
            for (int i = 0; i < 5; i++) { lamp[i] = CarView.Paint(U.Hex("#220000"), .6f, 0, 0); own.Add(lamp[i]); }
            for (int i = 0; i < T.lights.Length; i += 4) { var o = Obj("lamp", bm, lamp[(int)T.lights[i]]); o.localPosition = new Vector3(T.lights[i + 1], T.lights[i + 2], T.lights[i + 3]); o.localScale = new Vector3(.235f, .235f, .1f); o.localRotation = Quaternion.LookRotation(U.V(T.tx[2], 0, T.tz[2])); }
            if (s.opt.aids > 0) Line();
            ghostMat = Mat(new Color(.62f, .45f, 1, .5f), 0, 2960); ghostMat.SetFloat("_Rim", 1);
            smoke = new Smoke(Obj, Flat, own); InitSkids(); if (s.wet) { InitRain(); if (!Film.On) InitGloss(); } s.Debris = Break; debMat = CarView.Paint(U.Hex("#15151a"), .5f, .2f, 0); own.Add(debMat); debMesh = Object.Instantiate(Resources.GetBuiltinResource<Mesh>("Cube.fbx")); own.Add(debMesh); wh = new Color[debMesh.vertexCount]; System.Array.Fill(wh, Color.white); debMesh.colors = wh;
        }
        Transform Obj(string n, Mesh m, Material mat) { var o = new GameObject(n); o.transform.SetParent(root.transform); o.AddComponent<MeshFilter>().sharedMesh = m; var r = o.AddComponent<MeshRenderer>(); r.sharedMaterial = mat; r.shadowCastingMode = ShadowCastingMode.Off; r.receiveShadows = false; return o.transform; }
        /// <summary>the road under a car, as wide as car/shade.png was worked out for</summary>
        public static Mesh ShadeMesh() => new() { vertices = new Vector3[] { new(-1.6f, 0, -3.1f), new(1.6f, 0, -3.1f), new(-1.6f, 0, 3.7f), new(1.6f, 0, 3.7f) }, uv = new Vector2[] { new(0, 0), new(1, 0), new(0, 1), new(1, 1) }, colors = new[] { Color.white, Color.white, Color.white, Color.white }, normals = new[] { Vector3.up, Vector3.up, Vector3.up, Vector3.up }, triangles = new[] { 0, 2, 1, 1, 2, 3 } };
        Transform Shade() => Obj("shade", shadeMesh, shadeMat);

        // ---------- racing line: green while the speed is right, yellow at the limit, red when it is time to brake (PWLine.shader) ----------
        Material lineMat; GameObject line, bars;
        /// <summary>the helper line and brake markers belong to driving, not to replays and photos</summary>
        public void Guide(bool on) { if (line && line.activeSelf != on) line.SetActive(on); if (bars && bars.activeSelf != on) bars.SetActive(on); }
        void Line()
        {
            int N = T.N; var v = new Vector3[2 * N + 2]; var q = new Vector3[2 * N + 2]; var id = new int[6 * N];
            for (int i = 0; i <= N; i++)
            {
                int j = i % N; for (int k = 0; k < 2; k++) { float e = k * 2 - 1, o = T.off[j] + e * .36f; v[2 * i + k] = U.V(T.px[j] + T.nx[j] * o, T.ty[j] + .05f, T.pz[j] + T.nz[j] * o); q[2 * i + k] = new Vector3(e, s.guide[j], i * T.ds); }
                if (i < N) { int o = 2 * i, t = 6 * i; id[t] = o; id[t + 1] = o + 1; id[t + 2] = o + 2; id[t + 3] = o + 1; id[t + 4] = o + 3; id[t + 5] = o + 2; }
            }
            var m = new Mesh { name = "line", vertices = v }; m.SetUVs(0, q); m.triangles = id; own.Add(m); lineMat = new Material(Resources.Load<Shader>("shaders/PWLine")) { renderQueue = 2920 }; if (Film.On) lineMat.SetFloat("_SrcA", 1); own.Add(lineMat); line = Obj("line", m, lineMat).gameObject; if (s.opt.aids < 2) return;
            var at = new HashSet<int>(); foreach (var c in s.corners) { int j = c.apex; for (int n = 0; n < N / 2 && s.guide[T.W(j - 1)] > s.guide[j] - .01f; n++) j = T.W(j - 1); at.Add(j); at.Add((j + 1) % N); }
            own.Add(bars = T.Ribbon("bars", _ => -T.halfW, _ => T.halfW, .055f, _ => U.Hex("#ff2a2a").linear, at.Contains, Mat(new Color(1, 1, 1, .5f), -3, 2921)));
        }
        // ---------- skid marks: one mesh, the oldest marks are reused ----------
        const int Max_ = 900; Mesh skid; Vector3[] sv; Color32[] sc; int sn; bool dirty; readonly (bool on, Vector3 p, float a, bool ex, Vector3 e)[] last = new (bool, Vector3, float, bool, Vector3)[4];
        void InitSkids()
        {
            skid = new Mesh { name = "skids" }; own.Add(skid); skid.MarkDynamic(); sv = new Vector3[Max_ * 4]; sc = new Color32[Max_ * 4]; var id = new int[Max_ * 6]; var n = new Vector3[Max_ * 4]; System.Array.Fill(n, Vector3.up); var uv = new Vector2[Max_ * 4];
            for (int q = 0; q < Max_; q++) { int o = q * 4, k = q * 6; id[k] = o; id[k + 1] = o + 1; id[k + 2] = o + 2; id[k + 3] = o + 1; id[k + 4] = o + 3; id[k + 5] = o + 2; uv[o + 1] = uv[o + 3] = Vector2.right; }
            skid.vertices = sv; skid.uv = uv; skid.colors32 = sc; skid.normals = n; skid.triangles = id; skid.bounds = new Bounds(Vector3.zero, Vector3.one * 20000); var streak = new Texture2D(64, 1, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Clamp }; own.Add(streak); for (int x = 0; x < 64; x++) { float e = Clamp01(Min(x, 63 - x) / 5f), g = .55f + .45f * PerlinNoise(x * .37f, 4.2f) + .25f * (PerlinNoise(x * .11f, 9.1f) - .5f); streak.SetPixel(x, 0, new Color(1, 1, 1, Clamp01(e * g))); }
            streak.Apply(true, true); var sk = Mat(U.Hex("#1c1c1e"), -2, 2910); sk.mainTexture = streak; Obj("skids", skid, sk);
        }
        public void ClearSkids() { smoke.Clear(); System.Array.Clear(sv, 0, sv.Length); System.Array.Clear(sc, 0, sc.Length); System.Array.Clear(last, 0, 4); sn = 0; dirty = true; }
        void Skids()
        {
            var c = s.car; float sx = Sin(c.h), sz = Cos(c.h);
            for (int n = 0; n < 4; n++)
            {
                var w = car.Wheel(n); float ox = -w.x, x = c.x + sz * ox + sx * w.z, z = c.z - sx * ox + sz * w.z, lat = (x - T.px[s.idx]) * T.nx[s.idx] + (z - T.pz[s.idx]) * T.nz[s.idx], a = Clamp01(s.slide[n] * 1.25f - .06f);
                bool ramp = T.kerb[s.idx] == 1 && Abs(lat) < T.halfW + T.kerbW; if (Abs(lat) > T.halfW + .3f && !ramp && T.verge[s.idx] != 2) a = 0; a *= s.wet ? .35f : .9f; var p = last[n]; if (p.on) a = Max(a, p.a * .82f); if (a < .04f) { last[n].on = false; continue; }
                var at = U.V(x, s.RoadY(w.z) + (ramp && Abs(lat) > T.halfW ? .062f : .034f), z); if (!p.on) { last[n] = (true, at, 0, false, default); continue; } var d = at - p.p; float len = d.magnitude; if (len < .35f) continue; if (len > 8) { last[n].on = false; continue; }
                var e = new Vector3(-d.z, 0, d.x).normalized * (w.z > 0 ? .15f : .19f); var e0 = p.ex ? p.e : e; int o = sn++ % Max_ * 4; sv[o] = p.p - e0; sv[o + 1] = p.p + e0; sv[o + 2] = at - e; sv[o + 3] = at + e;
                sc[o] = sc[o + 1] = new Color32(255, 255, 255, (byte)(p.a * 255)); sc[o + 2] = sc[o + 3] = new Color32(255, 255, 255, (byte)(a * 255)); last[n] = (true, at, a, true, e); dirty = true;
            }
            if (dirty) { skid.vertices = sv; skid.colors32 = sc; dirty = false; }
        }
        // ---------- rain ----------
        Transform rain; float rainT;
        void InitRain()
        {
            var v = new List<Vector3>(); var c = new List<Color>(); var id = new List<int>(); var rnd = new System.Random(3);
            for (int k = 0; k < 1100; k++)
            {
                float x = ((float)rnd.NextDouble() - .5f) * 70, y = (float)rnd.NextDouble() * 40, z = ((float)rnd.NextDouble() - .5f) * 70; if (x * x + z * z < 6) continue; var side = new Vector3(z, 0, -x).normalized * .012f;
                for (int q = 0; q < 2; q++) { int o = v.Count; var p = new Vector3(x, y + q * 40, z); v.Add(p - side); v.Add(p + side); v.Add(p + Vector3.down * 1.2f - side); v.Add(p + Vector3.down * 1.2f + side); for (int e = 0; e < 4; e++) c.Add(new Color(1, 1, 1, e < 2 ? 0 : 1)); id.AddRange(new[] { o, o + 1, o + 2, o + 1, o + 3, o + 2 }); }
            }
            var m = new Mesh(); own.Add(m); m.SetVertices(v); m.SetColors(c); m.SetTriangles(id, 0); m.bounds = new Bounds(Vector3.zero, Vector3.one * 500); rain = Obj("rain", m, Mat(new Color(.62f, .68f, .76f, .5f), 0, 3000));
        }
        void Rain(float dt, Transform cam) { if (!rain) return; rainT = (rainT + dt * 26) % 40; rain.position = cam.position + Vector3.down * (20 + rainT); }
        // ---------- wet road: the cars and their red lamps mirrored in it, drawn out towards the camera ----------
        Mesh body, lamps; Vector3[] bv, lv; Color32[] bc, lc; int gn;
        void InitGloss()
        {
            var soft = new Texture2D(32, 1, TextureFormat.RGBA32, true) { wrapMode = TextureWrapMode.Clamp }; own.Add(soft); for (int x = 0; x < 32; x++) { float e = Clamp01(Min(x, 31 - x) / 9f); soft.SetPixel(x, 0, new Color(1, 1, 1, e * e * (3 - 2 * e))); } soft.Apply(true, true);
            int n = 1 + riv.Count; Mesh New(string name, int bands, Material m, out Vector3[] v, out Color32[] c)
            {
                var q = new Mesh { name = name }; own.Add(q); q.MarkDynamic(); int per = (bands + 1) * 2; v = new Vector3[n * per]; c = new Color32[n * per]; var uv = new Vector2[n * per]; var id = new int[n * bands * 6];
                for (int i = 0; i < n * per; i++) uv[i] = new Vector2(i % 2, 0); for (int i = 0; i < n; i++) for (int b = 0; b < bands; b++) { int o = i * per + b * 2, k = (i * bands + b) * 6; id[k] = o; id[k + 1] = o + 1; id[k + 2] = o + 2; id[k + 3] = o + 1; id[k + 4] = o + 3; id[k + 5] = o + 2; }
                q.vertices = v; q.colors32 = c; q.uv = uv; q.triangles = id; q.bounds = new Bounds(Vector3.zero, Vector3.one * 40000); m.mainTexture = soft; Obj(name, q, m); return q;
            }
            body = New("wet bodies", 3, Mat(Color.white, -1, 2912), out bv, out bc); var red = Mat(Color.white, -2, 2913); red.SetVector("_Boost", new Vector4(.8f, .03f, .02f, 1)); lamps = New("wet lamps", 3, red, out lv, out lc);
        }
        void Gloss(Transform cam)
        {
            if (!body) return; gn = 0; var eye = cam.position; float lift = .03f, high = eye.y - T.ty[s.Near(s.idx, -eye.x, eye.z)];      // high above its own piece of road: uphill a car further on lies as high as the lens
            void One(Vector3 at, int i, float heading, bool here, Color paint, bool lit)
            {
                // only asphalt mirrors: nothing on grass, gravel and kerbs. The streaks follow the road up and down
                float Tar(ref Vector3 p) { int j = s.Near(i, -p.x, p.z); float on = ((-p.x - T.px[j]) * T.tx[j] + (p.z - T.pz[j]) * T.tz[j]) / T.ds; p.y = (on < 0 ? T.YAt(j - 1, 1 + on) : T.YAt(j, on)) + lift; return T.verge[j] == 2 ? 1 : Clamp01((T.halfW + .2f - Abs((-p.x - T.px[j]) * T.nx[j] + (p.z - T.pz[j]) * T.nz[j])) * 2.5f); }
                int o = gn * 8, w = o; gn++; Vector3 to = eye - at; float up = Max(.4f, Max(to.y, high)); to.y = 0; float d = to.magnitude; lift = .035f + d * .001f; if (!here || d < 2 || d > 180 || up > 12) { for (int k = 0; k < 8; k++) bv[o + k] = lv[w + k] = at; return; }
                to /= d; Vector3 f = U.V(Sin(heading), 0, Cos(heading)), side = new Vector3(-to.z, 0, to.x); float along = Abs(Vector3.Dot(f, to)), across = Sqrt(1 - along * along), wide = (across * 5.2f + along * 1.95f) * .5f, from = along * 2.4f + across * .85f, len = d * .85f / (.85f + up); var foot = at + Vector3.up * .03f;
                for (int k = 0; k < 4; k++) { var p = foot + to * (k == 0 ? from - 1.5f : from + len * new[] { 0, .08f, .45f, 1.15f }[k]); float tar = Tar(ref p), h = wide * new[] { .9f, 1, .96f, .8f }[k]; bv[o + k * 2] = p - side * h; bv[o + k * 2 + 1] = p + side * h; byte a = (byte)(255 * new[] { 0, .5f, .28f, 0 }[k] * tar); var c = Color.Lerp(new Color(.012f, .012f, .014f), paint, new[] { 0, .02f, .11f, .16f }[k]); bc[o + k * 2] = bc[o + k * 2 + 1] = new Color32((byte)(255 * c.r), (byte)(255 * c.g), (byte)(255 * c.b), a); }
                float glow = lit ? Clamp01(Vector3.Dot(f, to) * -1.6f) : 0, near = d * .34f / (.34f + up); var tail = foot - f * 2.55f;
                for (int k = 0; k < 4; k++) { var p = tail + to * (near * new[] { .15f, .8f, 1.6f, 3.4f }[k]); float tar = Tar(ref p), h = Max(.07f + .025f * k, d * .0012f); lv[w + k * 2] = p - side * h; lv[w + k * 2 + 1] = p + side * h; lc[w + k * 2] = lc[w + k * 2 + 1] = new Color32(255, 255, 255, (byte)(255 * glow * new[] { 0, .46f, .18f, 0 }[k] * tar)); }
            }
            One(U.V(s.car.x, s.carY, s.car.z), s.idx, s.car.h, true, U.Hex(s.team.color).linear, car.lit); foreach (var (r, view, _) in riv) One(r.pos, T.W((int)(r.s / T.ds)), r.heading, !r.gone, U.Hex(r.team.color).linear, view.lit);
            body.vertices = bv; body.colors32 = bc; lamps.vertices = lv; lamps.colors32 = lc;
        }
        // ---------- broken wing pieces ----------
        readonly Material debMat; readonly Mesh debMesh; readonly List<(Transform t, Vector3 v, float life, float r)> deb = new();
        void Break(bool right, int n)
        {
            var c = s.car; float sx = Sin(c.h), sz = Cos(c.h), sd = right ? -1 : 1;
            for (int k = 0; k < n; k++) { var t = Obj("piece", debMesh, debMat); t.localScale = new Vector3(.32f, .03f, .18f); t.position = U.V(c.x + sx * 2.5f + sz * sd * .7f, s.carY + .3f, c.z + sz * 2.5f - sx * sd * .7f); deb.Add((t, U.V(sx * c.v * .6f + (Random.value - .5f) * 6 + sz * sd * 3, 3 + Random.value * 4, sz * c.v * .6f + (Random.value - .5f) * 6 - sx * sd * 3), 3, Random.value * 600)); }
        }
        void Pieces(float dt)
        {
            for (int i = deb.Count - 1; i >= 0; i--) { var (t, v, life, r) = deb[i]; life -= dt; if (life <= 0) { Object.Destroy(t.gameObject); deb.RemoveAt(i); continue; } v.y -= 9.81f * dt; var p = t.position + v * dt; if (p.y < s.carY + .02f) { p.y = s.carY + .02f; v = new Vector3(v.x * .6f, -v.y * .3f, v.z * .6f); } t.position = p; t.Rotate(r * dt, r * .7f * dt, 0); deb[i] = (t, v, life, r); }
        }
        // ---------- smoke, dust, spray and sparks ----------
        static float Hash(int i) { float q = Sin(i * 12.9898f) * 43758.547f; return q - Floor(q); }
        /// <summary>places where the floor touches the road at speed: the same ones for every car, on every lap</summary>
        internal float Bump(int i) { i = T.W(i); float dip = Clamp01(T.crest[i] * 900); return Hash(i) < .035f + dip * .25f && PerlinNoise(i * .021f, 3.7f) + dip > .52f ? .35f + .65f * Hash(i + 77) : 0; }
        int wasAt;
        void Emit(float dt, Transform cam)
        {
            if (dt <= 0) return; var c = s.car; float mh = c.h - c.beta; Vector3 f = U.V(Sin(c.h), 0, Cos(c.h)), side = new Vector3(f.z, 0, -f.x), v = U.V(Sin(mh), 0, Cos(mh)) * c.v, at = U.V(c.x, s.carY, c.z); bool sandy = T.sky.sandy == 1; int near = 1;
            if (s.rivals != null) foreach (var (r, _, _) in riv) if (!r.gone && (r.pos - cam.position).sqrMagnitude < 200 * 200) near++;
            for (int n = 0; n < 4; n++)
            {
                var w = car.Wheel(n); var p = at + side * w.x + f * w.z; p.y = s.RoadY(w.z); float lat = -(p.x + T.px[s.idx]) * T.nx[s.idx] + (p.z - T.pz[s.idx]) * T.nz[s.idx];
                if (T.verge[s.idx] != 2 && Abs(lat) > T.halfW + (T.kerb[s.idx] == 1 ? T.kerbW : .3f)) { if (s.phase != Phase.Grid) smoke.Dirt(p, v, T.verge[s.idx] == 1, sandy, dt, n < 2 ? .45f : 1); }
                else if (s.slide[n] > .32f && !s.wet) smoke.Tyre(p, v, n > 1 && c.thr > .3f ? -f * (6 + s.slide[n] * 9) : Vector3.zero, Clamp01(s.slide[n] * 1.45f - .4f), dt);      // rubber smokes once it slides at 3 m/s or more
            }
            if (s.wet && s.phase != Phase.Grid) smoke.Spray(at - f * 2.1f, v, side, 1f / Sqrt(near), T.night, dt);
            if (s.idx != wasAt) { wasAt = s.idx; if (c.v > 58 && !s.wet && Abs(s.lat) < T.halfW) { float b = Bump(s.idx); if (b > 0) smoke.Grind(at - f * 1.3f + Vector3.up * .03f, v, side, b * Clamp01((c.v - 50) / 35)); } if (s.surface == Surface.Kerb && c.v > 30 && Random.value < .10f) smoke.Grind(at - f * .6f + side * (s.lat > 0 ? -.55f : .55f) + Vector3.up * .05f, v, side, .25f); }
            if (s.scrape > 0) { s.scrape -= dt; if (Random.value < dt * 40) smoke.Grind(U.V(s.scrapeX, s.carY + .15f + Random.value * .4f, s.scrapeZ), v, side, .45f); }
            if (s.rivals == null) return;
            for (int k = 0; k < riv.Count; k++)
            {
                var r = riv[k].r; if (r.gone || (r.pos - cam.position).sqrMagnitude > 200 * 200) { rivAt[k] = -1; continue; } Vector3 g = U.V(Sin(r.heading), 0, Cos(r.heading)), q = new Vector3(g.z, 0, -g.x), u = g * r.v;
                if (s.wet) smoke.Spray(r.pos - g * 2.1f, u, q, 1f / Sqrt(near), T.night, dt);
                else if (r.lockT > 0) { var w = car.Wheel(r.lockT % 1 > .5f ? 0 : 1); smoke.Tyre(r.pos + q * w.x + g * w.z, u, Vector3.zero, .55f, dt); }
                else if (r.v > 3 && r.v < 16 && r.acc > 7) for (int n = 2; n < 4; n++) { var w = car.Wheel(n); smoke.Tyre(r.pos + q * w.x + g * w.z, u, -g * 9, .12f, dt); }
                int i = T.W((int)(r.s / T.ds)); if (i != rivAt[k]) { rivAt[k] = i; if (r.v > 58 && !s.wet) { float b = Bump(i); if (b > 0) smoke.Grind(r.pos - g * 1.3f + Vector3.up * .03f, u, q, b * Clamp01((r.v - 50) / 35)); } }
            }
        }
        readonly int[] rivAt = new int[24];
        // ---------- every frame ----------
        public void Tick(float dt, Transform cam, bool moving, bool replaying)
        {
            for (int i = 0; i < 5; i++) lamp[i].SetVector("_Glow", i < s.lit ? CarView.Lit : Vector4.zero);
            if (lineMat) lineMat.SetFloat("_Speed", Abs(s.car.v) * (1 + s.Worn));
            var ct = car.root.transform; shade.SetPositionAndRotation(new Vector3(ct.position.x, s.carY + (s.surface == Surface.Kerb ? .085f : .05f), ct.position.z), Quaternion.Euler(tiltDeg, ct.eulerAngles.y, 0));
            if (moving && !replaying) Skids(); if (moving) { Rain(dt, cam); Pieces(dt); }
            if (s.rivals != null)
            {
                s.rivals.Pose(); foreach (var (r, view, sh) in riv)
                {
                    float d = Vector3.Distance(r.pos, cam.position); bool show = !r.gone && d < 900, ss = show && d < 160; view.Show(!show ? -1 : d < Near.x ? 0 : d < Near.y ? 1 : 2); if (sh.gameObject.activeSelf != ss) sh.gameObject.SetActive(ss); if (!show) continue;
                    var q = Quaternion.Euler(-r.tilt * Rad2Deg, -r.heading * Rad2Deg, 0); view.Pose(r, q, s.wet); if (ss) sh.SetPositionAndRotation(r.pos + Vector3.up * .035f, q);
                }
            }
            Gloss(cam); Emit(moving ? dt : 0, cam); smoke.Tick(moving ? dt : 0, cam, s.carY);
            // your best lap, as a see-through car (not with opponents: it only gets in the way)
            bool g = s.opt.ghost == 1 && s.rivals == null && s.phase == Phase.Race && !replaying && s.CurGhost != null && !s.ai; Vector3 gp = default; float gh = 0; g = g && s.CurGhost.Pose(s.raceT - s.lapStart, out gp, out gh);
            if (g && !ghost) { ghost = CarView.Ghost(ghostMat); own.Add(ghost); } if (ghost && ghost.activeSelf != g) ghost.SetActive(g);
            if (g) { ghost.transform.SetPositionAndRotation(gp, Quaternion.Euler(0, -gh * Rad2Deg, 0)); ghostMat.SetColor("_Color", new Color(.62f, .45f, 1, .5f * Clamp((Vector3.Distance(gp, ct.position) - 2) / 8, .15f, 1))); }
        }
        public float tiltDeg; /// <summary>how far away opponents are drawn in full, and in fair, detail</summary>
        public static Vector2 Near = new(16, 60);
        public void Dispose() { foreach (var (_, w, _) in riv) w.Dispose(); foreach (var (t, _, _, _) in deb) if (t) Object.Destroy(t.gameObject); own.ForEach(o => { if (o) Object.Destroy(o); }); }
    }
}
