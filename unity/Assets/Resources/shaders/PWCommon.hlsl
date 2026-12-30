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
// A phone's chip has room for few numbers at a time: a shader that knows both looks is slow in either. So phones get one shader for each: plain, PW_RICH, and PW_RICH_DARK for lamps and tunnels (Film.Look).
// A PC decides while it draws.
#if defined(SHADER_API_D3D11) || defined(SHADER_API_D3D12)
#define PW_DESK 1
#endif
#ifdef PW_RICH_DARK
#define PW_RICH 1
#endif
#if PW_DESK
float _PWRich, _PWExpose;
#elif defined(PW_RICH)
#define _PWRich 1.0
float _PWExpose; float4 _PWGain;          // exposure, white and brightness of the scene in one (Lens.Set)
#else
#define _PWRich 0.0
#define _PWExpose 0.0
#endif
                                          // _PWRich 1: the richer scenery of phones from Balanced on and of the best level on a PC (Film.Rich); exposure of a phone's picture, which follows the light (Lens.Meter), 0: none
static float2 PWSeen = 1, PWPix = 0;      // how much sky this point sees and whether something thin keeps the sun off it (worked out before anything is painted, or from the map below); its place on the screen
static half3 PWTint = 1;
// races at night: how much light the masts and street lamps throw on every spot of the circuit (Air.Pools): x how much, y how warm, z how high the ground is
TEXTURE2D(_PWPool); float4 _PWPoolAt, _PWFloods[8], _PWCloud, _PWFloodLook;
#if PW_DESK || defined(PW_RICH_DARK)
#define PW_LAMPS (_PWNight > 0.5 && _PWPoolAt.z > 0)
#else
#define PW_LAMPS false
#endif
half Pool(float3 p)
{
    #if !PW_DESK && !defined(PW_RICH_DARK)
    return 1;
    #else
    UNITY_BRANCH if (_PWPoolAt.z <= 0) return 1; half4 t = SAMPLE_TEXTURE2D_LOD(_PWPool, sampler_LinearClamp, (p.xz - _PWPoolAt.xy) * _PWPoolAt.zw, 0);
    if (_PWNight < 0.5)
    {   // a tunnel by day: hardly any daylight, and the yellowish light of its lamps
        half open = p.y > t.z ? 1 : t.x; PWTint = lerp(half3(1.16, 1, 0.74), 1, open); PWSeen.x *= open + (1 - open) * 0.30 * t.y; return open;
    }
    half l = t.x * lerp(1, 0.10, saturate((p.y - t.z - 7) / 16)); PWTint = lerp(1, half3(1.22, 0.93, 0.60), t.y); PWSeen.x *= 0.10 + 0.62 * l; return l;      // the lamps shine downwards: high up it is dark
    #endif
}
// ---------- only on a PC, and there only at the best graphics level (Film.cs): _PWFine is 1 while the main camera of a race draws ----------
#if PW_DESK
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"
float _PWFine, _PWFolk; float4 _PWNearAt; float4x4 _PWNowVP, _PWWasVP;
TEXTURE2D(_PWScreen); TEXTURE2D(_PWPast); TEXTURE2D(_PWPastSoft); TEXTURECUBE(_PWNear);
static float PWMove = 1;                  // 1: stands still in the world, 0: moves along with the camera
void See(float4 h) { PWPix = h.xy; if (_PWFine > 0.5) PWSeen = LOAD_TEXTURE2D(_PWScreen, int2(h.xy)).rg; }
#define PW_SEE(h) See(h)
float Swirl(float2 p) { return frac(52.9829189 * frac(dot(p, float2(0.06711056, 0.00583715)))); }
#else
#define PW_SEE(h)
#endif
#ifdef PW_CORNERS      // looked up at the corners of a shape, where nothing says how small it is on the screen
#define PW_TAP(t, s, u, lod) SAMPLE_TEXTURE2D_LOD(t, s, u, lod)
#else
#define PW_TAP(t, s, u, lod) SAMPLE_TEXTURE2D(t, s, u)
#endif
half Noise(float2 p) { return PW_TAP(_PWNoise, sampler_PWNoise, p / 32, 0).r; }
half4 Noise4(float2 p) { return PW_TAP(_PWNoise, sampler_PWNoise, p / 32, 0); }

