// Unlit, see-through things: shadows under cars, skid marks, racing line, ghost, spray, rain, clouds.
Shader "PW/Flat"
{
    Properties
    {
        _MainTex ("Texture", 2D) = "white" {}
        _Color ("Colour", Color) = (1,1,1,1)
        _Bias ("Depth bias", Float) = 0
        _NoFog ("No fog", Float) = 0
        _Rim ("Rim", Float) = 0
        _Lit ("Takes the light around it", Float) = 0
        _Boost ("Brighter than white", Vector) = (1,1,1,1)
        [HideInInspector] _Dst ("", Float) = 10
        [HideInInspector] _Glows ("Light of its own spills over (Lens.cs)", Float) = 0
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "Queue"="Transparent" "RenderType"="Transparent" }
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            Cull Off ZWrite Off Blend SrcAlpha [_Dst], [_Glows] [_Dst] Offset [_Bias], [_Bias]
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            // phones: the plain picture and the rich one (PWCommon.hlsl). A PC build leaves the last two out (OneLook in ProjectSetup.cs)
            #pragma multi_compile _ PW_RICH
            #include "PWCommon.hlsl"
            TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex);
            CBUFFER_START(UnityPerMaterial)
                float4 _MainTex_ST, _Color, _Boost; float _Bias, _NoFog, _Rim, _Lit, _Dst, _Glows;
            CBUFFER_END
            struct A { float3 p : POSITION; float3 n : NORMAL; half4 c : COLOR; float2 uv : TEXCOORD0; float2 g : TEXCOORD1; };      // g: smoke only, the height of the ground under a puff and how fast it fades towards it
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; half4 c : TEXCOORD1; float3 w : TEXCOORD2; float3 n : TEXCOORD3; float2 g : TEXCOORD4; };
            V vert(A i)
            {
                V o; o.w = TransformObjectToWorld(i.p); o.h = TransformWorldToHClip(o.w); o.uv = i.uv; o.c = (_Rim > 0.5 ? 1 : i.c) * _Color; o.n = TransformObjectToWorldNormal(i.n); o.g = i.g;
                // haze and light change slowly, so the corners are enough: in the rain many layers of spray lie on top of each other
                if (_NoFog < 0.5) o.c.a *= 1 - Haze(o.w).a;
                if (_Lit > 0.5) o.c.rgb *= _PWSun.rgb * 0.6 + Ambient(half3(0, 1, 0)) + _PWNight * 0.35;
                o.c.rgb *= _Boost.rgb; if (_Lit > 0.5) o.c.rgb = Tone(o.c.rgb);      // smoke is one soft colour: tone mapping it at its corners is enough
                return o;
            }
            half4 frag(V i) : SV_Target
            {
                half4 c = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv) * i.c;
                if (_Rim > 0.5) { float3 v = normalize(_WorldSpaceCameraPos - i.w); float f = 1 - abs(dot(normalize(i.n), v)); c.rgb *= 0.55 + 1.4 * f; c.a *= 0.45 + 0.9 * f; }
                if (_Lit > 0.5) c.a *= saturate((i.w.y - i.g.x) * i.g.y);
                return half4(_Lit > 0.5 ? c.rgb : Tone(c.rgb), saturate(c.a));
            }
            ENDHLSL
        }
    }
}
