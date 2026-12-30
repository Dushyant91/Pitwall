// The cars. Paint and carbon under clear coat, rubber, bare metal, mirrors and lamps in one go: every point of the car says what it is made of (Tools/car_build.py).
// Everything mirrors the photographed sky; how much of the sky a point can see was worked out beforehand. Also used for plain things such as debris and start lights.
Shader "PW/Car"
{
    Properties
    {
        _Color ("Colour", Color) = (1,1,1,1)
        _Glow ("Glow", Vector) = (0,0,0,0)
        _Smooth ("Smoothness", Range(0,1)) = 0
        _Metal ("Metal", Range(0,1)) = 0
        _Coat ("Clear coat", Range(0,1)) = 0
        _Plain ("A plain thing without stored materials", Float) = 0
        _Paint ("Team paint (a: 0 carbon, 0.1-0.3 cloth, 0.5 matt, 1 gloss)", 2D) = "white" {}
        _Tyre ("Tyres (root of the grey, compound here, team colour here, smoothness)", 2D) = "black" {}
        _TyreSpin ("The same, spinning", 2D) = "black" {}
        _TyreCol ("Compound colour", Vector) = (0.8,0.02,0.02,0)
        _RimCol ("Colour on the wheel covers", Vector) = (0.5,0.5,0.5,0)
        _Lamp ("Rear lamps", Vector) = (0,0,0,0)
        _Wheel ("Wheels: angle, steering, blur, tread (0 slick, 1 half wet, 2 wet)", Vector) = (0,0,0,0)
        _Axle ("Axles: front x, front z, rear x, rear z", Vector) = (0.83,1.72,0.77,-1.71)
        _Lean ("Body: roll, dive, lift", Vector) = (0,0,0,0)
    }
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" "RenderType"="Opaque" "Queue"="Geometry-10" }
        HLSLINCLUDE
        #define PW_GROUND _PWRoadUp.rgb
        #define PW_MIRROR 1
        #include "PWCommon.hlsl"
        CBUFFER_START(UnityPerMaterial)
            float4 _Color, _Glow, _TyreCol, _RimCol, _Lamp, _Wheel, _Axle, _Lean; float _Smooth, _Metal, _Coat, _Plain;
        CBUFFER_END
        // cars made of one piece: wheels turn and steer, the body leans on its springs. w says which wheel a point belongs to
        void Move(inout float3 p, inout float3 n, float w)
        {
            float k = round(w * 127.0 / 16.0);
            if (k > 0.5)
            {
                bool rear = k > 2.5 && k < 4.5; float side = fmod(k, 2) < 0.5 ? 1 : -1; float3 c = float3(side * (rear ? _Axle.z : _Axle.x), 0.36, rear ? _Axle.w : _Axle.y); p -= c; float s, q;
                if (k < 4.5) { sincos(_Wheel.x, s, q); p.yz = float2(p.y * q - p.z * s, p.y * s + p.z * q); n.yz = float2(n.y * q - n.z * s, n.y * s + n.z * q); }
                if (!rear) { sincos(_Wheel.y, s, q); p.xz = float2(p.x * q + p.z * s, p.z * q - p.x * s); n.xz = float2(n.x * q + n.z * s, n.z * q - n.x * s); }
                p += c;
            }
            else { float y = p.y - 0.1; p += float3(_Lean.x * y, _Lean.z - _Lean.x * p.x - _Lean.y * p.z, _Lean.y * y); }
        }
        ENDHLSL
        Pass
        {
            Tags { "LightMode"="UniversalForward" }
            Cull Back
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            // phones: the plain picture, the rich one, and the rich one with lamps (PWCommon.hlsl). A PC build leaves the last two out (OneLook in ProjectSetup.cs)
            #pragma multi_compile_fragment _ PW_RICH PW_RICH_DARK
            TEXTURE2D(_Paint); SAMPLER(sampler_Paint); TEXTURE2D(_Tyre); SAMPLER(sampler_Tyre); TEXTURE2D(_TyreSpin); SAMPLER(sampler_TyreSpin);
            struct A { float3 p : POSITION; float4 n : NORMAL; half4 c : COLOR; float2 uv : TEXCOORD0; half4 m : TEXCOORD1; };
            struct V { float4 h : SV_POSITION; float3 w : TEXCOORD0; float3 n : TEXCOORD1; half4 c : TEXCOORD2; float2 uv : TEXCOORD3; half4 m : TEXCOORD4; float3 o : TEXCOORD5; float3 on : TEXCOORD6; };
            #define PW_CALM (_PWRich > 0.5 ? 0.6 : 0.35)
            /// the upside-down copy below the showroom floor is lit and seen as the car itself would be from there
            #define GLASS (unity_WorldTransformParams.w < 0)
            V vert(A i)
            {
                V o; o.o = i.p; o.on = i.n.xyz; float3 p = i.p, n = i.n.xyz; Move(p, n, i.n.w); o.w = TransformObjectToWorld(p); o.h = TransformWorldToHClip(o.w); o.n = TransformObjectToWorldNormal(n); o.c = half4(Decode(i.c.rgb) * _Color.rgb, i.c.a); o.uv = i.uv; o.m = _Plain > 0.5 ? 0 : i.m; if (GLASS) { o.w.y = -o.w.y; o.n.y = -o.n.y; } return o;
            }
            // carbon cloth: bundles of fibre, over two and under two. x: lighter or darker, yz: how the bundle's round back tilts the surface
            half3 Weave(float3 p, float3 n)
            {
                float3 a = abs(n); float2 q = (a.y > max(a.x, a.z) ? p.xz : a.x > a.z ? p.zy : p.xy) * 270; float far = fwidth(q.x) + fwidth(q.y), f = saturate(1.6 - far * 1.1); if (f <= 0) return 0;
                float2 c = floor(q), t = frac(q) - 0.5; bool over = frac((c.x - c.y) * 0.25 + 64) < 0.499; float2 e = over ? float2(t.x, 0) : float2(0, t.y); return half3((over ? 0.45 : -0.30) - dot(e, e) * 1.2, e * 0.55) * f;
            }
            half4 frag(V i) : SV_Target
            {
                PW_SEE(i.h);
                #if PW_DESK
                PWMove = _PWFine > 0.5 && (_Plain < 0.5 || _Plain > 1.5) ? 0 : 1;      // 2: rides along with a car
                #endif
                float3 eye = _WorldSpaceCameraPos; if (GLASS) eye.y = -eye.y; float3 v = normalize(eye - i.w), n = normalize(i.n); half sh = SunShadow(i.w, n), nv = saturate(dot(n, v)), kind = i.m.w, ao = i.c.a, coatRough = 0.07; Surf q; q.c = i.c.rgb; q.smooth = i.m.x + _Smooth; q.metal = i.m.y + _Metal; half coat = i.m.z + _Coat, carbon = 0; half3 glow = _Glow.rgb;
                half4 t = SAMPLE_TEXTURE2D(_Paint, sampler_Paint, i.uv);
                float2 u = i.uv; half slick = 0; if (kind > 0.7 && kind < 0.8) { u.x *= 2; if (_Wheel.w > 1.5) u.y -= 96.0 / 512.0; slick = _Wheel.w < 0.5; }
                half4 r = lerp(SAMPLE_TEXTURE2D(_Tyre, sampler_Tyre, u), SAMPLE_TEXTURE2D(_TyreSpin, sampler_TyreSpin, u), _Wheel.z);
                if (kind > 0.9)                                                                 // painted panels, helmet, suit
                {
                    half g = saturate((t.a - 0.40) / 0.55), cloth = step(0.05, t.a) * step(t.a, 0.37); carbon = t.a < 0.05; q.c = t.rgb; q.metal = 0.16 * g;
                    q.smooth = carbon ? 0.56 : cloth ? 0.16 + t.a * 0.4 : 0.48 + 0.16 * g; coat = carbon ? 0.6 : cloth ? 0 : 1; coatRough = carbon ? 0.09 : lerp(0.27, 0.035, sqrt(g));
                }
                else if (kind > 0.4) { half grey = slick > 0.5 ? 0.031 : r.r * r.r; q.c = lerp(lerp(half3(grey, grey, grey * 1.02), _TyreCol.rgb, r.g * (kind < 0.6)), _RimCol.rgb, r.b * (kind < 0.6)); q.smooth = slick > 0.5 ? 0.33 : r.a; }
                else if (kind > 0.2) glow += _Lamp.rgb * q.c;
                else if (kind > 0.1) carbon = 1;
                UNITY_BRANCH if (_PWRich > 0.5 && _Plain < 0.5 && (kind > 0.9 || kind < 0.2)) { half dirt = saturate(0.62 - i.o.y * 1.1) * (0.55 + 0.4 * Noise(i.o.xz * 2.3 + i.o.y * 4.0)) * 0.34;
                    #if PW_DESK
                    dirt += smoothstep(0.62, 0.76, Noise(float2(i.o.x + i.o.y, i.o.z) * 71.0)) * 0.05;
                    #endif
                    dirt *= 1 - _PWFog.w; q.c = lerp(q.c, half3(0.085, 0.078, 0.068), dirt); q.smooth *= 1 - 0.5 * dirt; coat *= 1 - 0.6 * dirt; }
                #if PW_DESK
                if (_PWFine > 0.5 && kind > 0.9 && t.a > 0.05 && t.a < 0.37)
                {   // gloves and suit: folds, a knitted surface, worn a little darker where they rub
                    float2 o = float2(i.o.x + i.o.y * 0.8, i.o.z + i.o.y * 0.3); float fold = Noise(o * float2(21, 58)) * 0.55 + Noise(o.yx * float2(37, 29) + 5.3) * 0.45, rib = 0.5 + 0.5 * sin(o.y * 4600) * sin(o.x * 4600), show = saturate(1.5 - fwidth(o.y * 4600) * 0.6), h = fold * 0.0095 + rib * 0.00006 * show;
                    float3 px = ddx(i.w), py = ddy(i.w), a = cross(py, n), b = cross(n, px); float det = dot(px, a); n = normalize(abs(det) * n - sign(det) * (ddx(h) * a + ddy(h) * b));
                    q.c = lerp(dot(q.c, half3(0.3, 0.6, 0.1)).xxx, q.c, 0.88) * (0.40 + 0.62 * smoothstep(0.25, 0.75, fold)) * lerp(1, 0.88 + 0.2 * rib, show); q.smooth = 0.22; coat = 0; ao *= 0.72 + 0.5 * smoothstep(0.2, 0.6, fold);
                }
                #endif
                if (carbon > 0.5) { half3 w = Weave(i.o, i.on); q.c *= 1 + w.x; q.smooth = saturate(q.smooth + w.x * 0.18); half3 tx = normalize(cross(n, abs(n.y) > 0.9 ? half3(1, 0, 0) : half3(0, 1, 0))); q.n = normalize(n + tx * w.y + cross(n, tx) * w.z); } else q.n = n;
                q.ao = ao; PWShine = 0.04 * (1 - 0.8 * saturate(coat));
                UNITY_BRANCH if (_PWRich > 0.5 && kind > 0.4 && kind < 0.85) { half2 rub = Noise4(float2(u.y * 23, 8.1)).rg; half worn = rub.x * 0.5 + rub.y * 0.5; if (slick > 0.5) { q.c = half3(0.0205, 0.0200, 0.0198) * (0.65 + 0.7 * worn); q.smooth = 0.30 + 0.12 * worn; } PWShine = 0.022; }      // worn rubber is matt, with bands where it has picked up dirt
                half3 col = Lit(q, i.w, v, sh);
                if (coat > 0)
                {
                    half fc = (0.04 + 0.96 * pow(1 - nv, 5)) * coat;
                    if (_PWRich > 0.5) fc = min(fc, 0.5);
                    col *= 1 - fc;
                    half3 sky = EnvAt(reflect(-v, n), coatRough, i.w); sky *= lerp(0.55, 1, sh); sky /= 1 + PW_CALM * max(sky.r, max(sky.g, sky.b));      // against the sun the lacquer must not wash out the team's colour
                    col += sky * (fc * saturate(ao * 1.35)) + _PWSun.rgb * min(Glint(n, v, coatRough + 0.045) * 0.04 * coat * sh * saturate(dot(n, _PWSunDir.xyz) * 4), 6);
                }
                if (GLASS) { col *= exp(-i.w.y * 0.7); glow *= 0.6; } return Finish(col + glow, i.w);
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
            float4 vs(float3 p : POSITION, float4 q : NORMAL) : SV_POSITION { float3 n = q.xyz; Move(p, n, q.w); return ShadowPos(TransformObjectToWorld(p), TransformObjectToWorldNormal(n)); }
            half4 fs() : SV_Target { return 0; }
            ENDHLSL
        }
        Pass
        {
            Name "DepthOnly" Tags { "LightMode"="DepthOnly" }      // for the best graphics on a PC (Film.cs)
            Cull Back ColorMask 0 ZWrite On
            HLSLPROGRAM
            #pragma vertex vz
            #pragma fragment fz
            #pragma target 3.5
            float4 vz(float3 p : POSITION, float4 q : NORMAL) : SV_POSITION { float3 n = q.xyz; Move(p, n, q.w); return TransformWorldToHClip(TransformObjectToWorld(p)); }
            half4 fz() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
