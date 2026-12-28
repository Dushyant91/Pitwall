using UnityEngine;
using static UnityEngine.Mathf;

namespace Pitwall
{
    /// <summary>Sits behind everything that plays: when several loud sounds meet, it turns the whole mix down for a moment instead of letting it crackle.</summary>
    public class Limiter : MonoBehaviour
    {
        const float Most = .95f; float gain = 1, back; internal static bool Off;
        void Awake() => back = 1 / (.25f * AudioSettings.outputSampleRate);
        void OnAudioFilterRead(float[] d, int channels)
        {
            if (Off) return;
            for (int i = 0; i + channels <= d.Length; i += channels)
            {
                float top = 0; for (int c = 0; c < channels; c++) top = System.Math.Max(top, System.Math.Abs(d[i + c]));
                gain = System.Math.Min(1, gain + back); if (top * gain > Most) gain = Most / top; if (gain < 1) for (int c = 0; c < channels; c++) d[i + c] *= gain;
            }
        }
    }
    /// <summary>Real engine, tyre and crowd recordings by Edvvc (CC BY-SA 3.0), pitched with the revs; wind, kerbs, rain and hybrid whine are made from noise.</summary>
    public class Sound : MonoBehaviour
    {
        class Loop { public AudioSource s; public AudioLowPassFilter lp; public AudioHighPassFilter hp; }
        Loop idle, high, deep, tyre, wind, rumble, grid, whine, rain, rival; AudioSource shots, start; AudioClip pop, thud; float master, cut = 1, cutTo = 1; public bool quiet = true;
        static AudioClip C(string n) => Resources.Load<AudioClip>("audio/" + n);
        Loop Make(AudioClip c, float lp = 0, float hp = 0)
        {
            var o = new GameObject(c.name); o.transform.SetParent(transform, false); var l = new Loop { s = o.AddComponent<AudioSource>() }; l.s.clip = c; l.s.loop = true; l.s.volume = 0; l.s.playOnAwake = false; l.s.spatialBlend = 0;
            if (lp > 0) { l.lp = o.AddComponent<AudioLowPassFilter>(); l.lp.cutoffFrequency = lp; } if (hp > 0) { l.hp = o.AddComponent<AudioHighPassFilter>(); l.hp.cutoffFrequency = hp; } l.s.time = Random.value * c.length * .9f; l.s.Play(); return l;
        }
        static AudioClip Gen(string n, float secs, System.Func<float, float> f) { int r = 44100, k = (int)(secs * r); var d = new float[k]; for (int i = 0; i < k; i++) d[i] = f(i / (float)r); var c = AudioClip.Create(n, k, 1, r, false); c.SetData(d, 0); return c; }
        void Awake()
        {
            var noise = C("noise"); idle = Make(C("idle"), 18000); high = Make(C("high"), 18000); deep = Make(C("high"), 6000); tyre = Make(C("tyre"), 0, 1100); wind = Make(noise, 1400, 350); rumble = Make(noise, 160); grid = Make(C("grid")); rain = Make(noise, 0, 2400); rival = Make(C("high"));
            whine = Make(Gen("whine", .1f, t => { float p = t * 1000 % 1; return (Sin(p * 2 * PI) + .5f * Sin(p * 4 * PI) + .3f * Sin(p * 6 * PI)) * .5f; })); shots = gameObject.AddComponent<AudioSource>(); start = gameObject.AddComponent<AudioSource>(); start.clip = C("start");
            float y = 0, z = 0; var rnd = new System.Random(5); pop = Gen("pop", .06f, t => { y += .22f * ((float)rnd.NextDouble() * 2 - 1 - y); return y * 3 * Min(1, t / .004f) * Exp(-t * 90); }); thud = Gen("thud", .45f, t => { z += .04f * ((float)rnd.NextDouble() * 2 - 1 - z); return Clamp(z * 7, -1, 1) * Exp(-t * 11); });
        }
        public void Hook(Sim s)
        {
            s.Thud = () => Shot(thud, 1); s.Pops = n => { for (int i = 0; i < n; i++) StartCoroutine(PopLater(.02f + Random.value * .28f)); }; s.Shift = up => { cut = up ? .3f : .55f; }; s.Launch = () => { start.time = .5f; start.volume = Store.Sound ? .5f : 0; start.Play(); launch = 5; };
        }
        float launch; System.Collections.IEnumerator PopLater(float t) { yield return new WaitForSeconds(t); Shot(pop, .5f + Random.value * .5f); }
        void Shot(AudioClip c, float v) { if (Store.Sound && !quiet) shots.PlayOneShot(c, v); }
        public void Blip() { if (Store.Sound) shots.PlayOneShot(pop, .35f); }
        static void To(Loop l, float v, float k) { l.s.volume = Lerp(l.s.volume, v, k); }
        public void Tick(Sim s, float dt, Transform cam)
        {
            bool on = Store.Sound && !quiet && s != null; master = MoveTowards(master, on ? 1 : 0, dt * 6); float k = 1 - Exp(-dt * 22), M = master;
            if (s == null || M <= 0) { foreach (var l in new[] { idle, high, deep, tyre, wind, rumble, grid, whine, rain, rival }) l.s.volume = 0; if (start.isPlaying && !on) start.volume = 0; return; }
            var c = s.car; float r = s.rpm, v = Abs(c.v); cut = MoveTowards(cut, 1, dt * 8);
            // a V6 fires three times per turn, so its note is a twentieth of the revs: the recordings sing at 149 and 671 Hz. The turbo and the shared exhaust add a deep note an octave below
            idle.s.pitch = Lerp(idle.s.pitch, Clamp(r / 2980, 1, 2.8f), k); high.s.pitch = Lerp(high.s.pitch, Clamp(r / 13420, .34f, 1.12f), k); deep.s.pitch = high.s.pitch * .5f; float x = Clamp01((r - 4600) / 3600);
            To(idle, Cos(x * PI / 2) * .75f * cut * M, k); To(high, Sin(x * PI / 2) * (.5f + .5f * c.thr) * .72f * cut * M, k); To(deep, Sin(x * PI / 2) * (.25f + .75f * c.thr) * .5f * cut * M, k); float fc = Min(18000, c.thr > .1f ? 4000 + c.thr * 12000 : 1500 + r / 10); idle.lp.cutoffFrequency = Lerp(idle.lp.cutoffFrequency, fc, k); high.lp.cutoffFrequency = idle.lp.cutoffFrequency;
            To(tyre, (v > 4 ? Clamp01(c.slip * 1.6f + s.lockUp) : 0) * .5f * M, k); tyre.s.pitch = .85f + Clamp(v / 250, 0, .4f); To(wind, Pow(Clamp01(v / 95), 2) * .3f * M, k * .5f);
            float rough = s.surface switch { Surface.Kerb => .8f, Surface.Gravel => .9f, Surface.Grass => .45f, Surface.Runoff => .14f, _ => 0 }; To(rumble, rough * Clamp01(v / 30) * M, k); rumble.lp.cutoffFrequency = s.surface == Surface.Kerb ? 120 + v * 2 : 200;
            To(grid, (s.phase == Phase.Grid ? .5f : .06f) * M, k * .1f); To(rain, s.wet ? (.12f + Clamp01(v / 90) * .1f) * M : 0, k * .3f); whine.s.pitch = Clamp((900 + v * 42) / 1000, .5f, 5); To(whine, (s.deploy > 0 ? .03f + .022f * s.deploy : s.harvesting ? .02f : 0) * M, k);
            // the nearest opponent, louder up close, panned and with a little Doppler
            Rivals.R best = null; float bd = 90; if (s.rivals != null && s.phase != Phase.Grid) foreach (var q in s.rivals.cars) { if (q.gone) continue; float d = Vector3.Distance(q.pos, U.V(c.x, s.carY, c.z)); if (d < bd) { bd = d; best = q; } }
            To(rival, best != null ? Pow(1 - bd / 90, 2) * .55f * M : 0, k); if (best != null) { var d = (best.pos - U.V(c.x, s.carY, c.z)) / Max(1, bd); rival.s.panStereo = Vector3.Dot(d, cam.right) * .8f; rival.s.pitch = Lerp(rival.s.pitch, Vehicle.Revs(best.v).rpm / 13420 * (1 - Clamp((best.v - c.v) * Vector3.Dot(d, cam.forward), -40, 40) / 340), k); }
            if (launch > 0) { launch -= dt; start.volume = Clamp01(launch / 1.5f) * .5f * M; if (launch <= 0) start.Stop(); }
        }
    }
}
