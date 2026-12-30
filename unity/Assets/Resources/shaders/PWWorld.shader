// Buildings, stands, walls, signs. Colour, shine and glow are stored per vertex; pictures can carry a glass mask (FACADE).
Shader "PW/World"
{
    Properties
    {
        _MainTex ("Texture", 2D) = "white" {}
        _GlowTex ("Glow", 2D) = "white" {}
        _Grain ("Concrete", 2D) = "grey" {}
        _Tint ("Tint", Color) = (1,1,1,1)
        _NoFog ("No fog", Float) = 0
        _Lamps ("Strength of lit windows", Float) = 1
        _High ("How far a front stands out", 2D) = "grey" {}
        _Shop ("Shops at street level", 2D) = "grey" {}
        _ShopHigh ("The same for the shops", 2D) = "grey" {}
        _Street ("1: with shops; 2: pictures of spectators, 3: of the crews", Float) = 0
        _Look ("1: shutters in the colours of each house", Float) = 0
        [HideInInspector] _Cull ("", Float) = 2
        [HideInInspector] _Src ("", Float) = 1
        [HideInInspector] _Dst ("", Float) = 0
        [HideInInspector] _SrcA ("", Float) = 1
        [HideInInspector] _DstA ("", Float) = 0
        [HideInInspector] _ZW ("", Float) = 1
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" }
        HLSLINCLUDE
        #define PW_GROUND lerp(_PWBounce.rgb, _PWRoadUp.rgb, 0.7)
        #include "PWCommon.hlsl"
        TEXTURE2D(_MainTex); SAMPLER(sampler_MainTex);
        TEXTURE2D(_GlowTex); SAMPLER(sampler_GlowTex);
        TEXTURE2D(_Grain); SAMPLER(sampler_Grain);
        CBUFFER_START(UnityPerMaterial)
            float4 _MainTex_ST, _GlowTex_ST, _Tint;
            float _NoFog, _Lamps, _Cull, _Src, _Dst, _SrcA, _DstA, _ZW, _Street, _Look;
        CBUFFER_END
        #if PW_DESK
        /// close by, real people stand where these pictures are (Folk.cs)
        void Alive(float2 uv, float3 w) { if (_Street > 1.5 && _PWFine > 0.5 && (_Street < 2.5 || uv.x > 0.8335 && uv.y < 0.5)) clip(distance(w, _WorldSpaceCameraPos) - _PWFolk); }
        #define PW_ALIVE(uv, w) Alive(uv, w)
        #else
        #define PW_ALIVE(uv, w)
        #endif
        ENDHLSL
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
            #pragma multi_compile_local_fragment _ KIND_UNLIT FACADE PLAIN SEATS WIRE
            #pragma multi_compile_local_fragment _ GLOWMAP
            #pragma multi_compile_local_fragment _ CUTOUT

            struct A { float3 p : POSITION; float4 n : NORMAL; half4 c : COLOR; half4 e : TEXCOORD0; float2 uv : TEXCOORD1; };
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; half4 n : TEXCOORD2; half4 c : TEXCOORD3; half3 e : TEXCOORD4; };
            V vert(A i)
            {
                V o; o.w = TransformObjectToWorld(i.p); o.h = TransformWorldToHClip(o.w); o.uv = TRANSFORM_TEX(i.uv, _MainTex);
                o.n = half4(TransformObjectToWorldNormal(i.n.xyz), saturate(i.n.w));
                o.c = half4(Decode(i.c.rgb), i.c.a) * _Tint; o.e = Decode(i.e.rgb) * (i.e.a * 4.0);
                return o;
            }
            #if defined(FACADE)
            TEXTURE2D(_Shop); bool Street(float2 u) { return _Street > 0.5 && _Street < 1.5 && u.y > 0 && u.y < 0.125; }
            #endif
            #if PW_DESK && defined(FACADE)
            // fronts of buildings on a PC: windows sit back in the wall, sills and balconies stand out, and both throw shadows
            TEXTURE2D(_High); TEXTURE2D(_ShopHigh);
            float High(float2 u, float2 dx, float2 dy) { UNITY_BRANCH if (Street(u)) return SAMPLE_TEXTURE2D_GRAD(_ShopHigh, sampler_MainTex, u * float2(1, 8), dx * float2(1, 8), dy * float2(1, 8)).r; return SAMPLE_TEXTURE2D_GRAD(_High, sampler_MainTex, u, dx, dy).r; }
            void Relief(float3 w, float3 n, float3 v, float dist, float2 dx, float2 dy, float3 wx, float3 wy, inout float2 uv, out half sun, out half3 tilt)
            {
                sun = 1; tilt = 0; float fade = saturate(2 - dist / 80); if (fade <= 0) return;
                float3 T = normalize(float3(n.z, 0, -n.x)); float ax = dot(wx, T), ay = dot(wy, T); float2 per = float2((dx.x * ax + dy.x * ay) / max(ax * ax + ay * ay, 1e-9), (dx.y * wx.y + dy.y * wy.y) / max(wx.y * wx.y + wy.y * wy.y, 1e-9));      // picture per metre
                float D = 2.0 * fade, nv = max(dot(v, n), 0.14); float2 inw = float2(dot(-v, T), -v.y) / nv * per * D; const float TOP = 0.87, LOW = 0.385; int N = (int)lerp(22, 9, nv);
                float z = TOP, dz = (TOP - LOW) / N, h = 0, h0 = 0; float2 u = uv - inw * (TOP - 0.502); [loop] for (int k = 0; k < N; k++) { h = High(u, dx, dy); if (h >= z) break; h0 = h; z -= dz; u += inw * dz; }
                float a = h - z, b = z + dz - h0, t = saturate(a / max(a + b, 1e-4)); u -= inw * dz * t; z += dz * t; uv = u; float ns = dot(_PWSunDir.xyz, n);
                if (ns > 0.03) { float2 out1 = float2(dot(_PWSunDir.xyz, T), _PWSunDir.y) / max(ns, 0.12) * per * D; float reach = min(TOP - z, 0.45), dark = 0, j = Swirl(PWPix); [loop] for (int e = 0; e < 9; e++) { float q = reach * (e + 0.3 + 0.7 * j) / 9; dark = max(dark, saturate((High(u + out1 * q, dx, dy) - z - q - 0.008) * 28)); } sun = 1 - dark; }
                float2 st = max(abs(dx) + abs(dy), 1.0 / 2048); tilt = clamp((High(u - float2(st.x, 0), dx, dy) - High(u + float2(st.x, 0), dx, dy)) * D * per.x / (2 * st.x), -1, 1) * T; tilt.y = clamp((High(u - float2(0, st.y), dx, dy) - High(u + float2(0, st.y), dx, dy)) * D * per.y / (2 * st.y), -1, 1); tilt *= 0.7 * fade;
            }
            #endif
            half4 frag(V i) : SV_Target
            {
                PW_SEE(i.h);
                #if defined(FACADE)
                float2 dx = ddx(i.uv), dy = ddy(i.uv); half still = 1; half3 tilt = 0; half4 t; bool upright = abs(i.n.y) < 0.4;
                #if PW_DESK
                float3 wx = ddx(i.w), wy = ddy(i.w);
                UNITY_BRANCH if (_PWFine > 0.5 && upright) { float3 v0 = _WorldSpaceCameraPos - i.w; float l0 = length(v0); Relief(i.w, normalize(i.n.xyz), v0 / l0, l0, dx, dy, wx, wy, i.uv, still, tilt); }
                #endif
                UNITY_BRANCH if (_PWRich > 0.5 && upright && Street(i.uv)) t = SAMPLE_TEXTURE2D_GRAD(_Shop, sampler_MainTex, i.uv * float2(1, 8), dx * float2(1, 8), dy * float2(1, 8)); else t = SAMPLE_TEXTURE2D_GRAD(_MainTex, sampler_MainTex, i.uv, dx, dy);
                half4 c = t * i.c;
                #else
                half4 t = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv), c = t * i.c;
                #endif
                #if CUTOUT
                PW_ALIVE(i.uv, i.w); clip(c.a - 0.33);
                #endif
                #if WIRE
                UNITY_BRANCH if (c.a < 0.01) return 0;      // a fence is mostly holes
                #endif
                #if KIND_UNLIT
                half4 z = Haze(i.w); half fog = _NoFog > 0.5 ? 0 : z.a; c.a *= 1 - fog; if (_Src < 1.5) { c.rgb = lerp(c.rgb, z.rgb, fog); c.a = Spill(c.rgb); } return half4(Tone(c.rgb), c.a);
                #else
                float3 v = normalize(_WorldSpaceCameraPos - i.w), n = normalize(i.n.xyz); if (_Cull < 0.5 && dot(n, v) < 0 && abs(n.y) < 0.95) n = -n;
                Surf q; q.smooth = i.n.w * 0.9; q.metal = 0; q.ao = 1; q.n = n; q.c = c.rgb;
                half3 e = i.e;
                #if !GLOWMAP
                if (PW_LAMPS) e *= 1 + 9 * smoothstep(1.0, 3.0, max(e.r, max(e.g, e.b)));      // looking into a lamp blinds
                #endif
                #if GLOWMAP
                e *= SAMPLE_TEXTURE2D(_GlowTex, sampler_GlowTex, i.uv).rgb * _Lamps;
                #endif
                #if SEATS
                q.c = lerp(half3(0.05, 0.052, 0.058), t.rgb, t.a) * i.c.rgb; c.a = i.c.a;
                #elif FACADE
                t = lerp(t, half4(0.30, 0.295, 0.285, 0) * (0.8 + 0.4 * Noise(i.w.xz)), step(0.6, n.y));                              // flat roofs: felt and gravel, no windows
                q.c = t.rgb * lerp(i.c.rgb, 1, t.a); q.smooth = lerp(0.18, 0.93, t.a); c.a = i.c.a;       // window glass keeps its own colour and mirrors the sky
                q.ao = lerp(1, 0.86, t.a);
                UNITY_BRANCH if (_PWRich > 0.5 && upright)
                {   // rain and soot leave streaks, no two panes hang quite alike
                    float al = dot(i.w, float3(n.z, 0, -n.x)); 
                    #if PW_DESK
                    q.c *= lerp((0.74 + 0.40 * Noise(float2(al * 0.13, i.w.y * 0.07))) * (0.86 + 0.26 * Noise(float2(al * 1.9, i.w.y * 0.11))), 1, t.a);
                    #else
                    half2 rain = Noise4(float2(al * 0.40, i.w.y * 0.06)).rg; q.c *= lerp((0.74 + 0.40 * rain.x) * (0.86 + 0.26 * rain.y), 1, t.a);
                    #endif
                    float2 pane = floor(i.uv * float2(16, 8)); float2 r2 = frac(sin(dot(pane, float2(12.9898, 78.233)) + float2(0, 4.7)) * 43758.5453) - 0.5; q.n = normalize(n + tilt * (1 - t.a) + t.a * (float3(n.z, 0, -n.x) * r2.x * 0.05 + float3(0, r2.y * 0.04, 0))); q.c = lerp(q.c, q.c * (0.55 + 0.9 * abs(r2.x) * 2), t.a); PWShine = lerp(0.04, 0.075, t.a);
                    float no = floor(i.c.a * 255 + 0.5); if (no < 254.5)
                    {   // Monaco (Town.cs): every house has a number, for shutters in its own colour, and other panes behind which the blinds are down
                        half shut = _Look * (1 - t.a) * smoothstep(0.15, 0.40, (t.b - t.r) / (t.b + 0.01)); half3 paint = no % 5 < 1 ? half3(0.075, 0.150, 0.075) : no % 5 < 2 ? half3(0.300, 0.335, 0.350) : no % 5 < 3 ? half3(0.130, 0.062, 0.030) : no % 5 < 4 ? half3(0.115, 0.190, 0.250) : half3(0.60, 0.58, 0.53); q.c = lerp(q.c, paint * clamp(dot(t.rgb, half3(0.3, 0.6, 0.1)) / 0.155, 0.25, 1.5), shut);
                        float r3 = frac(sin(dot(pane, float2(39.346, 11.135)) + no * 7.13) * 24634.6345); q.c = lerp(q.c, q.c * (0.5 + 1.3 * r3), t.a);
                    }
                    if (_PWNight > 0.5 && Street(i.uv)) e += t.rgb * t.a * 1.6 * _Lamps;
                }
                #elif PLAIN
                float2 g = abs(n.y) > 0.6 ? i.w.xz : abs(n.x) > abs(n.z) ? i.w.zy : i.w.xy;                                              // painted and bare things are never one flat colour
                half4 gr = SAMPLE_TEXTURE2D(_Grain, sampler_Grain, g / 3.7); q.c = lerp(q.c, dot(q.c, half3(0.3, 0.6, 0.1)) * half3(0.62, 0.86, 0.34), saturate((q.c.g / max(max(q.c.r, q.c.b), 0.004) - 1.15) * 1.4));       // hedges and lawns: leaf green, not paint green
                q.c *= (0.66 + 0.68 * gr.b) * (0.86 + 0.28 * Noise(g * 0.5)); q.smooth = saturate(q.smooth + (gr.b - 0.5) * 0.2);
                UNITY_BRANCH if (_PWRich > 0.5 && n.y > 0.5 && n.y < 0.99 && i.c.r > i.c.g * 2 && i.c.r > 0.12)
                {   // roofs of clay tiles: round ones in rows, no two burnt alike, grey with age here and there
                    float2 down = normalize(n.xz), side = float2(-down.y, down.x), at = float2(dot(i.w.xz, side) / 0.26, i.w.y / sqrt(1 - n.y * n.y) / 0.38); half see = saturate(1.4 - fwidth(at.x) * 2.2), a = frac(at.x), b = frac(at.y), one = frac(sin(dot(floor(at), float2(12.9898, 78.233))) * 43758.5453);
                    q.c = lerp(dot(q.c, half3(0.3, 0.6, 0.1)).xxx, q.c, 0.80) * (0.66 + 0.34 * Noise(i.w.xz / 3.1) + 0.30 * Noise(i.w.zx / 0.9)); q.c = lerp(q.c, half3(0.155, 0.135, 0.110), smoothstep(0.55, 0.85, Noise(i.w.xz / 1.7) * 0.6 + Noise(i.w.zx / 7) * 0.4) * 0.6);
                    q.c *= lerp(0.80, (0.42 + 0.66 * sin(a * 3.14159)) * (0.62 + 0.42 * smoothstep(0, 0.22, b)) * (0.76 + 0.48 * one), see); float2 tip = side * (cos(a * 3.14159) * 0.75 * see); q.n = normalize(n + float3(tip.x, 0, tip.y)); q.smooth = 0.12;
                }
                #endif
                #if SEATS || CUTOUT
                if (_PWRich > 0.5) q.c = lerp(dot(q.c, half3(0.3, 0.59, 0.11)).xxx, q.c, 0.72) * 0.82;      // a crowd is duller than its shirts
                #endif
                q.c *= lerp(1, 0.8, _PWFog.w); q.smooth = lerp(q.smooth, max(q.smooth, 0.55), _PWFog.w * saturate(n.y));
                half sh = SunShadow(i.w, n);
                #if PW_DESK && defined(FACADE)
                sh = min(sh, still);
                #endif
                #if CUTOUT
                q.n = normalize(n + float3(0, 0.8, 0) + _PWSunDir.xyz * 0.45); sh = lerp(0.25, 1, sh);        // people are round: with the sun behind them it still catches their heads and shoulders
                #endif
                #if WIRE
                half3 col = LitRough(q, i.w, v, sh);
                #else
                half3 col = Lit(q, i.w, v, sh) + e;
                #endif
                half4 h = Haze(i.w); col = lerp(col, h.rgb, _NoFog > 0.5 ? 0 : h.a); return half4(Tone(col), _Src < 1.5 ? Spill(col) : c.a);
                #endif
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
            #pragma multi_compile_local_fragment _ CUTOUT
            struct A { float3 p : POSITION; float4 n : NORMAL; float2 uv : TEXCOORD1; };
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; };
            V vs(A i) { V o; o.w = TransformObjectToWorld(i.p); o.h = ShadowPos(o.w, TransformObjectToWorldNormal(i.n.xyz)); o.uv = TRANSFORM_TEX(i.uv, _MainTex); return o; }
            half4 fs(V i) : SV_Target
            {
                #if CUTOUT
                PW_ALIVE(i.uv, i.w); clip(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).a - 0.33);
                #endif
                return 0;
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
            #pragma multi_compile_local_fragment _ CUTOUT
            struct A { float3 p : POSITION; float2 uv : TEXCOORD1; };
            struct V { float4 h : SV_POSITION; float2 uv : TEXCOORD0; float3 w : TEXCOORD1; };
            V vz(A i) { V o; o.w = TransformObjectToWorld(i.p); o.h = TransformWorldToHClip(o.w); o.uv = TRANSFORM_TEX(i.uv, _MainTex); return o; }
            half4 fz(V i) : SV_Target
            {
                #if CUTOUT
                PW_ALIVE(i.uv, i.w); clip(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).a - 0.33);
                #endif
                return 0;
            }
            ENDHLSL
        }
    }
}
