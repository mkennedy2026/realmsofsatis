"""Validate the packed result, not the pre-quantization arrays."""
import base64
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components


def check_globes(p, tri, pivots):
    # Two disjoint, closed genus-zero shells; each directed edge occurs once
    # and its reverse also occurs exactly once. No hidden open cornea patches.
    edges = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
    assert len(np.unique(edges, axis=0)) == len(edges)
    undirected, counts = np.unique(np.sort(edges, axis=1), axis=0, return_counts=True)
    assert np.all(counts == 2)
    assert len(p) - len(undirected) + len(tri) == 4
    graph = coo_matrix((np.ones(len(edges)), edges.T), shape=(len(p), len(p)))
    count, labels = connected_components(graph, directed=False)
    assert count == len(pivots) == 2
    for i, pivot in enumerate(pivots):
        pts = p[labels == i]
        assert np.all((pts.min(0) < pivot) & (pivot < pts.max(0)))
        a, b, c = (p[tri[labels[tri[:, 0]] == i]] - pivot).transpose(1, 0, 2)
        assert np.all((np.cross(b-a, c-a)*a).sum(1) > 0), 'folded globe'


def check(path, bone):
    model = json.loads(path.read_bytes())
    data = base64.b64decode(model['data'], validate=True)
    parts = model['parts']
    assert {'face', 'eyes', 'brows', 'hair', 'beard'} <= parts.keys()
    total = 0
    for key, part in parts.items():
        def read(attr, columns):
            offset, dtype, size = part[attr]
            assert offset % 4 == 0
            return np.frombuffer(data, dtype, size, offset).reshape(-1, columns)
        count = part['n']
        indices = read('idx', 3)
        assert len(indices) and indices.max() < count
        assert len(read('bone', 1)) == count and np.all(read('bone', 1) == bone)
        assert len(read('uv', 2)) == len(read('nor', 4)) == len(read('pos', 4)) == count
        p = read('pos', 4)[:, :3]/65535 * part['size'] + part['lo']
        assert np.isfinite(p).all() and np.max(abs(p)) < .4
        n = read('nor', 4)[:, :3]/127
        assert np.max(abs(np.linalg.norm(n, axis=1)-1)) < .01
        if key == 'eyes':
            check_globes(p, indices, part['eyeCenters'])
        if key in ('hair', 'beard'):
            offsets = {parts[key+suffix]['pos'][0] for suffix in ['', '1', '2', '3']}
            assert len(offsets) == 4
        if not key[-1].isdigit():
            total += len(indices)
    for channel in 'cnr':
        with Image.open(path.with_name(path.stem+'_'+channel+'.webp')) as image:
            image.load()
            assert image.size in ((1280, 1024), (960, 768))
            assert any(a < b for a, b in image.getextrema())
    print(path.name, len(parts), 'parts,', total, 'default triangles, 2 closed globes, 3 atlas channels')


if __name__ == '__main__':
    import sys
    for name in sys.argv[1:] or ['knight']:
        check(Path(__file__).resolve().parents[3] / f'public/assets/{name}_head.json', 3)
