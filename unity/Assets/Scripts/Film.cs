using UnityEngine;
using UnityEngine.Experimental.Rendering;
using UnityEngine.Rendering;
using UnityEngine.Rendering.RenderGraphModule;
using UnityEngine.Rendering.Universal;

namespace Pitwall
{
    /// <summary>The best graphics on a PC. The other shaders hand over the light as it is; here come soft shade where things stand close together, the blur of speed, the lens, an exposure
    /// that follows the light, and the colours of film (PWFilm.shader). A second small camera at the car films what stands around it, for the paint to mirror. Phones do all this in one step (PWCommon, Lens.cs).</summary>
    public static class Film
    {
        /// <summary>the best graphics level on a PC, while racing</summary>
        public static bool On { get; private set; }
        /// <summary>the richer scenery: at the best level on a PC, and on a phone from Balanced on (houses with their own fronts, balconies and shops, moored boats, a dark tunnel, pools of light at night, worn lawns)</summary>
        public static bool Rich { get; private set; }
        /// <summary>the camera has jumped: nothing of the last picture counts</summary>
        public static bool Cut = true;
        /// <summary>metres the car covers while the shutter is open, when time stands still (photos)</summary>
        public static Vector3 Ride;
        /// <summary>glow of the lens, exposure, contrast, colour</summary>
        public static Vector4 Grade = new(.045f, 1.62f, 1.30f, 1.24f);
        const int Own = 10, Side = 384; static int Id(string s) => Shader.PropertyToID(s);
        static readonly int Screen_ = Id("_PWScreen"), Glow = Id("_PWGlow"), LightNow = Id("_PWLight"), WasLight = Id("_PWWasLight"), Past = Id("_PWPast"), PastSoft = Id("_PWPastSoft"), Face = Id("_PWFace"), Near = Id("_PWNear"), NearAt = Id("_PWNearAt"), Fine = Id("_PWFine"), RichId = Id("_PWRich"),
            InvVP = Id("_PWInvVP"), NowVP = Id("_PWNowVP"), WasVP = Id("_PWWasVP"), Ray = Id("_PWRay"), SunView = Id("_PWSunView"), RideId = Id("_PWRide"), CutId = Id("_PWCut"), GradeId = Id("_PWGrade"), FocusId = Id("_PWFocus");
        static Material m; static Shade shade; static Develop develop; static Camera main, eye; static RenderTexture face, cube; static int side; static RTHandle past, soft; static readonly RTHandle[] light = new RTHandle[2]; static int turn; static Matrix4x4 vp, was; static bool wet, focus;

