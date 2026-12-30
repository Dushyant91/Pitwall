// The racing line that helps the driver: every point knows the speed it can be driven at, and is coloured by how fast the car is going now.
// Green: carry on. Yellow: at the limit. Red: too fast for this point, brake.
Shader "PW/Line"
{
    Properties
    {
        _Speed ("Speed of the car, m/s", Float) = 0
        _Alpha ("How solid", Float) = 0.6
        _Bias ("Depth bias", Float) = -2
        [HideInInspector] _SrcA ("", Float) = 0
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "Queue"="Transparent" "RenderType"="Transparent" }
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            Cull Off ZWrite Off Blend SrcAlpha OneMinusSrcAlpha, [_SrcA] OneMinusSrcAlpha Offset [_Bias], [_Bias]
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            // phones: the plain picture and the rich one (PWCommon.hlsl). A PC build leaves the last two out (OneLook in ProjectSetup.cs)
            #pragma multi_compile _ PW_RICH
            #include "PWCommon.hlsl"
            CBUFFER_START(UnityPerMaterial)
                float _Speed, _Alpha, _Bias, _SrcA;
            CBUFFER_END
            struct A { float3 p : POSITION; float3 q : TEXCOORD0; };      // q: across the line -1 to 1, the speed of this point (m/s), metres along the lap
            struct V { float4 h : SV_POSITION; float3 q : TEXCOORD0; float3 w : TEXCOORD1; };
            V vert(A i) { V o; o.w = TransformObjectToWorld(i.p); o.h = TransformWorldToHClip(o.w); o.q = i.q; return o; }
            half4 frag(V i) : SV_Target
            {
                float r = _Speed / max(i.q.y, 1);
                half3 c = lerp(half3(0.024, 0.68, 0.10), half3(1, 0.62, 0.014), smoothstep(0.93, 0.985, r)); c = lerp(c, half3(1, 0.022, 0.022), smoothstep(1.0, 1.04, r));
                float across = abs(i.q.x), s = (i.q.z - across * 0.55) / 2.4, f = frac(s), w = fwidth(s);      // arrowheads that melt into a plain line far away
                half arrow = lerp(smoothstep(0, 0.12 + w, f) * (1 - smoothstep(0.74 - w, 0.86, f)), 0.72, saturate(w * 2.5));
                half a = _Alpha * (0.4 + 0.6 * arrow) * (1 - smoothstep(0.72, 1, across)) * (1 - Haze(i.w).a);
                return half4(Tone(c), a);
            }
            ENDHLSL
        }
    }
}
