using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;

namespace Pitwall
{
    /// <summary>a surface drawn in code: icons, maps, charts</summary>
    public class Art : VisualElement
    {
        public Action<Painter2D, Rect> draw;
        public Art(string cls, Action<Painter2D, Rect> d) { draw = d; pickingMode = PickingMode.Ignore; foreach (var c in cls.Split(' ')) AddToClassList(c); generateVisualContent += x => { var r = contentRect; if (r.width > 1 && r.height > 1) draw?.Invoke(x.painter2D, r); }; }
    }
    /// <summary>a slider made for thumbs</summary>
    public class Slide : VisualElement
    {
        readonly VisualElement fill, knob; public float value; public Action<float> changed; bool held;
        public Slide(string cls, float v, Action<float> f)
        {
            foreach (var c in cls.Split(' ')) AddToClassList(c); AddToClassList("slide"); var bar = Ui.Box("slide-bar"); fill = Ui.Box("slide-fill"); knob = Ui.Box("slide-knob"); bar.Add(fill); Add(bar); Add(knob); pickingMode = PickingMode.Position; foreach (var e in new[] { bar, fill, knob }) e.pickingMode = PickingMode.Ignore; Set(v); changed = f;
            RegisterCallback<PointerDownEvent>(e => { held = true; this.CapturePointer(e.pointerId); To(e.localPosition.x); e.StopPropagation(); }); RegisterCallback<PointerMoveEvent>(e => { if (held) To(e.localPosition.x); }); RegisterCallback<PointerUpEvent>(e => { held = false; this.ReleasePointer(e.pointerId); }); RegisterCallback<PointerCaptureOutEvent>(_ => held = false);
        }
        public bool Held => held;
        void To(float x) { float w = contentRect.width; if (w <= 0) return; Set(Mathf.Clamp01(x / w)); changed?.Invoke(value); }
        public void Set(float v) { value = Mathf.Clamp01(v); fill.style.width = Length.Percent(value * 100); knob.style.left = Length.Percent(value * 100); }
    }

    public static class Ui
    {
        public static Action Click = delegate { };
        static T Cls<T>(T e, string cls) where T : VisualElement { foreach (var c in cls.Split(' ')) if (c != "") e.AddToClassList(c); return e; }
        public static VisualElement Box(string cls, params VisualElement[] kids) { var e = Cls(new VisualElement(), cls); foreach (var k in kids) if (k != null) e.Add(k); return e; }
        public static Label Txt(string t, string cls = "p") { var l = Cls(new Label(t), cls); l.pickingMode = PickingMode.Ignore; l.enableRichText = true; return l; }
        /// <summary>something you can tap</summary>
        public static VisualElement Tap(string cls, Action a, params VisualElement[] kids) { var e = Box("tap " + cls, kids); e.AddManipulator(new Clickable(() => { Click(); a(); })); return e; }
        public static VisualElement Btn(string t, string cls, Action a) => Tap("btn " + cls, a, Txt(t, "btn-t"));
        /// <summary>a row of choices</summary>
        public static VisualElement Seg<T>(T now, Action<T> pick, params (T v, string t)[] o)
        {
            var row = Box("seg"); var all = new List<VisualElement>(); foreach (var (v, t) in o) { VisualElement b = null; b = Tap("seg-b", () => { all.ForEach(x => x.EnableInClassList("on", x == b)); pick(v); }, Txt(t, "seg-t")); b.EnableInClassList("on", EqualityComparer<T>.Default.Equals(v, now)); all.Add(b); row.Add(b); } return row;
        }
        public static VisualElement Field(string name, VisualElement e) => Box("field", Txt(name, "cap"), e);
        public static VisualElement Stat(string name, string v, string cls = "") => Box("stat " + cls, Txt(name, "cap"), Txt(v, "stat-v"));
        public static ScrollView Scroll(string cls, params VisualElement[] kids) { var s = Cls(new ScrollView(ScrollViewMode.Vertical), cls); s.verticalScrollerVisibility = ScrollerVisibility.Hidden; s.horizontalScrollerVisibility = ScrollerVisibility.Hidden; s.touchScrollBehavior = ScrollView.TouchScrollBehavior.Clamped; if (Desk.On) { s.verticalScrollerVisibility = ScrollerVisibility.Auto; s.mouseWheelScrollSize = 60; } foreach (var k in kids) if (k != null) s.Add(k); return s; }
        public static void Show(this VisualElement e, bool on) => e.style.display = on ? DisplayStyle.Flex : DisplayStyle.None;
        public static VisualElement Bg(this VisualElement e, Color c) { e.style.backgroundColor = c; return e; }
        public static VisualElement Edge(this VisualElement e, Color c) { e.style.borderLeftColor = e.style.borderRightColor = e.style.borderTopColor = e.style.borderBottomColor = c; return e; }
        /// <summary>a title with its last words in red, as "Take the |wheel"</summary>
        public static Label Title(string t) { var p = t.Split('|'); return Txt(p.Length > 1 ? $"{p[0]}<color=#ff3b30>{p[1]}</color>" : t, "h2"); }

