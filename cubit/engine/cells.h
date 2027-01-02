// The memory cells of three layers out of four. Each cell holds a small square table. Every word writes a key and a value into
// it, after taking back part of what the table already says for that key, and everything in it fades a little. Reading is a key
// times the table. So a conversation of any length takes the same room, which is what makes this model small in memory.
//
// Going on word by word, the table itself is kept (`go`). For learning, the same is worked out from the words instead (`study`):
// what the table holds after a word is the sum of everything written so far, each faded by what came after it. For the length of
// a lesson that is less work, and it can be followed backwards without keeping a table for every word.
#pragma once
#include "math.h"

namespace cubit {

/** Sides of a cell's table. */
inline constexpr int SIDE = 128;

/** A key made one long. Comes back with how long it was. */
inline float one(const float* x, float* y) {
  const float size = std::sqrt(dot(x, x, SIDE) + 1e-6f);
  const __m256 by = _mm256_set1_ps(1 / size);
  for (int i = 0; i < SIDE; i += 8) _mm256_storeu_ps(y + i, _mm256_mul_ps(by, _mm256_loadu_ps(x + i)));
  return size;
}
/** The way back through one(): dx += what dy asks for, y being what came out. */
inline void oneBack(const float* y, float size, const float* dy, float* dx) {
  const __m256 by = _mm256_set1_ps(1 / size), pull = _mm256_set1_ps(dot(y, dy, SIDE));
  for (int i = 0; i < SIDE; i += 8) _mm256_storeu_ps(dx + i, _mm256_fmadd_ps(by, _mm256_fnmadd_ps(pull, _mm256_loadu_ps(y + i), _mm256_loadu_ps(dy + i)), _mm256_loadu_ps(dx + i)));
}

/** One word for one cell. q and k are one long, `fade` is what is left of the table, `write` how strongly is written. */
inline void go(float* table, const float* q, const float* k, const float* v, float fade, float write, float* out) {
  alignas(64) float m[SIDE], p[SIDE], d[SIDE];
  for (int c = 0; c < SIDE; c += 32) {
    __m256 a[4], b[4];
    for (int i = 0; i < 4; i++) a[i] = b[i] = _mm256_setzero_ps();
    for (int r = 0; r < SIDE; r++) {
      const __m256 x = _mm256_broadcast_ss(k + r), y = _mm256_broadcast_ss(q + r);
      const float* row = table + r * SIDE + c;
#pragma GCC unroll 4
      for (int i = 0; i < 4; i++) { const __m256 s = _mm256_load_ps(row + 8 * i); a[i] = _mm256_fmadd_ps(x, s, a[i]); b[i] = _mm256_fmadd_ps(y, s, b[i]); }
    }
    for (int i = 0; i < 4; i++) { _mm256_store_ps(m + c + 8 * i, a[i]); _mm256_store_ps(p + c + 8 * i, b[i]); }
  }
  const float near = dot(q, k, SIDE), by = 1 / std::sqrt(static_cast<float>(SIDE));
  for (int i = 0; i < SIDE; i++) { d[i] = write * (v[i] - fade * m[i]); out[i] = by * (fade * p[i] + near * d[i]); }
  const __m256 f = _mm256_set1_ps(fade);
  for (int r = 0; r < SIDE; r++) {
    const __m256 x = _mm256_broadcast_ss(k + r);
    float* row = table + r * SIDE;
    for (int i = 0; i < SIDE; i += 8) _mm256_store_ps(row + i, _mm256_fmadd_ps(x, _mm256_load_ps(d + i), _mm256_mul_ps(f, _mm256_load_ps(row + i))));
  }
}

/** One cell over a whole lesson of n words; every row is SIDE long and `apart` from the next. */
struct Study {
  const float *q, *k, *v;     // q and k one long
  const float *fade, *write;  // logarithm of what is left after each word, and how strongly each is written
  size_t apart, each;         // between rows of q, k and v; between the numbers of fade and write
  // what came before the lesson and is not learned from: the keys of `before` words, what they wrote, and the sums up to each
  int before = 0;
  const float *keys = nullptr, *written = nullptr, *counted = nullptr;
};
inline void study(const Study& s, int n, float* wrote, float* out, float* sums) {
  const float by = 1 / std::sqrt(static_cast<float>(SIDE));
  float sum = s.before ? s.counted[s.before - 1] : 0;
  for (int t = 0; t < n; t++) {
    sums[t] = sum += s.fade[t * s.each];
    float* d = wrote + static_cast<size_t>(t) * SIDE;
    float* o = out + t * s.apart;
    std::memset(d, 0, sizeof(float) * SIDE);
    std::memset(o, 0, sizeof(float) * SIDE);
    for (int i = 0; i < s.before; i++) {
      const float left = std::exp(sum - s.counted[i]);
      if (left < 1e-8f) continue;
      const float *k = s.keys + i * s.apart, *then = s.written + static_cast<size_t>(i) * SIDE;
      add(d, then, -left * dot(k, s.k + t * s.apart, SIDE), SIDE);
      add(o, then, by * left * dot(k, s.q + t * s.apart, SIDE), SIDE);
    }
    for (int i = 0; i < t; i++) {
      const float left = std::exp(sum - sums[i]);
      if (left < 1e-8f) continue;
      add(d, wrote + static_cast<size_t>(i) * SIDE, -left * dot(s.k + i * s.apart, s.k + t * s.apart, SIDE), SIDE);
      add(o, wrote + static_cast<size_t>(i) * SIDE, by * left * dot(s.k + i * s.apart, s.q + t * s.apart, SIDE), SIDE);
    }
    const float w = s.write[t * s.each];
    for (int i = 0; i < SIDE; i++) d[i] = w * (d[i] + s.v[t * s.apart + i]);
    add(o, d, by * dot(s.k + t * s.apart, s.q + t * s.apart, SIDE), SIDE);
  }
}
/** The way back. dq, dk, dv, dFade and dWrite are added to. */
inline void studyBack(const Study& s, int n, const float* wrote, const float* sums, const float* dOut, float* dq, float* dk, float* dv, float* dFade, float* dWrite) {
  const float by = 1 / std::sqrt(static_cast<float>(SIDE));
  std::vector<float> dWrote(static_cast<size_t>(n) * SIDE, 0), dSums(n, 0);
  for (int t = n - 1; t >= 0; t--) {
    const float *o = dOut + t * s.apart, *q = s.q + t * s.apart, *k = s.k + t * s.apart;
    float* d = dWrote.data() + static_cast<size_t>(t) * SIDE;
    for (int i = 0; i < s.before; i++) {
      const float left = by * std::exp(sums[t] - s.counted[i]);
      if (left < 1e-9f) continue;
      const float e = left * dot(o, s.written + static_cast<size_t>(i) * SIDE, SIDE);
      add(dq + t * s.apart, s.keys + i * s.apart, e, SIDE);
      dSums[t] += e * dot(s.keys + i * s.apart, q, SIDE);
    }
    for (int i = 0; i <= t; i++) {
      const float left = by * std::exp(sums[t] - sums[i]);
      if (left < 1e-9f) continue;
      const float e = dot(o, wrote + static_cast<size_t>(i) * SIDE, SIDE), near = left * dot(s.k + i * s.apart, q, SIDE);
      add(dWrote.data() + static_cast<size_t>(i) * SIDE, o, near, SIDE);
      add(dq + t * s.apart, s.k + i * s.apart, left * e, SIDE);
      add(dk + i * s.apart, q, left * e, SIDE);
      dSums[t] += near * e;
      dSums[i] -= near * e;
    }
    // all that asks something of what word t wrote has been seen now
    const float w = s.write[t * s.each];
    add(dv + t * s.apart, d, w, SIDE);
    dWrite[t * s.each] += dot(d, wrote + static_cast<size_t>(t) * SIDE, SIDE) / std::max(w, 1e-12f);
    for (int i = 0; i < s.before; i++) {
      const float left = std::exp(sums[t] - s.counted[i]);
      if (left < 1e-9f) continue;
      const float e = -w * left * dot(d, s.written + static_cast<size_t>(i) * SIDE, SIDE);
      add(dk + t * s.apart, s.keys + i * s.apart, e, SIDE);
      dSums[t] += e * dot(s.keys + i * s.apart, k, SIDE);
    }
    for (int i = 0; i < t; i++) {
      const float left = std::exp(sums[t] - sums[i]);
      if (left < 1e-9f) continue;
      const float e = -w * dot(d, wrote + static_cast<size_t>(i) * SIDE, SIDE), near = left * dot(s.k + i * s.apart, k, SIDE);
      add(dWrote.data() + static_cast<size_t>(i) * SIDE, d, -w * near, SIDE);
      add(dk + t * s.apart, s.k + i * s.apart, left * e, SIDE);
      add(dk + i * s.apart, k, left * e, SIDE);
      dSums[t] += near * e;
      dSums[i] -= near * e;
    }
  }
  float sum = 0;
  for (int t = n - 1; t >= 0; t--) dFade[t * s.each] += sum += dSums[t];
}

}  // namespace cubit
