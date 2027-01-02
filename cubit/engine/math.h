// The arithmetic: a crew of threads, and multiplying by a model's numbers while they stay packed in 8 bits.
//
// Nearly all the work of a model is one thing: many rows of ordinary numbers times a big table. For that the table is unpacked
// a small panel at a time into the processor's first cache, and six rows are multiplied with it at once, which keeps both of
// the processor's multipliers busy. One row alone (a model writing its answer word by word) is not worth unpacking for, and
// reads the table as it lies.
#pragma once
#include <immintrin.h>

#include <atomic>
#include <cmath>
#include <functional>
#include <memory>
#include <thread>

#include "file.h"

namespace cubit {

/** Threads that share the work of one job at a time. */
class Crew {
 public:
  explicit Crew(int size) { for (int i = 1; i < size; i++) threads_.emplace_back([this] { stay(); }); }
  ~Crew() { quit_ = true; turn_.fetch_add(1, std::memory_order_release); turn_.notify_all(); for (auto& t : threads_) t.join(); }
  int size() const { return static_cast<int>(threads_.size()) + 1; }

  /** Calls part(from, to) for all of 0..n in pieces of `step`, wherever a thread is free. Comes back when all of it is done. */
  template <class F> void each(int n, int step, F&& part) {
    if (threads_.empty() || n <= step) { if (n > 0) part(0, n); return; }
    call_ = [](void* with, int from, int to) { (*static_cast<std::remove_reference_t<F>*>(with))(from, to); };
    with_ = &part;
    n_ = n;
    step_ = step;
    next_.store(0, std::memory_order_relaxed);
    busy_.store(static_cast<int>(threads_.size()), std::memory_order_relaxed);
    turn_.fetch_add(1, std::memory_order_release);
    turn_.notify_all();
    work();
    for (int spins = 0; busy_.load(std::memory_order_acquire) > 0; spins++) if (spins < 4000) _mm_pause(); else std::this_thread::yield();
  }

 private:
  std::vector<std::thread> threads_;
  alignas(64) std::atomic<uint32_t> turn_{0};
  alignas(64) std::atomic<int> next_{0};
  alignas(64) std::atomic<int> busy_{0};
  void (*call_)(void*, int, int) = nullptr;
  void* with_ = nullptr;
  int n_ = 0, step_ = 1;
  std::atomic<bool> quit_{false};

