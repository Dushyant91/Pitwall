// Light, sky, haze and tone mapping shared by every PITWALL shader.
// The light comes from photographed skies (Tools/skies.py): a picture, blurred copies of it for reflections, and the light it gives in every direction.
#ifndef PW_COMMON
#define PW_COMMON
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

float4 _PWSun;                  // what a white sheet facing the sun sends back
float4 _PWSunDir;               // towards the sun
float4 _PWShA[3], _PWShB[3], _PWShC;   // light of the whole sky, by the way a surface faces
float4 _PWBounce;               // what the ground sends back up
float4 _PWHor, _PWHorSun;       // what far things fade into: away from the sun, and towards it
float4 _PWFog;                  // where the haze starts, 1 / how far you can see, exposure, wet
float4 _PWView, _PWWhite;                 // how far the sky is turned (cos, sin), 1: the picture goes on through bloom and tone mapping, height of the tree line in reflections
float4 _PWBlur;                 // how far the ground runs past the camera while the shutter is open (x, z in metres)
float4 _PWFlood[4];             // night: the nearest floodlights (xyz), w = strength
float4 _PWRoadUp;               // the same from asphalt: cars and buildings stand on that, not on grass
float _PWNight, _PWOver;
#ifndef PW_GROUND
#define PW_GROUND _PWBounce.rgb
#endif
TEXTURE2D(_PWEnv); SAMPLER(sampler_PWEnv);
TEXTURE2D(_PWNoise); SAMPLER(sampler_PWNoise);   // soft random patches, baked once in Air: r 32 cells across, g 128 cells, b and a how r falls along x and z

half3 Decode(half3 c) { return c * c; }
half Noise(float2 p) { return SAMPLE_TEXTURE2D(_PWNoise, sampler_PWNoise, p / 32).r; }
half4 Noise4(float2 p) { return SAMPLE_TEXTURE2D(_PWNoise, sampler_PWNoise, p / 32); }

half3 Aces(float3 c)
{
    const float3x3 A = float3x3(0.59719, 0.35458, 0.04823, 0.07600, 0.90834, 0.01566, 0.02840, 0.13383, 0.83777);
    const float3x3 B = float3x3(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);
    float3 v = mul(A, c);
    v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
    return saturate(mul(B, v));
}
half3 Tone(float3 c) { c *= _PWWhite.rgb * _PWFog.z; return _PWView.z > 0.5 ? min(c, 60) : Aces(c); }

half3 Ambient(half3 n)          // the sky above and the lit ground below
{
    half4 a = half4(n, 1), b = n.xyzz * n.yzzx; half c = n.x * n.x - n.y * n.y;
    half3 s = half3(dot(_PWShA[0], a) + dot(_PWShB[0], b), dot(_PWShA[1], a) + dot(_PWShB[1], b), dot(_PWShA[2], a) + dot(_PWShB[2], b)) + _PWShC.rgb * c;
    return max(s, 0) + PW_GROUND * (0.5 - 0.5 * n.y);
}
half3 SkyMip(float3 d, float mip)
{
    float3 q = float3(d.x * _PWView.x - d.z * _PWView.y, d.y, d.x * _PWView.y + d.z * _PWView.x); q /= abs(q.x) + abs(q.y) + abs(q.z);
    float2 o = q.y >= 0 ? q.xz : (1 - abs(q.zx)) * (q.xz >= 0 ? 1.0 : -1.0);
    return SAMPLE_TEXTURE2D_LOD(_PWEnv, sampler_PWEnv, o * 0.5 + 0.5, mip).rgb;
}
/// what a surface sees in direction d: the sky, a dark uneven tree line, and the ground
half3 EnvAt(float3 d, half rough, float3 p, half trees)
{
    half3 c = SkyMip(d, rough * (5.9 - 0.9 * rough)); half soft = 0.015 + rough * 0.45;
    if (_PWView.w > 0) { half h = _PWView.w * trees * (0.35 + 1.1 * SAMPLE_TEXTURE2D_LOD(_PWNoise, sampler_PWNoise, d.xz / max(length(d.xz), 1e-3) * 0.22 + p.xz * 0.0009, 0).r); c = lerp(_PWBounce.rgb * 0.45, c, smoothstep(h - soft, h + soft, d.y)); }
    return lerp(PW_GROUND, c, smoothstep(-soft, soft, d.y));
}
half3 EnvAt(float3 d, half rough, float3 p) { return EnvAt(d, rough, p, 1); }
/// haze: colour, amount
half4 Haze(float3 p)
{
    float3 d = p - _WorldSpaceCameraPos; float l = length(d); half s = saturate(dot(d.xz, _PWSunDir.xz) / max(l * length(_PWSunDir.xz), 1e-3) * 0.5 + 0.5);
    return half4(lerp(_PWHor.rgb, _PWHorSun.rgb, s * s * s), 1 - exp(-max(0, l - _PWFog.x) * _PWFog.y));
}

