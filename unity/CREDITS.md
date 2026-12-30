# Credits

Everything in the app that somebody else made. The same list, shorter, is in the app under About & credits.

| What | Made by | Licence | Changes |
| --- | --- | --- | --- |
| Car body: [F1 2022 {FREE!!}](https://sketchfab.com/3d-models/f1-2022-free-013c9e89d2244e37924031dfe4ccf4c3) | [3dblender_1](https://sketchfab.com/3dblender_1) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Only what shows from outside, slimmed down, unwrapped again and repainted; new tyres, diffuser, rear light, moving wings, driver and cockpit |
| Engine, tyre and crowd recordings (Red Bull RB1, Williams FW32, Toro Rosso STR1, Goodwood start) | [Edvvc (Ed Pond)](https://commons.wikimedia.org/wiki/User:Edvvc) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | Cut into loops, pitched with the engine speed |
| Circuit outlines: [f1-circuits](https://github.com/bacinger/f1-circuits) | Tomislav Bacinger | MIT | Smoothed, given width, height and scenery |
| Fonts: Orbitron, Titillium Web | Their authors | SIL Open Font License | None |
| Skies: kloofendal_48d_partly_cloudy_puresky, kloofendal_38d_partly_cloudy_puresky, kloofendal_43d_clear_puresky, kloofendal_overcast_puresky, sunflowers_puresky, table_mountain_1_puresky, mpumalanga_veld_puresky, overcast_soil_puresky, qwantani_sunset_puresky, qwantani_dusk_2_puresky | [Poly Haven](https://polyhaven.com/hdris) | [CC0](https://polyhaven.com/license) | Turned into a picture, reflections, soft light and sun (`Tools/skies.py`) |
| Ground: withered_grass, forrest_ground_01, aerial_sand, sand_01, clean_asphalt, corrugated_iron_02 | [Poly Haven](https://polyhaven.com/textures) | [CC0](https://polyhaven.com/license) | Colours evened out and packed (`Tools/surfaces.py`) |
| Ground: Asphalt031, Concrete034, Grass004, Grass005, Gravel041 | [ambientCG](https://ambientcg.com) | [CC0](https://docs.ambientcg.com/license/) | The same |
| Trees and shrubs: fir_tree_01, fir_sapling_medium, island_tree_01, searsia_lucida, grass_medium_01 | [Poly Haven](https://polyhaven.com/models) | [CC0](https://polyhaven.com/license) | Photographed from several sides (`Tools/trees.mjs`) |
| Broadleaf trees grown with [EZ-Tree](https://github.com/dgreenheck/ez-tree) | Daniel Greenheck | MIT | Photographed from several sides |
| Spectators and garage crews: people and motions of [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) | Microsoft | MIT | Posed, photographed, clothes in other colours (`Tools/people.mjs`, `kit.py`, `garage.py`); on a PC also as 3D people with fewer triangles (`people3d.mjs`, `people3d.py`) |

Used by the tools only, not part of the app: [three.js](https://threejs.org), [meshoptimizer](https://github.com/zeux/meshoptimizer) (Arseny Kapoulkine), [xatlas](https://github.com/jpcy/xatlas), trimesh, embree, NumPy, SciPy, OpenCV and Pillow.

Team names are used for identification only. PITWALL is an unofficial fan project, not affiliated with Formula 1, the FIA or any team.

## The MIT licence

For Microsoft Rocketbox (Copyright (c) 2020 Microsoft), EZ-Tree (Copyright (c) 2024 Daniel Greenheck) and f1-circuits (Copyright (c) Tomislav Bacinger):

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
