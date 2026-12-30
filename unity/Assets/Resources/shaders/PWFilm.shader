// The picture on a PC, from the light the other shaders measured to what the screen shows (Film.cs). Not used on phones.
// Colours arrive as c / (1 + brightest channel), so that smoothed edges stay smooth, with alpha 1 for the world and 0 for cars, which move along with the camera.
Shader "PW/Film"
{
    SubShader
    {
        Tags { "RenderPipeline"="UniversalPipeline" }
        Cull Off ZWrite Off ZTest Always
        HLSLINCLUDE
        #pragma target 4.5
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"
        #include "Packages/com.unity.render-pipelines.core/Runtime/Utilities/Blit.hlsl"
        float4x4 _PWInvVP, _PWWasVP; float4 _PWRay, _PWSunView, _PWRide, _PWFocus, _PWCut; float _PWNight;      // _PWRay: how far the picture reaches to the side and up at one metre, and 1 / that; _PWCut: 1 after a jump of the camera, seconds since the last picture, shutter, grain
        #define TAP(x, y) SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_LinearClamp, i.texcoord + float2(x, y) * _BlitTexture_TexelSize.xy, 0)
        float Most(float3 c) { return max(c.r, max(c.g, c.b)); }
        float3 Open(float3 c) { return c / max(1 - Most(c), 0.0025); }
        float3 Shut(float3 c) { return c / (1 + Most(c)); }
        float Grid(float2 p) { uint2 q = uint2(p) & 3; const uint B[16] = { 0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5 }; return (B[q.y * 4 + q.x] + 0.5) / 16; }
        float Swirl(float2 p) { return frac(52.9829189 * frac(dot(p, float2(0.06711056, 0.00583715)))); }
        float Far(float2 uv) { return LinearEyeDepth(SAMPLE_TEXTURE2D_X_LOD(_CameraDepthTexture, sampler_PointClamp, uv, 0).r, _ZBufferParams); }
        float3 At(float2 uv) { float z = Far(uv); return float3((uv * 2 - 1) * _PWRay.xy * z, z); }
        ENDHLSL

        Pass    // 0: how much sky each point sees past what stands close to it (ground truth AO, half size), and thin shadows close to where things touch
        {
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            float4 frag(Varyings i) : SV_Target
            {
                float2 uv = i.texcoord, px = _ScreenSize.zw; float3 P = At(uv); if (P.z > 400) return float4(1, 1, P.z, 0);
                float3 r = At(uv + float2(px.x, 0)) - P, l = P - At(uv - float2(px.x, 0)), u = At(uv + float2(0, px.y)) - P, d = P - At(uv - float2(0, px.y)); float3 n = normalize(cross(abs(u.z) < abs(d.z) ? u : d, abs(r.z) < abs(l.z) ? r : l)), V = -normalize(P); if (dot(n, V) < 0) n = -n;
                float j = Grid(i.positionCS.xy), j2 = frac(j * 7.31 + 0.37), R = 1.5, reach = min(R * _PWRay.w / P.z * 0.5, 0.16), seen = 0;
                if (reach > px.y * 2)
                {
                    [loop] for (int k = 0; k < 2; k++)
                    {
                        float a = (k + j) * 1.5707963; float2 w = float2(cos(a), sin(a)); float3 D = float3(w, 0), o = D - dot(D, V) * V, ax = normalize(cross(o, V)), pn = n - ax * dot(n, ax); float len = length(pn), cn = saturate(dot(pn, V) / max(len, 1e-4)), g = sign(dot(o, pn)) * acos(cn); float2 h = float2(cos(g + 1.5707963), cos(g - 1.5707963)); w.x *= _PWRay.z / _PWRay.w;
                        [loop] for (int s = 0; s < 6; s++)
                        {
                            float t = (s + j2) / 6; t = t * t + 1.3 * px.y / reach; float2 off = w * (t * reach); float3 A = At(uv + off) - P, B = At(uv - off) - P; float la = length(A), lb = length(B);
                            h.x = max(h.x, lerp(-1, dot(A, V) / la, saturate(1.35 - la * la / (R * R) * 1.35))); h.y = max(h.y, lerp(-1, dot(B, V) / lb, saturate(1.35 - lb * lb / (R * R) * 1.35)));
                        }
                        float h1 = acos(clamp(h.x, -1, 1)), h0 = -acos(clamp(h.y, -1, 1)); seen += len * ((cn + 2 * h0 * sin(g) - cos(2 * h0 - g)) + (cn + 2 * h1 * sin(g) - cos(2 * h1 - g))) * 0.25;
                    }
                    seen = saturate(seen * 0.5);
                } else seen = 1;
                // towards the sun: something thin right in front of this point?
                float dark = 0, L = min(0.45, P.z * 0.03); float3 q0 = P + n * (0.004 + P.z * 0.0012);
                if (P.z < 70 && _PWSunView.w > 0.5 && dot(n, _PWSunView.xyz) > 0.02)
                    [loop] for (int s = 0; s < 12; s++) { float3 q = q0 + _PWSunView.xyz * (L * (s + j) / 12); float2 at = q.xy / (q.z * _PWRay.xy) * 0.5 + 0.5; if (any(abs(at - 0.5) > 0.5)) break; float dz = q.z - Far(at); if (dz > 0.004 + P.z * 0.0010 && dz < 0.16) { dark = 1 - (float)s / 14; break; } }
                return float4(lerp(seen, 1, smoothstep(250, 400, P.z)), 1 - dark * saturate((70 - P.z) / 30), P.z, 0);
            }
            ENDHLSL
        }
        Pass    // 1: the same at full size, smoothed but not across edges
        {
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            float4 frag(Varyings i) : SV_Target
            {
                float z = Far(i.texcoord); int2 m = int2(floor(i.texcoord * _BlitTexture_TexelSize.zw - 0.5)) - 1, top = int2(_BlitTexture_TexelSize.zw) - 1; float3 s = 0;
                [loop] for (int y = 0; y < 4; y++) [loop] for (int x = 0; x < 4; x++) { float3 t = LOAD_TEXTURE2D_X(_BlitTexture, clamp(m + int2(x, y), 0, top)).rgb; float w = 1 / (0.004 + abs(t.z - z) / z); s += float3(t.rg, 1) * min(w, 60); }
                return float4(s.rg / s.b, 0, 1);
            }
            ENDHLSL
        }
        Pass    // 2: what moves past while the shutter is open
        {
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            float4 frag(Varyings i) : SV_Target
            {
                float2 uv = i.texcoord; float4 c = SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_PointClamp, uv, 0); float d = SAMPLE_TEXTURE2D_X_LOD(_CameraDepthTexture, sampler_PointClamp, uv, 0).r; float4 w = mul(_PWInvVP, float4(uv * 2 - 1, d, 1)); w.xyz /= w.w;
                float4 q = mul(_PWWasVP, float4(w.xyz + (d > 0 ? _PWRide.xyz : 0), 1)); float2 v = (uv - (q.xy / max(q.w, 1e-3) * 0.5 + 0.5)) * _PWCut.z * smoothstep(0.25, 0.75, c.a); if (q.w <= 0.01) v = 0;
                float l = length(v * _ScreenSize.xy); if (l < 0.75) return c; v *= min(1, 0.075 * _ScreenSize.x / l); int n = clamp(int(l * 0.45) + 4, 5, 18); float j = Swirl(i.positionCS.xy); float4 s = float4(c.rgb, 1);
                [loop] for (int k = 0; k < n; k++) { float4 t = SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_LinearClamp, uv + v * ((k + j) / n - 0.5), 0); s += float4(t.rgb, 1) * smoothstep(0.3, 0.9, t.a); }
                return float4(s.rgb / s.a, c.a);
            }
            ENDHLSL
        }
        Pass    // 3: half the size, first step
        {
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            float4 Part(float3 c) { return float4(Open(c), 1) * (1 - Most(c)); }       // single glittering points count for less, or they would flicker
            float4 frag(Varyings i) : SV_Target { float4 s = Part(TAP(-1, -1).rgb) + Part(TAP(1, -1).rgb) + Part(TAP(-1, 1).rgb) + Part(TAP(1, 1).rgb) + Part(TAP(0, 0).rgb); return float4(s.rgb / max(s.a, 1e-4), 1); }
            ENDHLSL
        }
        Pass    // 4: half the size again
        {
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            float4 frag(Varyings i) : SV_Target
            {
                float3 a = TAP(-1, -1).rgb + TAP(1, -1).rgb + TAP(-1, 1).rgb + TAP(1, 1).rgb, b = TAP(0, 0).rgb, e = TAP(-2, 0).rgb + TAP(2, 0).rgb + TAP(0, -2).rgb + TAP(0, 2).rgb, f = TAP(-2, -2).rgb + TAP(2, -2).rgb + TAP(-2, 2).rgb + TAP(2, 2).rgb; return float4(a * 0.125 + b * 0.125 + e * 0.0625 + f * 0.03125, 1);
            }
            ENDHLSL
        }
        Pass    // 5: back up, mixed with the sharper step
        {
            Blend One SrcAlpha
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            float4 frag(Varyings i) : SV_Target { float3 s = TAP(0, 0).rgb * 4 + (TAP(-1, 0).rgb + TAP(1, 0).rgb + TAP(0, -1).rgb + TAP(0, 1).rgb) * 2 + TAP(-1, -1).rgb + TAP(1, -1).rgb + TAP(-1, 1).rgb + TAP(1, 1).rgb; return float4(s / 16 * 0.62, 0.38); }
            ENDHLSL
        }
        Pass    // 6: how bright the picture is on average, followed slowly like a camera's own exposure
        {
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            TEXTURE2D(_PWWasLight);
            float4 frag(Varyings i) : SV_Target
            {
                float2 s = 0; [loop] for (int y = 0; y < 8; y++) [loop] for (int x = 0; x < 12; x++) { float2 u = (float2(x, y) + 0.5) / float2(12, 8), e = (u - float2(0.5, 0.42)) * float2(1.3, 2.0); float w = exp(-dot(e, e) * 2.2), l = dot(SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_LinearClamp, u, 0).rgb, float3(0.2126, 0.7152, 0.0722)); s += float2(log2(clamp(l, 0.01, 6)), 1) * w; }
                float now = s.x / s.y, was = LOAD_TEXTURE2D(_PWWasLight, int2(0, 0)).r; return _PWCut.x > 0.5 || !(abs(was) < 20) ? now : lerp(was, now, 1 - exp(-_PWCut.y * (now > was ? 2.6 : 1.5)));
            }
            ENDHLSL
        }
        Pass    // 7: lens, exposure, film
        {
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            TEXTURE2D(_PWGlow); TEXTURE2D(_PWLight); float4 _PWGrade;      // strength of the glow, exposure, contrast, colour
            float3 Film(float3 c)       // AgX (Troy Sobotka; curve fitted by Benjamin Wrensch): bright colours turn pale the way film does, instead of flat and garish
            {
                const float3x3 A = float3x3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
                const float3x3 B = float3x3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
                float3 x = saturate((log2(max(mul(c, A), 1e-8)) + 12.47393) / 16.5), x2 = x * x, x4 = x2 * x2; x = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
                x = pow(max(x, 0), _PWGrade.z); x = lerp(dot(x, float3(0.2126, 0.7152, 0.0722)), x, _PWGrade.w); return pow(saturate(mul(x, B)), 2.2);
            }
            float4 frag(Varyings i) : SV_Target
            {
                float2 uv = i.texcoord, q = uv - 0.5; float r2 = dot(q * float2(1, _ScreenSize.y / _ScreenSize.x), q * float2(1, _ScreenSize.y / _ScreenSize.x)) * 4;
                // a real lens bends red and blue a little differently towards the corners, and the picture is sharpened as every camera does
                float2 e = q * r2 * 0.0011; float3 m = TAP(0, 0).rgb, c = float3(SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_LinearClamp, uv + e, 0).r, m.g, SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_LinearClamp, uv - e, 0).b);
                float3 a = TAP(-1, 0).rgb, b = TAP(1, 0).rgb, d = TAP(0, -1).rgb, f = TAP(0, 1).rgb, lo = min(m, min(min(a, b), min(d, f))), hi = max(m, max(max(a, b), max(d, f))); c = clamp(c + (m * 4 - a - b - d - f) * 0.11, lo * 0.94, hi * 1.03);
                c = Open(max(c, 0)); c = lerp(c, SAMPLE_TEXTURE2D_LOD(_PWGlow, sampler_LinearClamp, uv, 0).rgb, _PWGrade.x);
                float ev = -2.35 - LOAD_TEXTURE2D(_PWLight, int2(0, 0)).r; ev = _PWNight > 0.5 ? clamp(ev * 0.35, -0.5, 0.35) - 1.10 : clamp(ev * 0.62, -1.0, 1.35);
                c *= exp2(ev) * _PWGrade.y * (1 - r2 * 0.20); c = Film(c);
                float n = Swirl(i.positionCS.xy + _PWCut.w * float2(47.3, 17.9)) - 0.5, y = dot(c, float3(0.3, 0.6, 0.1)); c = max(0, c * (1 + n * 0.035 * (1 - y)) + n / 512); return float4(c, 1);
            }
            ENDHLSL
        }
        Pass    // 8: kept for the next picture: what wet roads mirror
        {
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            float4 frag(Varyings i) : SV_Target { return float4((TAP(-0.5, -0.5).rgb + TAP(0.5, -0.5).rgb + TAP(-0.5, 0.5).rgb + TAP(0.5, 0.5).rgb) / 4, 1); }
            ENDHLSL
        }
        Pass    // 9: one side of the surroundings of the car, into the cube the paint mirrors
        {
            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            TEXTURE2D(_PWFace);
            float4 vert(uint k : SV_VertexID) : SV_POSITION { return float4(k == 1 ? 3 : -1, k == 2 ? 3 : -1, 0, 1); }
            float4 frag(float4 h : SV_POSITION) : SV_Target { uint x, y; _PWFace.GetDimensions(x, y); return LOAD_TEXTURE2D(_PWFace, int2(h.x, y - 1 - int(h.y))); }
            ENDHLSL
        }
        Pass    // 10: a long lens is sharp only at the distance it is focused on
        {
            HLSLPROGRAM
            #pragma vertex Vert
            #pragma fragment frag
            float Soft(float z) { return min(_PWFocus.y * abs(z - _PWFocus.x) / max(z, 0.1), _PWFocus.z); }      // pixels
            float4 frag(Varyings i) : SV_Target
            {
                float2 uv = i.texcoord; float4 c = SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_PointClamp, uv, 0); float z = Far(uv), r0 = Soft(z), a = Swirl(i.positionCS.xy) * 6.2831853, most = _PWFocus.z; float4 s = float4(Open(c.rgb), 1); const int N = 40;
                [loop] for (int k = 1; k < N; k++)
                {
                    float r = sqrt((k - 0.5) / N) * most, b = k * 2.39996323 + a; float2 u = uv + float2(cos(b), sin(b)) * r * _ScreenSize.zw; float zs = Far(u), rs = Soft(zs); if (zs > z + 0.3) rs = min(rs, r0); float w = saturate(rs - r + 1); s += float4(min(Open(SAMPLE_TEXTURE2D_X_LOD(_BlitTexture, sampler_LinearClamp, u, 0).rgb), 24), 1) * w;
                }
                return float4(Shut(s.rgb / s.a), c.a);
            }
            ENDHLSL
        }
    }
}
