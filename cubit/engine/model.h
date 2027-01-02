// The network (Qwen 3.5, the part that reads and writes text), run on the processor. Every fourth layer looks back at all the
// words so far; the three between keep what matters in memory cells (cells.h). It reads word by word and keeps what it has
// read, so a conversation goes on where it stopped.
//
// What a Cubit has learned lies beside the model's own numbers, which never change: two thin tables for each big one in the
// last layers, a few megabytes in all.
#pragma once
#include <algorithm>
#include <cstdio>
#include <array>
#include <random>

#include "cells.h"

namespace cubit {

struct Shape {
  int layers, width, inner, words;
  int heads, pairs, head, turned;  // of the layers that look back: each pair of keys and values serves heads / pairs heads
  int cells;                       // of the others
  float eps, base;
};
inline constexpr int REACH = 4;  // a cell's key is made of a word and the three before it

/** The big tables of one layer. In a layer with cells Q makes query, key and value at once, K opens and closes, and V is not there. */
enum Part { Q, K, V, O, GATE, UP, DOWN, PARTS };
struct Layer {
  Tensor table[PARTS];
  std::vector<float> normA, normB, normQ, normK;  // looking back
  Tensor fade, write;                             // cells
  std::vector<float> reach, rate, shift, normOut;
  bool cells() const { return !reach.empty(); }
};

/** What was learned: for each big table two thin ones, `down` and `up`, of `rank` rows each. */
struct Learned {
  struct Thin { std::vector<float> down, up; };
  int rank = 0, from = 0;
  float scale = 1;
  std::vector<std::array<Thin, PARTS>> layers;
  const std::array<Thin, PARTS>* at(int layer) const { return rank > 0 && layer >= from && layer - from < static_cast<int>(layers.size()) ? &layers[layer - from] : nullptr; }
};

/** What was read so far. Room for `room` words is set aside at the start, and taken only as it fills. */
class Memory {
 public:
  Memory(const Shape& s, int room) : shape_(s), room_(room), many_(s.layers / 4 + 1), bytes_(static_cast<size_t>(many_) * 2 * s.pairs * room * s.head * 2) {
    data_ = static_cast<uint16_t*>(mmap(nullptr, bytes_, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0));
    if (data_ == MAP_FAILED) throw std::bad_alloc();
    cells_.fit(size());
    clear();
  }
  ~Memory() { munmap(data_, bytes_); }
  Memory(const Memory&) = delete;
  Memory& operator=(const Memory&) = delete;

  /** The words in it, in order. */
  std::vector<int> ids;
  int length() const { return static_cast<int>(ids.size()); }
  int room() const { return room_; }
  void clear() { ids.clear(); std::memset(cells_, 0, sizeof(float) * size()); }

  /** The cells as they are now, to come back to. What the other layers keep needs no copy: it is only ever added to. */
  struct Place { int length = 0; Floats cells; };
  void keep(Place& p) const { p.length = length(); p.cells.fit(size()); std::memcpy(p.cells, cells_, sizeof(float) * size()); }
  void back(const Place& p) { ids.resize(p.length); std::memcpy(cells_, p.cells, sizeof(float) * size()); }

  /** All of it, to go on with after a new start. `f` is at the right place, and the words are written first. */
  bool write(FILE* f) const {
    bool ok = fwrite(ids.data(), sizeof(int), ids.size(), f) == ids.size() && fwrite(cells_, sizeof(float), size(), f) == size();
    each([&](uint16_t* at, size_t n) { ok = ok && fwrite(at, 2, n, f) == n; });
    return ok;
  }
  bool read(FILE* f, std::vector<int> words) {
    ids = std::move(words);
    bool ok = length() <= room_ && fread(cells_, sizeof(float), size(), f) == size();
    each([&](uint16_t* at, size_t n) { ok = ok && fread(at, 2, n, f) == n; });
    if (!ok) clear();
    return ok;
  }

  uint16_t* keys(int layer, int pair) { return data_ + (static_cast<size_t>(layer / 4) * 2 * shape_.pairs + pair) * room_ * shape_.head; }
  uint16_t* values(int layer, int pair) { return keys(layer, shape_.pairs + pair); }
  float* table(int layer, int cell) { return cells_ + (static_cast<size_t>(layer) * shape_.cells + cell) * SIDE * SIDE; }
  float* tail(int layer) { return cells_ + static_cast<size_t>(shape_.layers) * shape_.cells * SIDE * SIDE + static_cast<size_t>(layer) * (REACH - 1) * 3 * shape_.cells * SIDE; }

