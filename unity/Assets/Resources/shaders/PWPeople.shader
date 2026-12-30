// Spectators and marshals as real bodies, for the best graphics on a PC (Folk.cs). The graphics chip looks up every corner of every person in a picture full of numbers (Tools/people3d.py) and blends between two moments of a movement.
Shader "PW/People"
{
    Properties
    {
        _Body ("Bodies, as numbers", 2D) = "black" {}
        _Skin ("Clothes, faces, hair", 2D) = "grey" {}
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" }
        HLSLINCLUDE
        #pragma target 4.5
        #pragma only_renderers d3d11
        #include "PWCommon.hlsl"
        Texture2D<float4> _Body; TEXTURE2D(_Skin); SAMPLER(sampler_Skin);
        struct Fan { float3 p; float yaw; uint who, first, shirt, legs; float size; uint more; }; struct Kin { uint info; uint4 tri; uint corners, flags; float shirt, legs, hem; };
        StructuredBuffer<Fan> _Fans; StructuredBuffer<uint> _Shown; StructuredBuffer<Kin> _Kin; int _First, _Level, _Tris;
        uint4 Raw(uint i) { return (uint4)(_Body.Load(int3(i & 2047, i >> 11, 0)) * 255 + 0.5); }
        float3 Spot(uint i) { uint4 b = Raw(i); uint w = b.x | b.y << 8 | b.z << 16 | b.w << 24; return float3((w & 2047) / 2047.0 * 2.4 - 1.2, ((w >> 11) & 2047) / 2047.0 * 2.4 - 0.05, (w >> 22) / 1023.0 * 2.4 - 1.2); }
        float3 Way(uint2 b) { float2 q = b / 255.0 * 2 - 1; float3 n = float3(q, 1 - abs(q.x) - abs(q.y)); if (n.z < 0) n.xy = (1 - abs(n.yx)) * (n.xy >= 0 ? 1.0 : -1.0); return normalize(n); }
        /// one corner of one person: where it is, the way it faces, how much light gets there, which corner of the body it is
        float3 Corner(uint vid, uint iid, out Fan f, out Kin k, out float3 n, out float light, out uint c, out float high)
        {
            f = _Fans[_Shown[_First + iid]]; k = _Kin[f.who & 15]; uint t = k.tri[_Level] + vid; uint4 b = Raw(_Tris + (t >> 1)); c = (t & 1) ? b.z | b.w << 8 : b.x | b.y << 8;
            uint F = (f.who >> 4) & 15; float x = 0; uint at = f.first;
            if (_Level < 3) { float span = 2.0 * (F - 1), s = fmod(_Time.y * 100 / (f.who >> 24) + ((f.who >> 16) & 255) * 0.37, span); s = F - 1 - abs(s - (F - 1)); uint i = min((uint)s, F - 2); x = smoothstep(0, 1, s - i); at += i * k.corners; }      // there and back again
            float3 p = Spot((at + c) * 2); if (_Level < 3) p = lerp(p, Spot((at + k.corners + c) * 2), x); uint tight = f.more >> 16; if (tight == 1) p.z -= 0.36 * saturate(1 - p.y / 0.48); else if (tight && p.y < 0.5) p.z = min(p.z, 0.24);      // little room between two rows: feet stay on their own step
            uint4 e = Raw((at + c) * 2 + 1); n = Way(e.xy); light = e.z / 255.0; high = p.y; float m = (f.who & 256) ? 1 : -1; p.x *= m; n.x *= m; p *= f.size;
            float a, g; sincos(f.yaw, a, g); n = float3(n.x * g + n.z * a, n.y, n.z * g - n.x * a); return f.p + float3(p.x * g + p.z * a, p.y, p.z * g - p.x * a);
        }
        float2 Cloth(Kin k, uint c, out half4 what) { uint4 u = Raw(k.info + c * 2); what = Raw(k.info + c * 2 + 1) / 255.0; return float2(u.x | u.y << 8, u.z | u.w << 8) / 65535.0; }
        void Hair(float2 uv, half what) { if (what > 0.75) clip(SAMPLE_TEXTURE2D(_Skin, sampler_Skin, uv).a - 0.38); }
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
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; half3 n : TEXCOORD2; half4 what : TEXCOORD3; half3 light : TEXCOORD4; nointerpolation half4 shirt : TEXCOORD5; nointerpolation half4 legs : TEXCOORD6; nointerpolation half4 k : TEXCOORD7; };
            half4 Dye(uint c, float lum) { return half4((c >> 16) & 255, (c >> 8) & 255, c & 255, 0) / 255.0 + half4(0, 0, 0, (c >> 24) ? 1 / lum : 0); }
            V vert(uint vid : SV_VertexID, uint iid : SV_InstanceID)
            {
                V o; Fan f; Kin k; float3 n; float light, high; uint c; o.w = Corner(vid, iid, f, k, n, light, c, high); o.h = TransformWorldToHClip(o.w); o.n = n; o.uv = Cloth(k, c, o.what); o.shirt = Dye(f.shirt, k.shirt); o.legs = Dye(f.legs, k.legs); o.k = half4(k.hem, k.flags & 1, k.flags >> 1, (f.shirt >> 24) == 254);
                half deep = ((f.more >> 8) & 255) / 255.0; o.light = half3(light, (f.more & 255) / 200.0, lerp(1, lerp(0.34, 1, smoothstep(0.10, 1.10, high)), deep)); return o;      // between the rows of a stand it is dark
            }
            half3 Dyed(half3 g, half4 to, half m) { half k = dot(g, half3(0.3, 0.59, 0.11)) * to.w; k = k > 1 ? 1 + 0.45 * (1 - exp(-(k - 1) / 0.45)) : max(k, 0.25); return lerp(g, saturate(to.rgb * k), m * step(0.001, to.w)); }      // cloth takes the new colour and keeps its folds, as in kit.py
            half4 frag(V i, bool front : SV_IsFrontFace) : SV_Target
            {
                PW_SEE(i.h); half4 t = SAMPLE_TEXTURE2D(_Skin, sampler_Skin, i.uv); if (i.what.a > 0.75) clip(t.a - 0.38); float3 v = normalize(_WorldSpaceCameraPos - i.w), n = normalize(i.n); if (dot(n, v) < -0.25) n = -n;
                half3 g = pow(t.rgb, 1 / 2.2); half body = step(i.what.a, 0.25) * i.what.r, tall = i.what.b * 2.4, up = smoothstep(i.k.x - 0.012, i.k.x + 0.012, tall); g = Dyed(g, i.shirt, up * body * lerp(t.a, 1, i.k.y)); g = Dyed(g, i.legs, (1 - up) * body * (1 - saturate(i.what.g * 2)) * lerp(1, t.a, i.k.z));
                half bands = i.k.w * body * (step(abs(tall - 1.10), 0.028) + step(abs(tall - 0.42), 0.028) * (1 - up)); g = lerp(g, 0.80, bands);      // a marshal's overall has bands that shine
                Surf q; q.c = pow(g, 2.2); q.c = lerp(dot(q.c, half3(0.3, 0.59, 0.11)).xxx, q.c, 0.86) * i.light.y * 0.92; q.smooth = i.what.a > 0.25 ? 0.32 : 0.16; q.metal = 0; q.ao = i.light.x * i.light.z; q.n = n;
                half sh = SunShadow(i.w, n) * saturate(i.light.x * 1.5) * lerp(1, i.light.z, 0.7); half3 col = LitRough(q, i.w, v, sh); half4 h = Haze(i.w); return half4(Tone(lerp(col, h.rgb, h.a)), Spill(col));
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
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; half a : TEXCOORD1; };
            V vz(uint vid : SV_VertexID, uint iid : SV_InstanceID) { V o; Fan f; Kin k; float3 n; float light, high; uint c; half4 what; o.h = TransformWorldToHClip(Corner(vid, iid, f, k, n, light, c, high)); o.uv = Cloth(k, c, what); o.a = what.a; return o; }
            half4 fz(V i) : SV_Target { Hair(i.uv, i.a); return 0; }
            ENDHLSL
        }
        Pass
        {
            Name "ShadowCaster" Tags { "LightMode"="ShadowCaster" }
            Cull Off ColorMask 0 ZWrite On
            HLSLPROGRAM
            #pragma vertex vs
            #pragma fragment fs
            float4 vs(uint vid : SV_VertexID, uint iid : SV_InstanceID) : SV_POSITION { Fan f; Kin k; float3 n; float light, high; uint c; float3 w = Corner(vid, iid, f, k, n, light, c, high); return ShadowPos(w, n * 0.2); }
            half4 fs() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
