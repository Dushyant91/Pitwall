// Blades of grass and leaves of hedges, for the best graphics on a PC (Turf.cs). Every tuft is a handful of blades, made up on the graphics chip; each blade has the colour of the ground right where it stands.
Shader "PW/Grass"
{
    Properties
    {
        _MainTex ("Surface", 2D) = "grey" {}
        _Bump ("Slopes", 2D) = "grey" {}
        _Alt ("Second surface", 2D) = "grey" {}
        _Size ("As in PW/Ground", Vector) = (3, 4, 0.5, 0.8)
        _Tint ("", Vector) = (1,1,1,0)
        _TintB ("", Vector) = (1, 1, 1, 0)
        _Hill ("", Float) = 0
        _Deep ("", Float) = 0.7
        _Mow ("", Float) = 0
        _Keep ("", Float) = 1
        _Yard ("", Float) = 0
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" "Queue"="Geometry+50" }
        HLSLINCLUDE
        #pragma target 4.5
        #pragma only_renderers d3d11
        #define PW_CORNERS
        #include "PWCommon.hlsl"
        TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex); TEXTURE2D(_Bump); SAMPLER(sampler_Bump); TEXTURE2D(_Alt); SAMPLER(sampler_Alt);
        CBUFFER_START(UnityPerMaterial)
            float4 _Size, _Tint, _TintB; float _Deep, _Mow, _Keep, _Hill, _Yard;
        CBUFFER_END
        #define _Cull 1
        #include "PWGroundLook.hlsl"
        struct Tuft { float3 p; uint a, c; };
        StructuredBuffer<Tuft> _Tufts; int _First, _Few, _Leaf; float _Share, _Zoom;
        float4 Rnd(float2 s) { float4 q = frac(float4(s.xyx, s.y) * float4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return frac((q.xxyz + q.yzzw) * q.zywx); }
        /// one corner of one blade: where it is, which way it faces, how far up the blade
        float3 Blade(uint vid, uint iid, out float3 root, out float3 up, out half3 n, out half high, out uint kind, out half4 r, out uint3 vc, out float along)
        {
            Tuft t = _Tufts[_First + iid]; uint b, k; static const uint at[9] = { 0, 1, 2, 2, 1, 3, 2, 3, 4 }; if (_Few) { b = vid / 3; k = vid % 3; k = k == 2 ? 4 : k; } else { b = vid / 9; k = at[vid % 9]; }
            float rank = (t.a & 255) / 255.0; up = float3(((t.a >> 8) & 255) / 127.5 - 1, 0, ((t.a >> 16) & 255) / 127.5 - 1); up.y = sqrt(saturate(1 - dot(up.xz, up.xz))); kind = (t.a >> 24) & 3; vc = uint3(t.c & 255, (t.c >> 8) & 255, (t.c >> 16) & 255); along = (t.c >> 24) / 255.0 / 3;
            float2 s = t.p.xz * 7.3 + b * float2(13.7, 5.1); r = Rnd(s); float4 r2 = Rnd(s.yx + 91.7); float a = r.x * 6.2831853, d = distance(t.p, _WorldSpaceCameraPos) / _Zoom, grow = saturate((_Share - rank) * 14 + 0.5) / sqrt(max(_Share, 0.1)); high = k == 4 ? 1 : k > 1 ? 0.55 : 0; float side = k == 4 ? 0 : (k & 1) ? 1 : -1;
            float3 tx = normalize(cross(up, float3(0.31, 0.2, 0.93))), tz = cross(up, tx);
            if (kind == 2)
            {   // a leaf of a hedge, pointing outwards and up
                root = t.p + (tx * (r.y - 0.5) + tz * (r.z - 0.5)) * 0.42; float3 dir = normalize(up * (0.55 + 0.7 * r2.x) + (tx * cos(a) + tz * sin(a)) * 0.9 + float3(0, 0.25, 0)), w = normalize(cross(dir, up + float3(0.01, 0, 0.02))); float l = max(0.085 * (0.7 + 0.6 * r.w), d * 0.0034) * grow;
                root += up * (0.10 * r2.y - 0.05); n = normalize(cross(w, dir)); n *= dot(n, up) < 0 ? -1 : 1; n = normalize(n + up * 0.9); float3 p = root + dir * (l * high) + w * (side * l * (high > 0.3 ? 0.34 : 0.10)); high = 0.35 + 0.65 * r2.y; return p;
            }
            float tall = kind == 0 ? 0.040 + 0.045 * r.w * r.w : (0.08 + 0.17 * r.w) * (0.35 + 1.2 * Noise(t.p.xz * 0.23)), thin = kind == 0 ? 0.0026 : 0.0032; tall *= min(grow, 1) * (1 + max(grow - 1, 0) * 0.25); thin = max(thin, d * 0.00055) * (1 + max(grow - 1, 0) * 0.6);
            if (_Yard > 0.5) { half thinned = saturate(1.15 - 1.3 * YardAt(t.p.xz).bare); tall *= thinned; thin *= step(0.12, thinned); }
            root = t.p + (tx * (r.y - 0.5) + tz * (r.z - 0.5)) * (kind == 0 ? 0.34 : 0.42); float3 f = tx * cos(a) + tz * sin(a), w = tx * -sin(a) + tz * cos(a); float bend = (0.25 + 0.75 * r2.x) * 0.75, wind = (sin(_Time.y * 1.9 + root.x * 0.35 + root.z * 0.22) * 0.5 + sin(_Time.y * 3.7 + root.x * 1.9) * 0.2) * (kind == 0 ? 0.05 : 0.16);
            float3 p = root + up * (tall * high * (1 - 0.25 * bend * high)) + f * (tall * high * high * bend) + float3(0.8, 0, 0.6) * (wind * tall * high * high) + w * (side * thin * (1 - high * 0.35)); n = normalize(up * 1.15 + f * 0.55 + w * (side * 0.35)); return p - up * 0.004;
        }
        ENDHLSL
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            Cull Off
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            #pragma multi_compile_local_vertex _ HILL
            struct V { float4 h : SV_POSITION; float3 w : TEXCOORD0; half3 n : TEXCOORD1; half4 c : TEXCOORD2; half3 up : TEXCOORD3; half thick : TEXCOORD4; };
            V vert(uint vid : SV_VertexID, uint iid : SV_InstanceID)
            {
                V o; float3 root, up; half high; uint kind; half4 r; uint3 vc; float along; o.w = Blade(vid, iid, root, up, o.n, high, kind, r, vc, along); o.h = TransformWorldToHClip(o.w); o.up = up;
                half3 gn; half shade, relief; half3 c = GroundLook(root, up, Decode(vc / 255.0), along, distance(root, _WorldSpaceCameraPos), gn, shade, relief) * lerp(1, 0.62 + 0.76 * relief, 0.6);
                if (kind == 2) c = lerp(half3(0.030, 0.056, 0.016), half3(0.105, 0.140, 0.036), r.w * r.w) * (0.75 + 0.5 * Noise(root.xz * 0.4)) * lerp(1, 0.8, _PWFog.w); else { c *= 0.78 + 0.62 * r.w; c = lerp(c, dot(c, half3(0.3, 0.6, 0.1)) * half3(1.42, 1.02, 0.42), step(0.92, r.z) * 0.55); }      // here and there a dry one
                o.c = half4(c, kind == 2 ? high : lerp(0.42, 1.12, high)); o.thick = kind == 2 ? 0.8 : 1; return o;
            }
            half4 frag(V i) : SV_Target
            {
                PW_SEE(i.h); float3 v = normalize(_WorldSpaceCameraPos - i.w); half3 n = normalize(i.n); half sh = SunShadow(i.w, i.up), nl = dot(n, _PWSunDir.xyz), back = pow(saturate(dot(-v, _PWSunDir.xyz)), 4); half3 none = 0;
                half3 col = i.c.rgb * i.c.a * (_PWSun.rgb * sh * (saturate(nl * 0.8 + 0.2) + (0.13 + 0.8 * back) * i.thick * half3(0.95, 1, 0.42) * saturate(0.9 - nl)) + Ambient(n) * PWSeen.x + Floods(i.w, n, v, 0, none));
                col += EnvAt(reflect(-v, n), 0.6, i.w) * (0.02 + 0.10 * pow(1 - saturate(dot(n, v)), 4)) * i.c.a * PWSeen.x; return Finish(col, i.w);
            }
            ENDHLSL
        }
        Pass
        {
            Name "DepthOnly" Tags { "LightMode"="DepthOnly" }
            Cull Off ColorMask 0 ZWrite On
            HLSLPROGRAM
            #pragma vertex vz
            #pragma fragment fz
            float4 vz(uint vid : SV_VertexID, uint iid : SV_InstanceID) : SV_POSITION { float3 root, up; half3 n; half high; uint kind; half4 r; uint3 vc; float along; return TransformWorldToHClip(Blade(vid, iid, root, up, n, high, kind, r, vc, along)); }
            half4 fz() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