        public static void Hook(Camera cam)
        {
            if (m || !Desk.On) return; main = cam; m = new Material(Resources.Load<Shader>("shaders/PWFilm")) { hideFlags = HideFlags.DontUnloadUnusedAsset }; shade = new Shade(); develop = new Develop(); for (int i = 0; i < 2; i++) light[i] = RTHandles.Alloc(1, 1, colorFormat: GraphicsFormat.R32_SFloat, name: "_PWLight" + i);
            RenderPipelineManager.beginCameraRendering += Begin; RenderPipelineManager.endCameraRendering += End; Application.quitting += () => { On = false; RenderPipelineManager.beginCameraRendering -= Begin; RenderPipelineManager.endCameraRendering -= End; };
        }
        /// <summary>which of its shaders a phone draws with (PWCommon.hlsl): the plain ones, the rich ones, or the rich ones that also know lamps and tunnels</summary>
        public static bool Dark { get; private set; }
        public static void Look(bool dark, bool on = true)
        {
            Dark = dark;
#if UNITY_ANDROID || UNITY_IOS
            Set("PW_RICH", on && Rich && !dark); Set("PW_RICH_DARK", on && Rich && dark); static void Set(string k, bool on) { if (on) Shader.EnableKeyword(k); else Shader.DisableKeyword(k); }
#endif
        }
        public static void Use(bool on, UniversalRenderPipelineAsset pipe, bool rich = false)
        {
            Rich = on || rich; Look(false); Shader.SetGlobalFloat(RichId, rich && !on ? 1 : 0); Shader.SetGlobalFloat("_PWExpose", 0); if (!m) return; On = on; Air.Hdr = on; Cut = true; pipe.supportsHDR = on; pipe.hdrColorBufferPrecision = HDRColorBufferPrecision._64Bits; main.allowHDR = on; Shader.SetGlobalFloat(Fine, 0);
            if (!on) { if (eye) eye.enabled = false; Shader.SetGlobalVector(NearAt, Vector4.zero); return; }
            if (eye) { eye.enabled = true; return; }
            face = new RenderTexture(Side, Side, 24, GraphicsFormat.R16G16B16A16_SFloat) { name = "face" }; cube = new RenderTexture(Side, Side, 0, GraphicsFormat.R16G16B16A16_SFloat) { name = "around", dimension = TextureDimension.Cube, useMipMap = true, autoGenerateMips = false, filterMode = FilterMode.Trilinear }; cube.Create();
            var o = new GameObject("Mirror camera"); Object.DontDestroyOnLoad(o); eye = o.AddComponent<Camera>(); eye.targetTexture = face; eye.fieldOfView = 90; eye.aspect = 1; eye.nearClipPlane = .4f; eye.farClipPlane = 420; eye.depth = -20; eye.allowHDR = true; eye.allowMSAA = false; eye.clearFlags = CameraClearFlags.SolidColor; eye.backgroundColor = Color.clear; eye.cullingMask = ~(1 << Own);
            var u = eye.GetUniversalAdditionalCameraData(); u.renderShadows = false; u.renderPostProcessing = false; u.requiresDepthOption = CameraOverrideOption.Off; u.requiresColorOption = CameraOverrideOption.Off; Shader.SetGlobalTexture(Near, cube);
        }
        /// <summary>the player's own car is not in its own reflection</summary>
        public static void Hide(GameObject car) { foreach (var t in car.GetComponentsInChildren<Transform>(true)) t.gameObject.layer = Own; }
        /// <summary>once a frame, when the camera and the car are in their places</summary>
        public static void Frame(Vector3 car, float dt, bool rain)
        {
            if (!On) return; wet = rain; var p = GL.GetGPUProjectionMatrix(main.projectionMatrix, false); var w = main.worldToCameraMatrix; was = Cut ? p * w : vp; vp = p * w; Shader.SetGlobalMatrix(InvVP, vp.inverse); Shader.SetGlobalMatrix(NowVP, vp); Shader.SetGlobalMatrix(WasVP, was);
            Shader.SetGlobalVector(Ray, new Vector4(1 / main.projectionMatrix.m00, 1 / main.projectionMatrix.m11, main.projectionMatrix.m00, main.projectionMatrix.m11)); var s = w.MultiplyVector(Shader.GetGlobalVector("_PWSunDir")); Shader.SetGlobalVector(SunView, new Vector4(s.x, s.y, -s.z, Shader.GetGlobalFloat("_PWNight") > .5f ? 0 : 1));
            {   // the TV cameras have long lenses with a wide opening (f/2): sharp is what lies as far away as the car. Lenses as short as the driving views are sharp all over
                float half = Mathf.Tan(main.fieldOfView * .5f * Mathf.Deg2Rad), lens = .012f / half, far = Vector3.Dot(car + Vector3.up * .5f - main.transform.position, main.transform.forward), px = far > 1 ? lens * lens / 2 / Mathf.Max(.1f, far - lens) / .024f * main.pixelHeight : 0; focus = px > 1.1f; Shader.SetGlobalVector(FocusId, new Vector4(far, px, Mathf.Min(px * 1.5f, 16), 0));
            }
            bool still = Ride != Vector3.zero; Shader.SetGlobalVector(RideId, Ride); Shader.SetGlobalVector(CutId, new Vector4(Cut ? 1 : 0, Time.unscaledDeltaTime, still ? 1 : dt > 1e-4f ? Mathf.Min(1, 1 / 170f / dt) : 0, Time.frameCount % 64)); Shader.SetGlobalVector(GradeId, Grade); Cut = false;      // the shutter is open for 1/95 s
            // the road below comes from the light on it; up, ahead, back and to the sides take turns, two sides change slowest
            int[] order = { 0, 1, 4, 5, 2 }; side = order[Time.frameCount % 5]; var (f, u) = side switch { 0 => (Vector3.right, Vector3.up), 1 => (Vector3.left, Vector3.up), 2 => (Vector3.up, Vector3.back), 4 => (Vector3.forward, Vector3.up), _ => (Vector3.back, Vector3.up) }; var at = car + Vector3.up * .7f; eye.transform.SetPositionAndRotation(at, Quaternion.LookRotation(f, u)); Shader.SetGlobalVector(NearAt, new Vector4(at.x, at.y, at.z, 1));
        }
        static void Begin(ScriptableRenderContext _, Camera c)
        {
            bool mine = On && c == main && c.cullingMask != 0; Shader.SetGlobalFloat(Fine, mine ? 1 : 0); if (On) Shader.SetGlobalFloat(RichId, mine ? 1 : 0); if (!mine) return; var r = c.GetUniversalAdditionalCameraData().scriptableRenderer; r.EnqueuePass(shade); r.EnqueuePass(develop);
        }
        static void End(ScriptableRenderContext ctx, Camera c)
        {
            if (!On || c != eye) return; var b = CommandBufferPool.Get("Around the car"); b.SetGlobalTexture(Face, face); b.SetRenderTarget(cube, 0, (CubemapFace)side); b.DrawProcedural(Matrix4x4.identity, m, 9, MeshTopology.Triangles, 3); if (side == 5 || side == 2) b.GenerateMips(cube); ctx.ExecuteCommandBuffer(b); ctx.Submit(); CommandBufferPool.Release(b);
        }

