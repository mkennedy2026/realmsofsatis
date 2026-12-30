# Hero head

From the project root, use the art Python environment (bpy, NumPy, SciPy, Pillow):

```sh
python -B tools/art/heroes/head.py /path/to/Satis-Hero-Samples-4/knight.blend
python -B tools/art/heroes/head_check.py
```

The source is read only. The bake transfers packed dermis, tangent detail and vertex pigment into a 1280×1024 atlas. It samples the approved curves as layered opaque, tapered locks over a root-fitted undercoat, not individual strand renders. Alternate lengths and plaits derive from those same guides. Each globe preserves the original visible corneal grid and pigment, with the outer shell recessed inside the scan. The checker decodes the packed arrays and verifies bone binding, indices, normals, directed eye edges, connected components, outward winding and atlas images. The globes are rigid with the head; the pivots are metadata for future gaze animation, not extra bones.

`build(source, hero, bone)` and `check(path, bone)` are reusable for matching atelier sources. Use `--hero CLASS` with the matching blend for all five classes; use Samples-5 for hoodless Archer and Warlock, Samples-4 otherwise. Run `compact.py CLASS` then `head_check.py CLASS`. Regenerate bust_CLASS.webp from the studio after changes by bypassing the default portrait cache and saving the corresponding creator image's data URL.

Knight matches body.md: head bone 3; metres, +X forward, +Y left, +Z up. `face` includes lids and trimmed neck (to −0.055); `eyes` is two connected components with pivots in `eyeCenters` on the eyes part. Keep `brows` (includes lashes) even when shaved. Use `hair` and `beard` at index 4, hide at 0, substitute `hair1` (crop), `hair2` (long), `hair3` (braids), `beard1` (stubble), `beard2` (full), `beard3` (forked) at 1–3. Use double-sided rendering for all groom parts including brows. Standard `_c`, `_n`, `_r` channels. Eye line about Z 0.166, mouth 0.10, chin 0.055, crown 0.30.

Credit: [Infinite, 3D Head Scan by Lee Perry-Smith](http://www.triplegangers.com), [CC BY 3.0 Unported](https://creativecommons.org/licenses/by/3.0/), geometry, albedo and tangent normal via [Three.js](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf/LeePerrySmith). Adapted from the reshaped and shaded Realms of Satis approval sculpt with custom pigment, relief, eyelids, eyes and groom; reduced and retextured for the game.
