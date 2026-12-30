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
        _Yard ("A lawn with beds, paths and worn spots (Yard.cs)", Float) = 0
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
            // phones: the plain picture, the rich one, and the rich one with lamps (PWCommon.hlsl). A PC build leaves the last two out (OneLook in ProjectSetup.cs)
            #pragma multi_compile_fragment _ PW_RICH PW_RICH_DARK
            #pragma multi_compile_local_fragment _ HILL
            #pragma multi_compile_local_fragment _ YARD
            #include "PWCommon.hlsl"
            TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex); TEXTURE2D(_Bump); SAMPLER(sampler_Bump); TEXTURE2D(_Alt); SAMPLER(sampler_Alt);
            CBUFFER_START(UnityPerMaterial)
                float4 _MainTex_ST, _Size, _Tint, _TintB; float _Deep, _Mow, _Keep, _Hill, _Cull, _Src, _Dst, _SrcA, _DstA, _ZW, _Yard;
            CBUFFER_END
            #include "PWGroundLook.hlsl"
            struct A { float3 p : POSITION; float4 n : NORMAL; half4 c : COLOR; float2 uv : TEXCOORD1; };
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; half3 n : TEXCOORD2; half4 c : TEXCOORD3; };
            V vert(A i) { V o; o.w = TransformObjectToWorld(i.p); o.h = TransformWorldToHClip(o.w); o.uv = i.uv; o.n = TransformObjectToWorldNormal(i.n.xyz); o.c = half4(Decode(i.c.rgb), i.c.a); return o; }
            half4 frag(V i) : SV_Target
            {
                PW_SEE(i.h); float3 v = _WorldSpaceCameraPos - i.w; float dist = length(v); v /= dist; half3 n; half shade, relief; half3 c = GroundLook(i.w, i.n, i.c.rgb, i.uv.y, dist, n, shade, relief);
                half sh = SunShadow(i.w, i.n); half3 col = Flat(c, i.w, n, sh) * lerp(1, 0.62 + 0.76 * relief, saturate(1.2 - dist / 60) * saturate(_Deep));
                col *= shade; col += c * _PWSun.rgb * sh * pow(saturate(dot(-v, _PWSunDir.xyz)), 5) * 0.35;                            // light through the blades when you look towards the sun
                return Finish(col, i.w, _Src < 1.5 ? Still() : i.c.a);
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
                float4 _MainTex_ST, _Size, _Tint, _TintB; float _Deep, _Mow, _Keep, _Hill, _Cull, _Src, _Dst, _SrcA, _DstA, _ZW, _Yard;
            CBUFFER_END
            float4 vz(float3 p : POSITION) : SV_POSITION { return TransformWorldToHClip(TransformObjectToWorld(p)); }
            half4 fz() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
