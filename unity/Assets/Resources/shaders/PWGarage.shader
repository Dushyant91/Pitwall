// The garages along the pit lane. Behind each open door is a room with depth: for every point of the door the look goes on into the room and finds its walls, floor and lamps,
// and in front of them the car and its crew. The pictures come from Tools/garage.py; the numbers here are the measures and the cameras used there.
Shader "PW/Garage"
{
    Properties
    {
        _MainTex ("Wall (a: 0 where the door is open)", 2D) = "white" {}
        _GlowTex ("The rooms", 2D) = "black" {}
        _Front ("Car and crew", 2D) = "black" {}
        _Lamps ("Strength of their lamps", Float) = 1
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" }
        HLSLINCLUDE
        #define PW_GROUND _PWRoadUp.rgb
        #include "PWCommon.hlsl"
        CBUFFER_START(UnityPerMaterial)
            float _Lamps;
        CBUFFER_END
        ENDHLSL
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            Cull Front                      // the baked triangles run the web's way round
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            // phones: the plain picture, the rich one, and the rich one with lamps (PWCommon.hlsl). A PC build leaves the last two out (OneLook in ProjectSetup.cs)
            #pragma multi_compile_fragment _ PW_RICH PW_RICH_DARK
            TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex); TEXTURE2D(_GlowTex); SAMPLER(sampler_GlowTex); TEXTURE2D(_Front); SAMPLER(sampler_Front);
            struct A { float3 p : POSITION; float4 n : NORMAL; half4 c : COLOR; float2 uv : TEXCOORD1; };
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; float3 n : TEXCOORD2; float side : TEXCOORD3; };
            V vert(A i) { V o; o.w = TransformObjectToWorld(i.p); o.h = TransformWorldToHClip(o.w); o.uv = i.uv; o.n = TransformObjectToWorldNormal(i.n.xyz); o.side = i.c.b > 0.5 ? 1 : -1; return o; }

            static const float2 LOW = float2(0.35, 0), HIGH = float2(5.65, 3.45), SIZE = float2(6, 4.5), GRID = float2(4, 3);      // the opening, one garage, garages in a picture
            static const float DEEP = 8.6, NEAR = 2.6, EDGE = 0.005; static const float3 EYE = float3(3, 1.8, 7), FAR = float3(3, 1.9, 22);
            /// where a point of the room is in a picture taken from there
            float2 Seen(float3 p, float3 eye) { return eye.xy + (p.xy - eye.xy) * (eye.z / (eye.z + p.z)); }
            float2 Place(float2 cell, float2 m) { return (cell + EDGE + m / SIZE * (1 - 2 * EDGE)) / GRID; }
            half4 frag(V i) : SV_Target
            {
                PW_SEE(i.h); float3 v = normalize(_WorldSpaceCameraPos - i.w), n = normalize(i.n); half4 t = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv);
                Surf q; q.c = t.rgb * lerp(1, 0.8, _PWFog.w); q.smooth = 0.3; q.metal = 0; q.ao = 1; q.n = n; half3 col = Lit(q, i.w, v, SunShadow(i.w, n));
                float2 g = i.uv * GRID, cell = floor(g), m = clamp((g - cell - EDGE) / (1 - 2 * EDGE) * SIZE, LOW, HIGH);
                float3 d = float3(dot(v, cross(float3(0, 1, 0), n)) * i.side, -v.y, max(dot(v, n), 0.04)); d.xy += step(abs(d.xy), 1e-4) * 1e-4;              // into the room: x to the right in the picture, y up, z away
                float3 k = float3((lerp(LOW, HIGH, step(0, d.xy)) - m) / d.xy, DEEP / d.z); half3 room = SAMPLE_TEXTURE2D(_GlowTex, sampler_GlowTex, Place(cell, Seen(float3(m, 0) + d * max(min(min(k.x, k.y), k.z), 0), EYE))).rgb;
                float2 f = Seen(float3(m + d.xy * (NEAR / d.z), NEAR), FAR); half4 men = SAMPLE_TEXTURE2D(_Front, sampler_Front, Place(cell, clamp(f, LOW, HIGH))); men.a *= f.x > LOW.x && f.x < HIGH.x && f.y > LOW.y && f.y < HIGH.y;
                return Finish(lerp(lerp(room, men.rgb, men.a) * _Lamps, col, t.a), i.w);
            }
            ENDHLSL
        }
        Pass
        {
            Name "DepthOnly" Tags { "LightMode"="DepthOnly" }      // for the best graphics on a PC (Film.cs)
            Cull Front ColorMask 0 ZWrite On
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
