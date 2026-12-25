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
                float lat = (i.uv.x * 2 - 1) * _Half, s = i.uv.y * 15, wide = max(fwidth(lat), 1e-4); half4 ln = SAMPLE_TEXTURE2D(_Line, sampler_Line, float2(i.uv.y * _Lap, 0.5));      // where the cars run, how hard they brake, how hard they corner
                float x = lat - (ln.r * 2 - 1) * _Half; float3 v = _WorldSpaceCameraPos - i.w; float dist = length(v); v /= dist;
                half4 d = SAMPLE_MOVING(_Bump, sampler_Bump, i.w.xz, 2.4);                                                      // slopes, brightness, roughness
                half big = Noise(i.w.xz * 0.045), mid = Noise(i.w.zx * 0.31), lane = Noise(float2(lat * 1.4, s * 0.011)), age = Noise(float2(floor(s / 190) * 3.7 + 0.5, 4.5));
                half3 c = _Tone.rgb * (0.70 + 0.6 * d.b) * (0.80 + 0.22 * big + 0.12 * mid + 0.14 * lane + 0.12 * age);
                // rubber: two dark bands as wide as the car, stronger in corners and braking areas
                half work = saturate(0.46 + 0.45 * ln.g + 0.45 * ln.b), ax = abs(x), rub = saturate(exp(-(ax - 0.78) * (ax - 0.78) * 3.2) * 0.62 + exp(-x * x * 0.22) * 0.58) * work * (0.82 + 0.36 * Noise(float2(lat * 2.1, s * 0.021)));
                half marks = smoothstep(0.52, 0.78, Noise(float2(lat * 5.3, s * 0.035 + lat * 0.05))) * saturate(1.15 - ax * 0.28) * saturate(ln.g * 1.5 - 0.1); rub = saturate(rub + marks * 0.55);
                c *= lerp(1, 0.44, rub); c = lerp(c, c * half3(1.14, 1.10, 1.02), saturate(ax * 0.22 - 0.55) * 0.8);          // dust off the line
                // joints between the strips the road was laid in
                half j = min(abs(lat - _Half * 0.33), abs(lat + _Half * 0.35)); c *= 1 - 0.25 * saturate(1.3 - j / max(wide, 0.02)) * saturate(0.02 / wide * 1.6);
                half rough = lerp(0.80, 0.62, rub) + (d.a - 0.78) * 0.5, e = _Half - abs(lat), pw = 0.085, paint = saturate((pw - abs(e - 0.17)) / max(wide, 0.004) + 0.5) * saturate(pw * 2.2 / wide);
                paint *= 1 - 0.35 * smoothstep(0.45, 0.85, Noise(i.w.xz * 1.7)); c = lerp(c, half3(0.66, 0.66, 0.64) * (0.82 + 0.36 * d.b), paint); rough = lerp(rough, 0.55, paint);
                half2 slope = (d.rg * 2 - 1) * 0.75 * (1 - 0.5 * rub); half3 n = normalize(i.n);
                half pud = 0;
                if (_Wet > 0.5) { half low = Noise(i.w.xz * 0.21) * 0.55 + Noise(i.w.zx * 0.62) * 0.3 + (1 - saturate(e * 0.4)) * 0.18; pud = smoothstep(0.50, 0.66, low); c *= lerp(0.55, 0.38, pud); rough = lerp(0.30 + 0.2 * d.b, 0.035, pud); slope *= lerp(0.55, 0.02, pud); }
                n = normalize(n + half3(slope.x, 0, slope.y)); if (dot(n, v) < 0.02) n = normalize(n + v * (0.02 - dot(n, v)));
                Surf q; q.c = c * i.c; q.smooth = 1 - saturate(rough); q.metal = 0; q.ao = 1; q.n = n;
                return Finish(Lit(q, i.w, v, SunShadow(i.w, i.n), _Wet > 0.5 ? 0.3 : 1), i.w);
            }
            ENDHLSL
        }
    }
}
