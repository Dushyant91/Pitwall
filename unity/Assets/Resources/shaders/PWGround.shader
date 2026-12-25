// Grass, gravel, sand, earth: a photographed surface, mixed with a second one in uneven patches so it never looks like a pattern.
Shader "PW/Ground"
{
    Properties
    {
        _MainTex ("Surface", 2D) = "grey" {}
        _Bump ("Slopes", 2D) = "grey" {}
        _Alt ("Second surface", 2D) = "grey" {}
        _Size ("Metres per picture: first, second; patches from, to", Vector) = (3, 4, 0.5, 0.8)
        _Tint ("Colour, linear; w: how much colour to take out", Vector) = (1,1,1,0)
        _TintB ("Colour of the second texture, bushes", Vector) = (1, 1, 1, 0)
        _Hill ("Slopes and far fields", Float) = 0
        _Deep ("Relief", Float) = 0.7
        _Mow ("Mowing stripes", Float) = 0
        _Keep ("How much the stored colour counts", Float) = 1
        [HideInInspector] _Cull ("", Float) = 1
        [HideInInspector] _Src ("", Float) = 1
        [HideInInspector] _Dst ("", Float) = 0
        [HideInInspector] _SrcA ("", Float) = 1
        [HideInInspector] _DstA ("", Float) = 0
        [HideInInspector] _ZW ("", Float) = 1
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" }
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
            #pragma multi_compile_local_fragment _ HILL
            #include "PWCommon.hlsl"
            TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex); TEXTURE2D(_Bump); SAMPLER(sampler_Bump); TEXTURE2D(_Alt); SAMPLER(sampler_Alt);
            CBUFFER_START(UnityPerMaterial)
                float4 _MainTex_ST, _Size, _Tint, _TintB; float _Deep, _Mow, _Keep, _Hill, _Cull, _Src, _Dst, _SrcA, _DstA, _ZW;
            CBUFFER_END
            struct A { float3 p : POSITION; float4 n : NORMAL; half4 c : COLOR; float2 uv : TEXCOORD1; };
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; half3 n : TEXCOORD2; half4 c : TEXCOORD3; };
            V vert(A i) { V o; o.w = TransformObjectToWorld(i.p); o.h = TransformWorldToHClip(o.w); o.uv = i.uv; o.n = TransformObjectToWorldNormal(i.n.xyz); o.c = half4(Decode(i.c.rgb), i.c.a); return o; }
            half4 frag(V i) : SV_Target
            {
                float3 v = _WorldSpaceCameraPos - i.w; float dist = length(v); v /= dist; float2 p = i.w.xz; half4 wide = Noise4(p / 190); half m0 = wide.r, m1 = wide.g;
                #if HILL
                p -= (abs(i.n.x) + (m1 - 0.5) * 0.35 > abs(i.n.z) ? float2(sign(i.n.x), 0) : float2(0, sign(i.n.z))) * i.w.y;      // steep slopes: the pictures run up the hill instead of being stretched
                half3 a = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, p / _Size.x).rgb; half4 d = SAMPLE_TEXTURE2D(_Bump, sampler_Bump, p / _Size.x);
                #else
                half3 a = SAMPLE_MOVING(_MainTex, sampler_MainTex, p, _Size.x).rgb; half4 d = SAMPLE_MOVING(_Bump, sampler_Bump, p, _Size.x);
                #endif
                half3 far = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, p.yx / (_Size.x * 6.7)).rgb, b = SAMPLE_TEXTURE2D(_Alt, sampler_Alt, p / _Size.y).rgb;
                half4 fine = Noise4(p.yx / 11); half m2 = fine.r, m3 = fine.g, k = smoothstep(_Size.z, _Size.w, m1 * 0.45 + m2 * 0.3 + m0 * 0.2 + (m3 * 0.6 + d.b * 0.4) * 0.22);
                half3 c = lerp(a, far, saturate(dist / 90) * 0.6); c = lerp(c * _Tint.rgb, b * _TintB.rgb, k) * (0.74 + 0.30 * m0 + 0.22 * m1);
                if (_Mow > 0.5) c *= 1 + 0.10 * (smoothstep(0.46, 0.54, frac(i.uv.y * 3.0)) - smoothstep(0.96, 1.0, frac(i.uv.y * 3.0)) - 0.5);
                c = lerp(c, dot(c, half3(0.3, 0.6, 0.1)).xxx, _Tint.w) * lerp(1, i.c.rgb, _Keep) * lerp(1, 0.72, _PWFog.w);
                half2 s = (d.rg * 2 - 1) * _Deep; half3 n = normalize(i.n); if (_Cull < 0.5 && n.y < 0) n = -n; n = normalize(n + half3(s.x, 0, s.y)); half shade = 1;
                #if HILL
                {   // slopes and far fields: duller meadows, woods on the steeper and moister parts, bushes where it is dry. The stored colour says how green a place is
                    half3 w0 = i.c.rgb; half lush = saturate((w0.g / max(w0.r, 0.01) - 0.92) * 1.5), snow = smoothstep(0.55, 0.8, min(w0.r, w0.b)); half3 dull = lerp(dot(c, half3(0.3, 0.6, 0.1)).xxx, c, 0.78) * lerp(0.95, 0.60, lush * _Hill);
                    half4 leaf = Noise4(p / 4.3); half crown = leaf.r * 0.7 + leaf.g * 0.3; half2 lean = (leaf.ba * 2 - 1) / 3;
                    half wild = m0 * 0.5 + Noise(p.yx / 83) * 0.32 + m2 * 0.18 + (crown - 0.5) * 0.3, steep = 1 - abs(normalize(i.n).y), wood = smoothstep(0.60, 0.66, wild + lush * 0.20 + steep * 0.5 * lush) * saturate(lush * 5) * step(0.5, _Hill);
                    half dry = saturate(1 - lush * 2.5) * smoothstep(0.72 - 0.30 * _TintB.w, 0.88 - 0.28 * _TintB.w, m2 * 0.34 + m3 * 0.33 + leaf.g * 0.33);      // tufts: 0 none, 0.7 shrubs here and there, 1 dunes held together by grass
                    half rock = smoothstep(0.28, 0.46, steep + (m2 - 0.5) * 0.2) * saturate(lush * 8) * step(0.5, _Hill); dull = lerp(dull, half3(0.235, 0.215, 0.185) * (0.35 + 0.9 * m3 + 0.5 * m2), rock);      // bare rock where it is too steep for grass
                    c = lerp(dull, half3(0.030, 0.052, 0.018) * (0.45 + 1.4 * crown), wood); c = lerp(c, (_TintB.w > 0.9 ? half3(0.150, 0.160, 0.078) : half3(0.055, 0.062, 0.026)) * (0.55 + 0.9 * crown), dry * 0.82); c = lerp(c, half3(0.62, 0.64, 0.68) * (0.85 + 0.2 * m2), snow);
                    n = normalize(n + half3(lean.x, 0, lean.y) * (5.5 * max(wood, dry * 0.7))); shade = lerp(1, 0.55 + 0.75 * crown, wood);
                }
                #endif
                half sh = SunShadow(i.w, i.n); half3 col = Flat(c, i.w, n, sh) * lerp(1, 0.62 + 0.76 * d.b, saturate(1.2 - dist / 60) * saturate(_Deep));
                col *= shade; col += c * _PWSun.rgb * sh * pow(saturate(dot(-v, _PWSunDir.xyz)), 5) * 0.35;                            // light through the blades when you look towards the sun
                return Finish(col, i.w, _Src < 1.5 ? 0 : i.c.a);
            }
            ENDHLSL
        }
    }
}
