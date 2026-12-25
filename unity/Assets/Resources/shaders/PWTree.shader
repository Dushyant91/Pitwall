// Trees, bushes and grass clumps: each is one card carrying a photographed tree, turned to the camera. A second picture says which way the leaves face and how much sky they see.
Shader "PW/Tree"
{
    Properties
    {
        _MainTex ("Trees", 2D) = "white" {}
        _Bump ("Facing right, facing up, open sky", 2D) = "grey" {}
        _Size ("Width, height, views", Vector) = (10, 12, 4, 0)
        _Tint ("Colour, share of its own colour", Vector) = (1, 1, 1, 0.8)
        _Bark ("The same for trunk and branches", Vector) = (1.5, 1.5, 1.5, 0.5)
        _Cut ("Outline", Float) = 0.4
        [HideInInspector] _Smooth ("", Float) = 1
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="TransparentCutout" }
        HLSLINCLUDE
        #include "PWCommon.hlsl"
        TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex); TEXTURE2D(_Bump); SAMPLER(sampler_Bump);
        CBUFFER_START(UnityPerMaterial)
            float4 _MainTex_ST, _MainTex_TexelSize, _Size, _Tint, _Bark; float _Cut, _Smooth;
        CBUFFER_END
        struct A { float3 p : POSITION; float4 n : NORMAL; half4 c : COLOR; float2 uv : TEXCOORD1; };
        /// corner of the card: turned to face along f (flat), leaning back a little when seen from high up
        float3 Corner(A i, float3 foot, float3 to, out float3 right, out float3 up, out float2 uv, out half mir)
        {
            float q = floor(i.c.a * 255.0 / 32.0 + 0.5); mir = q > 3.5 ? -1 : 1; float view = q > 3.5 ? q - 4 : q, k = i.n.w * 2.54;
            float2 f = normalize(to.xz + 1e-4); right = float3(f.y, 0, -f.x); float3 v = normalize(to); up = normalize(float3(0, 1, 0) - v * v.y * 0.6);
            float h = i.uv.y * _Size.y * k, sway = sin(_Time.y * 1.3 + i.n.x * 9 + foot.x * 0.05) * 0.0009 * h * h;
            uv = float2((view + i.uv.x) / _Size.z, i.uv.y);
            return foot + right * ((i.uv.x - 0.5) * _Size.x * k * mir + sway) + up * h;
        }
        ENDHLSL
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            Cull Off AlphaToMask [_Smooth] Blend One Zero, Zero Zero
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; half3 r : TEXCOORD2; half3 u : TEXCOORD3; half3 c : TEXCOORD4; };
            V vert(A i)
            {
                V o; float3 foot = TransformObjectToWorld(i.p), r, u; half m; float2 uv; o.w = Corner(i, foot, _WorldSpaceCameraPos - foot, r, u, uv, m); o.h = TransformWorldToHClip(o.w); o.uv = uv; o.r = r * m; o.u = u; o.c = Decode(i.c.rgb) * 2; return o;
            }
            half4 frag(V i) : SV_Target
            {
                half4 t = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv); half a = _Smooth > 0.5 ? saturate((t.a - _Cut) / max(fwidth(t.a), 0.06) + 0.5) : t.a - _Cut + 0.01; clip(a - 0.01);
                half3 q = SAMPLE_TEXTURE2D(_Bump, sampler_Bump, i.uv).rgb; half2 s = q.rg * 2 - 1; float3 v = normalize(_WorldSpaceCameraPos - i.w), f = normalize(cross(i.u, i.r)); f *= dot(f, v) < 0 ? -1 : 1;
                half3 n = normalize(i.r * s.x + i.u * s.y + f * sqrt(saturate(1 - dot(s, s))) + float3(0, 0.15, 0));
                half3 c = t.rgb; half4 tint = lerp(_Bark, _Tint, smoothstep(1.0, 1.15, t.g / max(t.r, 0.004))); c = lerp(dot(c, half3(0.3, 0.6, 0.1)).xxx, c, tint.w) * tint.rgb * i.c;
                half sky = q.b, open = smoothstep(0.05, 0.75, sky), nl = dot(n, _PWSunDir.xyz); half3 none = 0;
                half through = pow(saturate(dot(-v, _PWSunDir.xyz)), 3) * 0.9 + 0.16;                                     // light shining through the leaves
                half3 col = c * (_PWSun.rgb * open * (saturate(nl * 0.85 + 0.15) + through * half3(1.1, 1.0, 0.45) * saturate(0.75 - nl)) + Ambient(n) * (0.18 + 0.82 * sky) + Floods(i.w, n, v, 0, none));
                half4 h = Haze(i.w); return half4(Tone(lerp(col, h.rgb, h.a)), a);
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
            #pragma target 3.5
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; };
            V vs(A i) { V o; float3 foot = TransformObjectToWorld(i.p), r, u; half m; float2 uv; float3 w = Corner(i, foot, float3(_LightDirection.x, 0, _LightDirection.z), r, u, uv, m); o.h = ShadowPos(w, 0); o.uv = uv; return o; }
            half4 fs(V i) : SV_Target { clip(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).a - 0.4); return 0; }
            ENDHLSL
        }
    }
}
