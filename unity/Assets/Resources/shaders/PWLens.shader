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
                half3 c = SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_LinearClamp, i.texcoord, 0).rgb;
                half3 g = SAMPLE_TEXTURE2D_X_LOD(_Spill, sampler_LinearClamp, i.texcoord, 0).rgb * _Power; float2 q = i.texcoord - 0.5;
                g = g / (1 + max(g.r, max(g.g, g.b)) * 0.8); c = c + g * (1 - c * 0.7); return half4(c * (1 - dot(q, q) * 0.30), 1);
            }
            ENDHLSL
        }
        Pass    // 4: how bright the picture is, in 16 x 9 fields (Lens.Meter)
        {
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            half4 frag(Varyings i) : SV_Target { half3 s = 0; [loop] for (int y = 0; y < 3; y++) [loop] for (int x = 0; x < 3; x++) s += SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_LinearClamp, i.texcoord + (float2(x, y) - 1) / float2(48, 27), 0).rgb; return half4(s / 9, 1); }
            ENDHLSL
        }
        Pass    // 5: the same with the blur of speed. A shader of its own, so that Balanced does not pay for it
        {
            HLSLPROGRAM
            #pragma vertex Grid
            #pragma fragment frag
            TEXTURE2D_X(_Spill); float _Power;
            // the blur of speed on a phone (Lens.Speed): no picture says how far away things are, so the road counts as flat and its two barriers as straight walls. Cars stay sharp.
            // The picture is drawn as a grid of 48 x 22 fields: how far things move is only worked out at their corners, which costs next to nothing
            float4 _LensF, _LensR, _LensU, _WasF, _WasR, _WasU, _LensMove, _LensWall, _LensCars[6];
            float2 Speed(float2 uv)
            {
                float2 s = uv * 2 - 1; float3 d = _LensF.xyz + _LensR.xyz * s.x + _LensU.xyz * s.y; float a = dot(d.xz, _LensWall.xy), t = min(min(_LensF.w / max(-d.y, 1e-4), (a > 0 ? _LensWall.z : _LensWall.w) / max(abs(a), 1e-4)), 900); if (d.y * t > 1.4 - _LensF.w) t *= 1.35;      // houses stand further back than the barrier
                float3 q = d * t + _LensMove.xyz; float z = dot(q, _WasF.xyz); return z < 0.2 ? 0 : (uv - (float2(dot(q, _WasR.xyz), dot(q, _WasU.xyz)) / z * 0.5 + 0.5)) * _LensMove.w;
            }
            struct V { float4 positionCS : SV_POSITION; float2 texcoord : TEXCOORD0; float2 v : TEXCOORD1; };
            V Grid(uint id : SV_VertexID)
            {
                uint f = id / 6, c = id % 6; float2 g = float2(f % 48 + (c == 1 || c == 2 || c == 4 ? 1 : 0), f / 48 + (c == 2 || c == 4 || c == 5 ? 1 : 0)) / float2(48, 22); V o; o.positionCS = float4(g * 2 - 1, UNITY_NEAR_CLIP_VALUE, 1);
                #if UNITY_UV_STARTS_AT_TOP
                g.y = 1 - g.y;
                #endif
                o.texcoord = g; o.v = Speed(g); return o;
            }
            half4 frag(V i) : SV_Target
            {
                half3 c; float2 wh = _BlitTexture_TexelSize.zw; half l = length(i.v * wh);
                UNITY_BRANCH if (l > 1)
                {
                    half keep = 1; [loop] for (int n = 0; n < 6; n++) { half2 e = (half2)clamp((i.texcoord - _LensCars[n].xy) * _LensCars[n].zw, -9, 9); keep *= smoothstep(0.80, 1.35, dot(e, e)); }
                    float2 v = i.v * (keep * min(1, 0.05 * wh.x / l)); float j = frac(52.9829189 * frac(dot(i.positionCS.xy, float2(0.06711056, 0.00583715)))) - 3; half3 b = 0;
                    [loop] for (int k = 0; k < 6; k++) b += SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_LinearClamp, i.texcoord + v * ((k + j) / 6), 0).rgb; c = b / 6;
                }
                else c = SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_LinearClamp, i.texcoord, 0).rgb;
                half3 g = SAMPLE_TEXTURE2D_X_LOD(_Spill, sampler_LinearClamp, i.texcoord, 0).rgb * _Power; half2 q = i.texcoord - 0.5;
                g = g / (1 + max(g.r, max(g.g, g.b)) * 0.8); c = c + g * (1 - c * 0.7); return half4(c * (1 - dot(q, q) * 0.30), 1);
            }
            ENDHLSL
        }
    }
}
