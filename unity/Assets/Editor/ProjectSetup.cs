using System;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.UIElements;

/// <summary>The rich shaders of phones (PWCommon.hlsl) have no place in a PC build: there one shader knows both looks</summary>
class OneLook : UnityEditor.Build.IPreprocessShaders
{
    public int callbackOrder => 0;
    public void OnProcessShader(Shader s, UnityEditor.Rendering.ShaderSnippetData part, System.Collections.Generic.IList<UnityEditor.Rendering.ShaderCompilerData> all)
    {
        if (EditorUserBuildSettings.activeBuildTarget is BuildTarget.Android or BuildTarget.iOS || !s.name.StartsWith("PW/")) return; var a = new UnityEngine.Rendering.ShaderKeyword("PW_RICH"); var b = new UnityEngine.Rendering.ShaderKeyword("PW_RICH_DARK"); var c = new UnityEngine.Rendering.ShaderKeyword(s, "YARD");
        for (int i = all.Count - 1; i >= 0; i--) if (all[i].shaderKeywordSet.IsEnabled(a) || all[i].shaderKeywordSet.IsEnabled(b) || all[i].shaderKeywordSet.IsEnabled(c)) all.RemoveAt(i);
    }
}
/// <summary>Everything Unity needs set up, as code, so the project can be rebuilt from the command line.
///   Setup      once, and after changing this file
///   BuildDev   test app for a phone (its own app ID, so it installs beside the store app)
///   BuildStore .aab for Google Play (sign it with your own upload key)
///   BuildWindows  Builds/windows/PITWALL.exe, the app for PCs
///   BuildPC    test build for a PC, which shows the phone version (see DevTour.cs)
///   BuildIOS   Xcode project for the App Store (needs Unity's iOS module; compile it on a Mac)</summary>
public static class ProjectSetup
{
    const string Scene = "Assets/Scenes/Main.unity", Id = "com.dushyant91.pitwall";

