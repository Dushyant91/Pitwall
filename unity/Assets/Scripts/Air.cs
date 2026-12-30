using System;
using System.Collections.Generic;
using UnityEngine;
using static UnityEngine.Mathf;

namespace Pitwall
{
    /// <summary>Sun, sky and air. By day the light comes from photographed skies (Poly Haven, CC0; prepared by Tools/skies.py): the picture itself, blurred copies for
    /// reflections, and nine numbers per colour for the soft light from every direction. Night skies and the menu's studio are worked out here in the same form.</summary>
    public static class Air
    {
        [Serializable] class Sky { public string id; public float[] sun, dir, sh, top, hor, fog; }
        [Serializable] class Skies { public Sky[] skies; }
        /// <summary>sky, compass bearing of the sun during the race, how far you can see (km), exposure</summary>
        static readonly Dictionary<string, (string sky, float sun, float far, float exp)> Of = new()
        {
            ["aus"] = ("fair", 300, 3.4f, 1), ["chn"] = ("clouds", 228, 1.9f, 1), ["jpn"] = ("fair", 222, 3.2f, 1), ["mia"] = ("summer", 246, 3.4f, 1), ["can"] = ("clouds", 236, 3.2f, 1), ["mco"] = ("clear", 232, 3.4f, 1), ["esp"] = ("clear", 224, 2.6f, 1),
            ["aut"] = ("summer", 238, 4.2f, 1), ["gbr"] = ("clouds", 226, 2.6f, 1), ["bel"] = ("coast", 240, 2.2f, 1), ["hun"] = ("clear", 230, 2.4f, 1), ["ned"] = ("coast", 246, 2.4f, 1), ["ita"] = ("fair", 228, 2.8f, 1), ["mad"] = ("clear", 236, 3, 1), ["por"] = ("clear", 238, 3.4f, 1), ["tur"] = ("fair", 226, 2.8f, 1),
            ["aze"] = ("summer", 240, 3.2f, 1), ["usa"] = ("fair", 220, 3.4f, 1), ["mex"] = ("summer", 214, 2.4f, 1), ["bra"] = ("clouds", 292, 2.6f, 1), ["abu"] = ("sunset", 262, 2.6f, .76f),
        };
        public static Light sun; static Material skyMat; static Skies all; static Texture2D env; static string envIs; static readonly int Flood = Shader.PropertyToID("_PWFlood");
        static Color L(string h) => U.Hex(h).linear; static Color C(float[] a, int o = 0) => new(a[o], a[o + 1], a[o + 2], 1);
        static void Init()
        {
            if (sun) return; sun = new GameObject("Sun").AddComponent<Light>(); sun.type = LightType.Directional; UnityEngine.Object.DontDestroyOnLoad(sun.gameObject); skyMat = new Material(Resources.Load<Shader>("shaders/PWSky")); Shader.SetGlobalTexture("_PWNoise", Noise());
            all = JsonUtility.FromJson<Skies>(Resources.Load<TextAsset>("sky/skies").text);
        }
        /// <summary>random patches that tile, four values in one look-up. r: 32 x 32 values, eased from one to the next. g: the same with 128 x 128. b, a: how much r falls over a fifth of a patch along x and z,
        /// three times as strong, .5 = level</summary>
        static Texture2D Noise()
        {
            const int n = 512; float[] Soft(int cells, int seed)
            {
                var rnd = new System.Random(seed); var g = new float[cells * cells]; for (int i = 0; i < g.Length; i++) g[i] = (float)rnd.NextDouble(); int w = n / cells, m = cells - 1; var f = new float[n * n]; var ease = new float[w]; for (int i = 0; i < w; i++) { float u = i / (float)w; ease[i] = u * u * (3 - 2 * u); }
                for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) { int a = x / w, b = y / w; float u = ease[x % w], v = ease[y % w], p = g[b * cells + a], q = g[(b + 1 & m) * cells + a]; p += (g[b * cells + (a + 1 & m)] - p) * u; q += (g[(b + 1 & m) * cells + (a + 1 & m)] - q) * u; f[y * n + x] = p + (q - p) * v; }
                return f;
            }
            var r = Soft(32, 7); var s = Soft(128, 11); var px = new Color32[n * n]; const float k = .209f * 16 / 3 * 3; byte B(float v) => (byte)(255 * Clamp01(v) + .5f);
            for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) { int i = y * n + x; px[i] = new Color32(B(r[i]), B(s[i]), B(.5f + (r[i] - r[y * n + (x + 3 & n - 1)]) * k * .5f), B(.5f + (r[i] - r[(y + 3 & n - 1) * n + x]) * k * .5f)); }
            var t = new Texture2D(n, n, TextureFormat.RGBA32, true, true) { name = "noise", wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Trilinear, hideFlags = HideFlags.DontUnloadUnusedAsset }; t.SetPixels32(px); t.Apply(true, true); return t;
        }

        // ---------- light from every direction ----------
        /// <summary>nine numbers per colour (see skies.py) turned by `yaw`, in the form the shaders use. Returns the light on level ground.</summary>
        static Color Soft(float[] sh, float yaw)
        {
            var A = new Vector4[3]; var B = new Vector4[3]; var c = new Vector4(); float co = Cos(yaw), si = Sin(yaw); var up = new Color(0, 0, 0, 1); var R = new Matrix4x4(new Vector4(co, 0, si, 0), new Vector4(0, 1, 0, 0), new Vector4(-si, 0, co, 0), new Vector4(0, 0, 0, 1));
            for (int k = 0; k < 3; k++)
            {
                float S(int i) => sh[i * 3 + k]; const float a = .488603f / 2, q = 1.092548f / 2; var m = new Matrix4x4(); m[0, 0] = .546274f * S(8); m[1, 1] = -m[0, 0]; m[2, 2] = 3 * .315392f * S(6); m[0, 1] = m[1, 0] = q * S(4); m[1, 2] = m[2, 1] = q * S(5); m[0, 2] = m[2, 0] = q * S(7);
                m[0, 3] = m[3, 0] = a * S(3); m[1, 3] = m[3, 1] = a * S(1); m[2, 3] = m[3, 2] = a * S(2); m[3, 3] = .282095f * S(0) - .315392f * S(6); m = R.transpose * m * R; float h = (m[0, 0] + m[1, 1]) / 2;
                A[k] = new Vector4(2 * m[0, 3], 2 * m[1, 3], 2 * m[2, 3], m[3, 3] + h); B[k] = new Vector4(2 * m[0, 1], 2 * m[1, 2], m[2, 2] - h, 2 * m[0, 2]); c[k] = (m[0, 0] - m[1, 1]) / 2; up[k] = Max(0, A[k].y + A[k].w - c[k]);
            }
            if (Film.Rich && !Film.On && Application.isMobilePlatform) { void Dull(ref Vector4 r, ref Vector4 g, ref Vector4 b) { var l = r * .3f + g * .59f + b * .11f; r = Vector4.Lerp(l, r, .6f); g = Vector4.Lerp(l, g, .6f); b = Vector4.Lerp(l, b, .6f); } Dull(ref A[0], ref A[1], ref A[2]); Dull(ref B[0], ref B[1], ref B[2]); float w = c.x * .3f + c.y * .59f + c.z * .11f; c = Vector4.Lerp(new Vector4(w, w, w, 0), c, .6f); }      // shade is less blue; on a PC Ambient in PWCommon.hlsl does it
            Shader.SetGlobalVectorArray("_PWShA", A); Shader.SetGlobalVectorArray("_PWShB", B); Shader.SetGlobalVector("_PWShC", c); return up;
        }
        static Vector3 Octa(float x, float z) { float y = 1 - Abs(x) - Abs(z); return (y >= 0 ? new Vector3(x, y, z) : new Vector3((1 - Abs(z)) * (x >= 0 ? 1 : -1), y, (1 - Abs(x)) * (z >= 0 ? 1 : -1))).normalized; }
        static void Photo(string id)
        {
            if (envIs == id && env) return; var b = Resources.Load<TextAsset>("sky/" + id); var raw = b.bytes; Fresh(id, 256); int o = 0; for (int m = 0, n = 256; m < 6; m++, n /= 2) { env.SetPixelData(raw, m, o); o += n * n * 8; } env.Apply(false, true); Resources.UnloadAsset(b);
        }
        static void Fresh(string id, int n) { if (env) UnityEngine.Object.Destroy(env); env = new Texture2D(n, n, TextureFormat.RGBAHalf, 6, true) { name = "env", wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Trilinear, hideFlags = HideFlags.DontUnloadUnusedAsset }; envIs = id; Shader.SetGlobalTexture("_PWEnv", env); }
        /// <summary>a made-up surrounding: `f` gives the light from a direction, already blurred by the roughness. Returns its nine numbers.</summary>
        static float[] Make(string id, Func<Vector3, float, Color> f)
        {
            Fresh(id, 128); float[] rough = { 0, .2f, .36f, .55f, .78f, 1 }; var sh = new float[27];
            for (int m = 0, n = 128; m < 6; m++, n /= 2) { var px = new ushort[n * n * 4]; for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) { var c = f(Octa((x + .5f) / n * 2 - 1, (y + .5f) / n * 2 - 1), rough[m]); int o = (y * n + x) * 4; px[o] = FloatToHalf(c.r); px[o + 1] = FloatToHalf(c.g); px[o + 2] = FloatToHalf(c.b); px[o + 3] = 15360; } env.SetPixelData(px, m); }
            env.Apply(false, true);
            for (int v = 0; v < 24; v++) for (int u = 0; u < 48; u++)
            {
                float th = (v + .5f) / 24 * PI / 2, ph = (u + .5f) / 48 * 2 * PI, w = Sin(th) * (PI / 48) * (2 * PI / 48); var d = new Vector3(Sin(th) * Sin(ph), Cos(th), Sin(th) * Cos(ph)); var c = f(d, .4f); float X = d.x, Y = d.y, Z = d.z;
                float[] b = { .282095f, .488603f * Y, .488603f * Z, .488603f * X, 1.092548f * X * Y, 1.092548f * Y * Z, .315392f * (3 * Z * Z - 1), 1.092548f * X * Z, .546274f * (X * X - Y * Y) };
                for (int i = 0; i < 9; i++) for (int k = 0; k < 3; k++) sh[i * 3 + k] += c[k] * b[i] * w * (i == 0 ? 1 : i < 4 ? 2 / 3f : .25f);
            }
            return sh;
        }
        static void Set(Color s, Vector3 dir, Color ground, Color hor, Color horSun, float from, float far, float exp, float yaw, float trees, float[] sh, bool wet, bool night)
        {
            var up = Soft(sh, yaw); Shader.SetGlobalVector("_PWSun", s); Shader.SetGlobalVector("_PWSunDir", dir); var low = s * Max(0, dir.y) + up; Shader.SetGlobalVector("_PWBounce", ground * low); Shader.SetGlobalVector("_PWRoadUp", new Color(.118f, .118f, .12f) * low); Shader.SetGlobalVector("_PWHor", hor);
            // like any camera, ours sets its white by the light that falls on the ground, though not fully: evening stays a little golden
            float l = low.r * .3f + low.g * .6f + low.b * .1f, much = night || hor == Color.black ? 0 : .6f; Shader.SetGlobalVector("_PWWhite", new Color(Pow(l / Max(low.r, 1e-3f), much), Pow(l / Max(low.g, 1e-3f), much), Pow(l / Max(low.b, 1e-3f), much))); Shader.SetGlobalVector("_PWHorSun", horSun);
            Shader.SetGlobalVector("_PWFog", new Vector4(from, Film.Rich && !wet ? .7f / far : 1 / far, exp, wet ? 1 : 0)); Shader.SetGlobalVector("_PWView", new Vector4(Cos(yaw), Sin(yaw), Hdr ? 1 : 0, trees)); Shader.SetGlobalFloat("_PWNight", night ? 1 : 0); Shader.SetGlobalFloat("_PWOver", night || hor == Color.black ? 1.5f : Max(1.5f, (Max(s.r, Max(s.g, s.b)) + Max(up.r, Max(up.g, up.b))) * exp * .95f));       // the lens: by day a white wall in the full sun does not glow yet
            Shader.SetGlobalVector("_PWBlur", Vector4.zero);
            sun.transform.rotation = Quaternion.LookRotation(-dir); sun.shadows = LightShadows.Soft; sun.intensity = 1;
        }
        /// <summary>the picture goes through bloom and tone mapping afterwards, instead of being finished in the shaders</summary>
        public static bool Hdr;
        static Vector3 Compass(float deg, float up) { float a = deg * Deg2Rad, e = up * Deg2Rad; return new Vector3(-Sin(a) * Cos(e), Sin(e), -Cos(a) * Cos(e)); }       // Unity's x runs west and z south on our maps

        public static void Circuit(Track t, bool wet)
        {
            Init(); var g = t.sky.sandy == 1 ? new Color(.30f, .24f, .16f) : t.sky.urban == 1 ? new Color(.15f, .15f, .15f) : new Color(.085f, .10f, .05f); bool dusk = t.sky.dusk == 1; var of = Of.TryGetValue(t.info.id, out var o) ? o : ("fair", 235, 3, 1);
            if (t.night && !dusk)
            {   // floodlit: a black sky with the glow of the city along the horizon, and rows of lamps mirrored in everything that shines
                // the haze over a city is lit from below by street lamps: a dull warm glow
                Color top = new Color(.0034f, .004f, .0062f), glow = t.info.id switch { "lvg" => new Color(.047f, .034f, .023f), "sgp" => new Color(.039f, .031f, .0235f), "sau" => new Color(.024f, .02f, .0165f), _ => new Color(.021f, .0175f, .014f) }; var lampDir = new Vector3[18]; for (int i = 0; i < 18; i++) lampDir[i] = Compass(i * 20 + (i % 3) * 5, 13 + i * 7 % 17);
                var sh = Make("night-" + t.info.id, (d, r) =>
                {
                    float y = Max(0, d.y); var c = Color.Lerp(glow, top, 1 - Exp(-y * 7 / (1 + r))); float w = .022f + r * .5f, k = (Film.Rich ? 7 : 26) * .022f * .022f / (w * w); foreach (var l in lampDir) { float q = (d - l).sqrMagnitude / (w * w); if (q < 12) c += new Color(1, .96f, .9f) * (k * Exp(-q)); } return c;
                });
                for (int i = 0; i < 27; i++) sh[i] *= 1; sh[0] += .26f * 3.5f * .5f; sh[1] += .28f * 3.5f * .5f; sh[2] += .32f * 3.5f * .5f;      // light thrown back by walls, stands and haze
                var hz = Color.Lerp(top, glow, .8f) + new Color(.012f, .012f, .014f); if (Film.Rich) hz *= .5f; Set(new Color(1.02f, 1.02f, 1), new Vector3(-40, 90, 25).normalized, g, hz, hz, 90, wet ? 500 : 1500, 1.35f, 0, 0, sh, wet, true);
                skyMat.SetFloat("_Night", 1); Shader.SetGlobalVector("_PWCloud", Vector4.zero); skyMat.SetVector("_Glow", glow); skyMat.SetVector("_Top", top); var m = Compass(205, 34); skyMat.SetVector("_Moon", new Vector4(m.x, m.y, m.z, wet ? 0 : 1));
            }
            else
            {
                var id = wet && !dusk ? "rain" : of.Item1; var s = Array.Find(all.skies, q => q.id == id); Photo(id); float az = Atan2(s.dir[0], s.dir[2]), el = Asin(Clamp(s.dir[1], -1, 1)) * Rad2Deg; var dir = Compass(of.Item2, el); float yaw = Atan2(dir.x, dir.z) - az;
                int at = (int)((az / (2 * PI) + .5f) * 8) & 7; Color near = (C(s.fog, at * 3) * 2 + C(s.fog, (at + 1) % 8 * 3) + C(s.fog, (at + 7) % 8 * 3)) / 4, away = (C(s.fog, (at + 4) % 8 * 3) * 2 + C(s.fog, (at + 3) % 8 * 3) + C(s.fog, (at + 5) % 8 * 3)) / 4; var sc = C(s.sun);
                if (dusk) { sc = new Color(1, .97f, .92f) * .85f; dir = new Vector3(-40, 90, 25).normalized; }        // the floodlights are already on
                Set(sc, dir, g, away, near, 60, (wet ? .42f : of.Item3) * 1000, of.Item4 * (wet ? 1.7f : dusk ? 1.3f : 1.05f), yaw, t.sky.sandy == 1 ? .02f : .075f, s.sh, wet, t.night);
                skyMat.SetFloat("_Night", 0); Shader.SetGlobalVector("_PWCloud", new Vector4(.008f, .003f, 0, wet || dusk ? 0 : id switch { "clouds" => .6f, "fair" => .45f, "summer" => .35f, _ => 0 })); skyMat.SetTexture("_Pic", Resources.Load<Texture2D>("sky/" + id));
            }
            RenderSettings.skybox = skyMat; Pools(t, Film.Rich && t.night && !dusk); Shader.SetGlobalVector("_PWFloodLook", dusk ? new Vector4(1, .93f, .84f, Pow(95, -4)) : new Vector4(.55f, .52f, .48f, Pow(170, -4))); hole = !t.night && Shader.GetGlobalVector("_PWPoolAt").z > 0; warm = 20; Film.Look(t.night || hole); Lens.Begin(t.night && !dusk);
        }
        /// <summary>the menus: a dark studio with soft boxes over and beside the car</summary>
        public static void Studio()
        {
            Shader.SetGlobalVector("_PWPoolAt", Vector4.zero); Init(); float Box(Vector3 d, Vector3 c, Vector3 along, float half, float width, float r) { c.Normalize(); along.Normalize(); var side = Vector3.Cross(c, along); float z = Vector3.Dot(d, c); if (z < .05f) return 0; float x = Abs(Vector3.Dot(d, along)) / z, y = Abs(Vector3.Dot(d, side)) / z, s = .03f + r * .7f; return Clamp01((half + s - x) / (2 * s)) * Clamp01((width + s - y) / (2 * s)) / (1 + r * 2); }
            var sh = Make("studio", (d, r) =>
            {
                float k = .012f + .03f * Max(0, d.y); var c = new Color(k, k, k * 1.15f);
                c += new Color(1, 1, 1) * (5 * Box(d, new Vector3(0, 1, .35f), Vector3.right, 2.2f, .22f, r)); c += new Color(.9f, .95f, 1) * (3.2f * Box(d, new Vector3(0, .62f, -1), Vector3.right, 1.6f, .10f, r));
                c += new Color(1, .97f, .92f) * (3.4f * Box(d, new Vector3(-1, .42f, .55f), Vector3.up, .5f, .20f, r)); c += new Color(1, .10f, .06f) * (3 * Box(d, new Vector3(1, .30f, -.35f), Vector3.up, .5f, .16f, r)); c += new Color(.8f, .9f, 1) * (1.6f * Box(d, new Vector3(.35f, .12f, 1), Vector3.right, 1.1f, .035f, r)); return c;
            });
            Set(new Color(1.1f, 1.08f, 1.04f), new Vector3(-.35f, .8f, .5f).normalized, new Color(.05f, .05f, .055f), Color.black, Color.black, 1e5f, 1e5f, 1.4f, 0, 0, sh, false, false); RenderSettings.skybox = null;
        }
        static readonly Vector4[] near = new Vector4[4], many = new Vector4[8]; static Texture2D pool; static readonly int Floods = Shader.PropertyToID("_PWFloods");
        /// <summary>the same map for a tunnel by day: x how much daylight gets that far, y the light of its lamps, z how high the roof is</summary>
        static void Indoors(Track t)
        {
            const int S = 512; int a = t.town.from, b = t.town.to; float x0 = 1e9f, x1 = -1e9f, z0 = 1e9f, z1 = -1e9f; for (int i = a; i <= b; i++) { int j = t.W(i); x0 = Min(x0, -t.px[j]); x1 = Max(x1, -t.px[j]); z0 = Min(z0, t.pz[j]); z1 = Max(z1, t.pz[j]); } x0 -= 30; x1 += 30; z0 -= 30; z1 += 30;
            var px = new ushort[S * S * 4]; for (int y = 0; y < S; y++) for (int x = 0; x < S; x++)
            {
                float wx = x0 + (x + .5f) * (x1 - x0) / S, wz = z0 + (y + .5f) * (z1 - z0) / S, near = 1e9f; int best = a; for (int i = a; i <= b; i++) { int j = t.W(i); float dx = wx + t.px[j], dz = wz - t.pz[j], q = dx * dx + dz * dz; if (q < near) { near = q; best = i; } }
                int k = t.W(best); float ox = -wx - t.px[k], oz = wz - t.pz[k], side = Abs(ox * t.nx[k] + oz * t.nz[k]), along = ox * t.tx[k] + oz * t.tz[k], s = (best - a) * t.ds + along, deep = Min(s, (b - a) * t.ds - s), open = side > t.halfW + 2.6f || deep < 0 ? 1 : .015f + .985f * Exp(-deep / 9), beat = (s / t.ds % 3) / 3, lamp = Exp(-Pow(Abs(beat - .5f) * 2 * 1.5f, 2)); int o = (y * S + x) * 4;
                px[o] = FloatToHalf(open); px[o + 1] = FloatToHalf(.45f + .55f * lamp); px[o + 2] = FloatToHalf(t.ty[k] + 9.3f); px[o + 3] = 15360;
            }
            if (!hall) hall = new Texture2D(S, S, TextureFormat.RGBAHalf, false, true) { name = "tunnel", wrapMode = TextureWrapMode.Clamp, hideFlags = HideFlags.DontUnloadUnusedAsset }; hall.SetPixelData(px, 0); hall.Apply(false, false); Shader.SetGlobalTexture("_PWPool", hall); Shader.SetGlobalVector("_PWPoolAt", new Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)));
        }
        static Texture2D hall;
        /// <summary>the best graphics on a PC at night: where the light of the masts along the track and of the street lamps beyond it falls (Pool in PWCommon.hlsl)</summary>
        static void Pools(Track t, bool on)
        {
            if (!on) { if (Film.Rich && t.town != null && t.town.to >= 0) Indoors(t); else Shader.SetGlobalVector("_PWPoolAt", Vector4.zero); return; }
            const int S = 1024; int n = t.floods.Length / 3; float x0 = 1e9f, x1 = -1e9f, z0 = 1e9f, z1 = -1e9f; for (int i = 0; i < n; i++) { float x = -t.floods[i * 3], z = t.floods[i * 3 + 1]; x0 = Min(x0, x); x1 = Max(x1, x); z0 = Min(z0, z); z1 = Max(z1, z); }
            x0 -= 260; x1 += 260; z0 -= 260; z1 += 260; float sx = (x1 - x0) / S, sz = (z1 - z0) / S; var lit = new float[S * S]; var warm = new float[S * S]; var high = new float[S * S]; var sum = new float[S * S];
            void Drop(float x, float z, float reach, Action<int, float, float> f) { int a = Max(0, (int)((x - reach - x0) / sx)), b = Min(S - 1, (int)((x + reach - x0) / sx)), c = Max(0, (int)((z - reach - z0) / sz)), e = Min(S - 1, (int)((z + reach - z0) / sz)); for (int j = c; j <= e; j++) for (int i = a; i <= b; i++) f(j * S + i, x0 + (i + .5f) * sx - x, z0 + (j + .5f) * sz - z); }
            for (int k = 0; k < n; k++)
            {   // a mast stands beside the track and is aimed across it
                int at = (int)t.floods[k * 3 + 2]; float cx = Lerp(-t.px[at], -t.floods[k * 3], .25f), cz = Lerp(t.pz[at], t.floods[k * 3 + 1], .25f), tx = -t.tx[at], tz = t.tz[at], h = t.pe[at];
                Drop(cx, cz, 150, (o, dx, dz) => { float al = dx * tx + dz * tz, ac = dx * tz - dz * tx, q = al * al / 625 + ac * ac / 400, r = al * al / 2700 + ac * ac / 1100; lit[o] += 1.06f * Exp(-q) + .29f * Exp(-r); float w = 1 / (100 + al * al + ac * ac); w *= w; high[o] += h * w; sum[o] += w; });
            }
            if (t.sky.urban == 1)
            {   // the town beyond: a street lamp here and there, in the warm light most of them still have
                var rnd = new System.Random(7); for (float z = z0; z < z1; z += 34) for (float x = x0; x < x1; x += 34) { float lx = x + (float)rnd.NextDouble() * 26, lz = z + (float)rnd.NextDouble() * 26, p = .16f + .30f * (float)rnd.NextDouble(); if (rnd.NextDouble() < .25) continue; Drop(lx, lz, 40, (o, dx, dz) => { float e = p * Exp(-(dx * dx + dz * dz) / 170); if (lit[o] < .25f || warm[o] > 0) { lit[o] += e; warm[o] += e; } }); }
            }
            float floor = t.sky.urban == 1 ? .055f : .035f; var px = new ushort[S * S * 4]; for (int o = 0; o < S * S; o++) { float l = lit[o] + floor; px[o * 4] = FloatToHalf(l); px[o * 4 + 1] = FloatToHalf(Clamp01(warm[o] / l) * .8f); px[o * 4 + 2] = FloatToHalf(sum[o] > 0 ? high[o] / sum[o] : t.pe[0]); px[o * 4 + 3] = 15360; }
            if (!pool) pool = new Texture2D(S, S, TextureFormat.RGBAHalf, false, true) { name = "pools", wrapMode = TextureWrapMode.Clamp, hideFlags = HideFlags.DontUnloadUnusedAsset }; pool.SetPixelData(px, 0); pool.Apply(false, false); Shader.SetGlobalTexture("_PWPool", pool); Shader.SetGlobalVector("_PWPoolAt", new Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)));
        }
        static bool hole; static int warm;
        public static void Lamps(Track t, int idx)
        {
            if (hole && !Film.On && --warm < 0)
            {   // Monaco on a phone: only near the tunnel do the shaders need to know it. For the first pictures of a race they do, so that they are ready when it comes
                int into = t.W(idx - t.town.from + (int)(450 / t.ds)); bool near = into < t.town.to - t.town.from + (int)(500 / t.ds); if (near != Film.Dark) Film.Look(near);
            }
            if (!t.night) return; int n = t.floods.Length / 3; var best = new float[] { 1e9f, 1e9f, 1e9f, 1e9f };
            for (int i = 0; i < n; i++)
            {
                int at = (int)t.floods[i * 3 + 2]; float d = t.W(at - idx); if (d > t.N / 2f) d = (t.N - d) * 1.6f;
                for (int k = 0; k < 4; k++) if (d < best[k]) { for (int q = 3; q > k; q--) { best[q] = best[q - 1]; near[q] = near[q - 1]; } best[k] = d; var p = U.V(t.floods[i * 3], t.pe[at] + 18, t.floods[i * 3 + 1]); near[k] = new Vector4(p.x, p.y, p.z, 480 / PI); break; }
            }
            Shader.SetGlobalVectorArray(Flood, near); if (!Film.Rich) return; if (!Film.On && t.sky.dusk == 1) { for (int i = 0; i < 4; i++) many[i + 2] = near[i]; Shader.SetGlobalVectorArray(Floods, many); return; }
            // the masts around the car, more of them ahead than behind
            int first = 0; float least = 1e9f; for (int i = 0; i < n; i++) { float d = t.W((int)t.floods[i * 3 + 2] - idx); if (d < least) { least = d; first = i; } }
            for (int k = 0; k < 8; k++) { int i = ((first + k - 3) % n + n) % n, at = (int)t.floods[i * 3 + 2]; var p = U.V(t.floods[i * 3], t.pe[at] + 18, t.floods[i * 3 + 1]); many[k] = new Vector4(p.x, p.y, p.z, 480 / PI); } Shader.SetGlobalVectorArray(Floods, many);
        }
    }
}
