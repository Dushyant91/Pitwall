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
        static Lens I; public static bool On; readonly Material m; static readonly int Spill = Shader.PropertyToID("_Spill"); readonly TextureHandle[] step = new TextureHandle[5];
        Lens() { m = new Material(Resources.Load<Shader>("shaders/PWLens")) { hideFlags = HideFlags.DontUnloadUnusedAsset }; m.SetFloat("_Power", .16f); renderPassEvent = RenderPassEvent.AfterRenderingTransparents; requiresIntermediateTexture = true; }
        public static void Hook(Camera cam)
        {
            if (I != null) return; I = new Lens(); void Add(ScriptableRenderContext _, Camera c) { if (On && c == cam && c.cullingMask != 0) c.GetUniversalAdditionalCameraData().scriptableRenderer.EnqueuePass(I); }
            RenderPipelineManager.beginCameraRendering += Add; Application.quitting += () => { On = false; RenderPipelineManager.beginCameraRendering -= Add; };
        }
        void Draw(RenderGraph g, TextureHandle from, TextureHandle to, int pass, TextureHandle spill = default)
        {
            using var b = g.AddRasterRenderPass<Data>("Lens " + pass, out var d); d.from = from; d.spill = spill; d.m = m; d.pass = pass; b.UseTexture(from); if (pass == 3) { b.UseTexture(spill); b.AllowGlobalStateModification(true); } b.SetRenderAttachment(to, 0, pass == 2 ? AccessFlags.ReadWrite : AccessFlags.WriteAll);
            b.SetRenderFunc(static (Data d, RasterGraphContext c) => { if (d.pass == 3) c.cmd.SetGlobalTexture(Spill, d.spill); Blitter.BlitTexture(c.cmd, d.from, new Vector4(1, 1, 0, 0), d.m, d.pass); });
        }
        public override void RecordRenderGraph(RenderGraph g, ContextContainer f)
        {
            var r = f.Get<UniversalResourceData>(); if (r.isActiveTargetBackBuffer) return; var d = f.Get<UniversalCameraData>().cameraTargetDescriptor; d.msaaSamples = 1; d.depthStencilFormat = GraphicsFormat.None; int w = d.width, h = d.height; var full = d; d.graphicsFormat = GraphicsFormat.B10G11R11_UFloatPack32; int n = 0;
            for (int k = 2; n < step.Length && h >> k > 6; k++) { d.width = w >> k; d.height = h >> k; step[n++] = UniversalRenderer.CreateRenderGraphTexture(g, d, "_PWSpill" + n, false, FilterMode.Bilinear); }
            if (n < 2) return; Draw(g, r.activeColorTexture, step[0], 0); for (int k = 1; k < n; k++) Draw(g, step[k - 1], step[k], 1); for (int k = n - 1; k > 0; k--) Draw(g, step[k], step[k - 1], 2);
            var to = UniversalRenderer.CreateRenderGraphTexture(g, full, "_PWLens", false, FilterMode.Bilinear); Draw(g, r.activeColorTexture, to, 3, step[0]); r.cameraColor = to;
        }
    }
}
