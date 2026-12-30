// What stands and lies beside the track: concrete blocks, steel crash rails, plastic TecPro blocks, kerbs. uv = metres along, metres round the outline.
Shader "PW/Wall"
{
    Properties
    {
        _Grain ("Concrete", 2D) = "grey" {}
        _A ("Kerb colour 1, linear", Vector) = (0.42, 0.018, 0.016, 1)
        _B ("Kerb colour 2, linear", Vector) = (0.66, 0.66, 0.64, 1)
        [HideInInspector] _Cull ("", Float) = 1
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" }
        HLSLINCLUDE
        #include "PWCommon.hlsl"
        TEXTURE2D(_Grain); SAMPLER(sampler_Grain);
        CBUFFER_START(UnityPerMaterial)
            half4 _A, _B; float _Cull;
        CBUFFER_END
        struct A { float3 p : POSITION; float4 n : NORMAL; half4 c : COLOR; float2 uv : TEXCOORD1; };
        ENDHLSL
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            Cull [_Cull]
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            // phones: the plain picture, the rich one, and the rich one with lamps (PWCommon.hlsl). A PC build leaves the last two out (OneLook in ProjectSetup.cs)
            #pragma multi_compile_fragment _ PW_RICH PW_RICH_DARK
            #pragma multi_compile_local_fragment _ ARMCO TEC KERB
            // kerbs are painted once a year and driven over all weekend
            #define PW_WORN (_PWRich > 0.5 ? 0.85 : 0.6)
            #define PW_RUBBED (_PWRich > 0.5 ? 0.50 : 0.72)
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; half3 n : TEXCOORD2; half3 c : TEXCOORD3; };
            V vert(A i) { V o; o.w = TransformObjectToWorld(i.p); o.h = TransformWorldToHClip(o.w); o.uv = i.uv; o.n = TransformObjectToWorldNormal(i.n.xyz); o.c = Decode(i.c.rgb); return o; }
            float Line(float x, float period, float half_, float w) { float d = abs(frac(x / period + 0.5) - 0.5) * period; return saturate((half_ - d) / max(w, 1e-4) + 0.5) * saturate(half_ * 2 / max(w, 1e-4)); }    // thin lines that fade, not flicker
            half4 frag(V i) : SV_Target
            {
                PW_SEE(i.h); float3 v = _WorldSpaceCameraPos - i.w; float dist = length(v); v /= dist; float3 n = normalize(i.n); if (_Cull < 0.5 && dot(n, v) < 0) n = -n;
                float2 m = i.uv, w = max(fwidth(m), 1e-4); half4 g = SAMPLE_TEXTURE2D(_Grain, sampler_Grain, m / 2.6); half big = Noise(m * 0.31), low = Noise(float2(m.x * 0.9, m.y * 0.25)); half wet = _PWFog.w;
                Surf q; q.metal = 0; q.ao = 1; q.smooth = 0.2; q.c = i.c;
                #if ARMCO
                float y = (m.y - 0.13) / 0.315, b = floor(y), t = y - b; half near = saturate(1.6 - w.y * 14), gap = saturate(max(max(-y, t - 0.93) / max(w.y * 3.2, 0.02), 0)) * saturate(0.05 / max(w.y, 0.001));
                n = normalize(n + float3(0, sin(saturate(t / 0.93) * 12.566) * 0.85 * near * (1 - gap), 0));
                half joint = Line(m.x, 4, 0.012, w.x), bolt = saturate(1.4 - length(float2((abs(frac(m.x / 2) - 0.5) * 2 - 0.92) * 1.0, (t - 0.465) * 0.315)) / 0.018) * near;
                q.c = half3(0.47, 0.48, 0.49) * (0.72 + 0.35 * g.b + 0.22 * big); q.c = lerp(q.c, half3(0.20, 0.13, 0.08), smoothstep(0.62, 0.85, low) * 0.45); q.metal = 0.55; q.smooth = 0.52 - 0.2 * g.b;
                q.c *= 1 - 0.55 * joint; q.c *= 1 - 0.4 * bolt; q.c = lerp(q.c, 0.018, gap * 0.9); q.metal *= 1 - gap; q.ao = 1 - 0.75 * gap; q.c = lerp(q.c, half3(0.13, 0.11, 0.07), saturate(0.7 - m.y * 2.6) * (0.4 + big));
                #elif TEC
                half joint = Line(m.x, 1.5, 0.02, w.x), belt = Line(m.y - 0.2, 0.4, 0.022, w.y); half near = saturate(1.5 - w.x * 6); float e = frac(m.x / 1.5) - 0.5;
                q.c *= (0.86 + 0.2 * g.b) * (0.85 + 0.25 * big); q.c = lerp(q.c, 0.04, smoothstep(0.55, 0.8, Noise(float2(m.x * 0.5, m.y * 5.5))) * 0.55 * saturate(1.3 - m.y)); q.c *= (1 - 0.75 * joint) * (1 - 0.35 * belt); q.smooth = 0.48; q.ao = 1 - 0.5 * joint;
                n = normalize(n + float3(0, sin(frac((m.y - 0.2) / 0.4) * 6.283) * 0.16 * near, 0));
                #elif KERB
                float2 f = frac(m / 3.0); half red = saturate((abs(f.x - 0.5) - 0.25) / (w.x / 3.0) + 0.5); half wear = Noise(m * float2(0.16, 2.3)) * 0.6 + Noise(m * float2(0.9, 7.1)) * 0.4, chip = smoothstep(0.60, 0.74, Noise(m * 13) * 0.35 + Noise(m * 1.7) * 0.25 + g.b * 0.45);
                q.c = lerp(_B.rgb, _A.rgb, red) * (0.80 + 0.30 * g.b) * (0.82 + 0.25 * big); q.c = lerp(q.c, half3(0.26, 0.25, 0.235), chip * PW_WORN); q.c *= lerp(1, half3(0.30, 0.29, 0.28), saturate(wear * 1.7 - PW_RUBBED) * saturate(1.7 - m.y * 0.8)); q.smooth = 0.32;
                float3 px = ddx(i.w), py = ddy(i.w); float2 ux = ddx(m), uy = ddy(m); float3 along = px * uy.y - py * ux.y; along *= sign(ux.x * uy.y - uy.x * ux.y) / max(length(along), 1e-6);
                half near = saturate(1.5 - w.x * 9); n = normalize(n + along * (sin(m.x / 0.22 * 6.283) * 0.30 * near) + float3((g.r - 0.5), 0, (g.g - 0.5)) * 0.4); q.ao = 1 - 0.18 * near * (0.5 - 0.5 * cos(m.x / 0.22 * 6.283));
                #else
                half joint = Line(m.x, 4, 0.014, w.x), top = saturate(n.y * 1.5 - 0.3), scuff = smoothstep(0.60, 0.74, Noise(float2(m.x * 0.21, m.y * 17))) * smoothstep(0.52, 0.70, Noise(float2(m.x * 0.045, 7.3))) * saturate(1.6 - abs(m.y - 0.42) * 4);       // thin black lines where a tyre has rubbed along it
                q.c *= (0.68 + 0.62 * g.b) * (0.82 + 0.3 * big); q.c *= 0.88 - 0.26 * smoothstep(0.52, 0.86, Noise(float2(m.x * 7.3, m.y * 0.5))) * smoothstep(0.40, 0.66, Noise(float2(m.x * 0.13, 3.1))) * saturate(m.y * 1.3) * (1 - top);      // rain has run down here and there
                q.c = lerp(q.c, 0.03, scuff * 0.55); q.c *= 1 - 0.8 * joint; q.c = lerp(q.c, half3(0.12, 0.105, 0.075), saturate(0.55 - m.y * 3) * 0.7);
                n = normalize(n + float3((g.r - 0.5), (g.g - 0.5), (g.r - 0.5)) * 0.5 * saturate(1.3 - dist / 45)); q.smooth = 0.16; q.ao = 1 - 0.5 * joint;
                #endif
                q.c *= lerp(1, 0.72, wet); q.smooth = lerp(q.smooth, max(q.smooth, 0.72), wet * saturate(0.3 + n.y)); q.n = n;
                half sh = SunShadow(i.w, n); half3 col;
                #if !ARMCO && !TEC
                UNITY_BRANCH if (wet < 0.01) col = LitRough(q, i.w, v, sh); else
                #endif
                col = Lit(q, i.w, v, sh);
                return Finish(col, i.w);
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
            float4 vs(A i) : SV_POSITION { return ShadowPos(TransformObjectToWorld(i.p), TransformObjectToWorldNormal(i.n.xyz)); }
            half4 fs() : SV_Target { return 0; }
            ENDHLSL
        }
        Pass
        {
            Name "DepthOnly" Tags { "LightMode"="DepthOnly" }      // for the best graphics on a PC (Film.cs)
            Cull [_Cull] ColorMask 0 ZWrite On
            HLSLPROGRAM
            #pragma vertex vz
            #pragma fragment fz
            #pragma target 3.5
            float4 vz(float3 p : POSITION) : SV_POSITION { return TransformWorldToHClip(TransformObjectToWorld(p)); }
            half4 fz() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