        class Data { public TextureHandle from, a, b; public int ia, ib, pass; }
        static void Step(RenderGraph g, string name, TextureHandle from, TextureHandle to, int pass, int ia = 0, TextureHandle a = default, int ib = 0, TextureHandle b = default, int after = 0)
        {
            using var r = g.AddRasterRenderPass<Data>(name, out var d); d.from = from; d.a = a; d.b = b; d.ia = ia; d.ib = ib; d.pass = pass; r.UseTexture(from); if (a.IsValid()) r.UseTexture(a); if (b.IsValid()) r.UseTexture(b); if (ia != 0 || ib != 0) r.AllowGlobalStateModification(true); r.SetRenderAttachment(to, 0, pass == 5 ? AccessFlags.ReadWrite : AccessFlags.WriteAll); r.AllowPassCulling(false); if (after != 0) r.SetGlobalTextureAfterPass(to, after);
            r.SetRenderFunc(static (Data d, RasterGraphContext c) => { if (d.ia != 0) c.cmd.SetGlobalTexture(d.ia, d.a); if (d.ib != 0) c.cmd.SetGlobalTexture(d.ib, d.b); Blitter.BlitTexture(c.cmd, d.from, new Vector4(1, 1, 0, 0), m, d.pass); });
        }
        static TextureHandle New(RenderGraph g, RenderTextureDescriptor d, int w, int h, GraphicsFormat f, string name) { d.msaaSamples = 1; d.depthStencilFormat = GraphicsFormat.None; d.width = Mathf.Max(1, w); d.height = Mathf.Max(1, h); d.graphicsFormat = f; return UniversalRenderer.CreateRenderGraphTexture(g, d, name, false, FilterMode.Bilinear); }

