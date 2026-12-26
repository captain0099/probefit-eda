// All lengths are mm. The frame is right-handed and always viewed from the top.
export class InputError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'InputError';
    this.code = code;
    this.details = details;
  }
}

export function guard(condition, code, message, details) {
  if (!condition) throw new InputError(code, message, details);
}

export const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
export const degrees = radians => radians * 180 / Math.PI;
export const radians = deg => deg * Math.PI / 180;

export function transform(t, point) {
  return { x: t.c * point.x - t.s * point.y + t.tx,
           y: t.s * point.x + t.c * point.y + t.ty };
}

export function inverse(t, point) {
  const x = point.x - t.tx, y = point.y - t.ty;
  return { x: t.c * x + t.s * y, y: -t.s * x + t.c * y };
}

function centroid(points) {
  const sum = points.reduce((a, p) => ({x: a.x + p.x, y: a.y + p.y}), {x: 0, y: 0});
  return {x: sum.x / points.length, y: sum.y / points.length};
}

// Orient the frame using a longest baseline and the point furthest off that line.
// A second point on the same line cannot distinguish a board flip from a rotation.
function frame(points, minHeight) {
  let span = 0, i, j;
  for (let a = 0; a < points.length; a++) {
    for (let b = a + 1; b < points.length; b++) {
      const d = distance(points[a], points[b]);
      guard(d > 1e-7, 'DATUM_DUPLICATE', '定位基准重合，请使用不同的定位点。', {indices: [a,b]});
      if (d > span) { span = d; i = a; j = b; }
    }
  }
  const heights = points.map((_, k) => orientedHeight(points, i, j, k));
  const k = heights.reduce((best, v, idx) => Math.abs(v) > Math.abs(heights[best]) ? idx : best, 0);
  guard(Math.abs(heights[k]) > minHeight, 'DATUM_DEGENERATE',
    '基准近似共线，无法可靠判定朝向。请选择分布在板上不同区域的三个定位点。', {span, height: heights[k], minHeight});
  return {i, j, k, span, height: heights[k]};
}

function orientedHeight(p, i, j, k) {
  const a = p[i], b = p[j], c = p[k];
  return ((b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x)) / distance(a, b);
}

// Orthogonal least squares in SO(2). All datums participate, including outliers.
// Scaling, reflection and dropping a bad point would conceal fixture mismatches.
export function register(pairs, limit = 0.05) {
  guard(Number.isFinite(limit) && limit >= 0, 'DATUM_LIMIT', '基准残差上限必须是非负毫米数。');
  guard(Array.isArray(pairs) && pairs.length >= 3 && pairs.length <= 128,
    'DATUM_COUNT', '请提供 3 到 128 对不共线的定位基准。');
  const names = new Set();
  for (const pair of pairs) {
    guard(typeof pair?.id === 'string' && pair.id.trim() && !names.has(pair.id),
      'DATUM_ID', '基准名称为空或重复。', {id: pair?.id});
    names.add(pair.id);
    for (const pt of [pair.from, pair.to]) {
      guard(Number.isFinite(pt?.x) && Number.isFinite(pt?.y) && Math.abs(pt.x) <= 1e6 && Math.abs(pt.y) <= 1e6,
        'DATUM_MISSING', '缺少有效定位基准 ' + pair.id + '，请核对两版标识和坐标。', {id: pair.id});
    }
  }
  const from = pairs.map(p => p.from), to = pairs.map(p => p.to);
  const minHeight = Math.max(1e-6, 2 * limit);
  const f = frame(from, minHeight);
  frame(to, minHeight);
  const height2 = orientedHeight(to, f.i, f.j, f.k);
  guard(f.height * height2 > 0, 'DATUM_MIRROR',
    '两版基准方向相反，请核对底面镜像或基准对应关系。未自动翻转。', {basis: [f.i,f.j,f.k].map(i => pairs[i].id)});
  const a = centroid(from), b = centroid(to);
  let dot = 0, cross = 0;
  for (const {from: u, to: v} of pairs) {
    const x = u.x - a.x, y = u.y - a.y, X = v.x - b.x, Y = v.y - b.y;
    dot += x * X + y * Y;
    cross += x * Y - y * X;
  }
  const norm = Math.hypot(dot, cross);
  guard(norm > 1e-15, 'DATUM_DEGENERATE', '定位点无法确定刚体变换，请核对基准配对。');
  const c = dot / norm, s = cross / norm;
  const t = {c, s, tx:b.x-c*a.x+s*a.y, ty:b.y-s*a.x-c*a.y, angle:degrees(Math.atan2(s,c))};
  const residuals = pairs.map(({id, from, to}) => {
    const predicted = transform(t, from);
    return {id, from, to, predicted, error: distance(predicted, to)};
  });
  const max = Math.max(...residuals.map(r => r.error));
  const rms = Math.sqrt(residuals.reduce((a,r) => a + r.error**2, 0) / pairs.length);
  const result = {...t, residuals, max, rms, limit, span: f.span};
  const worst = residuals.find(r => r.error === max);
  guard(max <= limit + 1e-9, 'DATUM_RESIDUAL',
    '最大定位残差 ' + max.toFixed(4) + ' mm 超过 ' + limit + ' mm，先检查 ' + worst.id + ' 及其余基准。', result);
  return result;
}