half3 Aces(float3 c)
{
    const float3x3 A = float3x3(0.59719, 0.35458, 0.04823, 0.07600, 0.90834, 0.01566, 0.02840, 0.13383, 0.83777);
    const float3x3 B = float3x3(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602);
    float3 v = mul(A, c);
    v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
    return saturate(mul(B, v));
}
/// the colours of film: PWFilm.shader's AgX with its contrast and colour, fitted with a curve that costs a phone no more than Aces (mean error 1/255). Lens.Undo knows the original for greys
half3 Film(float3 c)
{
    const float3x3 A = float3x3(0.69298, 0.01799, 0.01409, 0.01303, 0.68522, 0.01903, 0.04038, 0.04239, 0.71375), B = float3x3(1.28245, -0.10062, -0.10220, -0.12956, 1.24885, -0.13021, -0.10661, -0.10281, 1.27851);
    half3 x = mul((half3)min(c, 100), (half3x3)A), y = x * (x * 1.874436 + 1.271829) + 0.050528; return saturate(mul(x * (x / y) * 1.832512, (half3x3)B));
}
half3 Tone(float3 c)
{
    #if !PW_DESK && defined(PW_RICH)
    c *= _PWGain.rgb;
    #ifdef PW_RICH_DARK
    c *= PWTint;
    #endif
    return Film(c);
    #else
    c *= _PWWhite.rgb * _PWFog.z;
    c *= PWTint;
    #if PW_DESK
    if (_PWView.z > 0.5) { c = clamp(c, 0, 400); return c / (1 + max(c.r, max(c.g, c.b))); }      // PWFilm goes on from here
    #endif
    if (_PWView.z > 0.5) return min(c, 60);
    #if PW_DESK
    UNITY_BRANCH if (_PWExpose > 0) return Film(c * _PWExpose); return Aces(c);
    #else
    return Aces(c);
    #endif
    #endif
}
#if PW_DESK
float3 Undo(float3 c) { return c / (max(1 - max(c.r, max(c.g, c.b)), 0.0025) * _PWWhite.rgb * _PWFog.z); }
#endif

