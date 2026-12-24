# Rebuilding the 3D campus data

These scripts turn open data into the files in `public/campus-data`. They are
for occasional use, and the results are committed, so the app never runs them.

Python 3.12+ with `numpy scipy scikit-image rasterio shapely pillow laspy[lazrs] pyproj`.

Work in an empty folder that holds:

| File | From |
| --- | --- |
| `campus_base.json` | `../build-campus.py` |
| `lidar/1_2.laz`, `1_4`, `2_1`, `2_3` | `bc_092g024_4_*` tiles in [NRCan CanElevation LiDAR](https://registry.opendata.aws/canelevation-pointcloud/), `BC/Lower_Mainland_2016` (about 620 MB) |
| `ubcv_buildings.geojson`, `ubcv_campus_trees.geojson`, `ubcv_landscape_hard.geojson`, `ubcv_landscape_soft.geojson` | [UBC Geodata](https://github.com/UBCGeodata/ubc-geospatial-opendata) |

Run `1_points.py` to `8_props.py` in order from that folder, then
`9_merge.py <path to public/campus-data>`. Steps 7 and 8 download from the
public Terrain Tiles bucket and the Overpass API.

Then run `npm test`: `world/data.test.ts` walks to every washroom door.

Things to know:

- The scan is from 2016. Newer buildings (listed in `NEW` in `3_roofs.py`) use
  their published height and a flat roof.
- The ground is flat in the game, so slopes are not shown.
- The Chan Centre, the University Boulevard Lot, Exchange Residence and the Rose
  Garden are corrected by hand in `9_merge.py` and `5_ground.py`. The garden's
  walls, arches and beds are laid out in `src/features/campus3d/world/layout.ts`.
- Building colours, window sizes and patterns live in
  `src/features/campus3d/world/styles.ts` and were matched by eye against
  openly licensed photos. Don't trace Google Maps, Earth or Street View: their
  terms forbid building 3D models from them.
