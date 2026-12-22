# 3D model credits

| File | Original | Author | Licence |
|---|---|---|---|
| `f1-2022.glb` | [F1 2022 {FREE!!}](https://sketchfab.com/3d-models/f1-2022-free-013c9e89d2244e37924031dfe4ccf4c3) | [3dblender_1](https://sketchfab.com/3dblender_1) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `f1-2022-lite.glb` | Made from the file above | 3dblender_1, modified | CC BY 4.0 |

`f1-2022.glb` was downloaded from Sketchfab and is unchanged. `f1-2022-lite.glb`, the one the
game loads, has fewer triangles and no texture coordinates (`tools/build-lite-assets.mjs`). At load time the
game rescales it, repaints the bodywork in the selected team's colours,
splits the upper rear-wing element off as a moving flap, and adds a driver helmet.