        /// <summary>before anything is painted: from the distances alone, how much sky every point sees, and thin shadows right where things touch</summary>
        class Shade : ScriptableRenderPass
        {
            public Shade() { renderPassEvent = RenderPassEvent.BeforeRenderingOpaques; ConfigureInput(ScriptableRenderPassInput.Depth); }
            public override void RecordRenderGraph(RenderGraph g, ContextContainer f)
            {
                var r = f.Get<UniversalResourceData>(); var d = f.Get<UniversalCameraData>().cameraTargetDescriptor; var z = r.cameraDepthTexture; int w = d.width, h = d.height; var half = New(g, d, w / 2, h / 2, GraphicsFormat.R16G16B16A16_SFloat, "_PWShadeHalf"); var full = New(g, d, w, h, GraphicsFormat.R8G8_UNorm, "_PWShade"); Step(g, "Shade", z, half, 0); Step(g, "Shade, smooth", half, full, 1, Shader.PropertyToID("_PWDepth"), z, 0, default, Screen_);
            }
        }
        /// <summary>when everything is painted: blur, glow, exposure, film</summary>
        class Develop : ScriptableRenderPass
        {
            readonly TextureHandle[] step = new TextureHandle[7]; static readonly int Depth = Shader.PropertyToID("_PWDepth");
            public Develop() { renderPassEvent = RenderPassEvent.AfterRenderingTransparents; requiresIntermediateTexture = true; }
            public override void RecordRenderGraph(RenderGraph g, ContextContainer f)
            {
                var r = f.Get<UniversalResourceData>(); if (r.isActiveTargetBackBuffer) return; var d = f.Get<UniversalCameraData>().cameraTargetDescriptor; int w = d.width, h = d.height, n = 0; const GraphicsFormat Light = GraphicsFormat.R16G16B16A16_SFloat; var from = r.activeColorTexture;
                if (wet)
                {   // what the wet road mirrors in the next picture
                    var q = d; q.msaaSamples = 1; q.depthStencilFormat = GraphicsFormat.None; q.graphicsFormat = GraphicsFormat.B10G11R11_UFloatPack32; q.width = w / 2; q.height = h / 2; RenderingUtils.ReAllocateHandleIfNeeded(ref past, q, FilterMode.Bilinear, TextureWrapMode.Clamp, name: "_PWPast"); q.width = w / 8; q.height = h / 8; RenderingUtils.ReAllocateHandleIfNeeded(ref soft, q, FilterMode.Bilinear, TextureWrapMode.Clamp, name: "_PWPastSoft"); var a = g.ImportTexture(past); var b = g.ImportTexture(soft);
                    Step(g, "Keep", from, a, 8); var mid = New(g, d, w / 4, h / 4, GraphicsFormat.B10G11R11_UFloatPack32, "_PWPastMid"); Step(g, "Keep, soft", a, mid, 4); Step(g, "Keep, softer", mid, b, 4); Shader.SetGlobalTexture(Past, past); Shader.SetGlobalTexture(PastSoft, soft);
                }
                var run = New(g, d, w, h, Light, "_PWRun"); Step(g, "Blur of speed", from, run, 2, Depth, r.cameraDepthTexture); if (focus) { var sharp = run; run = New(g, d, w, h, Light, "_PWFocused"); Step(g, "Focus", sharp, run, 10, Depth, r.cameraDepthTexture); }
                for (int k = 1; n < step.Length && h >> k > 5; k++) step[n++] = New(g, d, w >> k, h >> k, GraphicsFormat.B10G11R11_UFloatPack32, "_PWGlow" + n); if (n < 3) return;
                Step(g, "Glow 0", run, step[0], 3); for (int k = 1; k < n; k++) Step(g, "Glow down", step[k - 1], step[k], 4);
                turn ^= 1; var old = g.ImportTexture(light[turn ^ 1]); var now = g.ImportTexture(light[turn]); Step(g, "Exposure", step[Mathf.Min(4, n - 1)], now, 6, WasLight, old); for (int k = n - 1; k > 0; k--) Step(g, "Glow up", step[k], step[k - 1], 5);
                var to = New(g, d, w, h, Light, "_PWFilm"); Step(g, "Film", run, to, 7, Glow, step[0], LightNow, now); r.cameraColor = to;
            }
        }
    }
}