    [MenuItem("Pitwall/Set up project")]
    public static void Setup()
    {
        Directory.CreateDirectory("Assets/Settings"); Directory.CreateDirectory("Assets/Scenes");
        // ---- renderer: forward, no HDR, no post-processing. Colour grading happens inside the shaders
        const string rp = "Assets/Settings/Renderer.asset", ap = "Assets/Settings/Pipeline.asset";
        var data = AssetDatabase.LoadAssetAtPath<UniversalRendererData>(rp);
        if (!data) { data = ScriptableObject.CreateInstance<UniversalRendererData>(); AssetDatabase.CreateAsset(data, rp); ResourceReloader.ReloadAllNullIn(data, UniversalRenderPipelineAsset.packagePath); }
        data.renderingMode = RenderingMode.Forward; data.shadowTransparentReceive = false; EditorUtility.SetDirty(data);
        var pipe = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(ap);
        if (!pipe) { pipe = UniversalRenderPipelineAsset.Create(data); AssetDatabase.CreateAsset(pipe, ap); }
        var so = new SerializedObject(pipe);
        void Int(string n, int v) { var p = so.FindProperty(n); if (p == null) { Debug.LogWarning("No setting " + n); return; } if (p.propertyType == SerializedPropertyType.Boolean) p.boolValue = v != 0; else p.intValue = v; }
        Int("m_SupportsHDR", 0); Int("m_UseAdaptivePerformance", 0); Int("m_MSAA", 4); Int("m_MainLightRenderingMode", 1); Int("m_MainLightShadowsSupported", 1); Int("m_MainLightShadowmapResolution", 2048); Int("m_AdditionalLightsRenderingMode", 0); Int("m_ShadowCascadeCount", 2); Int("m_SoftShadowsSupported", 1); Int("m_SoftShadowQuality", 1);
        Int("m_RequireDepthTexture", 0); Int("m_RequireOpaqueTexture", 0); Int("m_UseSRPBatcher", 1); Int("m_ColorGradingMode", 0); so.ApplyModifiedPropertiesWithoutUndo();
        pipe.shadowDistance = 90; pipe.shadowDepthBias = .6f; pipe.shadowNormalBias = .4f; EditorUtility.SetDirty(pipe);
        GraphicsSettings.defaultRenderPipeline = pipe; int lv = QualitySettings.GetQualityLevel();
        for (int i = 0; i < QualitySettings.names.Length; i++) { QualitySettings.SetQualityLevel(i, false); QualitySettings.renderPipeline = pipe; QualitySettings.vSyncCount = 0; QualitySettings.anisotropicFiltering = AnisotropicFiltering.Enable; }
        QualitySettings.SetQualityLevel(lv, false);
        // ---- screen for the menus and HUD
        const string pp = "Assets/Resources/ui/Panel.asset"; AssetDatabase.ImportAsset("Assets/Resources/ui/Theme.tss"); var panel = AssetDatabase.LoadAssetAtPath<PanelSettings>(pp);
        if (!panel) { panel = ScriptableObject.CreateInstance<PanelSettings>(); AssetDatabase.CreateAsset(panel, pp); }
        panel.themeStyleSheet = AssetDatabase.LoadAssetAtPath<ThemeStyleSheet>("Assets/Resources/ui/Theme.tss"); panel.scaleMode = PanelScaleMode.ConstantPixelSize; panel.scale = 1; EditorUtility.SetDirty(panel);
        // ---- one empty scene: the app builds itself in code (App.cs)
        if (!File.Exists(Scene)) { var s = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single); EditorSceneManager.SaveScene(s, Scene); }
        EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(Scene, true) };
        // ---- the app itself
        PlayerSettings.companyName = "PITWALL"; PlayerSettings.productName = "PITWALL"; PlayerSettings.bundleVersion = "2.0.0"; PlayerSettings.colorSpace = ColorSpace.Linear;
        PlayerSettings.defaultInterfaceOrientation = UIOrientation.AutoRotation; PlayerSettings.allowedAutorotateToLandscapeLeft = PlayerSettings.allowedAutorotateToLandscapeRight = true; PlayerSettings.allowedAutorotateToPortrait = PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
        PlayerSettings.SplashScreen.show = false; PlayerSettings.SplashScreen.backgroundColor = new Color(.027f, .027f, .043f); PlayerSettings.gcIncremental = true; PlayerSettings.stripEngineCode = true; PlayerSettings.statusBarHidden = true;
        foreach (var t in new[] { NamedBuildTarget.Android, NamedBuildTarget.iOS }) { PlayerSettings.SetScriptingBackend(t, ScriptingImplementation.IL2CPP); PlayerSettings.SetApplicationIdentifier(t, Id); PlayerSettings.SetManagedStrippingLevel(t, ManagedStrippingLevel.Low); }
        PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64; PlayerSettings.Android.minSdkVersion = (AndroidSdkVersions)26; PlayerSettings.Android.targetSdkVersion = (AndroidSdkVersions)36; PlayerSettings.Android.bundleVersionCode = 2;
        PlayerSettings.Android.renderOutsideSafeArea = true; PlayerSettings.Android.startInFullscreen = true; PlayerSettings.Android.forceInternetPermission = false; PlayerSettings.Android.predictiveBackSupport = false;
        PlayerSettings.Android.optimizedFramePacing = false;      // with it on, every return from the Home screen halved the frame rate until the app was restarted (seen on Android 13, Vulkan)
        PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.Android, false); PlayerSettings.SetGraphicsAPIs(BuildTarget.Android, new[] { GraphicsDeviceType.Vulkan, GraphicsDeviceType.OpenGLES3 });
        PlayerSettings.iOS.targetOSVersionString = "15.0"; PlayerSettings.iOS.hideHomeButton = false; PlayerSettings.iOS.deferSystemGesturesMode = UnityEngine.iOS.SystemGestureDeferMode.All; PlayerSettings.iOS.appleEnableAutomaticSigning = true; PlayerSettings.iOS.buildNumber = "2"; PlayerSettings.accelerometerFrequency = 60;
        var ps = new SerializedObject(AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/ProjectSettings.asset")[0]); ps.FindProperty("activeInputHandler").intValue = 1; ps.FindProperty("submitAnalytics").boolValue = false; ps.ApplyModifiedPropertiesWithoutUndo();      // no statistics about the hardware to Unity
        Icons(); AssetDatabase.SaveAssets(); Debug.Log("PITWALL setup done");
    }
    static void Icons()
    {
        var full = AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/Icons/icon1024.png"); var fore = AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/Icons/foreground.png");
        const string bp = "Assets/Icons/background.png"; if (!File.Exists(bp)) { var t = new Texture2D(432, 432); t.SetPixels(Enumerable.Repeat(new Color(.063f, .063f, .094f), 432 * 432).ToArray()); File.WriteAllBytes(bp, t.EncodeToPNG()); AssetDatabase.ImportAsset(bp); } var back = AssetDatabase.LoadAssetAtPath<Texture2D>(bp);
        PlayerSettings.SetIcons(NamedBuildTarget.Unknown, new[] { full }, IconKind.Any);
        foreach (var k in PlayerSettings.GetSupportedIconKinds(NamedBuildTarget.Android))
        {
            var icons = PlayerSettings.GetPlatformIcons(NamedBuildTarget.Android, k); foreach (var i in icons) { if (i.maxLayerCount > 1) i.SetTextures(back, fore); else i.SetTexture(full); } PlayerSettings.SetPlatformIcons(NamedBuildTarget.Android, k, icons);
        }
    }
    static void Build(BuildTarget target, string path, BuildOptions opt)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)); var r = BuildPipeline.BuildPlayer(new[] { Scene }, path, target, opt); Debug.Log($"PITWALL build {r.summary.result}: {path}, {r.summary.totalSize / 1048576} MB, {r.summary.totalErrors} errors, {r.summary.totalTime}");
        if (Application.isBatchMode && r.summary.result != BuildResult.Succeeded) EditorApplication.Exit(1);
    }
    public static void BuildDev()
    {
        EditorUserBuildSettings.buildAppBundle = false; PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android, Id + ".dev"); PlayerSettings.productName = "PITWALL Dev";
        PlayerSettings.enableFrameTimingStats = true; try { Build(BuildTarget.Android, "Builds/pitwall-dev.apk", BuildOptions.CompressWithLz4); } finally { PlayerSettings.enableFrameTimingStats = false; PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android, Id); PlayerSettings.productName = "PITWALL"; AssetDatabase.SaveAssets(); }
    }
    /// <summary>a Windows copy for checking screens without a phone (see DevTour.cs)</summary>
    public static void BuildPC()
    {
        Window(false); PlayerSettings.productName = "PITWALL Dev";      // the name also keeps its saved values apart from those of the real app
        try { Build(BuildTarget.StandaloneWindows64, "Builds/pc/pitwall-test.exe", BuildOptions.CompressWithLz4); } finally { PlayerSettings.productName = "PITWALL"; AssetDatabase.SaveAssets(); }
    }
    /// <summary>the app for Windows PCs: full screen, with keys and controller instead of thumbs (see Desk.cs)</summary>
    public static void BuildWindows()
    {
        if (Directory.Exists("Builds/windows")) Directory.Delete("Builds/windows", true); Window(true);
        try { Build(BuildTarget.StandaloneWindows64, "Builds/windows/PITWALL.exe", BuildOptions.CompressWithLz4HC); } finally { Window(false); AssetDatabase.SaveAssets(); }
    }
    static void Window(bool real)
    {
        PlayerSettings.SetScriptingBackend(NamedBuildTarget.Standalone, ScriptingImplementation.Mono2x); PlayerSettings.fullScreenMode = real ? FullScreenMode.FullScreenWindow : FullScreenMode.Windowed; PlayerSettings.defaultIsNativeResolution = true; PlayerSettings.defaultScreenWidth = 1600; PlayerSettings.defaultScreenHeight = real ? 900 : 720;
        PlayerSettings.runInBackground = !real; PlayerSettings.resizableWindow = real; PlayerSettings.forceSingleInstance = false; PlayerSettings.allowFullscreenSwitch = true;
    }
    public static void BuildStore() { EditorUserBuildSettings.buildAppBundle = true; try { Build(BuildTarget.Android, "Builds/pitwall.aab", BuildOptions.CompressWithLz4HC); } finally { EditorUserBuildSettings.buildAppBundle = false; } }
    public static void BuildIOS() => Build(BuildTarget.iOS, "Builds/ios", BuildOptions.CompressWithLz4HC);
}

