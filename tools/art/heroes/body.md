# Knight → original rig

From the repository root with Python + bpy, NumPy and Pillow, run:

```sh
python -B tools/art/heroes/body.py knight /path/to/approved/knight.blend
python -B tools/art/heroes/body_check.py knight
```

The source is the read-only Satis-Hero-Samples-4 study. Both scripts accept `--out` for staging and `--revision` for the original game asset (default `623e741`). Never feed the new output back as the original. `--size 0` omits textures for geometry development only; re-bake textures after any topology or UV changes. `STYLES` maps each enabled class to its source panels and drape definitions. All five are configured. Use `--size 1536`, then run `python -B tools/art/heroes/compact.py CLASS` after the head bake. The checker chooses each class's handheld items. Paladin uses 20 mm rather than 14 mm of left glove offset.

The bake keeps the shipped metadata and the original dynamic skirt, appending a dynamic tabard and cloak in that order. The three equal-width cloth UV tiles are mail, brocade with gold embroidery and bordered brocade. The game supplies all weapons/shields. Approved fists are fitted in hand space using the idle equipment axes, not a baked world pose. The left glove sits 14 mm farther forward against the heater's unhandled back. The wrist turns with the forearm, not independently with the weapon during swings. The original flask is re-created with the existing `characters.flask` builder.

The checker decodes the quantized buffers and checks metadata, rigid indices, posed bounds, wrist joins, idle surface proximity against all six equipment choices, equipment pivots across clips/alternates and texture dimensions. Animation in the browser remains a separate visual gate.

Head transform: **identity** on LeePerrySmith mesh coordinates (metres, +X forward, +Y left, +Z up). For any object use `bpy.data.objects['knight atelier.head'].matrix_world.inverted() @ obj.matrix_world @ vertex.co`. Bind to `head` (index 3). No overall scale, translation or turn. Keep the neck down to local Z −0.055 m, trim the scan's flared shoulders. Body supplies the raised mail and fabric collar, not a second face. Game head origin remains chest-local (0.02, 0, 0.25). Original bone list and all animation metadata stay unchanged.

After `compact.py`, run `python -B tools/art/heroes/fabric.py CLASS` to mark robes, tunics and collars for the chosen cloth colour. Without it a body still works, but only its loose cloth takes the dye.

## Alternate suits

Run one source per fresh bpy process. The suit baker reads the shipped class rig and clips, skips hidden atelier parts, fits the smith's world-space panels and irregular additions, then compacts and marks its own body atlas. It does not rebuild the class head or shared drape atlas. Keep the original drape tile order even for removed cloaks: the two corner columns of a zero-width cloak coincide. Iron Cowl binds its fitted hood (not a face) to `head` and requests hidden hair. The two floor-length suits omit the concealed thigh and knee shells to avoid breakthrough.

```sh
h=tools/art/heroes
stage=tools/art/out/suits
python -B $h/suits.py knight_scoutmail /path/to/knight-scoutmail.blend $stage
python -B $h/body_check.py knight_scoutmail --out $stage
node $h/suit_preview.mjs $stage knight_scoutmail knight
```

The preview requires the project's npm dependencies and Chrome (`CHROME` overrides the Windows path). It bundles the game loader, rig and Figure in memory, serves a local studio and writes idle, attack and rear attack views to one PNG per key. Inspect them before copying only the suit JSON and three matching WebPs to public/assets. Rerun body_check without `--out` on the published pack.
