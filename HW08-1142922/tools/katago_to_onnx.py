"""Convert a KataGo model-version-8 text network (.txt.gz) to ONNX.

Usage:  python tools/katago_to_onnx.py <model.txt.gz> <out.onnx>

Inputs  : spatial [N,22,H,W] float32, global [N,19] float32
Outputs : policy [N,H*W+1] (logits, last = pass), value [N,3] (win/loss/noresult logits),
          score [N,4] (raw), ownership [N,H*W] (tanh, side-to-move perspective)
Board size is dynamic (H, W), batch is dynamic.
"""
import gzip, sys
import numpy as np
import onnx
from onnx import helper, TensorProto, numpy_helper


class Reader:
    def __init__(self, path):
        with gzip.open(path, "rt") as f:
            self.lines = [l.strip() for l in f if l.strip()]
        self.i = 0

    def line(self):
        s = self.lines[self.i]; self.i += 1; return s

    def int(self): return int(self.line())
    def float(self): return float(self.line())

    def floats(self, n):
        out = []
        while len(out) < n:
            out.extend(float(x) for x in self.line().split())
        assert len(out) == n, (len(out), n)
        return np.array(out, dtype=np.float32)


class Graph:
    def __init__(self, fp16=False):
        self.nodes, self.inits, self.n = [], [], 0
        self.fp16 = fp16

    def name(self, base):
        self.n += 1; return f"{base}_{self.n}"

    def const(self, arr, base="c"):
        nm = self.name(base)
        self.inits.append(numpy_helper.from_array(np.asarray(arr), nm))
        return nm

    def op(self, typ, inputs, base=None, **attrs):
        out = self.name(base or typ)
        self.nodes.append(helper.make_node(typ, inputs, [out], **attrs))
        return out


