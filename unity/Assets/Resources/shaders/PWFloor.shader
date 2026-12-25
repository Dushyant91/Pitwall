// The polished showroom floor in the menus: dark, with a pool of light round the car. The car itself is drawn a second time upside down below it (App.cs, Stage), and shows through as the reflection.
Shader "PW/Floor"
{
    Properties { _Back ("Background, as shown on the screen", Vector) = (0.027, 0.027, 0.043, 1) }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "Queue"="Transparent-100" "RenderType"="Transparent" }
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            Cull Off ZWrite Off Blend SrcAlpha OneMinusSrcAlpha, Zero OneMinusSrcAlpha
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "PWCommon.hlsl"
            CBUFFER_START(UnityPerMaterial)
                float4 _Back;
            CBUFFER_END
            struct V { float4 h : SV_POSITION; float3 w : TEXCOORD0; };
            V vert(float3 p : POSITION) { V o; o.w = TransformObjectToWorld(p); o.h = TransformWorldToHClip(o.w); return o; }
            half4 frag(V i) : SV_Target
            {
                float3 v = normalize(_WorldSpaceCameraPos - i.w); half r = length(i.w.xz), up = saturate(v.y), pool = exp(-r * r * 0.045), edge = saturate(1.25 - r / 11), f = pow(1 - up, 4), patch_ = Noise(i.w.xz * 0.9) * 0.6 + Noise(i.w.zx * 3.7) * 0.4;
                half3 back = SRGBToLinear(_Back.rgb), c = back + Tone(half3(0.036, 0.037, 0.042) * (0.75 + 0.5 * patch_)) * pool + Tone(EnvAt(reflect(-v, normalize(float3((patch_ - 0.5) * 0.02, 1, 0))), 0.22 + 0.1 * patch_, i.w)) * (0.03 + 0.5 * f) * edge * edge;
                return half4(c, 1 - lerp(0.20, 0.62, f) * (0.85 + 0.3 * patch_));
            }
            ENDHLSL
        }
    }
}