half SunShadow(float3 p, float3 n)
{
#if defined(_MAIN_LIGHT_SHADOWS) || defined(_MAIN_LIGHT_SHADOWS_CASCADE)
    half s = 1, fade = GetMainLightShadowFade(p);
    UNITY_BRANCH if (fade < 0.995) s = lerp(MainLightRealtimeShadow(TransformWorldToShadowCoord(p + n * 0.05)), 1.0, fade);      // most of the picture lies beyond the shadows: nothing to look up there
    return s;
#else
    return 1.0;
#endif
}
half3 Floods(float3 p, float3 n, float3 v, half gloss, inout half3 spec)
{
    half3 sum = 0;
    if (_PWNight > 0.5)
    {
        half e = exp2(gloss * 9.0 + 1.0), ks = gloss * e * 0.06;
        [loop] for (int i = 0; i < 4; i++)
        {
            float3 l = _PWFlood[i].xyz - p; float d2 = max(dot(l, l), 1.0), near = 0; if (d2 > 95.0 * 95.0) continue;      // out of this lamp's reach
            float d = sqrt(d2); l /= d;
            float w = saturate(1.0 - (d2 * d2) / (95.0 * 95.0 * 95.0 * 95.0));
            near = max(d, 13.0); half a = w * w / (near * sqrt(near)) * _PWFlood[i].w * saturate(dot(n, l));                 // a lamp is a wide panel, so close by it gets no brighter
            sum += a * half3(1.0, 0.93, 0.84);
            if (gloss > 0.2) spec += a * ks * pow(saturate(dot(n, normalize(l + v))), e);
        }
    }
    return sum;
}

struct Surf { half3 c; half smooth, metal, ao; float3 n; };
/// how much a surface mirrors, by its roughness and the angle it is seen at (Karis' fit for phones)
half3 Mirror(half3 f0, half rough, half nv)
{
    half4 r = rough * half4(-1, -0.0275, -0.572, 0.022) + half4(1, 0.0425, 1.04, -0.04); half a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
    return f0 * (a * -1.04 + r.z) + (a * 1.04 + r.w);
}
float Glint(float3 n, float3 v, half rough)     // the sun mirrored in a surface
{
    float3 h = normalize(_PWSunDir.xyz + v); float nh = saturate(dot(n, h)), lh = saturate(dot(_PWSunDir.xyz, h)), a = max(rough * rough, 0.0025), a2 = a * a, d = nh * nh * (a2 - 1) + 1.00001;
    return min(a2 / (d * d * max(0.1, lh * lh) * (a * 4 + 2)), 80);
}
static half PWShine = 0.04;      // how much a surface that is no metal mirrors head-on; less below a coat of lacquer, which has its own mirror
half3 Lit(Surf s, float3 p, float3 v, half sh, half trees)
{
    half nl = saturate(dot(s.n, _PWSunDir.xyz)), nv = saturate(dot(s.n, v)), rough = 1 - s.smooth; half3 f0 = lerp(PWShine, s.c, s.metal), spec = 0, lamp = Floods(p, s.n, v, s.smooth, spec);
    half3 col = s.c * (1 - s.metal) * (_PWSun.rgb * (nl * sh) + Ambient(s.n) * s.ao + lamp);
    col += EnvAt(reflect(-v, s.n), rough, p, trees) * Mirror(f0, rough, nv) * s.ao;
    return col + f0 * _PWSun.rgb * (Glint(s.n, v, rough) * nl * sh) + spec / (1 + spec * 6);
}
half3 Lit(Surf s, float3 p, float3 v, half sh) { return Lit(s, p, v, sh, 1); }
/// the same for dry concrete and wire: they mirror so blurred a picture that the light from that side of the sky does instead of it
half3 LitRough(Surf s, float3 p, float3 v, half sh)
{
    half nl = saturate(dot(s.n, _PWSunDir.xyz)), nv = saturate(dot(s.n, v)), rough = 1 - s.smooth; half3 q = 0;
    return s.c * (_PWSun.rgb * (nl * sh) + Ambient(s.n) * s.ao + Floods(p, s.n, v, 0, q)) + Ambient(reflect(-v, s.n)) * Mirror(PWShine, rough, nv) * s.ao + PWShine * _PWSun.rgb * (Glint(s.n, v, rough) * nl * sh);
}
half3 Flat(half3 c, float3 p, float3 n, half sh)     // matt things: no mirror at all
{
    half3 q = 0; return c * (_PWSun.rgb * (saturate(dot(n, _PWSunDir.xyz)) * sh) + Ambient(n) + Floods(p, n, float3(0, 1, 0), 0, q));
}
/// how much brighter than white something is, for the lens (PWLens): solid things keep it in the alpha channel
half Spill(float3 c) { half e = max(max(c.r, max(c.g, c.b)) * _PWFog.z - _PWOver, 0); return e / (e + 8); }
half4 Finish(half3 col, float3 p, half a) { half4 h = Haze(p); return half4(Tone(lerp(col, h.rgb, h.a)), a); }
half4 Finish(half3 col, float3 p) { half4 h = Haze(p); col = lerp(col, h.rgb, h.a); return half4(Tone(col), Spill(col)); }

/// a texture on the ground, smeared along the way it runs past the camera
#define SAMPLE_MOVING(tex, smp, uv, scale) MoveSample(TEXTURE2D_ARGS(tex, smp), uv, scale)
half4 MoveSample(TEXTURE2D_PARAM(tex, smp), float2 p, float scale)
{
    float2 u = p / scale, m = _PWBlur.xz / scale, dx = ddx(u), dy = ddy(u);
    return SAMPLE_TEXTURE2D_GRAD(tex, smp, u, dx, dy + (dot(dy, m) < 0 ? -m : m));
}

/// shadow pass
float4 _LightDirectionPW; float3 _LightDirection;
float4 ShadowPos(float3 w, float3 n)
{
    float4 h = TransformWorldToHClip(w - _LightDirection * 0.05 - n * 0.03);
    #if UNITY_REVERSED_Z
    h.z = min(h.z, UNITY_NEAR_CLIP_VALUE);
    #else
    h.z = max(h.z, UNITY_NEAR_CLIP_VALUE);
    #endif
    return h;
}
#endif