half3 Ambient(half3 n)          // the sky above and the lit ground below
{
    half4 a = half4(n, 1), b = n.xyzz * n.yzzx; half c = n.x * n.x - n.y * n.y;
    half3 s = half3(dot(_PWShA[0], a) + dot(_PWShB[0], b), dot(_PWShA[1], a) + dot(_PWShB[1], b), dot(_PWShA[2], a) + dot(_PWShB[2], b)) + _PWShC.rgb * c;
    #if PW_DESK
    s = lerp(s, lerp(dot(s, half3(0.3, 0.59, 0.11)).xxx, s, 0.60), _PWRich);      // for phones Air.Soft has done this
    #endif
    return max(s, 0) + PW_GROUND * (0.5 - 0.5 * n.y);
}
half3 SkyMip(float3 d, float mip)
{
    float3 q = float3(d.x * _PWView.x - d.z * _PWView.y, d.y, d.x * _PWView.y + d.z * _PWView.x); q /= abs(q.x) + abs(q.y) + abs(q.z);
    float2 o = q.y >= 0 ? q.xz : (1 - abs(q.zx)) * (q.xz >= 0 ? 1.0 : -1.0);
    return SAMPLE_TEXTURE2D_LOD(_PWEnv, sampler_PWEnv, o * 0.5 + 0.5, mip).rgb;
}
#if PW_DESK && defined(PW_MIRROR)
#if PW_MIRROR == 1      // the cars: what stands around the player's car right now, filmed by a small camera there
half3 Around(half3 sky, float3 d, half rough, float3 p)
{
    float w = _PWNearAt.w * smoothstep(-0.10, 0.06, d.y) * saturate(1.6 - distance(p, _PWNearAt.xyz) / 22); if (w <= 0) return sky;
    float4 q = SAMPLE_TEXTURECUBE_LOD(_PWNear, sampler_TrilinearClamp, d, 0.6 + rough * 6.5); return lerp(sky, Undo(q.rgb / max(q.a, 0.02)), saturate(q.a) * w);
}
#else                   // a wet road: follow the look on until it meets something that is on the screen
half3 Around(half3 sky, float3 d, half rough, float3 p)
{
    if (_PWFine < 0.5 || PW_MIRROR == 2 && _PWFog.w < 0.5) return sky; float j = Swirl(PWPix), t0 = 0, t = 0.25 + 0.2 * j; bool hit = false; float4 h = 0; float2 u = 0;
    [loop] for (int k = 0; k < 26; k++)
    {
        h = mul(_PWNowVP, float4(p + d * t, 1)); u = h.xy / h.w * 0.5 + 0.5; if (h.w < 0.1 || any(abs(u - 0.5) > 0.5)) break; float z = LinearEyeDepth(SAMPLE_TEXTURE2D_LOD(_CameraDepthTexture, sampler_PointClamp, u, 0).r, _ZBufferParams);
        if (h.w > z + 0.02 && h.w - z < 0.7 + (t - t0) * 1.2) { hit = true; break; } t0 = t; t = t * 1.21 + 0.08;
    }
    if (!hit) return sky;
    [loop] for (int e = 0; e < 5; e++) { float n = (t0 + t) * 0.5; h = mul(_PWNowVP, float4(p + d * n, 1)); u = h.xy / h.w * 0.5 + 0.5; if (h.w > LinearEyeDepth(SAMPLE_TEXTURE2D_LOD(_CameraDepthTexture, sampler_PointClamp, u, 0).r, _ZBufferParams)) t = n; else t0 = n; }
    h = mul(_PWWasVP, float4(p + d * t, 1)); u = h.xy / h.w * 0.5 + 0.5; float2 e2 = abs(u - 0.5) * 2; float w = saturate((1 - max(e2.x, e2.y)) * 7); if (h.w < 0.1) return sky;
    float3 c = lerp(SAMPLE_TEXTURE2D_LOD(_PWPast, sampler_LinearClamp, u, 0).rgb, SAMPLE_TEXTURE2D_LOD(_PWPastSoft, sampler_LinearClamp, u, 0).rgb, saturate(rough * 2.6 * saturate(0.25 + t * 0.12))); return lerp(sky, Undo(c), w);
}
#endif
#endif
/// what a surface sees in direction d: the sky, a dark uneven tree line, and the ground
half3 EnvAt(float3 d, half rough, float3 p, half trees)
{
    half3 c = SkyMip(d, rough * (5.9 - 0.9 * rough)); half soft = 0.015 + rough * 0.45;
    if (_PWView.w > 0) { half h = _PWView.w * trees * (0.35 + 1.1 * SAMPLE_TEXTURE2D_LOD(_PWNoise, sampler_PWNoise, d.xz / max(length(d.xz), 1e-3) * 0.22 + p.xz * 0.0009, 0).r); c = lerp(_PWBounce.rgb * 0.45, c, smoothstep(h - soft, h + soft, d.y)); }
    c = lerp(PW_GROUND, c, smoothstep(-soft, soft, d.y));
    #if PW_DESK && defined(PW_MIRROR)
    c = Around(c, d, rough, p);
    #endif
    return c;
}
half3 EnvAt(float3 d, half rough, float3 p) { return EnvAt(d, rough, p, 1); }
/// haze: colour, amount
half4 Haze(float3 p)
{
    float3 d = p - _WorldSpaceCameraPos; float l = length(d); half s = saturate(dot(d.xz, _PWSunDir.xz) / max(l * length(_PWSunDir.xz), 1e-3) * 0.5 + 0.5);
    return half4(lerp(_PWHor.rgb, _PWHorSun.rgb, s * s * s), 1 - exp(-max(0, l - _PWFog.x) * _PWFog.y));
}