 private:
  Shape shape_;
  int room_, many_;
  size_t bytes_;
  uint16_t* data_;
  Floats cells_;
  size_t size() const { return static_cast<size_t>(shape_.layers) * shape_.cells * (SIDE * SIDE + (REACH - 1) * 3 * SIDE); }
  /** What the layers that look back keep, as far as it is filled. */
  template <class F> void each(F&& part) const { for (int i = 0; i < many_ * 2 * shape_.pairs; i++) part(data_ + static_cast<size_t>(i) * room_ * shape_.head, static_cast<size_t>(length()) * shape_.head); }
};

class Model {
 public:
  explicit Model(const std::string& path) : file(path) {
    if (file.text("general.architecture") != "qwen35") throw std::runtime_error("this engine does not run models of the kind " + file.text("general.architecture"));
    const auto number = [&](const std::string& key, double otherwise = 0) { return file.number("qwen35." + key, otherwise); };
    shape.layers = static_cast<int>(number("block_count")) - static_cast<int>(number("nextn_predict_layers"));
    shape.width = static_cast<int>(number("embedding_length"));
    shape.inner = static_cast<int>(number("feed_forward_length"));
    shape.heads = static_cast<int>(number("attention.head_count"));
    shape.pairs = static_cast<int>(number("attention.head_count_kv"));
    shape.head = static_cast<int>(number("attention.key_length"));
    shape.turned = static_cast<int>(number("rope.dimension_count"));
    shape.cells = static_cast<int>(number("ssm.group_count"));
    shape.eps = static_cast<float>(number("attention.layer_norm_rms_epsilon", 1e-6));
    shape.base = static_cast<float>(number("rope.freq_base", 1e7));
    for (const Tensor& t : file.inOrder()) if (!t.ours()) throw std::runtime_error("the model was not made ready yet");
    table = file.need("token_embd.weight");
    shape.words = static_cast<int>(table.rows);
    last = file.find("output.weight");
    if (!last) last = table;
    norm = numbers("output_norm.weight");
    const Shape& s = shape;
    const auto want = [](bool ok) { if (!ok) throw std::runtime_error("the model has a shape this engine does not run"); };
    want(s.layers > 0 && s.width % 8 == 0 && s.inner % 8 == 0 && s.heads > 0 && s.pairs > 0 && s.heads % s.pairs == 0 && s.head % 16 == 0 && s.turned % 2 == 0 && s.turned <= s.head && s.cells > 0);
    want(number("full_attention_interval") == 4 && number("ssm.state_size") == SIDE && number("ssm.conv_kernel") == REACH && number("ssm.inner_size") == s.cells * SIDE);
    for (int l = 0; l < s.layers; l++) {
      const std::string at = "blk." + std::to_string(l) + ".";
      Layer layer;
      const auto take = [&](Part p, const char* name, int in, int out) { layer.table[p] = file.need(at + name + ".weight"); want(layer.table[p].cols == in && layer.table[p].rows == out); };
      if (l % 4 != 3) {
        const int all = s.cells * SIDE;
        take(Q, "attn_qkv", s.width, 3 * all);
        take(K, "attn_gate", s.width, all);
        take(O, "ssm_out", all, s.width);
        layer.fade = file.need(at + "ssm_alpha.weight");
        layer.write = file.need(at + "ssm_beta.weight");
        want(layer.fade.rows == s.cells && layer.write.rows == s.cells);
        const std::vector<float> reach = numbers(at + "ssm_conv1d.weight");
        want(reach.size() == static_cast<size_t>(REACH) * 3 * all);
        layer.reach.resize(reach.size());
        for (int i = 0; i < 3 * all; i++) for (int j = 0; j < REACH; j++) layer.reach[static_cast<size_t>(j) * 3 * all + i] = reach[static_cast<size_t>(i) * REACH + j];
        layer.rate = numbers(at + "ssm_a");
        layer.shift = numbers(at + "ssm_dt.bias");
        layer.normOut = numbers(at + "ssm_norm.weight");
        want(layer.rate.size() == static_cast<size_t>(s.cells) && layer.shift.size() == layer.rate.size() && layer.normOut.size() == SIDE);
      } else {
        take(Q, "attn_q", s.width, 2 * s.heads * s.head);
        take(K, "attn_k", s.width, s.pairs * s.head);
        take(V, "attn_v", s.width, s.pairs * s.head);
        take(O, "attn_output", s.heads * s.head, s.width);
        layer.normQ = numbers(at + "attn_q_norm.weight");
        layer.normK = numbers(at + "attn_k_norm.weight");
      }
      take(GATE, "ffn_gate", s.width, s.inner);
      take(UP, "ffn_up", s.width, s.inner);
      take(DOWN, "ffn_down", s.inner, s.width);
      layer.normA = numbers(at + "attn_norm.weight");
      layer.normB = numbers(at + "post_attention_norm.weight");
      layers.push_back(std::move(layer));
    }
    for (int i = 0; i < s.turned / 2; i++) turns_.push_back(std::pow(s.base, -2.0f * static_cast<float>(i) / static_cast<float>(s.turned)));
  }

