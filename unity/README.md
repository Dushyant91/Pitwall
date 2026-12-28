# PITWALL for Android and iOS (Unity)

A native rebuild of PITWALL: one Unity 6 project (6000.3.31f1, URP) in C#, for Google Play and the App Store.
There is no web page inside. The website in the parent folder is unchanged and still the source for circuits, texts and sounds.

## What is where

| Path | What it does |
| --- | --- |
| `Assets/Scripts/Sim.cs` | A race: laps, tyres, weather, damage, pit stops, medals, coach, ghost, what each difficulty does for the player |
| `Assets/Scripts/Vehicle.cs`, `Setups.cs` | The car's physics: four tyres, springs, wings, engine, gearbox, battery, brakes, driver aids, and the wing setup for each circuit |
| `Assets/Scripts/RaceLine.cs`, `Rivals.cs` | The racing line with the best speed along it, the driver of the demo lap, and the opponents |
| `Assets/Scripts/Track.cs`, `World.cs`, `Air.cs`, `Smoke.cs`, `Lens.cs` | Circuit scenery, sky and light, helper line, skid marks, rain, smoke and spray, glow |
| `Assets/Scripts/CarView.cs` | The car on screen |
| `Assets/Resources/shaders` | `PWCommon.hlsl` holds light, reflections, haze and film look; one shader each for car, road, ground, trackside, trees, sky, water, smoke |
| `Assets/Scripts/Race.cs`, `Hud.cs`, `Sound.cs` | Cameras, driving controls, the driving display, engine and tyre sound |
| `Assets/Scripts/Menus.cs`, `Learn.cs`, `Ui.cs` | Main screen, race setup, results, the ten Learn chapters |
| `Assets/Scripts/Phone.cs`, `Assets/Plugins/iOS` | Vibration, saving and sharing photos |
| `Assets/Scripts/Dev*.cs` | The checks below. They only work in test builds |
| `Assets/Editor/ProjectSetup.cs` | Project settings and builds, as code |
| `Tools` | Makes everything in `Assets/Resources` (see "Changing cars, circuits and pictures") |
| `CREDITS.md` | Who made what, and the licences |

## How the car drives

`Vehicle.cs` works out the forces on the car 240 times a second. Grip comes from each tyre's load, slip, temperature and wear, so wheelspin, lock-ups,
slides and drifts are not effects but what happens when a tyre is asked for too much. The numbers follow the real cars: 0 to 100 km/h in 2.5 s,
0 to 300 in 7.9 s, about 330 km/h flat out (350 with Monza wings), 5 g under braking and in fast corners.

* **Pro** has real grip. The arrow buttons get steering help as in Rookie (`Aid.ProHelp`), which gives way to a held arrow and ends when the tail slides. Full power in a slow corner makes the tail slide; on the arrow buttons, holding the arrow and the gas keeps the drift going and letting go of the arrow ends it.
* **Rookie** adds 8% grip, anti-lock brakes and a stability system that catches slides. With the arrow buttons the car also helps to hold the road.
* **Easy** also brakes for corners and helps to steer whatever you steer with.

An arrow button only says left or right, so the game turns the wheel for the driver (`Aid.Hands`). A slow car gets full steering at once. A fast one gets enough for a short tap at once,
and more while the arrow is held. In Easy and Rookie the car then straightens itself, so a tap at 290 km/h moves it over by one to two metres and it runs straight on.

The coloured line knows the speed every point can be driven at: green is fine, yellow is the limit, red means brake.

## Building

Close the project in the Unity editor first, but keep Unity Hub open and signed in: it holds the licence. From this folder:

```powershell
$unity = "C:\Program Files\Unity\Hub\Editor\6000.3.31f1\Editor\Unity.exe"
& $unity -batchmode -quit -projectPath . -buildTarget Android -executeMethod ProjectSetup.Setup -logFile Logs/setup.log
& $unity -batchmode -quit -projectPath . -buildTarget Android -executeMethod ProjectSetup.BuildDev -logFile Logs/build.log
```