#if PW_DESK && (defined(_MAIN_LIGHT_SHADOWS) || defined(_MAIN_LIGHT_SHADOWS_CASCADE))
/// the sun is a disc: the further something is from its shadow, the softer the edge
half SoftSun(float3 p, float3 n)
{
    half fade = GetMainLightShadowFade(p); if (fade > 0.995) return 1;
    int k = min((int)ComputeCascadeIndex(p), 3); float4x4 M = _MainLightWorldToShadow[k]; float per = length(M[0].xyz), deep = length(M[2].xyz), texel = _MainLightShadowmapSize.x / per, nl = saturate(dot(n, _PWSunDir.xyz)), slant = min(sqrt(1 - nl * nl) / max(nl, 0.05), 4);
    float3 c = mul(M, float4(p + n * (0.012 + texel * 1.1), 1)).xyz; float turn = Swirl(PWPix) * 6.2831853, wide = max(0.30, texel * 3), sum = 0, cnt = 0;
    [loop] for (int i = 0; i < 8; i++) { float a = i * 2.39996323 + turn, r = sqrt((i + 0.5) / 8) * wide * per, z = SAMPLE_TEXTURE2D_LOD(_MainLightShadowmapTexture, sampler_PointClamp, c.xy + float2(cos(a), sin(a)) * r, 0).r; float dz = (z - c.z) / deep; if (dz > 0.02 + wide * slant * 0.35) { sum += dz; cnt++; } }
    float gap = cnt > 0 ? sum / cnt : 0, soft = clamp(gap * 0.013, texel * 1.1, 0.42), lift = soft * slant * 0.25 * deep; half s = 0;
    [loop] for (int e = 0; e < 14; e++) { float a = e * 2.39996323 + turn, r = sqrt((e + 0.5) / 14) * soft * per; s += SAMPLE_TEXTURE2D_SHADOW(_MainLightShadowmapTexture, sampler_LinearClampCompare, float3(c.xy + float2(cos(a), sin(a)) * r, c.z + lift)); }
    return lerp(s / 14, 1, fade);
}
#endif
#define PW_POOL pool
half Clouds(float3 p) { float2 q = (p.xz + _PWSunDir.xz / max(_PWSunDir.y, 0.2) * (400 - p.y)) / 900 + _PWCloud.xy * _Time.y;
    #if !PW_DESK
    half2 one = Noise4(q * 2.3).rg; return 1 - _PWCloud.w * smoothstep(0.50, 0.72, one.x * 0.65 + one.y * 0.35);      // one look into the picture has to do on a phone
    #endif
    return 1 - _PWCloud.w * smoothstep(0.50, 0.72, Noise(q * 2.3) * 0.65 + Noise(q.yx * 5.9) * 0.35); }      // shadows of clouds drift over the land
