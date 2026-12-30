// What the ground looks like at a point: its colour, slope and shade. For the ground itself (PWGround) and for the blades of grass that stand on it (PWGrass).
#ifndef PW_GROUND_LOOK
#define PW_GROUND_LOOK
#define PWG_WOODS (_PWRich > 0.5 ? 1.45 : 1)
#ifdef PW_CORNERS
#define PWG_MOVING(t, s, p, size) SAMPLE_TEXTURE2D_LOD(t, s, (p) / (size), 3)
#else
#define PWG_MOVING(t, s, p, size) SAMPLE_MOVING(t, s, p, size)
#endif
// the lawns of the desert circuits (Yard.cs): x how far inside the lawn, y how far behind the barrier, z how far to the nearest palm, w where spectators stand
TEXTURE2D(_PWYard); float4 _PWYardAt;
struct Garden { half bare, bed, path, dust, dry; float edge, behind; };
Garden YardAt(float2 p)
{
    Garden g; half4 t = SAMPLE_TEXTURE2D_LOD(_PWYard, sampler_LinearClamp, (p - _PWYardAt.xy) * _PWYardAt.zw, 0); g.edge = t.r * 25.5; g.behind = t.g * 64 - 4; float palm = t.b * 12.75; half4 a = Noise4(p / 41), b = Noise4(p.yx / 9.7), c = Noise4(p / 2.3);
    g.bed = smoothstep(0.12, -0.12, palm - 1.70 - (c.r - 0.5) * 0.22); float off = g.behind - 13.5 - (a.r - 0.5) * 5; half gone = smoothstep(0.30, 0.42, a.b * 0.6 + b.r * 0.4);
    g.path = smoothstep(1.75, 1.25, abs(off) + (c.r - 0.5) * 0.7 + (b.g - 0.5) * 0.5) * gone; g.path *= 1 - 0.55 * smoothstep(0.55, 0.15, abs(off) + (c.g - 0.5) * 0.5) * smoothstep(0.35, 0.6, b.r);      // grass comes up between the wheel tracks
    g.dust = max(smoothstep(1.5, 0.1, g.edge + (b.g - 0.5) * 2.2 + (c.r - 0.5) * 1.1), t.a * smoothstep(0.30, 0.75, c.r * 0.5 + b.g * 0.5 + t.a * 0.22)); g.dry = smoothstep(0.50, 0.74, a.g * 0.42 + b.r * 0.36 + c.r * 0.22 + saturate(1 - g.edge / 7) * 0.14 + t.a * 0.12);
    g.bare = saturate(max(max(g.bed, g.path), g.dust)); return g;
}
/// w: where, up: the way the ground faces, vc: stored colour, along: for mowing stripes. relief: how much light the fine structure lets through
half3 GroundLook(float3 w, half3 up, half3 vc, float along, float dist, out half3 n, out half shade, out half relief)
{
    half bush = 0; float2 p = w.xz; half4 wide = Noise4(p / 190); half m0 = wide.r, m1 = wide.g;
    #if HILL
    p -= (abs(up.x) + (m1 - 0.5) * 0.35 > abs(up.z) ? float2(sign(up.x), 0) : float2(0, sign(up.z))) * w.y;      // steep slopes: the pictures run up the hill instead of being stretched
    half3 a = PW_TAP(_MainTex, sampler_MainTex, p / _Size.x, 3).rgb; half4 d = PW_TAP(_Bump, sampler_Bump, p / _Size.x, 3);
    #else
    half3 a = PWG_MOVING(_MainTex, sampler_MainTex, p, _Size.x).rgb; half4 d = PWG_MOVING(_Bump, sampler_Bump, p, _Size.x);
    #endif
    half3 far = PW_TAP(_MainTex, sampler_MainTex, p.yx / (_Size.x * 6.7), 1).rgb, b = PW_TAP(_Alt, sampler_Alt, p / _Size.y, 3).rgb;
    half4 fine = Noise4(p.yx / 11); half m2 = fine.r, m3 = fine.g, k = smoothstep(_Size.z, _Size.w, m1 * 0.45 + m2 * 0.3 + m0 * 0.2 + (m3 * 0.6 + d.b * 0.4) * 0.22);
    half3 c = lerp(a, far, saturate(dist / 90) * 0.6); c = lerp(c * _Tint.rgb, b * _TintB.rgb, k) * (0.74 + 0.30 * m0 + 0.22 * m1);
    if (_Mow > 0.5) c *= 1 + 0.10 * (smoothstep(0.46, 0.54, frac(along * 3.0)) - smoothstep(0.96, 1.0, frac(along * 3.0)) - 0.5);
    c = lerp(c, dot(c, half3(0.3, 0.6, 0.1)).xxx, _Tint.w) * lerp(1, vc, _Keep) * lerp(1, 0.72, _PWFog.w);
    half2 s = (d.rg * 2 - 1) * _Deep; n = normalize(up); if (_Cull < 0.5 && n.y < 0) n = -n; n = normalize(n + half3(s.x, 0, s.y)); shade = 1; relief = d.b;
    #if HILL
    {   // slopes and far fields: duller meadows, woods on the steeper and moister parts, bushes where it is dry. The stored colour says how green a place is
        half3 w0 = vc; half lush = saturate((w0.g / max(w0.r, 0.01) - 0.92) * 1.5), snow = smoothstep(0.55, 0.8, min(w0.r, w0.b)); half3 dull = lerp(dot(c, half3(0.3, 0.6, 0.1)).xxx, c, 0.78) * lerp(0.95, 0.60, lush * _Hill);
        half4 leaf = Noise4(p / 4.3); half crown = leaf.r * 0.7 + leaf.g * 0.3; half2 lean = (leaf.ba * 2 - 1) / 3;
        half wild = m0 * 0.5 + Noise(p.yx / 83) * 0.32 + m2 * 0.18 + (crown - 0.5) * 0.3, steep = 1 - abs(normalize(up).y), wood = smoothstep(0.60, 0.66, wild + lush * 0.20 + steep * 0.5 * lush) * saturate(lush * 5) * step(0.5, _Hill);
        half dry = saturate(1 - lush * 2.5) * smoothstep(0.72 - 0.30 * _TintB.w, 0.88 - 0.28 * _TintB.w, m2 * 0.34 + m3 * 0.33 + leaf.g * 0.33);      // tufts: 0 none, 0.7 shrubs here and there, 1 dunes held together by grass
        UNITY_BRANCH if (_PWRich > 0.5)
        {   // under and between the trees: needles and leaves close by, crowns seen from above far away
            half under = smoothstep(0.175, 0.125, dot(w0, 1)) * lush, off = saturate(dist / 260 - 0.35); half4 k2 = Noise4(p.yx / 9.7); half3 litter = lerp(half3(0.080, 0.062, 0.034), half3(0.052, 0.072, 0.024), saturate(m3 * 1.6 - 0.3)) * (0.40 + 1.2 * d.b) * (0.75 + 0.5 * m2), tops = half3(0.060, 0.094, 0.036) * (0.30 + 1.0 * crown + 0.8 * k2.r);
            dull = lerp(dull, lerp(litter, tops, off), under); wood *= 1 - under;
            half hedge = step(abs(w0.g - 0.106) + abs(w0.r - 0.045), 0.020); half4 k3 = Noise4(float2(dot(w.xz, normalize(float2(-up.z, up.x) + 1e-4)), w.y) * 4.3 + w.xz * 0.7); dull = lerp(dull, half3(0.036, 0.066, 0.016) * (0.16 + 2.9 * k3.r * k3.g), hedge); wood *= 1 - hedge; bush = hedge; wood = saturate(wood * 0.9 + (wood - wood * wood) * (k2.g - 0.5) * 3);
        }
        half rock = smoothstep(0.28, 0.46, steep + (m2 - 0.5) * 0.2) * saturate(lush * 8) * step(0.5, _Hill) * (1 - bush); dull = lerp(dull, half3(0.235, 0.215, 0.185) * (0.35 + 0.9 * m3 + 0.5 * m2), rock);      // bare rock where it is too steep for grass
        c = lerp(dull, half3(0.030, 0.052, 0.018) * PWG_WOODS * (0.45 + 1.4 * crown), wood); c = lerp(c, (_TintB.w > 0.9 ? half3(0.150, 0.160, 0.078) : half3(0.055, 0.062, 0.026)) * (0.55 + 0.9 * crown), dry * 0.82); c = lerp(c, half3(0.62, 0.64, 0.68) * (0.85 + 0.2 * m2), snow);
        n = normalize(n + half3(lean.x, 0, lean.y) * (5.5 * max(wood, dry * 0.7))); shade = lerp(1, 0.55 + 0.75 * crown, wood);
    }
    #endif
    half3 soil = 0; half open = 0;
    #if PW_DESK || defined(YARD)
    UNITY_BRANCH if (_PWRich > 0.5 && _Yard > 0.5)
    {
        Garden g = YardAt(w.xz); half4 a1 = Noise4(w.xz / 63), a2 = Noise4(w.zx / 17), a3 = Noise4(w.xz / 1.3); float lane = g.behind > 0.3 && g.behind < 52 ? g.behind : dot(w.xz, float2(0.83, 0.56)); float s = frac(lane / 4.2); half stripe = smoothstep(0.46, 0.54, s) - smoothstep(0.96, 1.0, s) + smoothstep(0.04, 0, s) - 0.5;
        c *= (0.62 + 0.52 * a1.r + 0.30 * a2.r) * (1 + 0.15 * stripe * saturate(1.7 - dist / 330) * (1 - g.dry)); half l = dot(c, half3(0.3, 0.6, 0.1)); c = lerp(c, l * half3(1.62, 1.30, 0.60), g.dry * 0.72); c = lerp(c, l * half3(0.78, 1.10, 0.42), smoothstep(0.55, 0.8, a2.g * 0.6 + a1.g * 0.4) * (1 - g.dry) * 0.6);
        half grit = 0.72 + 0.30 * a3.r + 0.26 * a2.b; half3 sand = half3(0.335, 0.262, 0.178) * grit; float rut = abs(abs(g.behind - 13.5 - (Noise(w.xz / 41) - 0.5) * 5) - 0.85); soil = lerp(sand, sand * lerp(1.16, 0.92, smoothstep(0.1, 0.45, rut)), g.path); soil = lerp(soil, half3(0.082, 0.055, 0.034) * (0.5 + 1.0 * a3.r), g.bed); open = g.bare; relief = lerp(relief, 0.5, open);
    }
    #endif
    UNITY_BRANCH if (_PWRich > 0.5)
    {
        half green = saturate((c.g / max(c.r, 0.004) - 1.05) * 3); c = lerp(c, lerp(dot(c, half3(0.3, 0.6, 0.1)).xxx * half3(1.06, 1, 0.80), c, 0.70), green);      // no meadow is as green as paint
        #if !defined(PW_CORNERS) && !defined(HILL)
        #if PW_DESK
        if (_PWFine < 0.5)
        #endif
        {   // only the best level of a PC has real blades (Turf.cs). Everywhere else tufts, the shade between them and dry stalks are painted on
            half4 t = Noise4(p / 1.4); half tuft = t.r * 0.45 + t.g * 0.55, dead = smoothstep(0.52, 0.74, t.g * 0.40 + m3 * 0.35 + m2 * 0.25); half3 q = c * (0.60 + 0.82 * tuft); q = lerp(q, dot(q, half3(0.3, 0.6, 0.1)) * half3(1.30, 1.06, 0.48), dead * 0.34); c = lerp(c, q, green);
        }
        #endif
    }
    c = lerp(c, soil, open);
    return c;
}
#endif
