// Sea, lakes and rivers: moving ripples that mirror the sky.
Shader "PW/Water"
{
    Properties { _Tint ("Tint", Color) = (1,1,1,1) }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" }
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            // phones: the plain picture, the rich one, and the rich one with lamps (PWCommon.hlsl). A PC build leaves the last two out (OneLook in ProjectSetup.cs)
            #pragma multi_compile_fragment _ PW_RICH PW_RICH_DARK
            #define PW_MIRROR 3
            #include "PWCommon.hlsl"
            CBUFFER_START(UnityPerMaterial)
                float4 _Tint;
            CBUFFER_END
            struct A { float3 p : POSITION; half4 c : COLOR; };
            struct V { float4 h : SV_POSITION; float3 w : TEXCOORD0; half3 c : TEXCOORD1; };
            V vert(A i) { V o; o.w = TransformObjectToWorld(i.p); o.h = TransformWorldToHClip(o.w); o.c = Decode(i.c.rgb) * _Tint.rgb; return o; }
            float2 Wave(float2 p, float2 d, float f, float s) { return d * cos(dot(p, d) * f + _Time.y * s); }
            half4 frag(V i) : SV_Target
            {
                PW_SEE(i.h); float3 v = _WorldSpaceCameraPos - i.w; float dist = length(v); v /= dist; float2 p = i.w.xz;
                float2 g = Wave(p, float2(0.8, 0.6), 0.32, 1.1) + Wave(p, float2(-0.5, 0.86), 0.51, 1.5) + 0.8 * Wave(p, float2(0.2, -0.98), 0.93, 2.1) + 0.6 * Wave(p, float2(-0.95, -0.3), 1.7, 2.7);
                g += (float2(Noise(p * 0.9 + _Time.y * 0.35), Noise(p.yx * 0.9 - _Time.y * 0.31)) - 0.5) * 4 + (float2(Noise(p * 2.7 - _Time.y * 0.5), Noise(p.yx * 2.7 + _Time.y * 0.43)) - 0.5) * 3;
                half calm = 1 / (1 + dist * 0.010); float3 n = normalize(float3(g.x, 0, g.y) * 0.05 * calm + float3(0, 1, 0)), r = reflect(-v, n); r.y = abs(r.y);
                half fr = 0.02 + 0.98 * pow(1 - saturate(dot(n, v)), 5), rough = 0.07 + 0.22 * (1 - calm); half3 spec = 0, light = _PWSun.rgb * saturate(_PWSunDir.y) + Ambient(half3(0, 1, 0)) + Floods(i.w, n, v, 0.8, spec);
                half3 body = i.c * light * 0.55 + i.c * half3(0.2, 0.5, 0.6) * light * 0.25 * saturate(dot(v, n)), col = lerp(body, EnvAt(r, rough, i.w), saturate(fr * 0.95)) + 0.02 * _PWSun.rgb * Glint(n, v, rough) + spec;
                if (_PWRich > 0.5) { half3 deep = lerp(dot(i.c, half3(0.3, 0.6, 0.1)).xxx, i.c, 0.55) * half3(0.55, 0.72, 0.70); col = lerp(deep * light * Pool(i.w) * 0.75, EnvAt(r, rough, i.w), saturate(fr * 0.95)) + (PW_LAMPS ? 0 : 0.02 * _PWSun.rgb * Glint(n, v, rough)) + spec; }      // sea water is dark: its blue is the sky in it
                return Finish(col, i.w);
            }
            ENDHLSL
        }
        Pass
        {
            Name "DepthOnly" Tags { "LightMode"="DepthOnly" }      // for the best graphics on a PC (Film.cs)
            Cull Off ColorMask 0 ZWrite On
            HLSLPROGRAM
            #pragma vertex vz
            #pragma fragment fz
            #pragma target 3.5
            #include "PWCommon.hlsl"
            CBUFFER_START(UnityPerMaterial)
                float4 _Tint;
            CBUFFER_END
            float4 vz(float3 p : POSITION) : SV_POSITION { return TransformWorldToHClip(TransformObjectToWorld(p)); }
            half4 fz() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