half SunShadow(float3 p, float3 n)
{
    half pool = Pool(p + n * 0.6);
#if PW_DESK
    if (_PWFine > 0.5)
    {
        half s = PWSeen.y;
        #if defined(_MAIN_LIGHT_SHADOWS) || defined(_MAIN_LIGHT_SHADOWS_CASCADE)
        s = min(s, SoftSun(p, n));
        #endif
        if (_PWCloud.w > 0) s *= Clouds(p);
        return s * pool;
    }
#endif
#if defined(_MAIN_LIGHT_SHADOWS) || defined(_MAIN_LIGHT_SHADOWS_CASCADE)
    half s = 1, fade = GetMainLightShadowFade(p);
    UNITY_BRANCH if (_PWRich > 0.5 && _PWCloud.w > 0) pool *= Clouds(p);
    UNITY_BRANCH if (fade < 0.995) s = lerp(MainLightRealtimeShadow(TransformWorldToShadowCoord(p + n * 0.05)), 1.0, fade);      // most of the picture lies beyond the shadows: nothing to look up there
    return s * PW_POOL;
#else
    return PW_POOL;
#endif
}
half3 Floods(float3 p, float3 n, float3 v, half gloss, inout half3 spec)
{
    half3 sum = 0;
    #if PW_DESK
    if (PW_LAMPS)
    {   // the light itself is in the pools (Pool); here it gets its direction, and glints
        half al = max((1 - gloss) * (1 - gloss), 0.03), a2 = al * al, nv = saturate(dot(n, v)) + 0.01;
        [loop] for (int i = 0; i < 8; i++)
        {
            float3 l = _PWFloods[i].xyz - p; float d2 = max(dot(l, l), 1.0); if (d2 > 170.0 * 170.0) continue; float d = sqrt(d2), near = max(d, 13.0); l /= d; half w = saturate(1 - d2 * d2 / (170.0 * 170.0 * 170.0 * 170.0)), nl = saturate(dot(n, l)), e = w * w / (near * sqrt(near)) * _PWFloods[i].w * nl;
            sum += e * half3(0.55, 0.52, 0.48);
            if (gloss > 0.15 && nl > 0) { float3 h = normalize(l + v); float nh = saturate(dot(n, h)), k = nh * nh * (a2 - 1) + 1; spec += e * half3(1, 0.95, 0.88) * min(a2 / (k * k) * 0.5 / max(lerp(2 * nl * nv, nl + nv, al), 0.02) * (0.04 + 0.96 * pow(1 - saturate(dot(l, h)), 5)), 40); }
        }
        return sum;
    }
    #else
    #ifdef PW_RICH
    #ifdef PW_RICH_DARK
    UNITY_BRANCH if (_PWNight > 0.5)
    {   // the same on a phone: the three nearest masts. _PWFloodLook: their colour, 1 / (their reach to the power of four)
        half e = exp2(gloss * 9.0 + 1.0), ks = gloss * e * 0.06;
        [loop] for (int i = 2; i < 5; i++)
        {
            float3 l = _PWFloods[i].xyz - p; float d2 = max(dot(l, l), 1.0); if (d2 * d2 * _PWFloodLook.w > 1) continue; float d = sqrt(d2), near = max(d, 13.0); l /= d; half w = saturate(1 - d2 * d2 * _PWFloodLook.w), a = w * w / (near * sqrt(near)) * _PWFloods[i].w * saturate(dot(n, l));
            sum += a * _PWFloodLook.rgb; if (gloss > 0.2) spec += a * ks * pow(saturate(dot(n, normalize(l + v))), e);
        }
    }
    #endif
    return sum;
    #endif
    #endif
    #if PW_DESK || !defined(PW_RICH)
    if (_PWNight > 0.5)
    {
        half e = exp2(gloss * 9.0 + 1.0), ks = gloss * e * 0.06;
        [loop] for (int i = 0; i < 4; i++)
        {
            float3 l = _PWFlood[i].xyz - p; float d2 = max(dot(l, l), 1.0), near = 0; if (d2 > 95.0 * 95.0) continue;      // out of this lamp's reach
            float d = sqrt(d2); l /= d;
            float w = saturate(1.0 - (d2 * d2) / (95.0 * 95.0 * 95.0 * 95.0));
            near = max(d, 13.0); half a = w * w / (near * sqrt(near)) * _PWFlood[i].w * saturate(dot(n, l));
                            // a lamp is a wide panel, so close by it gets no brighter
            sum += a * half3(1.0, 0.93, 0.84);
            if (gloss > 0.2) spec += a * ks * pow(saturate(dot(n, normalize(l + v))), e);
        }
    }
    return sum;
    #endif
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
    s.ao *= PWSeen.x;
    half nl = saturate(dot(s.n, _PWSunDir.xyz)), nv = saturate(dot(s.n, v)), rough = 1 - s.smooth; half3 f0 = lerp(PWShine, s.c, s.metal), spec = 0, lamp = Floods(p, s.n, v, s.smooth, spec);
    half3 col = s.c * (1 - s.metal) * (_PWSun.rgb * (nl * sh) + Ambient(s.n) * s.ao + lamp);
    col += EnvAt(reflect(-v, s.n), rough, p, trees) * Mirror(f0, rough, nv) * s.ao;
    #if PW_DESK
    if (PW_LAMPS) return col + spec * s.ao;      // here the sun is a whole row of masts: no single glint
    #endif
    return col + f0 * _PWSun.rgb * (Glint(s.n, v, rough) * nl * sh) + spec / (1 + spec * 6);
}
half3 Lit(Surf s, float3 p, float3 v, half sh) { return Lit(s, p, v, sh, 1); }
/// the same for dry concrete and wire: they mirror so blurred a picture that the light from that side of the sky does instead of it
half3 LitRough(Surf s, float3 p, float3 v, half sh)
{
    s.ao *= PWSeen.x;
    half nl = saturate(dot(s.n, _PWSunDir.xyz)), nv = saturate(dot(s.n, v)), rough = 1 - s.smooth; half3 q = 0;
    return s.c * (_PWSun.rgb * (nl * sh) + Ambient(s.n) * s.ao + Floods(p, s.n, v, 0, q)) + Ambient(reflect(-v, s.n)) * Mirror(PWShine, rough, nv) * s.ao + PWShine * _PWSun.rgb * (Glint(s.n, v, rough) * nl * sh);
}
half3 Flat(half3 c, float3 p, float3 n, half sh)     // matt things: no mirror at all
{
    half3 q = 0, a = Ambient(n);
    a *= PWSeen.x;
    return c * (_PWSun.rgb * (saturate(dot(n, _PWSunDir.xyz)) * sh) + a + Floods(p, n, float3(0, 1, 0), 0, q));
}
/// how much brighter than white something is, for the lens (PWLens): solid things keep it in the alpha channel
half Spill(float3 c)
{
    #if PW_DESK
    if (_PWView.z > 0.5) return PWMove;
    #endif
    float top = max(c.r, max(c.g, c.b)) * _PWFog.z; half e = _PWExpose > 0 ? clamp(top * _PWExpose - 9, 0, 60) * 0.4 : max(top - _PWOver, 0); return e / (e + 8);      // film takes much more light before anything spills
}
/// alpha of matt things, which never spill
half Still()
{
    #if PW_DESK
    if (_PWView.z > 0.5) return PWMove;
    #endif
    return 0;
}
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