* `Setup`: run once, and again after changing `ProjectSetup.cs`. The builds do not apply its settings by themselves.
* `BuildDev`: `Builds/pitwall-dev.apk`, a test app with its own ID (`com.dushyant91.pitwall.dev`), so it installs beside the store app.
* `BuildStore`: `Builds/pitwall.aab` for Google Play. Set your upload key first (Project Settings > Player > Publishing Settings), or Play will reject the file.
* `BuildIOS`: an Xcode project in `Builds/ios`. It needs Unity's iOS Build Support module, and Xcode on a Mac to compile, sign and upload.

## Changing cars, circuits and pictures

Everything in `Assets/Resources` is made by the tools in `Tools`. Run them from this folder.

| To change | Run |
| --- | --- |
| Circuits, texts, sounds | 1. `npm run app:build` in the parent folder. 2. `node Tools/export.mjs` (add `common` or circuit IDs such as `mco` for only those). 3. `node Tools/lighten.mjs Tools/src/meshopt/package` (same circuit IDs) drops triangles nobody can see, so that phones keep 60 pictures a second. 4. `python Tools/tvcams.py` (same IDs) finds places for the TV cameras of the replays and plans the cuts; `--check` reports how much of the road is hidden from them. `kit.js` dresses the trackside, `cars.js` parks the cars, `smooth.js` smooths the road |
| Car body, tyres, driver | `python Tools/car_mesh.py`, then `car_build.py`, then `car_paint.py` |
| Team colours only | `python Tools/car_paint.py` |
| Skies, ground, trees | `node Tools/sources.mjs` downloads the originals into `Tools/src`. Then `python Tools/skies.py Tools/src`, `python Tools/surfaces.py Tools/src`; for trees `node Tools/trees.mjs Tools/src Tools/work/shots <names>`, `trees.py`, `treepack.py` |
| Fronts of buildings, fences, boards | `python Tools/kit.py fronts fence boards` |
| Spectators, garages | `node Tools/people.mjs Tools/src/rocketbox Tools/src/three/package Tools/work/people` photographs the 3D people. Then `python Tools/kit.py crowd` and `python Tools/garage.py` (after new team colours too: the cars stand in the garages) |
| Logo | The files in `Tools/logo` are the logo: the icon, its two layers for Android and the lettering. `node Tools/logo.mjs` draws the app icons from them; `node Tools/logo.mjs icon 512 icon.png` gives one picture in any size. The lettering in the main menu is `Ui.Logo` in `Ui.cs`, with the same outlines. The boards beside the track and the cars take it from there too (`Tools/logo.py`): run `python Tools/kit.py boards` and `python Tools/car_paint.py` |
| Medal times, after changing the physics | the `laps` check below, then `python Tools/medals.py laps.log` |

The Python tools need: `pip install numpy scipy opencv-python pillow trimesh embreex xatlas`.

## Testing

`BuildPC` (with `-buildTarget Win64`) makes `Builds/pc/pitwall-test.exe`, which runs these checks and saves pictures:

```powershell
.\Builds\pc\pitwall-test.exe -screen-width 1600 -screen-height 720 -screen-fullscreen 0 -pw tour:menus -out Builds/shots -logFile Builds/shots/menus.log
```

* `tour:menus`: every menu and Learn page. `setup:2:Rookie:9:10:wet:I`: one setup page with these choices, which are not saved.
* `play:gold:3:3:Rookie:1:0:dry`: a simulated gamepad drives a whole race or challenge (name or circuit, laps, speed, difficulty, graphics 0-2, rivals, weather), then checks the results, replay and Race again.
* `learnplay`: the interactive Learn pages and the whole quiz.
* `cancel`: leaves after 0, 1, 2 ... 45 frames of loading a circuit, and looks for errors and leftovers.
* `monkey:60`: 60 seconds of random taps and drags.
* `session:12:jpn,bhr,sau:1`: races on several circuits in one visit (seconds in each, circuits, graphics 0-2), with the frame rate of every second from the grid on.
* `back`: Android's Back key, where the very first press must count too.
* `turn:gbr`: the screen the other way round, in a race and in the menus. Only a phone really turns.
* `sound:mco:dry:30`: measures what comes out of the speakers during a race (loudest sample, average level).
* `touch`: a simulated finger taps through setup, drives, brakes, pauses, opens the replay and photo mode, and exits.
* `all:0:23`: a short AI run on every circuit, with frame rates in the log.
* `cost:lvg:dry:1:0.75:9`: what each part of the picture costs (weather, graphics 0-2, sharpness, cars around). With `-at 6.6` (on a phone `-e at 6.6`) it stops the race 6.6 seconds after the start and measures that one view.
* `look:mco:dry:2:5:30c,55t,80p`: pictures from anywhere on a circuit (weather, graphics 0-2, cars around, percent of the lap with a camera: c chase, t T-cam, p cockpit, h helicopter).
* `stunt:ita:dry:2:burnout,donut,drift,lock,gravel,wall`: what smoke, sparks, dust and skid marks look like.
* `pit:mex:dry:1`: a pit stop with a simulated finger on BOX: called, announced, called off, called again, counted down, driven off (add `:hit` for a broken front wing).
* `drive:mco:demo:3:wet:0:5:Easy:5,20,end`: one race, with pictures at 5 s, 20 s and the result.

