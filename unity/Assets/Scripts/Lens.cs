using UnityEngine;
using UnityEngine.Experimental.Rendering;
using UnityEngine.Rendering;
using UnityEngine.Rendering.RenderGraphModule;
using UnityEngine.Rendering.Universal;

namespace Pitwall
{
    /// <summary>What a real lens does to very bright things: lamps, sparks and the sun on wet paint glow a little beyond their edges. Works on a quarter-size copy, so it costs little.</summary>
    public class Lens : ScriptableRenderPass
    {
        class Data { public TextureHandle from, spill; public Material m; public int pass; }
        static Lens I; public static bool On; readonly Material m; static readonly int Spill = Shader.PropertyToID("_Spill"), Source = Shader.PropertyToID("_BlitTexture"); readonly TextureHandle[] step = new TextureHandle[5];
        Lens() { m = new Material(Resources.Load<Shader>("shaders/PWLens")) { hideFlags = HideFlags.DontUnloadUnusedAsset }; m.SetFloat("_Power", .16f); renderPassEvent = RenderPassEvent.AfterRenderingTransparents; requiresIntermediateTexture = true; }
        public static void Hook(Camera cam)
        {
            if (I != null) return; I = new Lens(); field = RTHandles.Alloc(16, 9, colorFormat: GraphicsFormat.R8G8B8A8_SRGB, name: "_PWMeter"); RenderPipelineManager.endCameraRendering += (_, c) => { if (!taken || c != cam) return; taken = false; busy = true; int at = Time.frameCount; AsyncGPUReadback.Request(field.rt, 0, TextureFormat.RGBA32, q => Read(q, at)); }; void Add(ScriptableRenderContext _, Camera c) { if (On && c == cam && c.cullingMask != 0) c.GetUniversalAdditionalCameraData().scriptableRenderer.EnqueuePass(I); }
            RenderPipelineManager.beginCameraRendering += Add; Application.quitting += () => { On = false; RenderPipelineManager.beginCameraRendering -= Add; };
        }
        // ---------- the blur of speed on a phone ----------
        /// <summary>on at the phone's best level</summary>
        public static bool Swift, Watch = true; static bool moves; static Vector3 wasAt, wasF, wasR, wasU; static readonly Vector4[] cars = new Vector4[6]; static readonly float[] far = new float[6];
        static readonly int LF = Shader.PropertyToID("_LensF"), LR = Shader.PropertyToID("_LensR"), LU = Shader.PropertyToID("_LensU"), WF = Shader.PropertyToID("_WasF"), WR = Shader.PropertyToID("_WasR"), WU = Shader.PropertyToID("_WasU"), Move = Shader.PropertyToID("_LensMove"), Walls = Shader.PropertyToID("_LensWall"), Cars = Shader.PropertyToID("_LensCars");
        /// <summary>once a frame, when the camera is in its place. mode as in Race.Look; ride: metres the car covers while the shutter is open, when time stands still</summary>
        public static void Speed(Camera cam, Race r, float dt, int mode, Vector3 ride, bool cut)
        {
            if (I == null) return; var t = cam.transform; float ty = Mathf.Tan(cam.fieldOfView * .5f * Mathf.Deg2Rad), tx = ty * cam.aspect; Vector3 at = t.position, f = t.forward, x = t.right, y = t.up; bool still = ride != Vector3.zero;
            moves = Swift && !(mode is 2 or 3) && (still || dt >= 1e-4f && !cut); if (!moves) I.m.SetVector(Move, Vector4.zero);
            else
            {
                var s = r.sim; var T = r.track; var c = U.V(s.car.x, s.carY + .5f, s.car.z); int i = s.idx; var n = U.V(T.nx[i], 0, T.nz[i]); float lat = Vector3.Dot(at - U.V(T.px[i], 0, T.pz[i]), n), high = Mathf.Max(.3f, at.y - T.ty[i]); bool beside = mode is 4 or 5;
                I.m.SetVector(LF, new Vector4(f.x, f.y, f.z, high)); I.m.SetVector(LR, x * tx); I.m.SetVector(LU, y * ty); I.m.SetVector(WF, still ? f : wasF); I.m.SetVector(WR, (still ? x : wasR) / tx); I.m.SetVector(WU, (still ? y : wasU) / ty);
                I.m.SetVector(Walls, beside ? new Vector4(0, 0, 1, 1) : new Vector4(n.x, n.z, Mathf.Max(1, T.Wall(i, true) - lat), Mathf.Max(1, T.Wall(i, false) + lat)));
                var go = still ? mode == 4 ? Vector3.zero : ride : at - wasAt; I.m.SetVector(Move, new Vector4(go.x, go.y, go.z, still ? 1 : Mathf.Min(1, 1 / 150f / dt)));
                for (int k = 0; k < 6; k++) { cars[k] = new Vector4(-9, -9, 1, 1); far[k] = 1e9f; } float wide = beside ? 1.25f : 1.15f;
                void One(Vector3 p, float h, float bias)
                {
                    float d = (p - at).sqrMagnitude * bias; if (d >= far[5] || d > 160 * 160) return; Vector3 a = U.V(Mathf.Sin(h), 0, Mathf.Cos(h)), b = new Vector3(a.z, 0, -a.x); float x0 = 9, x1 = -9, y0 = 9, y1 = -9;
                    for (int e = 0; e < 8; e++) { var q = p + a * ((e & 1) == 0 ? 2.7f : -2.7f) + b * ((e & 2) == 0 ? 1 : -1) + Vector3.up * ((e & 4) == 0 ? .55f : -.5f) - at; float z = Vector3.Dot(q, f); if (z < .4f) return; float u = Vector3.Dot(q, x) / z / tx * .5f + .5f, v = Vector3.Dot(q, y) / z / ty * .5f + .5f; x0 = Mathf.Min(x0, u); x1 = Mathf.Max(x1, u); y0 = Mathf.Min(y0, v); y1 = Mathf.Max(y1, v); }
                    int w = 5; while (w > 0 && far[w - 1] > d) { far[w] = far[w - 1]; cars[w] = cars[w - 1]; w--; } far[w] = d; cars[w] = new Vector4((x0 + x1) / 2, (y0 + y1) / 2, 2 / (x1 - x0) / wide, 2 / (y1 - y0) / wide);
                }
                if (mode == 1) { cars[0] = new Vector4(.5f, .02f, 1 / .34f, 1 / .50f); far[0] = 0; } else One(c, s.car.h, 0); if (s.rivals != null) foreach (var q in s.rivals.cars) if (!q.gone) One(q.pos + Vector3.up * .5f, q.heading, 1); I.m.SetVectorArray(Cars, cars);
            }
            wasAt = at; wasF = f; wasR = x; wasU = y;
        }
        // ---------- a phone's exposure ----------
        /// <summary>The film colours of a phone (Film in PWCommon) need an exposure that follows the light, as on a PC (PWFilm.shader, step 6). A tiny copy of the picture comes back from the graphics chip about ten times a second;
        /// from it follows how bright the scene is on average.</summary>
        static RTHandle field; static bool taken, busy; static float seen, now, next, fresh; static bool night, lit; static int cut; static float[] back; static readonly int Expose = Shader.PropertyToID("_PWExpose");
        /// <summary>at the start of a race on a phone</summary>
        public static void Begin(bool dark) { night = dark; lit = Film.Rich && !Film.On; if (I != null) I.m.SetFloat("_Power", lit ? .09f : .16f); seen = now = dark ? -3.6f : -2.35f; cut = Time.frameCount; fresh = 1; busy = taken = false; if (lit) Set(); }
        static readonly int Gain = Shader.PropertyToID("_PWGain"), White = Shader.PropertyToID("_PWWhite"), Fog = Shader.PropertyToID("_PWFog");
        static void Set() { float e = Exposure; Shader.SetGlobalFloat(Expose, e); Shader.SetGlobalVector(Gain, Shader.GetGlobalVector(White) * (Shader.GetGlobalVector(Fog).z * e)); }
        static float Exposure { get { float ev = -2.35f - seen; ev = night ? Mathf.Clamp(ev * .35f, -.5f, .35f) - 1.10f : Mathf.Clamp(ev * .62f, -1, 1.35f); return 1.62f * Mathf.Pow(2, ev); } }
        /// <summary>once a frame during a race</summary>
        public static void Meter(float dt)
        {
            if (!lit) return; if (Film.Cut) { Film.Cut = false; cut = Time.frameCount; fresh = .5f; next = 0; } fresh -= dt; seen = Mathf.Lerp(seen, now, 1 - Mathf.Exp(-dt * (fresh > 0 ? 12 : now > seen ? 2.6f : 1.5f))); Set();
        }
        /// <summary>the film curve backwards: how much light a grey of the finished picture stands for</summary>
        static float Undo(float y)
        {
            if (back == null)
            {
                back = new float[257]; for (int i = 0; i <= 256; i++) { float lo = -13, hi = 4, to = i / 256f; for (int k = 0; k < 24; k++) { float m = (lo + hi) / 2, x = Mathf.Clamp01((m + 12.47393f) / 16.5f); x = Mathf.Max(0, x * (-.33465f + x * (5.7856f + x * (-32.18725f + x * (80.28154f + x * (-80.12545f + x * 27.57775f)))))); x = Mathf.Min(1, x); if (x * x * (.5993f + x * (.6910f - .2903f * x)) < to) lo = m; else hi = m; } back[i] = Mathf.Pow(2, lo); }
            }
            return back[Mathf.Clamp((int)(y * 256 + .5f), 0, 256)];
        }
        static void Read(AsyncGPUReadbackRequest q, int at)
        {
            busy = false; next = Time.unscaledTime + (fresh > 0 ? 0 : .1f); if (q.hasError || !lit || at <= cut + 1) return; var px = q.GetData<Color32>(); float s = 0, all = 0, e = Shader.GetGlobalFloat(Expose);
            for (int y = 0; y < 9; y++) for (int x = 0; x < 16; x++) { var c = ((Color)px[y * 16 + x]).linear; float ex = ((x + .5f) / 16 - .5f) * 1.3f, ey = ((y + .5f) / 9 - .58f) * 2, w = Mathf.Exp(-(ex * ex + ey * ey) * 2.2f), l = Undo(c.r * .2126f + c.g * .7152f + c.b * .0722f) / e; s += Mathf.Log(Mathf.Clamp(l, .01f, 6), 2) * w; all += w; }
            now = s / all;
        }
        void Draw(RenderGraph g, TextureHandle from, TextureHandle to, int pass, TextureHandle spill = default)
        {
            using var b = g.AddRasterRenderPass<Data>("Lens " + pass, out var d); d.from = from; d.spill = spill; d.m = m; d.pass = pass; b.UseTexture(from); if (pass is 3 or 5) { b.UseTexture(spill); b.AllowGlobalStateModification(true); } b.SetRenderAttachment(to, 0, pass == 2 ? AccessFlags.ReadWrite : AccessFlags.WriteAll);
            b.SetRenderFunc(static (Data d, RasterGraphContext c) => { if (d.pass is 3 or 5) c.cmd.SetGlobalTexture(Spill, d.spill); if (d.pass == 5) { c.cmd.SetGlobalTexture(Source, d.from); c.cmd.DrawProcedural(Matrix4x4.identity, d.m, 5, MeshTopology.Triangles, 6 * 48 * 22); } else Blitter.BlitTexture(c.cmd, d.from, new Vector4(1, 1, 0, 0), d.m, d.pass); });
        }
        public override void RecordRenderGraph(RenderGraph g, ContextContainer f)
        {
            var r = f.Get<UniversalResourceData>(); if (r.isActiveTargetBackBuffer) return; var d = f.Get<UniversalCameraData>().cameraTargetDescriptor; d.msaaSamples = 1; d.depthStencilFormat = GraphicsFormat.None; int w = d.width, h = d.height; var full = d; d.graphicsFormat = GraphicsFormat.B10G11R11_UFloatPack32; int n = 0;
            for (int k = 2; n < step.Length && h >> k > 6; k++) { d.width = w >> k; d.height = h >> k; step[n++] = UniversalRenderer.CreateRenderGraphTexture(g, d, "_PWSpill" + n, false, FilterMode.Bilinear); }
            if (n < 2) return; Draw(g, r.activeColorTexture, step[0], 0); for (int k = 1; k < n; k++) Draw(g, step[k - 1], step[k], 1); for (int k = n - 1; k > 0; k--) Draw(g, step[k], step[k - 1], 2);
            var to = UniversalRenderer.CreateRenderGraphTexture(g, full, "_PWLens", false, FilterMode.Bilinear); Draw(g, r.activeColorTexture, to, moves ? 5 : 3, step[0]); if (lit && Watch && !busy && !taken && Time.unscaledTime >= next) { taken = true; Draw(g, r.activeColorTexture, g.ImportTexture(field), 4); } r.cameraColor = to;
        }
    }
}
