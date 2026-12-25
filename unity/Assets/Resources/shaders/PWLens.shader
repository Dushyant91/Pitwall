// The camera's lens: things brighter than white spill light over what is next to them, and the corners are a touch darker (Lens.cs).
// How much brighter than white a point is, the other shaders leave in the alpha channel (Spill in PWCommon).
Shader "PW/Lens"
{
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" }
        Cull Off ZWrite Off ZTest Always
        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
        #include "Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl"
        #define TAP(x, y) SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_LinearClamp, i.texcoord + float2(x, y) * _BlitTexture_TexelSize.xy, 0)
        half4 Part(half4 c) { half e = min(8.0 * c.a / max(1.0 - c.a, 0.12), 40.0); half3 g = c.rgb * e; return half4(g, 1) / (1.0 + max(g.r, max(g.g, g.b)) * 0.25); }       // tiny sparkles count for less, or they would flicker
        ENDHLSL
        Pass    // 0: only the light above white, a quarter of the size
        {
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            half4 frag(Varyings i) : SV_Target { half4 s = Part(TAP(-1, -1)) + Part(TAP(1, -1)) + Part(TAP(-1, 1)) + Part(TAP(1, 1)); return half4(s.rgb / max(s.a, 1e-4), 1); }
            ENDHLSL
        }
        Pass    // 1: half the size again
        {
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            half4 frag(Varyings i) : SV_Target { return half4((TAP(0, 0).rgb * 4 + TAP(-1, -1).rgb + TAP(1, -1).rgb + TAP(-1, 1).rgb + TAP(1, 1).rgb) / 8, 1); }
            ENDHLSL
        }
        Pass    // 2: back up, added to the sharper step
        {
            Blend One One
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            half4 frag(Varyings i) : SV_Target
            {
                half3 s = TAP(-1, 0).rgb + TAP(1, 0).rgb + TAP(0, -1).rgb + TAP(0, 1).rgb + (TAP(-0.5, -0.5).rgb + TAP(0.5, -0.5).rgb + TAP(-0.5, 0.5).rgb + TAP(0.5, 0.5).rgb) * 2; return half4(s / 12 * 0.86, 0);
            }
            ENDHLSL
        }
        Pass    // 3: the picture with its spill
        {
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            TEXTURE2D_X(_Spill); float _Power;
            half4 frag(Varyings i) : SV_Target
            {
                half3 c = SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_LinearClamp, i.texcoord, 0).rgb, g = SAMPLE_TEXTURE2D_X_LOD(_Spill, sampler_LinearClamp, i.texcoord, 0).rgb * _Power; float2 q = i.texcoord - 0.5;
                g = g / (1 + max(g.r, max(g.g, g.b)) * 0.8); c = c + g * (1 - c * 0.7); return half4(c * (1 - dot(q, q) * 0.30), 1);
            }
            ENDHLSL
        }
    }
}