These checks work out whole races without drawing them, all 24 circuits in a few minutes:

* `laps:0:23:3`: a good driver alone, in every difficulty, dry and wet. Nobody should spin or hit a wall; the medal times come from this.
* `races:0:23:2`: the demo driver among nine opponents.
* `stops:19`: how far the car needs to stop on the start straight of a circuit, in every mode, dry and wet. Takes `-feel` too.
* `holds:5 -log phone.log`: every long press of a real drive (from the `PW press` notes in a phone's log; the number is the circuit) pressed again at the same place and speed, then the same presses at 100 to 290 km/h.
* `brakes:5`: braking and steering together on a straight, in every order, with the grip and the angle every 0.2 s.
* `novices:0:23:2`: a clumsy beginner on the arrow buttons; with `-tap 1` an average player. Easy should stay free of crashes. `-only Rookie-wet -rivals 9 -tyre I` picks the race, and `-help 0` takes
  the steering help of Rookie away. `-feel .5/9/.38/1/9/1` tries another feel of arrows and brake (this one is the feel before it was sharpened; Hold, Rate, Soft, Bite in `Aid`, Press in `Vehicle`, BiteWet). `-sure 1.45/1.8/.35/.6/.9/.7/.2/1` does the same for Corner, CornerWet, Mix, Help, Lift, Trust, Yield and Edge, and `-wheels 6.5` for how fast the front wheels turn. The last line sums up the seconds off the road, so two versions can be compared.

`bash Tools/bench/bench.sh` tests the car alone in seconds, without Unity: acceleration, braking, cornering, the arrow buttons, slides, wild pedals, and lap times against the real records.

`play`, `pit`, `learnplay`, `cancel`, `monkey` and `turn` put your saved progress back afterwards, and share one folder to do it: run only one of them at a time.

Try other screen shapes by changing the width and height: 1366 x 1024 is an iPad, 1280 x 720 an older phone, 1180 x 980 an open foldable. 1704 x 786 with `-notch 0.0692` is an iPhone.

On a phone, the test app takes the same words:
`adb shell am start -n com.dushyant91.pitwall.dev/com.unity3d.player.UnityPlayerGameActivity -e pw touch`
Add `-e quiet 1` for a run without sound and vibration.
Add `-e clock 1` to log when each frame reads the controls, which measures the delay from a touch to the screen. It makes every 300th frame late on purpose.

Also check by hand that the frame rate stays up after going to the Home screen and back. Unity's "optimized frame pacing" halved it there, so `ProjectSetup.cs` switches that off, and `Phone.Sixty` asks 90 and 120 Hz screens for 60 instead.

`-culture de-DE` shows the app as on a phone set to another language: numbers must still read 5.278 km, not 5,278 km.
Ignore input that stops working after the window lost the focus: Unity does that on PCs only, never on phones.

Test builds also log what each frame costs: `adb logcat -s Unity | findstr PW` shows the frame rate, processor and graphics time (17 ms is the limit at 60) and draw calls.

## Before each release

Raise the version in `ProjectSetup.cs`: `bundleVersion`, and both `bundleVersionCode` (Android) and `buildNumber` (iOS).
