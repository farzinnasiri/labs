// The path tracer behind tools/bake.mjs. Reads triangles and texels, writes the light that reaches every texel.
// clang++ -O3 -march=native -ffast-math -std=c++20 tools/trace.cpp
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <thread>
#include <vector>
struct V { float x, y, z; };
static V operator+(V a, V b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
static V operator-(V a, V b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
static V operator*(V a, float s) { return {a.x * s, a.y * s, a.z * s}; }
static V operator*(V a, V b) { return {a.x * b.x, a.y * b.y, a.z * b.z}; }
static float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
static V norm(V a) { return a * (1.f / std::sqrt(std::max(dot(a, a), 1e-20f))); }
static float at(V a, int i) { return i == 0 ? a.x : i == 1 ? a.y : a.z; }
static float smooth(float a, float b, float x) { x = std::clamp((x - a) / (b - a), 0.f, 1.f); return x * x * (3 - 2 * x); }
static V mix(V a, V b, float t) { return a + (b - a) * t; }
struct Tri { V a, e1, e2; int mat; };
struct Node { V lo; int first; V hi; int count; };
static std::vector<Tri> tris; static std::vector<Node> nodes; static V SUN, SUNC, albedo[16];
static V vmin(V a, V b) { return {std::min(a.x, b.x), std::min(a.y, b.y), std::min(a.z, b.z)}; }
static V vmax(V a, V b) { return {std::max(a.x, b.x), std::max(a.y, b.y), std::max(a.z, b.z)}; }
static int build(int a, int b) {
  int id = nodes.size(); nodes.push_back({}); V lo{1e9, 1e9, 1e9}, hi{-1e9, -1e9, -1e9}, cl = lo, ch = hi; auto cen = [](const Tri &t) { return t.a + (t.e1 + t.e2) * (1.f / 3); };
  for (int i = a; i < b; i++) { const Tri &t = tris[i]; for (V p : {t.a, t.a + t.e1, t.a + t.e2}) { lo = vmin(lo, p); hi = vmax(hi, p); } cl = vmin(cl, cen(t)); ch = vmax(ch, cen(t)); }
  if (b - a <= 3) { nodes[id] = {lo, a, hi, b - a}; return id; }
  auto area = [](V l, V h) { V d = h - l; return d.x * d.y + d.y * d.z + d.z * d.x; }; float best = 1e30; int ax = 0; float cut = 0; const int B = 16;
  for (int c = 0; c < 3; c++) { float w = at(ch, c) - at(cl, c); if (w < 1e-7f) continue; struct Bin { int n = 0; V l{1e9, 1e9, 1e9}, h{-1e9, -1e9, -1e9}; } bin[B], R[B];
    for (int i = a; i < b; i++) { const Tri &t = tris[i]; Bin &g = bin[std::min(B - 1, int((at(cen(t), c) - at(cl, c)) / w * B))]; g.n++; for (V p : {t.a, t.a + t.e1, t.a + t.e2}) { g.l = vmin(g.l, p); g.h = vmax(g.h, p); } }
    Bin r; for (int s = B - 1; s > 0; s--) { r.n += bin[s].n; r.l = vmin(r.l, bin[s].l); r.h = vmax(r.h, bin[s].h); R[s] = r; } Bin l;
    for (int s = 1; s < B; s++) { l.n += bin[s - 1].n; l.l = vmin(l.l, bin[s - 1].l); l.h = vmax(l.h, bin[s - 1].h); if (!l.n || !R[s].n) continue; float k = l.n * area(l.l, l.h) + R[s].n * area(R[s].l, R[s].h); if (k < best) { best = k; ax = c; cut = at(cl, c) + w * s / B; } } }
  int m = best < 1e30 ? std::partition(tris.begin() + a, tris.begin() + b, [&](const Tri &t) { return at(cen(t), ax) < cut; }) - tris.begin() : (a + b) / 2; if (m == a || m == b) m = (a + b) / 2;
  build(a, m); int r = build(m, b); nodes[id] = {lo, r, hi, 0}; return id;
}
struct Hit { float t; int i; };
static bool trace(V o, V d, Hit &h, bool any) {
  h = {1e9f, -1}; V inv{1 / d.x, 1 / d.y, 1 / d.z}; int st[64], sp = 0, k = 0;
  auto box = [&](const Node &n) { V a = (n.lo - o) * inv, b = (n.hi - o) * inv, l = vmin(a, b), u = vmax(a, b); float t0 = std::max(std::max(l.x, l.y), std::max(l.z, 0.f)), t1 = std::min(std::min(u.x, u.y), std::min(u.z, h.t)); return t0 <= t1 ? t0 : 1e30f; };
  for (;;) { const Node &n = nodes[k];
    if (n.count) { for (int i = n.first; i < n.first + n.count; i++) { const Tri &t = tris[i]; V p = cross(d, t.e2); float det = dot(t.e1, p); if (std::fabs(det) < 1e-12f) continue; float iv = 1 / det; V s = o - t.a; float u = dot(s, p) * iv; if (u < 0 || u > 1) continue; V q = cross(s, t.e1); float v = dot(d, q) * iv; if (v < 0 || u + v > 1) continue; float w = dot(t.e2, q) * iv; if (w > 1e-4f && w < h.t) { h = {w, i}; if (any) return true; } } }
    else { int l = k + 1, r = n.first; float a = box(nodes[l]), b = box(nodes[r]); if (a > b) { std::swap(a, b); std::swap(l, r); } if (a < 1e29f) { if (b < 1e29f) st[sp++] = r; k = l; continue; } }
    if (!sp) return h.i >= 0; k = st[--sp]; }
}
static float windowMask(V d) { if (d.z < .05f) return 0; float x = std::fabs(d.x / d.z + .95f), yy = d.y / d.z - .75f, y = std::fabs(yy); return (1 - smooth(.5f, .54f, x)) * (1 - smooth(.62f, .66f, y)) * smooth(.02f, .045f, x) * smooth(.02f, .045f, std::fabs(yy - .15f)); }
static V sky(V d) {
  V c = mix({2.0, 1.5, 1.08}, {.34, .66, 1.3}, std::pow(std::max(d.y, 0.f), .45f)); if (d.y < 0) c = mix({1.4, 1.15, .95}, {.1, .3, .4}, smooth(0, .2, -d.y));
  float s = std::max(dot(d, SUN), 0.f), g = 1.5f * std::pow(s, 6.f) + 5 * std::pow(s, 60.f); c = c + V{1, .72, .42} * g; return mix(c, V{.34, .3, .265} + V{5.6, 5.7, 6.} * windowMask(d), smooth(-.15f, .3f, d.z));
}
struct Rng { uint64_t s; float operator()() { s ^= s << 13; s ^= s >> 7; s ^= s << 17; return (s >> 40) * (1.f / 16777216.f); } };
static V hemi(V n, float a, float b) { float r = std::sqrt(a), f = 6.2831853f * b, z = std::sqrt(std::max(0.f, 1 - a)); V x = norm(cross(std::fabs(n.y) > .9f ? V{1, 0, 0} : V{0, 1, 0}, n)), y = cross(n, x); return x * (r * std::cos(f)) + y * (r * std::sin(f)) + n * z; }
int main(int argc, char **argv) {
  int spp = atoi(argv[3]), threads = atoi(argv[4]); FILE *f = fopen(argv[1], "rb"); int32_t head[2]; fread(head, 4, 2, f); std::vector<float> env(3 + 3 + 48), T(head[0] * 10), X(head[1] * 7); fread(env.data(), 4, env.size(), f); fread(T.data(), 4, T.size(), f); fread(X.data(), 4, X.size(), f); fclose(f);
  SUN = {env[0], env[1], env[2]}; SUNC = {env[3], env[4], env[5]}; for (int i = 0; i < 16; i++) albedo[i] = {env[6 + i * 3], env[7 + i * 3], env[8 + i * 3]};
  for (int i = 0; i < head[0]; i++) { float *t = &T[i * 10]; V a{t[0], t[1], t[2]}; tris.push_back({a, V{t[3], t[4], t[5]} - a, V{t[6], t[7], t[8]} - a, int(t[9])}); } nodes.reserve(tris.size() * 2); build(0, tris.size());
  std::vector<float> out(head[1] * 3); std::atomic<int> next{0}; std::atomic<long> rays{0}; std::vector<std::thread> pool;
  for (int w = 0; w < threads; w++) pool.emplace_back([&, w] { long c = 0; for (int b; (b = next.fetch_add(256)) < head[1];) for (int i = b; i < std::min(b + 256, head[1]); i++) {
    float *x = &X[i * 7]; V P{x[0], x[1], x[2]}, N{x[3], x[4], x[5]}; bool two = x[6] > 0; Rng r{(uint64_t(i) + 1) * 0x9E3779B97F4A7C15ull}; for (int q = 0; q < 4; q++) r(); V sum{0, 0, 0}; int side = std::max(1, int(std::sqrt(float(spp)))); float ja = r(), jb = r();
    for (int s = 0; s < spp; s++) { V n = two && (s & 1) ? N * -1.f : N, o = P + n * 5e-3f, thr{1, 1, 1}; float u = std::fmod((s + .5f) / spp + ja, 1.f), v = std::fmod(s * .61803399f + jb, 1.f); (void)side;
      for (int k = 0; k < 6; k++) { V d = k ? hemi(n, r(), r()) : hemi(n, u, v); Hit h; c++; if (!trace(o, d, h, false)) { sum = sum + thr * sky(d); break; }
        const Tri &t = tris[h.i]; V g = norm(cross(t.e1, t.e2)); if (dot(g, d) > 0) g = g * -1.f; o = o + d * h.t + g * 2e-3f; n = g; thr = thr * albedo[t.mat]; float nl = dot(g, SUN); Hit q; bool thin = t.mat == 8 || t.mat == 9 || t.mat == 11;
        if (nl > 0) { c++; if (!trace(o, SUN, q, true)) sum = sum + thr * SUNC * nl; } else if (thin) { c++; if (!trace(o - g * 6e-3f, SUN, q, true)) sum = sum + thr * SUNC * (-nl * .4f); }
        float p = std::min(.95f, std::max(thr.x, std::max(thr.y, thr.z)) * 1.2f); if (k > 1) { if (r() > p) break; thr = thr * (1 / p); } if (thin && r() < .4f) { o = o - g * 5e-3f; n = g * -1.f; } } }
    out[i * 3] = sum.x / spp; out[i * 3 + 1] = sum.y / spp; out[i * 3 + 2] = sum.z / spp; } rays += c; });
  for (auto &t : pool) t.join(); f = fopen(argv[2], "wb"); fwrite(out.data(), 4, out.size(), f); fclose(f); printf("%.0fM rays, %zu nodes\n", rays / 1e6, nodes.size());
}