def read_conv(r, g, x):
    name = r.line(); dy = r.int(); dx = r.int(); ic = r.int(); oc = r.int(); r.int(); r.int()
    w = r.floats(dy * dx * ic * oc).reshape(dy, dx, ic, oc).transpose(3, 2, 0, 1)  # file order y,x,ic,oc -> oc,ic,y,x
    wn = g.const(w, name.replace("/", "_"))
    return g.op("Conv", [x, wn], pads=[dy // 2, dx // 2, dy // 2, dx // 2]), oc


def read_bn(r, g, x):
    name = r.line(); c = r.int(); eps = r.float(); has_scale = r.int(); has_bias = r.int()
    mean = r.floats(c); var = r.floats(c)
    scale = r.floats(c) if has_scale else np.ones(c, np.float32)
    bias = r.floats(c) if has_bias else np.zeros(c, np.float32)
    mul = scale / np.sqrt(var + eps)
    add = bias - mean * mul
    y = g.op("Mul", [x, g.const(mul.reshape(1, c, 1, 1), "bnm")])
    return g.op("Add", [y, g.const(add.reshape(1, c, 1, 1), "bna")])


def read_act(r, g, x):
    r.line()
    return g.op("Relu", [x])


def read_matmul(r, g, x):
    r.line(); ic = r.int(); oc = r.int()
    w = r.floats(ic * oc).reshape(ic, oc)
    return g.op("MatMul", [x, g.const(w, "mm")]), oc


def read_bias(r, g, x):
    r.line(); c = r.int()
    return g.op("Add", [x, g.const(r.floats(c), "b")])


def area_terms(g, x):
    """(sqrt(H*W) - 14) as a [1,1] tensor, computed from the input's dynamic shape."""
    shp = g.op("Shape", [x])
    hw = g.op("Slice", [shp, g.const(np.array([2], np.int64)), g.const(np.array([4], np.int64))])
    area = g.op("ReduceProd", [hw], keepdims=1)
    areaf = g.op("Cast", [area], to=TensorProto.FLOAT)
    s = g.op("Sub", [g.op("Sqrt", [areaf]), g.const(np.array([14.0], np.float32))])
    return g.op("Reshape", [s, g.const(np.array([1, 1], np.int64))])


def gpool(g, x, sq):
    mean = g.op("ReduceMean", [x], axes=[2, 3], keepdims=0)
    mx = g.op("ReduceMax", [x], axes=[2, 3], keepdims=0)
    scaled = g.op("Mul", [mean, g.op("Mul", [sq, g.const(np.array([[0.1]], np.float32))])])
    return g.op("Concat", [mean, scaled, mx], axis=1)


def value_pool(g, x, sq):
    mean = g.op("ReduceMean", [x], axes=[2, 3], keepdims=0)
    a = g.op("Mul", [mean, g.op("Mul", [sq, g.const(np.array([[0.1]], np.float32))])])
    sq2 = g.op("Sub", [g.op("Mul", [g.op("Mul", [sq, sq]), g.const(np.array([[0.01]], np.float32))]),
                       g.const(np.array([[0.1]], np.float32))])
    b = g.op("Mul", [mean, sq2])
    return g.op("Concat", [mean, a, b], axis=1)


def unsq(g, v):
    return g.op("Unsqueeze", [v, g.const(np.array([2, 3], np.int64))])


def build(path, fp16):
    r = Reader(path); g = Graph()
    name = r.line(); version = r.int(); n_in = r.int(); n_glob = r.int()
    assert version == 8, f"only model version 8 supported, got {version}"
    assert r.line() == "trunk"
    nblocks = r.int(); r.int(); r.int(); r.int(); r.int(); r.int()

    spatial, glob = "spatial", "global"
    sq = area_terms(g, spatial)
    x, _ = read_conv(r, g, spatial)
    gb, _ = read_matmul(r, g, glob)
    x = g.op("Add", [x, unsq(g, gb)])

    for _ in range(nblocks):
        kind = r.line(); r.line()
        if kind == "ordinary_block":
            a = read_act(r, g, read_bn(r, g, x))
            a, _ = read_conv(r, g, a)
            a = read_act(r, g, read_bn(r, g, a))
            a, _ = read_conv(r, g, a)
        elif kind == "gpool_block":
            a = read_act(r, g, read_bn(r, g, x))
            reg, _ = read_conv(r, g, a)
            gp, _ = read_conv(r, g, a)
            gp = read_act(r, g, read_bn(r, g, gp))
            bias, _ = read_matmul(r, g, gpool(g, gp, sq))
            a = g.op("Add", [reg, unsq(g, bias)])
            a = read_act(r, g, read_bn(r, g, a))
            a, _ = read_conv(r, g, a)
        else:
            raise ValueError(kind)
        x = g.op("Add", [x, a])

    x = read_act(r, g, read_bn(r, g, x))  # trunk tip

    # policy head
    assert r.line() == "policyhead"
    p1, _ = read_conv(r, g, x)
    g1, _ = read_conv(r, g, x)
    g1 = read_act(r, g, read_bn(r, g, g1))
    g1p = gpool(g, g1, sq)
    pb, _ = read_matmul(r, g, g1p)
    p1 = g.op("Add", [p1, unsq(g, pb)])
    p1 = read_act(r, g, read_bn(r, g, p1))
    p2, _ = read_conv(r, g, p1)                        # [N,1,H,W]
    pss, _ = read_matmul(r, g, g1p)                    # [N,1]
    pflat = g.op("Flatten", [p2], axis=1)
    policy = g.op("Concat", [pflat, pss], axis=1)

    # value head
    assert r.line() == "valuehead"
    v1, _ = read_conv(r, g, x)
    v1 = read_act(r, g, read_bn(r, g, v1))
    v2, _ = read_matmul(r, g, value_pool(g, v1, sq))
    v2 = read_act(r, g, read_bias(r, g, v2))
    v3, _ = read_matmul(r, g, v2); v3 = read_bias(r, g, v3)
    sv3, _ = read_matmul(r, g, v2); sv3 = read_bias(r, g, sv3)
    own, _ = read_conv(r, g, v1)
    own = g.op("Tanh", [g.op("Flatten", [own], axis=1)])
    assert r.i == len(r.lines), f"unread lines: {len(r.lines) - r.i}"

    outs = {"policy": policy, "value": v3, "score": sv3, "ownership": own}
    for k, v in outs.items():
        g.nodes.append(helper.make_node("Identity", [v], [k]))

    graph = helper.make_graph(
        g.nodes, name,
        [helper.make_tensor_value_info("spatial", TensorProto.FLOAT, ["N", n_in, "H", "W"]),
         helper.make_tensor_value_info("global", TensorProto.FLOAT, ["N", n_glob])],
        [helper.make_tensor_value_info(k, TensorProto.FLOAT, ["N", None]) for k in outs],
        g.inits)
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)])
    model.ir_version = 8
    onnx.checker.check_model(model)
    return model


if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    m = build(src, False)
    onnx.save(m, dst)
    print("saved", dst)