  void work() { for (int from; (from = next_.fetch_add(step_, std::memory_order_relaxed)) < n_;) call_(with_, from, std::min(from + step_, n_)); }
  void stay() {
    for (uint32_t seen = 0;;) {
      // the next job usually comes at once; a thread that waited in vain for a moment goes to sleep
      for (int spins = 0; spins < 2000 && turn_.load(std::memory_order_acquire) == seen; spins++) _mm_pause();
      while (turn_.load(std::memory_order_acquire) == seen) turn_.wait(seen, std::memory_order_acquire);
      seen++;
      if (quit_) return;
      work();
      busy_.fetch_sub(1, std::memory_order_release);
    }
  }
};

/** Memory that starts where a wide load is fastest. */
struct Floats {
  Floats() = default;
  explicit Floats(size_t n) { fit(n); }
  void fit(size_t n) { if (n > size_) { data_.reset(static_cast<float*>(std::aligned_alloc(64, (n * 4 + 63) / 64 * 64))); if (!data_) throw std::bad_alloc(); size_ = n; } }
  float* get() const { return data_.get(); }
  operator float*() const { return data_.get(); }
  size_t size() const { return size_; }
 private:
  struct Free { void operator()(float* p) const { std::free(p); } };
  std::unique_ptr<float[], Free> data_;
  size_t size_ = 0;
};

inline float half(const uint8_t* p) { uint16_t h; std::memcpy(&h, p, 2); return _cvtsh_ss(h); }
/** The 32 whole numbers of a packed block. */
inline __m256i whole(const uint8_t* block, Kind kind) {
  if (kind == Kind::Q8) return _mm256_loadu_si256(reinterpret_cast<const __m256i*>(block + 2));
  const __m128i both = _mm_loadu_si128(reinterpret_cast<const __m128i*>(block + 2));
  return _mm256_sub_epi8(_mm256_and_si256(_mm256_set_m128i(_mm_srli_epi16(both, 4), both), _mm256_set1_epi8(15)), _mm256_set1_epi8(8));
}
/** The same as ordinary numbers, before the scale. */
inline void spread(__m256i q, __m256 out[4]) {
  const __m128i low = _mm256_castsi256_si128(q), high = _mm256_extracti128_si256(q, 1);
  out[0] = _mm256_cvtepi32_ps(_mm256_cvtepi8_epi32(low));
  out[1] = _mm256_cvtepi32_ps(_mm256_cvtepi8_epi32(_mm_srli_si128(low, 8)));
  out[2] = _mm256_cvtepi32_ps(_mm256_cvtepi8_epi32(high));
  out[3] = _mm256_cvtepi32_ps(_mm256_cvtepi8_epi32(_mm_srli_si128(high, 8)));
}
inline float total(__m256 v) { __m128 s = _mm_add_ps(_mm256_castps256_ps128(v), _mm256_extractf128_ps(v, 1)); s = _mm_add_ps(s, _mm_movehl_ps(s, s)); return _mm_cvtss_f32(_mm_add_ss(s, _mm_movehdup_ps(s))); }

inline float dot(const float* a, const float* b, int n) {
  __m256 s0 = _mm256_setzero_ps(), s1 = s0, s2 = s0, s3 = s0;
  int i = 0;
  for (; i + 32 <= n; i += 32) {
    s0 = _mm256_fmadd_ps(_mm256_loadu_ps(a + i), _mm256_loadu_ps(b + i), s0);
    s1 = _mm256_fmadd_ps(_mm256_loadu_ps(a + i + 8), _mm256_loadu_ps(b + i + 8), s1);
    s2 = _mm256_fmadd_ps(_mm256_loadu_ps(a + i + 16), _mm256_loadu_ps(b + i + 16), s2);
    s3 = _mm256_fmadd_ps(_mm256_loadu_ps(a + i + 24), _mm256_loadu_ps(b + i + 24), s3);
  }
  for (; i + 8 <= n; i += 8) s0 = _mm256_fmadd_ps(_mm256_loadu_ps(a + i), _mm256_loadu_ps(b + i), s0);
  float s = total(_mm256_add_ps(_mm256_add_ps(s0, s1), _mm256_add_ps(s2, s3)));
  for (; i < n; i++) s += a[i] * b[i];
  return s;
}
/** y += a·x */
inline void add(float* y, const float* x, float a, int n) {
  const __m256 v = _mm256_set1_ps(a);
  int i = 0;
  for (; i + 8 <= n; i += 8) _mm256_storeu_ps(y + i, _mm256_fmadd_ps(v, _mm256_loadu_ps(x + i), _mm256_loadu_ps(y + i)));
  for (; i < n; i++) y[i] += a * x[i];
}
/** The same two with one side kept in 16 bits. n is a multiple of 8. */
inline float dot(const float* a, const uint16_t* b, int n) {
  __m256 s0 = _mm256_setzero_ps(), s1 = s0;
  int i = 0;
  for (; i + 16 <= n; i += 16) {
    s0 = _mm256_fmadd_ps(_mm256_loadu_ps(a + i), _mm256_cvtph_ps(_mm_loadu_si128(reinterpret_cast<const __m128i*>(b + i))), s0);
    s1 = _mm256_fmadd_ps(_mm256_loadu_ps(a + i + 8), _mm256_cvtph_ps(_mm_loadu_si128(reinterpret_cast<const __m128i*>(b + i + 8))), s1);
  }
  for (; i + 8 <= n; i += 8) s0 = _mm256_fmadd_ps(_mm256_loadu_ps(a + i), _mm256_cvtph_ps(_mm_loadu_si128(reinterpret_cast<const __m128i*>(b + i))), s0);
  return total(_mm256_add_ps(s0, s1));
}
inline void add(float* y, const uint16_t* x, float a, int n) {
  const __m256 v = _mm256_set1_ps(a);
  for (int i = 0; i + 8 <= n; i += 8) _mm256_storeu_ps(y + i, _mm256_fmadd_ps(v, _mm256_cvtph_ps(_mm_loadu_si128(reinterpret_cast<const __m128i*>(x + i))), _mm256_loadu_ps(y + i)));
}
inline void toHalf(const float* x, uint16_t* y, int n) { for (int i = 0; i + 8 <= n; i += 8) _mm_storeu_si128(reinterpret_cast<__m128i*>(y + i), _mm256_cvtps_ph(_mm256_loadu_ps(x + i), _MM_FROUND_TO_NEAREST_INT)); }

/** One row of a table as ordinary numbers. */
inline void unpack(const Tensor& w, int64_t row, float* out) {
  const uint8_t* p = w.row(row);
  const int n = static_cast<int>(w.cols);
  if (w.kind == Kind::F32) std::memcpy(out, p, n * 4);
  else if (w.kind == Kind::F16) for (int i = 0; i < n; i++) out[i] = half(p + 2 * i);
  else for (int b = 0; b < n / BLOCK; b++, p += blockBytes(w.kind), out += BLOCK) { __m256 v[4]; spread(whole(p, w.kind), v); const __m256 scale = _mm256_set1_ps(half(p)); for (int i = 0; i < 4; i++) _mm256_storeu_ps(out + 8 * i, _mm256_mul_ps(scale, v[i])); }
}
/** One row of a table times one row of numbers. */
inline float dot(const Tensor& w, int64_t row, const float* x) {
  const uint8_t* p = w.row(row);
  const int n = static_cast<int>(w.cols);
  if (w.kind == Kind::F32) return dot(reinterpret_cast<const float*>(p), x, n);
  if (w.kind == Kind::F16) { float s = 0; for (int i = 0; i < n; i++) s += half(p + 2 * i) * x[i]; return s; }
  __m256 sum = _mm256_setzero_ps(), v[4];
  for (int b = 0; b < n / BLOCK; b++, p += blockBytes(w.kind), x += BLOCK) {
    spread(whole(p, w.kind), v);
    const __m256 s0 = _mm256_fmadd_ps(v[2], _mm256_loadu_ps(x + 16), _mm256_mul_ps(v[0], _mm256_loadu_ps(x))), s1 = _mm256_fmadd_ps(v[3], _mm256_loadu_ps(x + 24), _mm256_mul_ps(v[1], _mm256_loadu_ps(x + 8)));
    sum = _mm256_fmadd_ps(_mm256_set1_ps(half(p)), _mm256_add_ps(s0, s1), sum);
  }
  return total(sum);
}

/** How deep a panel is, and how many columns and rows are multiplied at once. */
inline constexpr int DEEP = 256, WIDE = 16, TALL = 6;

inline void turn(__m256 r[8]) {  // 8 rows of 8 become 8 columns of 8
  const __m256 a0 = _mm256_unpacklo_ps(r[0], r[1]), a1 = _mm256_unpackhi_ps(r[0], r[1]), a2 = _mm256_unpacklo_ps(r[2], r[3]), a3 = _mm256_unpackhi_ps(r[2], r[3]);
  const __m256 a4 = _mm256_unpacklo_ps(r[4], r[5]), a5 = _mm256_unpackhi_ps(r[4], r[5]), a6 = _mm256_unpacklo_ps(r[6], r[7]), a7 = _mm256_unpackhi_ps(r[6], r[7]);
  const __m256 b0 = _mm256_shuffle_ps(a0, a2, 0x44), b1 = _mm256_shuffle_ps(a0, a2, 0xEE), b2 = _mm256_shuffle_ps(a1, a3, 0x44), b3 = _mm256_shuffle_ps(a1, a3, 0xEE);
  const __m256 b4 = _mm256_shuffle_ps(a4, a6, 0x44), b5 = _mm256_shuffle_ps(a4, a6, 0xEE), b6 = _mm256_shuffle_ps(a5, a7, 0x44), b7 = _mm256_shuffle_ps(a5, a7, 0xEE);
  r[0] = _mm256_permute2f128_ps(b0, b4, 0x20); r[1] = _mm256_permute2f128_ps(b1, b5, 0x20); r[2] = _mm256_permute2f128_ps(b2, b6, 0x20); r[3] = _mm256_permute2f128_ps(b3, b7, 0x20);
  r[4] = _mm256_permute2f128_ps(b0, b4, 0x31); r[5] = _mm256_permute2f128_ps(b1, b5, 0x31); r[6] = _mm256_permute2f128_ps(b2, b6, 0x31); r[7] = _mm256_permute2f128_ps(b3, b7, 0x31);
}
/** A panel of 16 rows by `deep` columns of the table, turned: out[k][j] = w[row + j][col + k]. Rows past the end are zero. */
inline void panelOfRows(const Tensor& w, int row, int col, int deep, float* out) {
  const int rows = static_cast<int>(std::min<int64_t>(WIDE, w.rows - row));
  if (w.packed()) {
    const int size = blockBytes(w.kind);
    for (int g = 0; g < WIDE; g += 8) for (int b = 0; b < deep / BLOCK; b++) {
      __m256 v[4][8], one[4];
      for (int j = 0; j < 8; j++) {
        if (g + j >= rows) { for (auto& part : v) part[j] = _mm256_setzero_ps(); continue; }
        const uint8_t* p = w.row(row + g + j) + (col / BLOCK + b) * size;
        _mm_prefetch(reinterpret_cast<const char*>(p + 8 * size), _MM_HINT_T0);
        const __m256 scale = _mm256_set1_ps(half(p));
        spread(whole(p, w.kind), one);
        for (int i = 0; i < 4; i++) v[i][j] = _mm256_mul_ps(scale, one[i]);
      }
      for (int i = 0; i < 4; i++) { turn(v[i]); for (int k = 0; k < 8; k++) _mm256_store_ps(out + (b * BLOCK + i * 8 + k) * WIDE + g, v[i][k]); }
    }
    return;
  }
  for (int k = 0; k < deep; k++) for (int j = 0; j < WIDE; j++) out[k * WIDE + j] = j >= rows ? 0.0f : w.kind == Kind::F32 ? reinterpret_cast<const float*>(w.row(row + j))[col + k] : half(w.row(row + j) + 2 * (col + k));
}
/** A panel of `deep` rows by 16 columns as it lies: out[k][j] = w[row + k][col + j]. */
inline void panelOfColumns(const Tensor& w, int row, int col, int deep, float* out) {
  const int cols = static_cast<int>(std::min<int64_t>(WIDE, w.cols - col));
  for (int k = 0; k < deep; k++, out += WIDE) {
    if (w.packed()) {
      const uint8_t* p = w.row(row + k) + col / BLOCK * blockBytes(w.kind);
      const __m256 scale = _mm256_set1_ps(half(p));
      const __m256i all = whole(p, w.kind);
      const __m128i half16 = col % BLOCK ? _mm256_extracti128_si256(all, 1) : _mm256_castsi256_si128(all);
      _mm256_store_ps(out, _mm256_mul_ps(scale, _mm256_cvtepi32_ps(_mm256_cvtepi8_epi32(half16))));
      _mm256_store_ps(out + 8, _mm256_mul_ps(scale, _mm256_cvtepi32_ps(_mm256_cvtepi8_epi32(_mm_srli_si128(half16, 8)))));
    } else for (int j = 0; j < WIDE; j++) out[j] = j >= cols ? 0.0f : w.kind == Kind::F32 ? reinterpret_cast<const float*>(w.row(row + k))[col + j] : half(w.row(row + k) + 2 * (col + j));
  }
}
/** y += a·b for ROWS rows of y, 16 columns each. a is packed ROWS at a time, b 16 at a time. */
template <int ROWS> inline void tile(const float* a, const float* b, int deep, float* y, size_t apart) {
  __m256 left[ROWS], right[ROWS];
  for (int i = 0; i < ROWS; i++) left[i] = right[i] = _mm256_setzero_ps();
  for (int k = 0; k < deep; k++, a += ROWS, b += WIDE) {
    const __m256 b0 = _mm256_load_ps(b), b1 = _mm256_load_ps(b + 8);
#pragma GCC unroll 6
    for (int i = 0; i < ROWS; i++) { const __m256 v = _mm256_broadcast_ss(a + i); left[i] = _mm256_fmadd_ps(v, b0, left[i]); right[i] = _mm256_fmadd_ps(v, b1, right[i]); }
  }
  for (int i = 0; i < ROWS; i++, y += apart) { _mm256_storeu_ps(y, _mm256_add_ps(_mm256_loadu_ps(y), left[i])); _mm256_storeu_ps(y + 8, _mm256_add_ps(_mm256_loadu_ps(y + 8), right[i])); }
}
inline void tile(int rows, const float* a, const float* b, int deep, float* y, size_t apart) {
  switch (rows) {
    case 6: return tile<6>(a, b, deep, y, apart);
    case 5: return tile<5>(a, b, deep, y, apart);
    case 4: return tile<4>(a, b, deep, y, apart);
    case 3: return tile<3>(a, b, deep, y, apart);
    case 2: return tile<2>(a, b, deep, y, apart);
    default: return tile<1>(a, b, deep, y, apart);
  }
}

/**
 * y = x·wᵀ for `many` rows of x: each row goes through the table. With `back`, y += x·w: the way back, for learning.
 */
inline void multiply(Crew& crew, const Tensor& w, const float* x, int many, float* y, bool back = false) {
  const int in = static_cast<int>(back ? w.rows : w.cols), out = static_cast<int>(back ? w.cols : w.rows);
  if (!back && many < 4) {
    crew.each(out, 32, [&](int from, int to) { for (int t = 0; t < many; t++) for (int j = from; j < to; j++) y[static_cast<size_t>(t) * out + j] = dot(w, j, x + static_cast<size_t>(t) * in); });
    return;
  }
  if (!back) std::memset(y, 0, sizeof(float) * many * out);
  static thread_local Floats packed;  // of the thread that calls; the others only read it
  packed.fit(static_cast<size_t>(many) * DEEP);
  float* const a = packed;
  const int strips = (many + TALL - 1) / TALL, panels = (out + WIDE - 1) / WIDE;
  for (int k = 0; k < in; k += DEEP) {
    const int deep = std::min(DEEP, in - k);
    for (int s = 0; s < strips; s++) {
      const int first = s * TALL, rows = std::min(TALL, many - first);
      float* to = a + static_cast<size_t>(first) * deep;
      for (int i = 0; i < rows; i++) { const float* from = x + static_cast<size_t>(first + i) * in + k; for (int d = 0; d < deep; d++) to[d * rows + i] = from[d]; }
    }
    crew.each(panels, 4, [&](int from, int to) {
      alignas(64) float b[DEEP * WIDE];
      for (int p = from; p < to; p++) {
        const int col = p * WIDE, cols = std::min(WIDE, out - col);
        if (back) panelOfColumns(w, k, col, deep, b); else panelOfRows(w, col, k, deep, b);
        if (cols == WIDE) { for (int s = 0; s < strips; s++) tile(std::min(TALL, many - s * TALL), a + static_cast<size_t>(s) * TALL * deep, b, deep, y + static_cast<size_t>(s) * TALL * out + col, out); continue; }
        for (int s = 0; s < strips; s++) {
          const int rows = std::min(TALL, many - s * TALL);
          float edge[TALL * WIDE] = {};
          tile(rows, a + static_cast<size_t>(s) * TALL * deep, b, deep, edge, WIDE);
          for (int i = 0; i < rows; i++) for (int j = 0; j < cols; j++) y[static_cast<size_t>(s * TALL + i) * out + col + j] += edge[i * WIDE + j];
        }
      }
    });
  }
}

/**
 * The same as multiply(), quicker and a little less exact, for talking: the rows are packed into whole numbers too, 32 to a scale,
 * and whole numbers are multiplied 32 at a time.
 */
struct Packed {
  std::vector<int8_t> q;
  std::vector<float> scale;
  std::vector<int32_t> sum;
  void fill(const float* x, size_t n) {
    q.resize(n); scale.resize(n / BLOCK); sum.resize(n / BLOCK);
    const __m256 sign = _mm256_set1_ps(-0.0f);
    for (size_t b = 0; b < n / BLOCK; b++, x += BLOCK) {
      __m256 v[4], top = _mm256_setzero_ps();
      for (int i = 0; i < 4; i++) { v[i] = _mm256_loadu_ps(x + 8 * i); top = _mm256_max_ps(top, _mm256_andnot_ps(sign, v[i])); }
      alignas(32) float tops[8];
      _mm256_store_ps(tops, top);
      const float most = *std::max_element(tops, tops + 8), by = most > 0 ? 127 / most : 0;
      scale[b] = most / 127;
      __m256i w[4];
      for (int i = 0; i < 4; i++) w[i] = _mm256_cvtps_epi32(_mm256_mul_ps(v[i], _mm256_set1_ps(by)));
      const __m256i all = _mm256_permutevar8x32_epi32(_mm256_packs_epi16(_mm256_packs_epi32(w[0], w[1]), _mm256_packs_epi32(w[2], w[3])), _mm256_setr_epi32(0, 4, 1, 5, 2, 6, 3, 7));
      _mm256_storeu_si256(reinterpret_cast<__m256i*>(q.data() + b * BLOCK), all);
      const __m256i pairs = _mm256_add_epi32(_mm256_add_epi32(w[0], w[1]), _mm256_add_epi32(w[2], w[3]));
      const __m128i four = _mm_add_epi32(_mm256_castsi256_si128(pairs), _mm256_extracti128_si256(pairs, 1)), two = _mm_add_epi32(four, _mm_shuffle_epi32(four, 0x4E));
      sum[b] = _mm_cvtsi128_si32(_mm_add_epi32(two, _mm_shuffle_epi32(two, 0xB1)));
    }
  }
};
#ifndef AHEAD
#define AHEAD 1024
#endif
/** One row of the table times MANY packed rows, `apart` numbers from each other. */
template <int MANY> inline void quickRow(const uint8_t* p, Kind kind, size_t blocks, const int8_t* q, const float* scale, const int32_t* sum, size_t apart, float* out, size_t step) {
  __m256 total8[MANY];
  for (auto& t : total8) t = _mm256_setzero_ps();
  const __m256i ones = _mm256_set1_epi16(1), low = _mm256_set1_epi8(15);
  const int size = blockBytes(kind);
  for (size_t b = 0; b < blocks; b++, p += size) {
    const float s = half(p);
    _mm_prefetch(reinterpret_cast<const char*>(p + AHEAD), _MM_HINT_T0);  // the processor does not look ahead past a page by itself
    if (kind == Kind::Q4) {
      // half bytes from 0 to 15: what they are too large by, 8 times the sum of the other side, is taken off
      const __m128i both = _mm_loadu_si128(reinterpret_cast<const __m128i*>(p + 2));
      const __m256i w = _mm256_and_si256(_mm256_set_m128i(_mm_srli_epi16(both, 4), both), low);
#pragma GCC unroll 4
      for (int t = 0; t < MANY; t++) {
        const __m256i x = _mm256_loadu_si256(reinterpret_cast<const __m256i*>(q + t * apart + b * BLOCK));
        const __m256i pairs = _mm256_sub_epi32(_mm256_madd_epi16(_mm256_maddubs_epi16(w, x), ones), _mm256_set1_epi32(sum[t * (apart / BLOCK) + b]));
        total8[t] = _mm256_fmadd_ps(_mm256_cvtepi32_ps(pairs), _mm256_set1_ps(s * scale[t * (apart / BLOCK) + b]), total8[t]);
      }
    } else {
      const __m256i w = _mm256_loadu_si256(reinterpret_cast<const __m256i*>(p + 2)), size8 = _mm256_abs_epi8(w);
#pragma GCC unroll 4
      for (int t = 0; t < MANY; t++) {
        const __m256i x = _mm256_sign_epi8(_mm256_loadu_si256(reinterpret_cast<const __m256i*>(q + t * apart + b * BLOCK)), w);
        total8[t] = _mm256_fmadd_ps(_mm256_cvtepi32_ps(_mm256_madd_epi16(_mm256_maddubs_epi16(size8, x), ones)), _mm256_set1_ps(s * scale[t * (apart / BLOCK) + b]), total8[t]);
      }
    }
  }
  for (int t = 0; t < MANY; t++) out[t * step] = total(total8[t]);
}
inline void quick(Crew& crew, const Tensor& w, const float* x, int many, float* y) {
  if (!w.packed()) return multiply(crew, w, x, many, y);
  static thread_local Packed packed;
  const size_t in = w.cols, out = w.rows, blocks = in / BLOCK;
  packed.fill(x, in * many);
  const Packed& p = packed;
  crew.each(static_cast<int>(out), many < 4 ? 64 : 16, [&, many](int from, int to) {
    for (int t = 0; t < many; t += 4) {
      const int8_t* q = p.q.data() + t * in;
      const float* scale = p.scale.data() + t * blocks;
      const int32_t* sum = p.sum.data() + t * blocks;
      for (int j = from; j < to; j++) {
        float* to1 = y + t * out + j;
        switch (many - t) {
          case 1: quickRow<1>(w.row(j), w.kind, blocks, q, scale, sum, in, to1, out); break;
          case 2: quickRow<2>(w.row(j), w.kind, blocks, q, scale, sum, in, to1, out); break;
          case 3: quickRow<3>(w.row(j), w.kind, blocks, q, scale, sum, in, to1, out); break;
          default: quickRow<4>(w.row(j), w.kind, blocks, q, scale, sum, in, to1, out);
        }
      }
    }
  });
}

/** e to the power of x, eight at a time, right to about seven digits. */
inline __m256 power(__m256 x) {
  x = _mm256_min_ps(_mm256_max_ps(x, _mm256_set1_ps(-87.3f)), _mm256_set1_ps(88.3f));
  const __m256 n = _mm256_round_ps(_mm256_mul_ps(x, _mm256_set1_ps(1.44269504f)), _MM_FROUND_TO_NEAREST_INT | _MM_FROUND_NO_EXC);
  const __m256 r = _mm256_fnmadd_ps(n, _mm256_set1_ps(-2.12194440e-4f), _mm256_fnmadd_ps(n, _mm256_set1_ps(0.693359375f), x));
  __m256 p = _mm256_set1_ps(1.9875691500e-4f);
  p = _mm256_fmadd_ps(p, r, _mm256_set1_ps(1.3981999507e-3f));
  p = _mm256_fmadd_ps(p, r, _mm256_set1_ps(8.3334519073e-3f));
  p = _mm256_fmadd_ps(p, r, _mm256_set1_ps(4.1665795894e-2f));
  p = _mm256_fmadd_ps(p, r, _mm256_set1_ps(1.6666665459e-1f));
  p = _mm256_fmadd_ps(p, r, _mm256_set1_ps(5.0000001201e-1f));
  p = _mm256_fmadd_ps(_mm256_mul_ps(p, r), r, _mm256_add_ps(r, _mm256_set1_ps(1.0f)));
  return _mm256_mul_ps(p, _mm256_castsi256_ps(_mm256_slli_epi32(_mm256_add_epi32(_mm256_cvtps_epi32(n), _mm256_set1_epi32(127)), 23)));
}
/** Scores become shares of one. Comes back with the logarithm of what they were divided by. */
inline float shares(float* x, int n) {
  float most = x[0];
  for (int i = 1; i < n; i++) most = std::max(most, x[i]);
  const __m256 top = _mm256_set1_ps(most);
  __m256 sums = _mm256_setzero_ps();
  int i = 0;
  for (; i + 8 <= n; i += 8) { const __m256 e = power(_mm256_sub_ps(_mm256_loadu_ps(x + i), top)); _mm256_storeu_ps(x + i, e); sums = _mm256_add_ps(sums, e); }
  float sum = total(sums);
  for (; i < n; i++) sum += x[i] = std::exp(x[i] - most);
  const __m256 by = _mm256_set1_ps(1 / sum);
  for (i = 0; i + 8 <= n; i += 8) _mm256_storeu_ps(x + i, _mm256_mul_ps(_mm256_loadu_ps(x + i), by));
  for (; i < n; i++) x[i] /= sum;
  return most + std::log(sum);
}
/** x / (1 + e^-x), and how steep that is when `slope` is given. n is a multiple of 8. */
inline void swish(const float* x, float* y, float* slope, int n) {
  const __m256 one = _mm256_set1_ps(1.0f), zero = _mm256_setzero_ps();
  for (int i = 0; i + 8 <= n; i += 8) {
    const __m256 v = _mm256_loadu_ps(x + i), s = _mm256_div_ps(one, _mm256_add_ps(one, power(_mm256_sub_ps(zero, v))));
    _mm256_storeu_ps(y + i, _mm256_mul_ps(v, s));
    if (slope) _mm256_storeu_ps(slope + i, _mm256_mul_ps(s, _mm256_fmadd_ps(v, _mm256_sub_ps(one, s), one)));
  }
}
/** Every number divided by the size of the whole, then times w. Comes back with the size. */
inline float level(const float* x, const float* w, float* y, int n, float eps) {
  const float size = std::sqrt(dot(x, x, n) / n + eps);
  const __m256 by = _mm256_set1_ps(1 / size);
  for (int i = 0; i + 8 <= n; i += 8) _mm256_storeu_ps(y + i, _mm256_mul_ps(_mm256_mul_ps(_mm256_loadu_ps(x + i), by), _mm256_loadu_ps(w + i)));
  return size;
}

}  // namespace cubit
