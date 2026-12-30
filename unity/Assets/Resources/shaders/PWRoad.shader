// The track itself: photographed asphalt, darker and smoother where the cars run, tyre marks where they brake, joints, painted edge lines, rain.
Shader "PW/Road"
{
    Properties
    {
        _Bump ("Asphalt", 2D) = "grey" {}
        _Line ("Racing line", 2D) = "grey" {}
        _Half ("Half width", Float) = 6
        _Lap ("15 / lap length", Float) = 0.003
        _Tone ("Colour, linear", Vector) = (0.138, 0.135, 0.131, 1)
        _Wet ("Wet", Float) = 0
        [HideInInspector] _Cull ("", Float) = 1
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" }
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
            #define PW_MIRROR 2
            #include "PWCommon.hlsl"
            TEXTURE2D(_Bump); SAMPLER(sampler_Bump); TEXTURE2D(_Line); SAMPLER(sampler_Line);
            CBUFFER_START(UnityPerMaterial)
                float4 _Tone; float _Half, _Lap, _Wet, _Cull;
            CBUFFER_END
            struct A { float3 p : POSITION; float4 n : NORMAL; half4 c : COLOR; float2 uv : TEXCOORD1; };
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; half3 n : TEXCOORD2; half3 c : TEXCOORD3; };
            V vert(A i) { V o; o.w = TransformObjectToWorld(i.p); o.h = TransformWorldToHClip(o.w); o.uv = i.uv; o.n = i.n.xyz; o.c = Decode(i.c.rgb); return o; }
            half4 frag(V i) : SV_Target
            {
                PW_SEE(i.h); float lat = (i.uv.x * 2 - 1) * _Half, s = i.uv.y * 15, wide = max(fwidth(lat), 1e-4); half4 ln = SAMPLE_TEXTURE2D(_Line, sampler_Line, float2(i.uv.y * _Lap, 0.5));      // where the cars run, how hard they brake, how hard they corner
                float x = lat - (ln.r * 2 - 1) * _Half; float3 v = _WorldSpaceCameraPos - i.w; float dist = length(v); v /= dist;
                half4 d = SAMPLE_MOVING(_Bump, sampler_Bump, i.w.xz, 2.4);                                                      // slopes, brightness, roughness
                half big = Noise(i.w.xz * 0.045), mid = Noise(i.w.zx * 0.31), lane = Noise(float2(lat * 1.4, s * 0.011)), age = Noise(float2(floor(s / 190) * 3.7 + 0.5, 4.5));
                half3 c = _Tone.rgb * (0.70 + 0.6 * d.b) * (0.80 + 0.22 * big + 0.12 * mid + 0.14 * lane + 0.12 * age);
                // rubber: two dark bands as wide as the car, stronger in corners and braking areas
                half work = saturate(0.46 + 0.45 * ln.g + 0.45 * ln.b), ax = abs(x), rub = saturate(exp(-(ax - 0.78) * (ax - 0.78) * 3.2) * 0.62 + exp(-x * x * 0.22) * 0.58) * work * (0.82 + 0.36 * Noise(float2(lat * 2.1, s * 0.021)));
                half streak = Noise(float2(lat * 5.3, s * 0.035 + lat * 0.05)), marks = smoothstep(0.52, 0.78, streak) * saturate(1.15 - ax * 0.28) * saturate(ln.g * 1.5 - 0.1); rub = saturate(rub + marks * 0.55);
                c *= lerp(1, 0.44, rub); c = lerp(c, c * half3(1.14, 1.10, 1.02), saturate(ax * 0.22 - 0.55) * 0.8);          // dust off the line
                // joints between the strips the road was laid in
                half j = min(abs(lat - _Half * 0.33), abs(lat + _Half * 0.35)); c *= 1 - 0.25 * saturate(1.3 - j / max(wide, 0.02)) * saturate(0.02 / wide * 1.6);
                half rough = lerp(0.80, 0.62, rub) + (d.a - 0.78) * 0.5, e = _Half - abs(lat), pw = 0.085, paint = saturate((pw - abs(e - 0.17)) / max(wide, 0.004) + 0.5) * saturate(pw * 2.2 / wide);
                paint *= 1 - 0.35 * smoothstep(0.45, 0.85, Noise(i.w.xz * 1.7)); c = lerp(c, half3(0.66, 0.66, 0.64) * (0.82 + 0.36 * d.b), paint); rough = lerp(rough, 0.55, paint);
                half2 slope = (d.rg * 2 - 1) * 0.75 * (1 - 0.5 * rub); half3 n = normalize(i.n);
                #if PW_DESK
                UNITY_BRANCH if (_PWFine > 0.5)
                {   // what a real track shows: coarse stones, repairs sealed with tar, cracks, streaks of rubber, crumbs beside the line
                    float along = max(fwidth(s), 1e-4), cell = floor(s / 41); float4 h = frac(sin(cell * float4(12.9898, 78.233, 39.425, 53.71)) * 43758.5453); half near = saturate(1.3 - dist / 55), clean = 1 - paint;
                    half4 f = SAMPLE_MOVING(_Bump, sampler_Bump, i.w.zx, 0.83); c *= lerp(1, 0.50 + f.b, 0.75 * near); slope += (f.rg * 2 - 1) * (0.55 * near * (1 - 0.6 * rub)); rough += (f.a - 0.78) * 0.3 * near; c *= (_Tone.a > 0.5 ? 0.80 : 1) * (0.90 + 0.20 * Noise(i.w.xz * 0.013));
                    float2 at = float2((h.x - 0.5) * _Half * 1.5, (cell + 0.25 + 0.5 * h.y) * 41), size = float2(0.5 + 1.7 * h.z, 1.2 + 11 * h.w * h.w), o = abs(float2(lat, s) - at) - size, px = float2(wide, along);
                    half2 a1 = saturate(0.5 - o / px), a2 = saturate(0.5 - (o - 0.045) / px); half on = step(frac(h.x * 7.7 + h.w), 0.42), in1 = a1.x * a1.y * on, tar = a2.x * a2.y * on - in1; c *= 1 + in1 * (h.y - 0.62) * 0.7 * clean; c = lerp(c, c * 0.45, tar * clean); rough -= tar * 0.25;
                    float wander = (Noise(float2(s * 0.021, 7.3)) * 2 - 1) * _Half * 1.1 + (Noise(float2(s * 0.9, 2.1)) - 0.5) * 0.5, wander2 = (Noise(float2(s * 0.017, 21.9)) * 2 - 1) * _Half * 1.2 + (Noise(float2(s * 1.3, 9.4)) - 0.5) * 0.36;
                    half crack = saturate((0.016 - abs(lat - wander)) / wide + 0.5) * saturate(0.032 / wide) * smoothstep(0.50, 0.60, Noise(float2(s * 0.009, 3.1))) + saturate((0.010 - abs(lat - wander2)) / wide + 0.5) * saturate(0.020 / wide) * smoothstep(0.46, 0.58, Noise(float2(s * 0.012, 13.7))); c *= 1 - 0.55 * saturate(crack) * clean;
                    // where somebody locked a wheel or slid
                    half skid = 0; [unroll] for (int k = 0; k < 2; k++) { float len = 83 + 36 * k, q = s / len + k * 0.37, id = floor(q), u = q - id; float4 r = frac(sin((id + k * 31) * float4(41.3, 17.7, 63.1, 9.37)) * 24634.6345); float to = x - (r.x - 0.5) * 4.4 - (u - 0.5) * (r.y - 0.5) * 2.4; half w = smoothstep(r.z * 0.5, r.z * 0.5 + 0.06, u) * smoothstep(r.z * 0.5 + 0.20 + 0.3 * r.w, r.z * 0.5 + 0.10 + 0.2 * r.w, u); half t = saturate((0.14 - abs(abs(to) - 0.80)) / max(wide, 0.05) + 0.5) * saturate(0.28 / wide); skid += t * w * (0.35 + 0.65 * r.w); }
                    c *= 1 - 0.50 * saturate(skid) * saturate(0.25 + ln.g * 1.2 + ln.b * 0.5) * (0.65 + 0.6 * f.b);
                    half crumbs = smoothstep(0.60, 0.70, Noise(i.w.xz * 31.7)) * saturate((ax - 1.7) * 0.8) * saturate(4.9 - ax) * saturate(1.25 - dist / 16) * (1 - _Wet); c = lerp(c, 0.018, crumbs * 0.55 * clean);
                    c = lerp(c, half3(0.150, 0.132, 0.098) * (0.6 + 0.8 * f.b), saturate(0.55 - e * 1.1) * 0.5 * (0.4 + Noise(i.w.xz * 0.6)) * clean);      // dust and earth along the edge
                }
                #endif
                #if PW_DESK
                UNITY_BRANCH if (_PWRich > 0.5 && _PWFine < 0.5)
                #else
                UNITY_BRANCH if (_PWRich > 0.5)
                #endif
                {   // the same on a phone, without the cracks and the coarse stones: repairs sealed with tar, streaks of rubber, dust and earth along the edge
                    float along = max(fwidth(s), 1e-4), cell = floor(s / 41); float4 h = frac(sin(cell * float4(12.9898, 78.233, 39.425, 53.71)) * 43758.5453); half clean = 1 - paint; c *= _Tone.a > 0.5 ? 0.80 : 1;
                    float2 at = float2((h.x - 0.5) * _Half * 1.5, (cell + 0.25 + 0.5 * h.y) * 41), size = float2(0.5 + 1.7 * h.z, 1.2 + 11 * h.w * h.w), o = abs(float2(lat, s) - at) - size, px = float2(wide, along);
                    half2 a1 = saturate(0.5 - o / px), a2 = saturate(0.5 - (o - 0.045) / px); half on = step(frac(h.x * 7.7 + h.w), 0.42), in1 = a1.x * a1.y * on, tar = a2.x * a2.y * on - in1; c *= 1 + in1 * (h.y - 0.62) * 0.7 * clean; c = lerp(c, c * 0.45, tar * clean); rough -= tar * 0.25;
                    c *= 1 - 0.34 * smoothstep(0.56, 0.70, streak) * saturate(1.25 - ax * 0.24) * saturate(0.35 + ln.g * 0.9 + ln.b * 0.5) * clean;      // black streaks of rubber
                    c = lerp(c, half3(0.150, 0.132, 0.098) * (0.6 + 0.8 * d.b), saturate(0.55 - e * 1.1) * 0.5 * (0.4 + mid) * clean);
                }
                half pud = 0;
                if (_Wet > 0.5) { half low = Noise(i.w.xz * 0.21) * 0.55 + Noise(i.w.zx * 0.62) * 0.3 + (1 - saturate(e * 0.4)) * 0.18; pud = smoothstep(0.50, 0.66, low); c *= lerp(0.55, 0.38, pud); rough = lerp(0.30 + 0.2 * d.b, 0.035, pud); slope *= lerp(0.55, 0.02, pud); }
                n = normalize(n + half3(slope.x, 0, slope.y)); if (dot(n, v) < 0.02) n = normalize(n + v * (0.02 - dot(n, v)));
                Surf q; q.c = c * i.c; q.smooth = 1 - saturate(rough); q.metal = 0; q.ao = 1; q.n = n;
                return Finish(Lit(q, i.w, v, SunShadow(i.w, i.n), _Wet > 0.5 ? 0.3 : 1), i.w);
            }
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
            #include "PWCommon.hlsl"
            CBUFFER_START(UnityPerMaterial)
                float4 _Tone; float _Half, _Lap, _Wet, _Cull;
            CBUFFER_END
            float4 vz(float3 p : POSITION) : SV_POSITION { return TransformWorldToHClip(TransformObjectToWorld(p)); }
            half4 fz() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