  File file;
  Shape shape{};
  std::vector<Layer> layers;
  Tensor table, last;
  std::vector<float> norm;

  /** The numbers a word starts as. */
  void start(const int* ids, int many, float* x) const { for (int t = 0; t < many; t++) unpack(table, ids[t], x + static_cast<size_t>(t) * shape.width); }

  /** Turns the front of a head's numbers by their place in the text; `back` turns them the other way. */
  void place(float* x, int at, bool back = false) const {
    const int n = shape.turned / 2;
    for (int i = 0; i < n; i++) {
      const float angle = static_cast<float>(at) * turns_[i], c = std::cos(angle), s = back ? -std::sin(angle) : std::sin(angle), a = x[i], b = x[i + n];
      x[i] = a * c - b * s;
      x[i + n] = a * s + b * c;
    }
  }

  /** x through one big table, and through what was learned beside it. */
  void through(Crew& crew, int layer, int part, const Learned* learned, const float* x, int many, float* y) const {
    const Tensor& w = layers[layer].table[part];
    if (hasty) quick(crew, w, x, many, y); else multiply(crew, w, x, many, y);
    const auto* thin = learned ? learned->at(layer) : nullptr;
    if (!thin || (*thin)[part].up.empty()) return;
    const size_t in = w.cols, out = w.rows;
    rows(crew, many, [&](size_t t) { for (size_t r = 0; r < static_cast<size_t>(learned->rank); r++) add(y + t * out, (*thin)[part].up.data() + r * out, learned->scale * dot(x + t * in, (*thin)[part].down.data() + r * in, static_cast<int>(in)), static_cast<int>(out)); });
  }

  /** A word's query, key and value, mixed with those of the three words before it. `before` holds those, oldest first. */
  void mix(Crew& crew, const Layer& layer, const float* before, const float* x, int many, float* y, float* slope = nullptr) const {
    const size_t n = layer.reach.size() / REACH;
    rows(crew, many, [&](size_t t) {
      const float* from[REACH];
      for (size_t j = 0; j < REACH; j++) from[j] = t + j >= REACH - 1 ? x + (t + j - (REACH - 1)) * n : before + (t + j) * n;
      float* to = y + t * n;
      for (size_t i = 0; i < n; i += 8) {
        __m256 sum = _mm256_mul_ps(_mm256_loadu_ps(layer.reach.data() + i), _mm256_loadu_ps(from[0] + i));
        for (size_t j = 1; j < REACH; j++) sum = _mm256_fmadd_ps(_mm256_loadu_ps(layer.reach.data() + j * n + i), _mm256_loadu_ps(from[j] + i), sum);
        _mm256_storeu_ps(to + i, sum);
      }
      swish(to, to, slope ? slope + t * n : nullptr, static_cast<int>(n));
    });
  }
  static float soft(float x) { return x > 20 ? x : std::log1p(std::exp(x)); }
  static float between01(float x) { return 1 / (1 + std::exp(-x)); }

  /**
   * Reads `many` words that follow on what is in the memory, in the layers from..to. x holds their numbers and is left with
   * what comes out. The caller adds the words to the memory when every layer is done.
   */
  void read(Crew& crew, Memory& memory, const Learned* learned, float* x, int many, int from, int to) {
    const Shape& s = shape;
    const size_t n = many, width = s.width, inner = s.inner;
    if (memory.length() + many > memory.room()) throw std::runtime_error("the conversation is longer than there is room for");
    a_.fit(n * width); g_.fit(n * inner); u_.fit(n * inner); y_.fit(n * width);
    for (int l = from; l < to; l++) {
      const Layer& layer = layers[l];
      rows(crew, many, [&](size_t t) { level(x + t * width, layer.normA.data(), a_ + t * width, s.width, s.eps); });
      if (layer.cells()) remember(crew, memory, learned, l, many); else lookBack(crew, memory, learned, l, many);
      through(crew, l, O, learned, o_, many, y_);
      rows(crew, many, [&](size_t t) { add(x + t * width, y_ + t * width, 1, s.width); level(x + t * width, layer.normB.data(), a_ + t * width, s.width, s.eps); });
      through(crew, l, GATE, learned, a_, many, g_);
      through(crew, l, UP, learned, a_, many, u_);
      rows(crew, many, [&](size_t t) { float *g = g_ + t * inner, *u = u_ + t * inner; swish(g, g, nullptr, s.inner); for (size_t i = 0; i < inner; i++) g[i] *= u[i]; });
      through(crew, l, DOWN, learned, g_, many, y_);
      rows(crew, many, [&](size_t t) { add(x + t * width, y_ + t * width, 1, s.width); });
      if (between) between();
    }
  }