/// <summary>How the baked files are imported.</summary>
class Importers : AssetPostprocessor
{
    void OnPreprocessTexture()
    {
        var t = (TextureImporter)assetImporter; if (assetPath.StartsWith("Assets/Icons")) { t.npotScale = TextureImporterNPOTScale.None; t.mipmapEnabled = false; t.textureCompression = TextureImporterCompression.Uncompressed; t.isReadable = true; return; }
        static TextureImporterSettings Red(TextureImporter t) { var s = new TextureImporterSettings(); t.ReadTextureSettings(s); s.singleChannelComponent = TextureImporterSingleChannelComponent.Red; return s; }
        void Phone(TextureImporterFormat f, int max) { foreach (var p in new[] { "Android", "iPhone" }) t.SetPlatformTextureSettings(new TextureImporterPlatformSettings { name = p, overridden = true, maxTextureSize = max, format = f, compressionQuality = 50 }); }
        if (assetPath.StartsWith("Assets/Resources/sky")) { t.mipmapEnabled = false; t.maxTextureSize = 4096; t.wrapModeU = TextureWrapMode.Repeat; t.wrapModeV = TextureWrapMode.Clamp; t.textureCompression = TextureImporterCompression.CompressedHQ; Phone(TextureImporterFormat.ASTC_5x5, 4096); return; }
        if (assetPath.StartsWith("Assets/Resources/tree"))
        {
            bool facing = assetPath.EndsWith("_n.png"); t.sRGBTexture = !facing; t.alphaIsTransparency = false; t.wrapMode = TextureWrapMode.Clamp; t.mipmapEnabled = true; t.anisoLevel = 1; t.filterMode = FilterMode.Trilinear; t.textureCompression = TextureImporterCompression.CompressedHQ;
            if (!facing) { t.mipMapsPreserveCoverage = true; t.alphaTestReferenceValue = .4f; } string kind = Path.GetFileNameWithoutExtension(assetPath).Replace("_n", ""); int half = kind is "poplar" or "spruce" or "shrub" or "marram" ? 1024 : 2048; t.maxTextureSize = 4096; Phone(facing ? TextureImporterFormat.ASTC_6x6 : TextureImporterFormat.ASTC_5x5, facing ? half / 2 : half); return;      // phones get half the size of the pictures
        }
        if (assetPath.StartsWith("Assets/Resources/surf"))
        {
            string file = Path.GetFileNameWithoutExtension(assetPath); if (file is "crowd" or "crew" or "fence") { t.mipMapsPreserveCoverage = file != "fence"; t.alphaTestReferenceValue = .33f; }
            bool data = assetPath.EndsWith("_n.png"); t.sRGBTexture = !data; t.alphaIsTransparency = false; t.wrapMode = TextureWrapMode.Repeat; t.mipmapEnabled = true; t.anisoLevel = 8; t.filterMode = FilterMode.Trilinear; t.textureCompression = TextureImporterCompression.CompressedHQ; t.maxTextureSize = file == "crowd" ? 4096 : 2048; Phone(data ? TextureImporterFormat.ASTC_5x5 : TextureImporterFormat.ASTC_6x6, file is "crowd" ? 4096 : file is "garage_lit" or "garage_men" or "crew" ? 2048 : 1024);
            if (file is "people3d") { t.sRGBTexture = false; t.mipmapEnabled = false; t.filterMode = FilterMode.Point; t.wrapMode = TextureWrapMode.Clamp; t.anisoLevel = 0; t.npotScale = TextureImporterNPOTScale.None; t.textureCompression = TextureImporterCompression.Uncompressed; Phone(TextureImporterFormat.ASTC_12x12, 32); return; }      // numbers for the 3D people of a PC
            if (file is "f_terrace" or "f_grid" or "f_pastel" or "f_belle" or "f_shops" || file is "f_terrace_lit" or "f_grid_lit" or "f_pastel_lit" or "f_belle_lit") { t.maxTextureSize = 4096; return; }
            if (file is "people3d_skin") { t.maxTextureSize = 4096; Phone(TextureImporterFormat.ASTC_12x12, 32); return; }      // only a PC uses it
            if (file.EndsWith("_h")) { t.sRGBTexture = false; t.textureType = TextureImporterType.SingleChannel; t.SetTextureSettings(Red(t)); t.maxTextureSize = 4096; Phone(TextureImporterFormat.ASTC_12x12, 32); } return;      // depth of building fronts: only a PC uses it
        }
        if (assetPath.StartsWith("Assets/Resources/car"))
        {
            string file = Path.GetFileNameWithoutExtension(assetPath); bool paint = assetPath.Contains("/paint/"); t.sRGBTexture = paint; t.alphaIsTransparency = false; t.mipmapEnabled = true; t.anisoLevel = 4; t.filterMode = FilterMode.Trilinear; t.wrapMode = paint || file is "shade" or "digits" ? TextureWrapMode.Clamp : TextureWrapMode.Repeat; t.maxTextureSize = 2048; t.textureCompression = TextureImporterCompression.CompressedHQ;
            if (file is "shade" or "digits") { t.alphaSource = TextureImporterAlphaSource.FromGrayScale; t.npotScale = TextureImporterNPOTScale.None; t.textureCompression = TextureImporterCompression.Uncompressed; } else if (file == "tyre_spin") t.textureCompression = TextureImporterCompression.Uncompressed; else Phone(paint ? TextureImporterFormat.ASTC_6x6 : TextureImporterFormat.ASTC_5x5, 2048); return;
        }
        if (!assetPath.StartsWith("Assets/Resources/tex")) return; t.wrapMode = TextureWrapMode.Repeat; t.mipmapEnabled = true; t.anisoLevel = 6; t.filterMode = FilterMode.Trilinear; t.npotScale = TextureImporterNPOTScale.ToNearest; t.alphaIsTransparency = t.DoesSourceTextureHaveAlpha();
        foreach (var p in new[] { "Android", "iPhone" }) t.SetPlatformTextureSettings(new TextureImporterPlatformSettings { name = p, overridden = true, maxTextureSize = 2048, format = TextureImporterFormat.ASTC_5x5, compressionQuality = 50 });
    }
    void OnPreprocessAudio()
    {
        var a = (AudioImporter)assetImporter; a.forceToMono = false; var s = a.defaultSampleSettings; s.loadType = AudioClipLoadType.DecompressOnLoad; s.compressionFormat = assetPath.Contains("noise") ? AudioCompressionFormat.ADPCM : AudioCompressionFormat.Vorbis; s.quality = .7f; s.preloadAudioData = true; a.defaultSampleSettings = s;
    }
}
