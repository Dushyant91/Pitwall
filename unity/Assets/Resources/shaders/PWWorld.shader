// Buildings, stands, walls, signs. Colour, shine and glow are stored per vertex; pictures can carry a glass mask (FACADE).
Shader "PW/World"
{
    Properties
    {
        _MainTex ("Texture", 2D) = "white" {}
        _GlowTex ("Glow", 2D) = "white" {}
        _Grain ("Concrete", 2D) = "grey" {}
        _Tint ("Tint", Color) = (1,1,1,1)
        _NoFog ("No fog", Float) = 0
        _Lamps ("Strength of lit windows", Float) = 1
        [HideInInspector] _Cull ("", Float) = 2
        [HideInInspector] _Src ("", Float) = 1
        [HideInInspector] _Dst ("", Float) = 0
        [HideInInspector] _SrcA ("", Float) = 1
        [HideInInspector] _DstA ("", Float) = 0
        [HideInInspector] _ZW ("", Float) = 1
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" }
        HLSLINCLUDE
        #define PW_GROUND lerp(_PWBounce.rgb, _PWRoadUp.rgb, 0.7)
        #include "PWCommon.hlsl"
        TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex);
        TEXTURE2D(_GlowTex); SAMPLER(sampler_GlowTex);
        TEXTURE2D(_Grain); SAMPLER(sampler_Grain);
        CBUFFER_START(UnityPerMaterial)
            float4 _MainTex_ST, _GlowTex_ST, _Tint;
            float _NoFog, _Lamps, _Cull, _Src, _Dst, _SrcA, _DstA, _ZW;
        CBUFFER_END
        ENDHLSL
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            Cull [_Cull] Blend [_Src] [_Dst], [_SrcA] [_DstA] ZWrite [_ZW]
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            #pragma multi_compile_local_fragment _ KIND_UNLIT FACADE PLAIN SEATS WIRE
            #pragma multi_compile_local_fragment _ GLOWMAP
            #pragma multi_compile_local_fragment _ CUTOUT

            struct A { float3 p : POSITION; float4 n : NORMAL; half4 c : COLOR; half4 e : TEXCOORD0; float2 uv : TEXCOORD1; };
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; half4 n : TEXCOORD2; half4 c : TEXCOORD3; half3 e : TEXCOORD4; };
            V vert(A i)
            {
                V o; o.w = TransformObjectToWorld(i.p); o.h = TransformWorldToHClip(o.w); o.uv = TRANSFORM_TEX(i.uv, _MainTex);
                o.n = half4(TransformObjectToWorldNormal(i.n.xyz), saturate(i.n.w));
                o.c = half4(Decode(i.c.rgb), i.c.a) * _Tint; o.e = Decode(i.e.rgb) * (i.e.a * 4.0);
                return o;
            }
            half4 frag(V i) : SV_Target
            {
                half4 t = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv), c = t * i.c;
                #if CUTOUT
                clip(c.a - 0.33);
                #endif
                #if WIRE
                UNITY_BRANCH if (c.a < 0.01) return 0;      // a fence is mostly holes
                #endif
                #if KIND_UNLIT
                half4 z = Haze(i.w); half fog = _NoFog > 0.5 ? 0 : z.a; c.a *= 1 - fog; if (_Src < 1.5) { c.rgb = lerp(c.rgb, z.rgb, fog); c.a = Spill(c.rgb); } return half4(Tone(c.rgb), c.a);
                #else
                float3 v = normalize(_WorldSpaceCameraPos - i.w), n = normalize(i.n.xyz); if (_Cull < 0.5 && dot(n, v) < 0 && abs(n.y) < 0.95) n = -n;
                Surf q; q.smooth = i.n.w * 0.9; q.metal = 0; q.ao = 1; q.n = n; q.c = c.rgb;
                half3 e = i.e;
                #if GLOWMAP
                e *= SAMPLE_TEXTURE2D(_GlowTex, sampler_GlowTex, i.uv).rgb * _Lamps;
                #endif
                #if SEATS
                q.c = lerp(half3(0.05, 0.052, 0.058), t.rgb, t.a) * i.c.rgb; c.a = i.c.a;
                #elif FACADE
                t = lerp(t, half4(0.30, 0.295, 0.285, 0) * (0.8 + 0.4 * Noise(i.w.xz)), step(0.6, n.y));                              // flat roofs: felt and gravel, no windows
                q.c = t.rgb * lerp(i.c.rgb, 1, t.a); q.smooth = lerp(0.18, 0.93, t.a); c.a = i.c.a;       // window glass keeps its own colour and mirrors the sky
                q.ao = lerp(1, 0.86, t.a);
                #elif PLAIN
                float2 g = abs(n.y) > 0.6 ? i.w.xz : abs(n.x) > abs(n.z) ? i.w.zy : i.w.xy;                                              // painted and bare things are never one flat colour
                half4 gr = SAMPLE_TEXTURE2D(_Grain, sampler_Grain, g / 3.7); q.c = lerp(q.c, dot(q.c, half3(0.3, 0.6, 0.1)) * half3(0.62, 0.86, 0.34), saturate((q.c.g / max(max(q.c.r, q.c.b), 0.004) - 1.15) * 1.4));       // hedges and lawns: leaf green, not paint green
                q.c *= (0.66 + 0.68 * gr.b) * (0.86 + 0.28 * Noise(g * 0.5)); q.smooth = saturate(q.smooth + (gr.b - 0.5) * 0.2);
                #endif
                q.c *= lerp(1, 0.8, _PWFog.w); q.smooth = lerp(q.smooth, max(q.smooth, 0.55), _PWFog.w * saturate(n.y));
                half sh = SunShadow(i.w, n);
                #if CUTOUT
                q.n = normalize(n + float3(0, 0.8, 0) + _PWSunDir.xyz * 0.45); sh = lerp(0.25, 1, sh);        // people are round: with the sun behind them it still catches their heads and shoulders
                #endif
                #if WIRE
                half3 col = LitRough(q, i.w, v, sh);
                #else
                half3 col = Lit(q, i.w, v, sh) + e;
                #endif
                half4 h = Haze(i.w); col = lerp(col, h.rgb, _NoFog > 0.5 ? 0 : h.a); return half4(Tone(col), _Src < 1.5 ? Spill(col) : c.a);
                #endif
            }
            ENDHLSL
        }
        Pass
        {
            Name "ShadowCaster" Tags { "LightMode"="ShadowCaster" }
            Cull Off ColorMask 0 ZWrite On
            HLSLPROGRAM
            #pragma vertex vs
            #pragma fragment fs
            #pragma multi_compile_local_fragment _ CUTOUT
            struct A { float3 p : POSITION; float4 n : NORMAL; float2 uv : TEXCOORD1; };
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; };
            V vs(A i) { V o; o.h = ShadowPos(TransformObjectToWorld(i.p), TransformObjectToWorldNormal(i.n.xyz)); o.uv = TRANSFORM_TEX(i.uv, _MainTex); return o; }
            half4 fs(V i) : SV_Target
            {
                #if CUTOUT
                clip(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).a - 0.33);
                #endif
                return 0;
            }
            ENDHLSL
        }
    }
}