  /** Reads words all the way through, and gives the score of every word that could come next after the last one. */
  void next(Crew& crew, Memory& memory, const Learned* learned, const int* ids, int many, float* scores) {
    for (int done = 0; done < many;) {
      const int now = std::min(many - done, 96);
      x_.fit(static_cast<size_t>(now) * shape.width);
      start(ids + done, now, x_);
      read(crew, memory, learned, x_, now, 0, shape.layers);
      memory.ids.insert(memory.ids.end(), ids + done, ids + done + now);
      done += now;
      if (done == many && scores) { float* end = x_ + static_cast<size_t>(now - 1) * shape.width; level(end, norm.data(), end, shape.width, shape.eps); if (hasty) quick(crew, last, end, 1, scores); else multiply(crew, last, end, 1, scores); }
    }
  }

  /** For talking: a little less exact, and about twice as quick. */
  bool hasty = false;
  /** Called between layers, when set: for somebody who wants to work gently, or to stop. */
  std::function<void()> between;

  template <class F> static void rows(Crew& crew, int many, F&& one) { crew.each(many, std::max(1, many / (crew.size() * 4)), [&](int a, int b) { for (int t = a; t < b; t++) one(static_cast<size_t>(t)); }); }

 private:
  std::vector<float> turns_;
  Floats a_, q_, k_, v_, o_, g_, u_, y_, x_, m_, f_, w_;

  std::vector<float> numbers(const std::string& name) const { const Tensor t = file.need(name); std::vector<float> out(t.cols * t.rows); for (int64_t r = 0; r < t.rows; r++) unpack(t, r, out.data() + r * t.cols); return out; }

  /** A layer that looks back: from a_ to o_. */
  void lookBack(Crew& crew, Memory& memory, const Learned* learned, int l, int many) {
    const Shape& s = shape;
    const Layer& layer = layers[l];
    const int at = memory.length(), each = s.heads / s.pairs;
    const size_t n = many, head = s.head, all = s.heads * head, few = s.pairs * head;
    q_.fit(n * 2 * all); k_.fit(n * few); v_.fit(n * few); o_.fit(n * all);
    through(crew, l, Q, learned, a_, many, q_);
    through(crew, l, K, learned, a_, many, k_);
    through(crew, l, V, learned, a_, many, v_);
    rows(crew, many, [&](size_t t) {
      for (int h = 0; h < s.heads; h++) { float* q = q_ + (t * s.heads + h) * 2 * head; level(q, layer.normQ.data(), q, s.head, s.eps); place(q, at + static_cast<int>(t)); }
      for (int p = 0; p < s.pairs; p++) {
        float* k = k_ + (t * s.pairs + p) * head;
        level(k, layer.normK.data(), k, s.head, s.eps);
        place(k, at + static_cast<int>(t));
        toHalf(k, memory.keys(l, p) + (at + t) * head, s.head);
        toHalf(v_ + (t * s.pairs + p) * head, memory.values(l, p) + (at + t) * head, s.head);
      }
    });
    const float by = 1 / std::sqrt(static_cast<float>(s.head));
    const int pieces = s.heads * many;
    crew.each(pieces, std::max(1, pieces / (crew.size() * 6)), [&](int a, int b) {
      static thread_local Floats scores;
      scores.fit(at + many);
      for (int i = a; i < b; i++) {
        const size_t h = i / many, t = i % many, p = h / each, seen = at + t + 1;
        const float* q = q_ + (t * s.heads + h) * 2 * head;
        const uint16_t *keys = memory.keys(l, static_cast<int>(p)), *values = memory.values(l, static_cast<int>(p));
        for (size_t j = 0; j < seen; j++) scores[j] = by * dot(q, keys + j * head, s.head);
        shares(scores, static_cast<int>(seen));
        float* o = o_ + (t * s.heads + h) * head;
        std::memset(o, 0, sizeof(float) * head);
        for (size_t j = 0; j < seen; j++) if (scores[j] > 1e-7f) add(o, values + j * head, scores[j], s.head);
        for (size_t j = 0; j < head; j++) o[j] *= between01(q[head + j]);
      }
    });
  }