        // ---------- drawing ----------
        /// <summary>the PITWALL lettering, from the same outlines as Tools/logo/lettering.svg; h is the height of the letters</summary>
        public static Art Logo(float h)
        {
            var a = new Art("", (p, r) =>
            {
                float s = r.height / 100; Vector2 V(float x, float y) => new(r.x + (x + (100 - y) * .2126f) * s, r.y + y * s);      // letters on a height of 100, leaning 12 degrees
                void Go(string col, float at, params float[][] rings) { p.fillColor = U.Hex(col); p.BeginPath(); foreach (var q in rings) { p.MoveTo(V(at + q[0], q[1])); for (int i = 2; i < q.Length; i += 2) p.LineTo(V(at + q[i], q[i + 1])); p.ClosePath(); } p.Fill(FillRule.OddEven); }
                const string white = "#f5f5f8", red = "#ff2a1f";
                Go(white, 0, new float[] { 0, 0, 62, 0, 74, 12, 74, 52, 62, 64, 25, 64, 25, 100, 0, 100 }, new float[] { 25, 21, 25, 43, 46, 43, 49, 40, 49, 24, 46, 21 });
                Go(white, 83, new float[] { 0, 0, 25, 0, 25, 100, 0, 100 }); Go(white, 117, new float[] { 0, 0, 74, 0, 74, 21, 49.5f, 21, 49.5f, 100, 24.5f, 100, 24.5f, 21, 0, 21 });
                Go(red, 198, new float[] { 0, 0, 25, 0, 25, 62, 46, 30, 70, 30, 91, 62, 91, 0, 116, 0, 116, 100, 91, 100, 58, 56, 25, 100, 0, 100 }); Go(red, 318, new float[] { 34, 0, 58, 0, 92, 100, 65, 100, 46, 38, 27, 100, 0, 100 });
                Go(red, 416, new float[] { 0, 0, 25, 0, 25, 79, 64, 79, 64, 100, 0, 100 }); Go(red, 489, new float[] { 0, 0, 25, 0, 25, 79, 90, 79, 76, 100, 0, 100 });
            });
            a.style.height = h; a.style.width = h * 5.836f; return a;
        }
        public static void Line(this Painter2D p, Color c, float w, bool close, params Vector2[] v) { p.strokeColor = c; p.lineWidth = w; p.lineJoin = LineJoin.Round; p.lineCap = LineCap.Round; p.BeginPath(); p.MoveTo(v[0]); for (int i = 1; i < v.Length; i++) p.LineTo(v[i]); if (close) p.ClosePath(); p.Stroke(); }
        public static void Fill(this Painter2D p, Color c, params Vector2[] v) { p.fillColor = c; p.BeginPath(); p.MoveTo(v[0]); for (int i = 1; i < v.Length; i++) p.LineTo(v[i]); p.ClosePath(); p.Fill(); }
        public static void Dot(this Painter2D p, Color c, Vector2 at, float r) { p.fillColor = c; p.BeginPath(); p.Arc(at, r, 0, 360); p.Fill(); }
        public static void Ring(this Painter2D p, Color c, Vector2 at, float r, float w, float from = 0, float to = 360) { p.strokeColor = c; p.lineWidth = w; p.lineCap = LineCap.Butt; p.BeginPath(); p.Arc(at, r, from, to); p.Stroke(); }
        /// <summary>simple line icons on a 24 x 24 grid</summary>
        public static Art Icon(string name, string cls = "icon") => new(cls, (p, r) =>
        {
            float s = Mathf.Min(r.width, r.height) / 24, w = 2 * s; Color c = Color.white; Vector2 V(float x, float y) => new(r.x + (r.width - 24 * s) / 2 + x * s, r.y + (r.height - 24 * s) / 2 + y * s);
            void L(params float[] a) { var v = new Vector2[a.Length / 2]; for (int i = 0; i < v.Length; i++) v[i] = V(a[i * 2], a[i * 2 + 1]); p.Line(c, w, false, v); } void F(params float[] a) { var v = new Vector2[a.Length / 2]; for (int i = 0; i < v.Length; i++) v[i] = V(a[i * 2], a[i * 2 + 1]); p.Fill(c, v); }
            switch (name)
            {
                case "home": L(3, 11.5f, 12, 4, 21, 11.5f); L(6, 10, 6, 19.5f, 18, 19.5f, 18, 10); break; case "pause": F(6, 4, 10, 4, 10, 20, 6, 20); F(14, 4, 18, 4, 18, 20, 14, 20); break; case "play": F(6, 3, 21, 12, 6, 21); break;
                case "left": F(17, 3, 5, 12, 17, 21); break; case "right": F(7, 3, 19, 12, 7, 21); break; case "back": L(15, 5, 8, 12, 15, 19); break; case "next": L(9, 5, 16, 12, 9, 19); break; case "bolt": F(14, 2, 5, 14, 11, 14, 9, 22, 19, 9.5f, 12.5f, 9.5f); break;
                case "cam": L(3, 7, 15, 7, 15, 17, 3, 17, 3, 7); F(16.5f, 11, 21, 8, 21, 16, 16.5f, 13); break; case "reset": p.Ring(c, V(12, 12), 7.5f * s, w, -200, 90); F(1.5f, 10, 8.5f, 10, 5, 15); break; case "check": L(5, 12.5f, 10, 17.5f, 19.5f, 6.5f); break; case "cross": L(6, 6, 18, 18); L(18, 6, 6, 18); break; case "start": F(5, 4, 8, 4, 8, 20, 5, 20); F(20, 4, 20, 20, 9, 12); break;
                case "sound": F(3, 9, 7, 9, 12, 5, 12, 19, 7, 15, 3, 15); p.Ring(c, V(12, 12), 4 * s, w, -50, 50); p.Ring(c, V(12, 12), 8 * s, w, -50, 50); break; case "mute": F(3, 9, 7, 9, 12, 5, 12, 19, 7, 15, 3, 15); L(16, 9, 22, 15); L(22, 9, 16, 15); break; case "tyre": p.Ring(c, V(12, 12), 8 * s, 3.4f * s); p.Dot(c, V(12, 12), 2 * s); break;
                case "flag": L(5, 21, 5, 3); F(5, 3, 20, 3, 17, 8, 20, 13, 5, 13); break; case "medal": p.Dot(c, V(12, 15), 6 * s); L(8, 3, 12, 9, 16, 3); break; case "book": L(12, 6, 4, 4, 4, 18, 12, 20, 20, 18, 20, 4, 12, 6, 12, 20); break; case "photo": L(3, 7, 8, 7, 10, 4, 14, 4, 16, 7, 21, 7, 21, 19, 3, 19, 3, 7); p.Ring(c, V(12, 13), 3.5f * s, w); break;
            }
        });
        /// <summary>a circuit outline, 0 to 100 in both directions</summary>
        public static Art Map(TrackInfo t, string cls, Color c, float w) => new(cls, (p, r) =>
        {
            var v = Outline(t, r, w); p.Line(new Color(0, 0, 0, .5f), w * 2, true, v); p.Line(c, w, true, v); p.Dot(U.Hex("#ff3b30"), v[0], w * 1.4f);
        });
        public static Vector2[] Outline(TrackInfo t, Rect r, float pad)
        {
            var v = new Vector2[t.pts.Length / 2]; Vector2 lo = Vector2.one * 1e9f, hi = -lo; for (int i = 0; i < v.Length; i++) { v[i] = new Vector2(t.pts[i * 2], t.pts[i * 2 + 1]); lo = Vector2.Min(lo, v[i]); hi = Vector2.Max(hi, v[i]); }
            float s = Mathf.Min((r.width - pad * 3) / (hi.x - lo.x), (r.height - pad * 3) / (hi.y - lo.y)); for (int i = 0; i < v.Length; i++) v[i] = r.center + (v[i] - (lo + hi) / 2) * s; return v;
        }
        public static VisualElement Medal(int m, string cls = "medal") => m < 0 ? Box(cls + " none") : Box(cls).Bg(Medals.Col[m]);
    }
}
