// The sky: a photograph (Tools/skies.py), or at night a dark sky with stars, a moon and the glow of the city.
Shader "PW/Sky"
{
    Properties { _Pic ("Picture", 2D) = "black" {}  _Night ("Night", Float) = 0  _Glow ("City glow", Vector) = (0,0,0,0)  _Top ("Top", Vector) = (0,0,0,0)  _Moon ("Moon", Vector) = (0,1,0,0) }
    SubShader
    {
        Tags { "Queue"="Background" "RenderType"="Background" "PreviewType"="Skybox" "RenderPipeline"="UniversalPipeline" }
        Cull Off ZWrite Off
        Pass
        {
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            // phones: the plain picture, the rich one, and the rich one with lamps (PWCommon.hlsl). A PC build leaves the last two out (OneLook in ProjectSetup.cs)
            #pragma multi_compile_fragment _ PW_RICH PW_RICH_DARK
            #include "PWCommon.hlsl"
            TEXTURE2D(_Pic); SAMPLER(sampler_Pic);
            CBUFFER_START(UnityPerMaterial)
                float _Night; float4 _Glow, _Top, _Moon;
            CBUFFER_END
            struct V { float4 h : SV_POSITION; float3 d : TEXCOORD0; };
            V vert(float3 p : POSITION) { V o; o.h = TransformObjectToHClip(p); o.d = p; return o; }
            float H(float3 p) { p = frac(p * 0.1031); p += dot(p, p.zyx + 31.32); return frac((p.x + p.y) * p.z); }
            #define LOW 0.0977384
            half4 frag(V i) : SV_Target
            {
                float3 d = normalize(i.d), c;
                if (_Night > 0.5)
                {
                    float y = saturate(d.y); c = lerp(_Glow.rgb, _Top.rgb, 1 - exp(-y * 7)) + _Glow.rgb * 0.8 * exp(-y * 28);
                    float cl = Noise(d.xz / (d.y + 0.25) * 2.2) * 0.65 + Noise(d.zx / (d.y + 0.25) * 6.1) * 0.35; c += _Glow.rgb * 0.5 * smoothstep(0.5, 0.95, cl) * saturate(1 - y * 1.6);      // thin cloud lit from below
                    if (d.y > 0.05) { float3 q = d * 210, id = floor(q); float h = H(id); if (h > 0.9984) c += saturate(1 - length(frac(q) - 0.5) * 3.4) * (h - 0.9984) * 260 * saturate(d.y * 3 - 0.5) * _Moon.w; }       // beside floodlights only the brightest stars show
                    float a = acos(clamp(dot(d, normalize(_Moon.xyz)), -1, 1)); c += float3(0.95, 0.97, 1) * (smoothstep(0.0105, 0.0085, a) * 1.6 + 0.05 * exp(-a * 26)) * _Moon.w;
                }
                else
                {
                    float3 q = float3(d.x * _PWView.x - d.z * _PWView.y, d.y, d.x * _PWView.y + d.z * _PWView.x);
                    float3 e = SAMPLE_TEXTURE2D_LOD(_Pic, sampler_Pic, float2(atan2(q.x, q.z) / 6.2831853 + 0.5, (asin(clamp(q.y, -1, 1)) + LOW) / (1.5707963 + LOW)), 0).rgb; c = e / max(1 - e, 0.012);
                    c = lerp(c, lerp(_PWHor.rgb, _PWHorSun.rgb, pow(saturate(dot(normalize(d.xz), normalize(_PWSunDir.xz)) * 0.5 + 0.5), 3)), smoothstep(0.09, -0.01, d.y) * 0.75);       // the haze the far ground fades into
                }
                half3 o = Tone(c); o += (H(float3(i.h.xy, 1)) - 0.5) / 255.0;       // a touch of grain: no bands in smooth skies
                return half4(o, Spill(c));
            }
            ENDHLSL
        }
    }
}