  /** A layer with cells: from a_ to o_. */
  void remember(Crew& crew, Memory& memory, const Learned* learned, int l, int many) {
    const Shape& s = shape;
    const Layer& layer = layers[l];
    const size_t n = many, all = s.cells * SIDE, three = 3 * all, cells = s.cells;
    q_.fit(n * three); m_.fit(n * three); k_.fit(n * all); o_.fit(n * all); f_.fit(n * cells); w_.fit(n * cells);
    through(crew, l, Q, learned, a_, many, q_);
    through(crew, l, K, learned, a_, many, k_);
    multiply(crew, layer.fade, a_, many, f_);
    multiply(crew, layer.write, a_, many, w_);
    float* tail = memory.tail(l);
    mix(crew, layer, tail, q_, many, m_);
    if (many >= REACH - 1) std::memcpy(tail, q_ + (n - (REACH - 1)) * three, sizeof(float) * (REACH - 1) * three);
    else { std::memmove(tail, tail + n * three, sizeof(float) * (REACH - 1 - n) * three); std::memcpy(tail + (REACH - 1 - n) * three, q_, sizeof(float) * n * three); }
    crew.each(s.cells, 1, [&](int a, int b) {
      alignas(64) float q[SIDE], k[SIDE];
      for (size_t c = a; c < static_cast<size_t>(b); c++) for (size_t t = 0; t < n; t++) {
        const float* x = m_ + t * three + c * SIDE;
        float *o = o_ + t * all + c * SIDE, *z = k_ + t * all + c * SIDE;
        one(x, q);
        one(x + all, k);
        go(memory.table(l, static_cast<int>(c)), q, k, x + 2 * all, std::exp(layer.rate[c] * soft(f_[t * cells + c] + layer.shift[c])), between01(w_[t * cells + c]), o);
        level(o, layer.normOut.data(), o, SIDE, s.eps);
        swish(z, z, nullptr, SIDE);
        for (int i = 0; i < SIDE; i++) o[i] *= z[i];
      }
    });
  }
};

/** How a word is chosen from the scores: of the likeliest `of`, as many as make up `most` of the chance. */
struct Taste { float heat = 0.7f, most = 0.9f, again = 1.0f; int of = 40; };
inline int choose(const float* scores, int words, const Taste& taste, std::mt19937& luck, const std::vector<int>& recent) {
  std::vector<std::pair<float, int>> list;
  const size_t of = taste.heat <= 0 ? 1 : std::max(1, taste.of);
  const auto less = [](const auto& a, const auto& b) { return a.first > b.first; };
  for (int i = 0; i < words; i++) {
    float s = scores[i];
    if (list.size() == of && s <= list.front().first) continue;
    // what was just said is made a little less likely to be said again
    if (taste.again != 1 && std::find(recent.begin(), recent.end(), i) != recent.end()) { s = s > 0 ? s / taste.again : s * taste.again; if (list.size() == of && s <= list.front().first) continue; }
    list.emplace_back(s, i);
    std::push_heap(list.begin(), list.end(), less);
    if (list.size() > of) { std::pop_heap(list.begin(), list.end(), less); list.pop_back(); }
  }
  std::sort(list.begin(), list.end(), less);
  if (of == 1) return list[0].second;
  std::vector<double> share;
  double sum = 0, kept = 0;
  for (const auto& [s, i] : list) { share.push_back(std::exp((s - list[0].first) / taste.heat)); sum += share.back(); }
  size_t many = 0;
  while (many < share.size() && kept < taste.most * sum) kept += share[many++];
  double draw = std::uniform_real_distribution<double>(0, kept)(luck);
  for (size_t i = 0; i < many; i++) if ((draw -= share[i]) <= 0) return list[i].second;
  return list[0].second;
}
/** How surprising a word is after these scores: 0 when nothing else would do. */
inline float surprise(const float* scores, int words, int id) {
  const float top = *std::max_element(scores, scores + words);
  double sum = 0;
  for (int i = 0; i < words; i++) if (scores[i] > top - 18) sum += std::exp(static_cast<double>(scores[i] - top));
  return static_cast<float>(top - scores[id] + std::log(sum));
}

}  // namespace cubit
