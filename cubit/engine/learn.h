// Learning. A lesson is a question and what should have been said. The network answers it word by word, it is worked out how
// far off every word was and which of the learned numbers had a part in that, and those are moved a little the other way.
//
// Only the last layers learn. What the layers below make of a lesson never changes, so it is worked out once and kept, and the
// model's own numbers stay as they came: everything learned is in `Learned`, can be taken back, and is a few megabytes.
//
// A small model that learns one thing easily loses others. Between lessons it therefore reads everyday talk, and is held to
// thinking of that what it thought before it learned anything (`hold`).
#pragma once
#include "model.h"

namespace cubit {

struct Lesson {
  std::vector<int> ids;
  int front = 0;            // how many of ids are its system text, with which others begin as well
  int answer = 0;           // where the answer starts in ids
  bool lasting = false;     // it comes back in every practice, so what is worked out once about it is worth a file
  Floats below, above;      // what the layers that do not learn make of it; and, to be held to, what the whole network made of it at first
  std::vector<int> likely;  // the words that had any chance to stand in the answer, and for every place in it all others together
  std::vector<float> others;
};

/** A beginner's tables: `down` small and random, `up` zero, so nothing changes until the first step. */
inline Learned beginner(const Model& model, int rank, int from, float scale, uint32_t seed = 1) {
  Learned learned;
  learned.rank = rank;
  learned.from = from;
  learned.scale = scale;
  learned.layers.resize(model.shape.layers - from);
  std::mt19937 luck(seed);
  for (size_t l = 0; l < learned.layers.size(); l++) for (int p = 0; p < PARTS; p++) {
    const Tensor& w = model.layers[from + l].table[p];
    if (!w) continue;
    auto& thin = learned.layers[l][p];
    std::normal_distribution<float> small(0, 1 / std::sqrt(static_cast<float>(w.cols)));
    thin.down.resize(rank * w.cols);
    for (float& x : thin.down) x = small(luck);
    thin.up.assign(rank * w.rows, 0);
  }
  return learned;
}

class Student {
 public:
  static constexpr int LONGEST = 512;
  /** `folder`: where what is worked out about lasting lessons is kept; none when empty. */
  Student(Crew& crew, Model& model, Learned& learned, std::string folder = "") : folder_(std::move(folder)), crew_(crew), m_(model), s_(model.shape), learned_(learned), memory_(model.shape, LONGEST), kept_(model.shape.layers - learned.from) {
    slope_ = like(learned); first_ = like(learned); second_ = like(learned);
  }

  /** How far off the answer is (0 is perfect); what would make it better is added to what the next step() uses. */
  float study(Lesson& lesson, float weight = 1) {
    const int first = front(lesson), many = length(lesson) - first, start = lesson.answer - 1 - first, words = many - start;
    if (start < 0 || words < 1) return 0;
    const size_t n = many, width = s_.width;
    think(lesson, many);
    end_.fit(words * width);
    sizes_.resize(words);
    Model::rows(crew_, words, [&](size_t t) { sizes_[t] = level(x_ + (start + t) * width, m_.norm.data(), end_ + t * width, s_.width, s_.eps); });
    std::vector<float> off(words);
    const float each = weight / static_cast<float>(words);
    if (weight == 0 || lesson.likely.empty()) {
      scores_.fit(static_cast<size_t>(words) * s_.words);
      if (m_.hasty) quick(crew_, m_.last, end_, words, scores_); else multiply(crew_, m_.last, end_, words, scores_);
      if (weight != 0) choose(lesson, words, lesson.ids.data() + first + start + 1);
    }
    float loss = 0;
    if (weight == 0) {
      Model::rows(crew_, words, [&](size_t t) { float* s = scores_ + t * s_.words; const float mine = s[lesson.ids[first + start + t + 1]]; off[t] = shares(s, s_.words) - mine; });
      for (const float x : off) loss += x / static_cast<float>(words);
      return loss;
    }
    /* Out of 250,000 words a few hundred have a chance to stand in an answer. Only those are scored from the second time on, and
       only they have a slope worth following. */
    const size_t few = lesson.likely.size();
    table_.fit(few * width);
    scores_.fit(words * (few + 1));
    crew_.each(static_cast<int>(few), 16, [&](int a, int b) { for (size_t i = a; i < static_cast<size_t>(b); i++) unpack(m_.last, lesson.likely[i], table_ + i * width); });
    Model::rows(crew_, words, [&](size_t t) {
      float* s = scores_ + t * (few + 1);
      for (size_t i = 0; i < few; i++) s[i] = dot(table_ + i * width, end_ + t * width, s_.width);
      s[few] = lesson.others[t];
      const size_t right = std::lower_bound(lesson.likely.begin(), lesson.likely.end(), lesson.ids[first + start + t + 1]) - lesson.likely.begin();
      const float mine = s[right];
      off[t] = shares(s, static_cast<int>(few) + 1) - mine;
      s[right] -= 1;
    });
    for (const float x : off) loss += x / static_cast<float>(words);
    dEnd_.fit(words * width);
    std::memset(dEnd_, 0, sizeof(float) * words * width);
    Model::rows(crew_, words, [&](size_t t) { const float* s = scores_ + t * (few + 1); for (size_t i = 0; i < few; i++) if (std::fabs(s[i]) > 1e-7f) add(dEnd_ + t * width, table_ + i * width, s[i] * each, s_.width); });
    zero(d_, n * width);
    Model::rows(crew_, words, [&](size_t t) { levelBack(x_ + (start + t) * width, m_.norm.data(), sizes_[t], dEnd_ + t * width, d_ + (start + t) * width, s_.width); });
    goBack(many);
    return loss;
  }

  /** How far what is thought of everyday talk has moved from what was thought at first, and the slopes that lead back. */
  float hold(Lesson& talk, float weight = 1) {
    const int first = front(talk), many = length(talk) - first;
    if (many < 1) return 0;
    const size_t n = many, width = s_.width;
    think(talk, many, true);
    end_.fit(n * width);
    sizes_.resize(n);
    const float* const above = talk.above + first * width;
    std::vector<float> off(n), all(n);
    Model::rows(crew_, many, [&](size_t t) {
      float* y = end_ + t * width;
      sizes_[t] = level(x_ + t * width, m_.norm.data(), y, s_.width, s_.eps);
      all[t] = dot(above + t * width, above + t * width, s_.width);
      add(y, above + t * width, -1, s_.width);
      off[t] = dot(y, y, s_.width);
    });
    float moved = 0, whole = 0;
    for (size_t t = 0; t < n; t++) { moved += off[t]; whole += all[t]; }
    if (weight == 0) return moved / whole;
    zero(d_, n * width);
    Model::rows(crew_, many, [&](size_t t) { float* y = end_ + t * width; for (size_t i = 0; i < width; i++) y[i] *= 2 * weight / whole; levelBack(x_ + t * width, m_.norm.data(), sizes_[t], y, d_ + t * width, s_.width); });
    goBack(many);
    return moved / whole;
  }

  /** Moves the learned numbers against the slopes gathered since the last time (Adam, with a little pull towards zero). */
  void step(float rate, float pull = 0.01f, float longest = 1.0f) {
    double size = 0;
    visit([&](std::vector<float>&, std::vector<float>& g, std::vector<float>&, std::vector<float>&) { size += dot(g.data(), g.data(), static_cast<int>(g.size())); });
    const float by = size > longest * longest ? longest / static_cast<float>(std::sqrt(size)) : 1.0f;
    steps_++;
    const float a = 0.9f, b = 0.999f, ca = 1 / (1 - std::pow(a, static_cast<float>(steps_))), cb = 1 / (1 - std::pow(b, static_cast<float>(steps_)));
    visit([&](std::vector<float>& x, std::vector<float>& g, std::vector<float>& f, std::vector<float>& s) {
      crew_.each(static_cast<int>(x.size()), 65536, [&](int from, int to) {
        for (int i = from; i < to; i++) {
          const float v = g[i] * by;
          f[i] = a * f[i] + (1 - a) * v;
          s[i] = b * s[i] + (1 - b) * v * v;
          x[i] -= rate * (f[i] * ca / (std::sqrt(s[i] * cb) + 1e-8f) + pull * x[i]);
          g[i] = 0;
        }
      });
    });
  }

  Learned& slopes() { return slope_; }

 private:
  /** What a layer has to remember between the way there and the way back. */
  struct Kept { Floats x, a, q, k, v, q2, k2, w, o, h, b, g, u, slope, f, mixed, slopeM, slopeZ, out, wrote, sums, fade, write; std::vector<float> sizeA, sizeB, sizeQ, sizeK, sizeO; };
  std::string folder_;
  Crew& crew_;
  Model& m_;
  const Shape s_;
  Learned& learned_;
  Learned slope_, first_, second_;
  Memory memory_;
  std::vector<Kept> kept_;
  /** A system text: what is made of it, and the place in the memory from which every lesson that begins with it goes on. */
  struct Front { std::vector<int> ids; Floats below, above; Memory::Place place; } front_;
  /** What the learning layers keep of it for what comes after: of a layer that looks back keys and values, of one with cells keys,
      what was written, its sums, and the last words before they were mixed. Right until the next step; no slopes go into it. */
  struct Before { Floats keys, values, sums, tail; };
  std::vector<Before> before_;
  std::vector<int> beforeIds_;
  int beforeMany_ = 0, beforeStep_ = -1;
  Floats x_, y_, end_, scores_, table_, dEnd_, d_, dF_, dG_, dU_, dB_, dO_, dA_, dQ_, dK_, dV_, dM_, dFade_, dWrite_, none_;
  std::vector<float> sizes_;
  std::vector<uint16_t> small_;
  int steps_ = 0;

  static void zero(Floats& f, size_t n) { f.fit(n); std::memset(f, 0, sizeof(float) * n); }
  static Learned like(const Learned& l) { Learned out = l; for (auto& layer : out.layers) for (auto& thin : layer) { std::fill(thin.down.begin(), thin.down.end(), 0.0f); std::fill(thin.up.begin(), thin.up.end(), 0.0f); } return out; }
  template <class F> void visit(F&& f) {
    for (size_t l = 0; l < learned_.layers.size(); l++) for (int p = 0; p < PARTS; p++) {
      if (learned_.layers[l][p].up.empty()) continue;
      f(learned_.layers[l][p].down, slope_.layers[l][p].down, first_.layers[l][p].down, second_.layers[l][p].down);
      f(learned_.layers[l][p].up, slope_.layers[l][p].up, first_.layers[l][p].up, second_.layers[l][p].up);
    }
  }
  static int length(const Lesson& lesson) { return std::min(static_cast<int>(lesson.ids.size()), LONGEST) - 1; }
  static int front(const Lesson& lesson) { return lesson.front < length(lesson) ? lesson.front : 0; }

  /** The words that are likely enough anywhere in the answer, the right ones among them, and how likely all others are together. */
  void choose(Lesson& lesson, int words, const int* right) {
    std::vector<std::pair<float, int>> best;
    std::vector<float> chance(s_.words);
    std::vector<int>& likely = lesson.likely;
    lesson.others.assign(words, 0);
    for (int t = 0; t < words; t++) {
      const float* s = scores_ + static_cast<size_t>(t) * s_.words;
      std::memcpy(chance.data(), s, sizeof(float) * s_.words);
      shares(chance.data(), s_.words);
      best.clear();
      for (int i = 0; i < s_.words; i++) if (chance[i] > 1e-4f) best.emplace_back(-chance[i], i);
      const size_t most = std::min<size_t>(best.size(), 128);
      std::partial_sort(best.begin(), best.begin() + static_cast<long>(most), best.end());
      for (size_t i = 0; i < most; i++) likely.push_back(best[i].second);
      likely.push_back(right[t]);
    }
    std::sort(likely.begin(), likely.end());
    likely.erase(std::unique(likely.begin(), likely.end()), likely.end());
    for (int t = 0; t < words; t++) {
      const float* s = scores_ + static_cast<size_t>(t) * s_.words;
      std::memcpy(chance.data(), s, sizeof(float) * s_.words);
      const float all = shares(chance.data(), s_.words);
      double left = 1;
      for (const int i : likely) left -= chance[i];
      lesson.others[t] = all + static_cast<float>(std::log(std::max(left, 1e-9)));
    }
  }

  /** What the layers below the learning ones make of a lesson, and for `above` what the whole network made of it at first. */
  void look(Lesson& lesson, int many, bool above) {
    const size_t width = s_.width, size = many * width;
    const std::string kept = lesson.lasting && !folder_.empty() ? fileFor(lesson, many, above) : "";
    lesson.below.fit(size);
    if (above) lesson.above.fit(size);
    if (!kept.empty() && recall(kept, lesson, size, above)) return;
    const int first = front(lesson);
    const auto on = [&](float* below, float* up, const int* ids, int n) {
      m_.start(ids, n, below);
      m_.read(crew_, memory_, nullptr, below, n, 0, learned_.from);
      if (!up) return;
      std::memcpy(up, below, sizeof(float) * n * width);
      m_.read(crew_, memory_, nullptr, up, n, learned_.from, s_.layers);
      Model::rows(crew_, n, [&](size_t t) { float* y = up + t * width; level(y, m_.norm.data(), y, s_.width, s_.eps); });
    };
    memory_.clear();
    if (first > 0) {
      if (front_.ids.size() != static_cast<size_t>(first) || !std::equal(front_.ids.begin(), front_.ids.end(), lesson.ids.begin())) {
        front_.ids.clear();
        front_.below.fit(first * width);
        front_.above.fit(first * width);
        on(front_.below, front_.above, lesson.ids.data(), first);
        front_.ids.assign(lesson.ids.begin(), lesson.ids.begin() + first);
        memory_.ids = front_.ids;
        memory_.keep(front_.place);
      } else { memory_.ids = front_.ids; memory_.back(front_.place); }
      std::memcpy(lesson.below, front_.below, sizeof(float) * first * width);
      if (above) std::memcpy(lesson.above, front_.above, sizeof(float) * first * width);
    }
    on(lesson.below + first * width, above ? lesson.above + first * width : nullptr, lesson.ids.data() + first, many - first);
    if (!kept.empty()) remember(kept, lesson, size, above);
  }
  std::string fileFor(const Lesson& lesson, int many, bool above) const {
    uint64_t h = 0xcbf29ce484222325;
    const auto mix = [&](uint64_t v) { h = (h ^ v) * 0x100000001b3; h ^= h >> 29; };
    mix(m_.file.size()); mix(learned_.from); mix(above); mix(m_.hasty);
    for (int i = 0; i < many; i++) mix(lesson.ids[i]);
    char name[40];
    snprintf(name, sizeof name, "/seen-%016llx", static_cast<unsigned long long>(h));
    return folder_ + name;
  }
  bool recall(const std::string& path, Lesson& lesson, size_t size, bool above) {
    FILE* f = fopen(path.c_str(), "rb");
    if (!f) return false;
    small_.resize(size * (above ? 2 : 1));
    const bool ok = fread(small_.data(), 2, small_.size(), f) == small_.size() && fgetc(f) == EOF;
    fclose(f);
    if (!ok) return false;
    const auto* p = reinterpret_cast<const uint8_t*>(small_.data());
    for (size_t i = 0; i < size; i++) lesson.below[i] = half(p + 2 * i);
    if (above) for (size_t i = 0; i < size; i++) lesson.above[i] = half(p + 2 * (size + i));
    return true;
  }
  void remember(const std::string& path, Lesson& lesson, size_t size, bool above) {
    small_.resize(size * (above ? 2 : 1));
    toHalf(lesson.below, small_.data(), static_cast<int>(size));
    if (above) toHalf(lesson.above, small_.data() + size, static_cast<int>(size));
    const std::string part = path + ".new";
    FILE* f = fopen(part.c_str(), "wb");
    if (!f) return;
    const bool ok = fwrite(small_.data(), 2, small_.size(), f) == small_.size();
    if (fclose(f) != 0 || !ok || rename(part.c_str(), path.c_str()) != 0) remove(part.c_str());
  }

  /** The way there for what follows on the system text, into x_. */
  void think(Lesson& lesson, int many, bool above = false) {
    const size_t width = s_.width;
    const int first = front(lesson);
    if (!lesson.below.size() || (above && !lesson.above.size())) look(lesson, length(lesson), above);
    if (first > 0 && (beforeStep_ != steps_ || beforeIds_.size() != static_cast<size_t>(first) || !std::equal(beforeIds_.begin(), beforeIds_.end(), lesson.ids.begin()))) {
      beforeMany_ = 0;
      go(lesson.below, first);
      before_.resize(kept_.size());
      for (size_t i = 0; i < kept_.size(); i++) keep(kept_[i], before_[i], static_cast<int>(i) + learned_.from, first);
      beforeIds_.assign(lesson.ids.begin(), lesson.ids.begin() + first);
      beforeStep_ = steps_;
    }
    beforeMany_ = first;
    go(lesson.below + first * width, many);
  }
  void go(const float* below, int many) {
    const size_t size = static_cast<size_t>(many) * s_.width;
    x_.fit(size);
    std::memcpy(x_, below, sizeof(float) * size);
    for (int l = learned_.from; l < s_.layers; l++) { forward(l, x_, many); if (m_.between) m_.between(); }
  }
  void keep(const Kept& c, Before& b, int l, int n) const {
    const auto copy = [](Floats& to, const float* from, size_t size) { to.fit(size); std::memcpy(to, from, sizeof(float) * size); };
    if (m_.layers[l].cells()) {
      const size_t all = static_cast<size_t>(s_.cells) * SIDE, three = 3 * all, last = REACH - 1;
      copy(b.keys, c.k2, n * all); copy(b.values, c.wrote, n * all); copy(b.sums, c.sums, static_cast<size_t>(n) * s_.cells);
      b.tail.fit(last * three);
      std::memset(b.tail, 0, sizeof(float) * last * three);
      const size_t some = std::min<size_t>(n, last);
      std::memcpy(b.tail + (last - some) * three, c.q + (n - some) * three, sizeof(float) * some * three);
    } else { const size_t few = static_cast<size_t>(s_.pairs) * s_.head; copy(b.keys, c.k2, n * few); copy(b.values, c.v, n * few); }
  }
  void goBack(int many) { for (int l = s_.layers - 1; l >= learned_.from; l--) { backward(l, d_, many); if (m_.between) m_.between(); } }

  /** The way back through level(): dx += what dy asks for. */
  static void levelBack(const float* x, const float* w, float size, const float* dy, float* dx, int n) {
    float along = 0;
    for (int i = 0; i + 8 <= n; i += 8) along += total(_mm256_mul_ps(_mm256_mul_ps(_mm256_loadu_ps(x + i), _mm256_loadu_ps(w + i)), _mm256_loadu_ps(dy + i)));
    along /= static_cast<float>(n) * size * size;
    const __m256 by = _mm256_set1_ps(1 / size), pull = _mm256_set1_ps(along);
    for (int i = 0; i + 8 <= n; i += 8) _mm256_storeu_ps(dx + i, _mm256_fmadd_ps(by, _mm256_fnmadd_ps(pull, _mm256_loadu_ps(x + i), _mm256_mul_ps(_mm256_loadu_ps(w + i), _mm256_loadu_ps(dy + i))), _mm256_loadu_ps(dx + i)));
  }
  /** The way back through one big table and its thin ones: dx += what dy asks for, and the slopes of the thin ones. */
  void back(int l, int part, const float* x, const float* dy, int many, float* dx) {
    const Tensor& w = m_.layers[l].table[part];
    if (dx) multiply(crew_, w, dy, many, dx, true);
    const auto& thin = learned_.layers[l - learned_.from][part];
    auto& slope = slope_.layers[l - learned_.from][part];
    const size_t in = w.cols, out = w.rows, rank = learned_.rank;
    std::vector<float> e(static_cast<size_t>(many) * rank);
    crew_.each(learned_.rank, 1, [&](int a, int b) {
      for (size_t r = a; r < static_cast<size_t>(b); r++) for (size_t t = 0; t < static_cast<size_t>(many); t++) {
        e[t * rank + r] = learned_.scale * dot(dy + t * out, thin.up.data() + r * out, static_cast<int>(out));
        add(slope.up.data() + r * out, dy + t * out, learned_.scale * dot(x + t * in, thin.down.data() + r * in, static_cast<int>(in)), static_cast<int>(out));
        add(slope.down.data() + r * in, x + t * in, e[t * rank + r], static_cast<int>(in));
      }
    });
    if (dx) Model::rows(crew_, many, [&](size_t t) { for (size_t r = 0; r < rank; r++) add(dx + t * in, thin.down.data() + r * in, e[t * rank + r], static_cast<int>(in)); });
  }

  void forward(int l, float* x, int many) {
    const Layer& layer = m_.layers[l];
    Kept& c = kept_[l - learned_.from];
    const size_t n = many, width = s_.width, inner = s_.inner;
    c.x.fit(n * width); c.a.fit(n * width); c.h.fit(n * width); c.b.fit(n * width); c.g.fit(n * inner); c.u.fit(n * inner); c.slope.fit(n * inner); c.f.fit(n * inner); y_.fit(n * width);
    c.sizeA.resize(n); c.sizeB.resize(n);
    std::memcpy(c.x, x, sizeof(float) * n * width);
    Model::rows(crew_, many, [&](size_t t) { c.sizeA[t] = level(x + t * width, layer.normA.data(), c.a + t * width, s_.width, s_.eps); });
    if (layer.cells()) remember(l, c, n); else lookBack(l, c, n);
    m_.through(crew_, l, O, &learned_, c.o, many, y_);
    Model::rows(crew_, many, [&](size_t t) { add(x + t * width, y_ + t * width, 1, s_.width); std::memcpy(c.h + t * width, x + t * width, sizeof(float) * width); c.sizeB[t] = level(x + t * width, layer.normB.data(), c.b + t * width, s_.width, s_.eps); });
    m_.through(crew_, l, GATE, &learned_, c.b, many, c.g);
    m_.through(crew_, l, UP, &learned_, c.b, many, c.u);
    Model::rows(crew_, many, [&](size_t t) { float* g = c.g + t * inner; swish(g, g, c.slope + t * inner, s_.inner); for (size_t i = 0; i < inner; i++) c.f[t * inner + i] = g[i] * c.u[t * inner + i]; });
    m_.through(crew_, l, DOWN, &learned_, c.f, many, y_);
    Model::rows(crew_, many, [&](size_t t) { add(x + t * width, y_ + t * width, 1, s_.width); });
  }

  void backward(int l, float* d, int many) {
    const Layer& layer = m_.layers[l];
    Kept& c = kept_[l - learned_.from];
    const bool lowest = l == learned_.from;
    const size_t n = many, width = s_.width, inner = s_.inner, all = layer.table[O].cols;
    zero(dF_, n * inner); zero(dB_, n * width); zero(dO_, n * all); zero(dA_, n * width);
    dG_.fit(n * inner); dU_.fit(n * inner);
    back(l, DOWN, c.f, d, many, dF_);
    Model::rows(crew_, many, [&](size_t t) { for (size_t i = t * inner; i < (t + 1) * inner; i++) { dU_[i] = dF_[i] * c.g[i]; dG_[i] = dF_[i] * c.u[i] * c.slope[i]; } });
    back(l, GATE, c.b, dG_, many, dB_);
    back(l, UP, c.b, dU_, many, dB_);
    Model::rows(crew_, many, [&](size_t t) { levelBack(c.h + t * width, layer.normB.data(), c.sizeB[t], dB_ + t * width, d + t * width, s_.width); });
    back(l, O, c.o, d, many, dO_);
    if (layer.cells()) rememberBack(l, c, n, lowest); else lookBackBack(l, c, n, lowest);
    if (!lowest) Model::rows(crew_, many, [&](size_t t) { levelBack(c.x + t * width, layer.normA.data(), c.sizeA[t], dA_ + t * width, d + t * width, s_.width); });
  }

  /* ── a layer that looks back ── */
  void lookBack(int l, Kept& c, size_t n) {
    const Layer& layer = m_.layers[l];
    const int many = static_cast<int>(n), each = s_.heads / s_.pairs;
    const size_t head = s_.head, all = s_.heads * head, few = s_.pairs * head, first = beforeMany_;
    const Before* b = first ? &before_[l - learned_.from] : nullptr;
    c.q.fit(n * 2 * all); c.k.fit(n * few); c.v.fit(n * few); c.q2.fit(n * all); c.k2.fit(n * few); c.w.fit(n * (first + n) * s_.heads); c.out.fit(n * all); c.o.fit(n * all);
    c.sizeQ.resize(n * s_.heads); c.sizeK.resize(n * s_.pairs);
    m_.through(crew_, l, Q, &learned_, c.a, many, c.q);
    m_.through(crew_, l, K, &learned_, c.a, many, c.k);
    m_.through(crew_, l, V, &learned_, c.a, many, c.v);
    Model::rows(crew_, many, [&](size_t t) {
      for (int h = 0; h < s_.heads; h++) { const size_t i = t * s_.heads + h; c.sizeQ[i] = level(c.q + 2 * i * head, layer.normQ.data(), c.q2 + i * head, s_.head, s_.eps); m_.place(c.q2 + i * head, static_cast<int>(first + t)); }
      for (int p = 0; p < s_.pairs; p++) { const size_t i = t * s_.pairs + p; c.sizeK[i] = level(c.k + i * head, layer.normK.data(), c.k2 + i * head, s_.head, s_.eps); m_.place(c.k2 + i * head, static_cast<int>(first + t)); }
    });
    const float by = 1 / std::sqrt(static_cast<float>(s_.head));
    crew_.each(s_.heads, 1, [&](int from, int to) {
      for (size_t h = from; h < static_cast<size_t>(to); h++) for (size_t t = 0; t < n; t++) {
        const size_t p = h / each, i = t * s_.heads + h;
        float *all = c.w + (h * n + t) * (first + n), *w = all + first, *o = c.out + i * head;
        for (size_t j = 0; j < first; j++) all[j] = by * dot(c.q2 + i * head, b->keys + (j * s_.pairs + p) * head, s_.head);
        for (size_t j = 0; j <= t; j++) w[j] = by * dot(c.q2 + i * head, c.k2 + (j * s_.pairs + p) * head, s_.head);
        shares(all, static_cast<int>(first + t) + 1);
        std::memset(o, 0, sizeof(float) * head);
        for (size_t j = 0; j < first; j++) add(o, b->values + (j * s_.pairs + p) * head, all[j], s_.head);
        for (size_t j = 0; j <= t; j++) add(o, c.v + (j * s_.pairs + p) * head, w[j], s_.head);
        for (size_t j = 0; j < head; j++) c.o[i * head + j] = o[j] * Model::between01(c.q[(2 * i + 1) * head + j]);
      }
    });
  }
  void lookBackBack(int l, Kept& c, size_t n, bool lowest) {
    const Layer& layer = m_.layers[l];
    const int many = static_cast<int>(n), each = s_.heads / s_.pairs;
    const size_t head = s_.head, all = s_.heads * head, few = s_.pairs * head, first = beforeMany_;
    const Before* b = first ? &before_[l - learned_.from] : nullptr;
    zero(dQ_, n * 2 * all); zero(dK_, n * few); zero(dV_, n * few);
    const float by = 1 / std::sqrt(static_cast<float>(s_.head));
    // heads that share a pair of keys and values write to the same place, so a thread takes all of them
    crew_.each(s_.pairs, 1, [&](int from, int to) {
      std::vector<float> e(n), early(first), dO(head);
      for (size_t p = from; p < static_cast<size_t>(to); p++) for (size_t h = p * each; h < (p + 1) * each; h++) for (size_t t = 0; t < n; t++) {
        const size_t i = t * s_.heads + h;
        float* dQ = dQ_ + 2 * i * head;
        for (size_t j = 0; j < head; j++) { const float open = Model::between01(c.q[(2 * i + 1) * head + j]), x = dO_[i * head + j]; dO[j] = x * open; dQ[head + j] = x * c.out[i * head + j] * open * (1 - open); }
        const float *all = c.w + (h * n + t) * (first + n), *w = all + first, *q = c.q2 + i * head;
        float mean = 0;
        for (size_t j = 0; j < first; j++) { early[j] = dot(dO.data(), b->values + (j * s_.pairs + p) * head, s_.head); mean += all[j] * early[j]; }
        for (size_t j = 0; j <= t; j++) { const size_t at = (j * s_.pairs + p) * head; e[j] = dot(dO.data(), c.v + at, s_.head); mean += w[j] * e[j]; add(dV_ + at, dO.data(), w[j], s_.head); }
        for (size_t j = 0; j < first; j++) add(dQ, b->keys + (j * s_.pairs + p) * head, by * all[j] * (early[j] - mean), s_.head);
        for (size_t j = 0; j <= t; j++) { const size_t at = (j * s_.pairs + p) * head; const float z = by * w[j] * (e[j] - mean); add(dQ, c.k2 + at, z, s_.head); add(dK_ + at, q, z, s_.head); }
      }
    });
    Model::rows(crew_, many, [&](size_t t) {
      std::vector<float> was(head);
      const auto undo = [&](float* dx, const float* x, const std::vector<float>& norm, float size) { m_.place(dx, static_cast<int>(first + t), true); std::memcpy(was.data(), dx, sizeof(float) * head); std::memset(dx, 0, sizeof(float) * head); levelBack(x, norm.data(), size, was.data(), dx, s_.head); };
      for (int h = 0; h < s_.heads; h++) { const size_t i = t * s_.heads + h; undo(dQ_ + 2 * i * head, c.q + 2 * i * head, layer.normQ, c.sizeQ[i]); }
      for (int p = 0; p < s_.pairs; p++) { const size_t i = t * s_.pairs + p; undo(dK_ + i * head, c.k + i * head, layer.normK, c.sizeK[i]); }
    });
    float* const dA = lowest ? nullptr : dA_.get();
    back(l, Q, c.a, dQ_, many, dA);
    back(l, K, c.a, dK_, many, dA);
    back(l, V, c.a, dV_, many, dA);
  }

  /* ── a layer with cells ── */
  Study of(const Kept& c, const Before* b, size_t cell, size_t all, size_t cells) const {
    Study s{c.q2 + cell * SIDE, c.k2 + cell * SIDE, c.v + cell * SIDE, c.fade + cell, c.write + cell, all, cells};
    if (b) { s.before = beforeMany_; s.keys = b->keys + cell * SIDE; s.written = b->values + cell * beforeMany_ * SIDE; s.counted = b->sums + cell * beforeMany_; }
    return s;
  }
  void remember(int l, Kept& c, size_t n) {
    const Layer& layer = m_.layers[l];
    const int many = static_cast<int>(n);
    const size_t cells = s_.cells, all = cells * SIDE, three = 3 * all;
    c.q.fit(n * three); c.k.fit(n * all); c.mixed.fit(n * three); c.slopeM.fit(n * three); c.slopeZ.fit(n * all); c.q2.fit(n * all); c.k2.fit(n * all); c.v.fit(n * all);
    c.out.fit(n * all); c.o.fit(n * all); c.fade.fit(n * cells); c.write.fit(n * cells); c.wrote.fit(n * all); c.sums.fit(n * cells); c.w.fit(n * cells);
    c.sizeQ.resize(n * cells); c.sizeK.resize(n * cells); c.sizeO.resize(n * cells);
    m_.through(crew_, l, Q, &learned_, c.a, many, c.q);
    m_.through(crew_, l, K, &learned_, c.a, many, c.k);
    multiply(crew_, layer.fade, c.a, many, c.fade);
    multiply(crew_, layer.write, c.a, many, c.write);
    const Before* earlier = beforeMany_ ? &before_[l - learned_.from] : nullptr;
    if (!earlier) zero(none_, (REACH - 1) * three);
    m_.mix(crew_, layer, earlier ? earlier->tail : none_, c.q, many, c.mixed, c.slopeM);
    Model::rows(crew_, many, [&](size_t t) {
      swish(c.k + t * all, c.k + t * all, c.slopeZ + t * all, static_cast<int>(all));
      for (size_t i = 0; i < cells; i++) {
        const size_t at = t * cells + i;
        c.sizeQ[at] = one(c.mixed + t * three + i * SIDE, c.q2 + at * SIDE);
        c.sizeK[at] = one(c.mixed + t * three + all + i * SIDE, c.k2 + at * SIDE);
        c.w[at] = c.fade[at] + layer.shift[i];  // kept for the way back
        c.fade[at] = layer.rate[i] * Model::soft(c.w[at]);
        c.write[at] = Model::between01(c.write[at]);
      }
      std::memcpy(c.v + t * all, c.mixed + t * three + 2 * all, sizeof(float) * all);
    });
    crew_.each(s_.cells, 1, [&](int a, int b) {
      for (size_t i = a; i < static_cast<size_t>(b); i++) {
        const Study s = of(c, earlier, i, all, cells);
        cubit::study(s, many, c.wrote + i * n * SIDE, c.out + i * SIDE, c.sums + i * n);
        for (size_t t = 0; t < n; t++) { const size_t at = t * all + i * SIDE; c.sizeO[t * cells + i] = level(c.out + at, layer.normOut.data(), c.o + at, SIDE, s_.eps); for (size_t j = 0; j < static_cast<size_t>(SIDE); j++) c.o[at + j] *= c.k[at + j]; }
      }
    });
  }
  void rememberBack(int l, Kept& c, size_t n, bool lowest) {
    const Layer& layer = m_.layers[l];
    const int many = static_cast<int>(n);
    const size_t cells = s_.cells, all = cells * SIDE, three = 3 * all;
    const Before* earlier = beforeMany_ ? &before_[l - learned_.from] : nullptr;
    zero(dM_, n * three); zero(dK_, n * all); zero(dFade_, n * cells); zero(dWrite_, n * cells); zero(dQ_, n * three);
    crew_.each(s_.cells, 1, [&](int a, int b) {
      std::vector<float> dOut(n * all), dq(n * all), dk(n * all), dv(n * all);
      for (size_t i = a; i < static_cast<size_t>(b); i++) {
        for (size_t t = 0; t < n; t++) {
          const size_t at = t * all + i * SIDE;
          float dNorm[SIDE];
          const float size = c.sizeO[t * cells + i];
          for (size_t j = 0; j < static_cast<size_t>(SIDE); j++) { dNorm[j] = dO_[at + j] * c.k[at + j]; dK_[at + j] = dO_[at + j] * c.out[at + j] / size * layer.normOut[j] * c.slopeZ[at + j]; }
          for (float* x : {dOut.data(), dq.data(), dk.data(), dv.data()}) std::memset(x + at, 0, sizeof(float) * SIDE);
          levelBack(c.out + at, layer.normOut.data(), size, dNorm, dOut.data() + at, SIDE);
        }
        const Study s = of(c, earlier, i, all, cells);
        studyBack(s, many, c.wrote + i * n * SIDE, c.sums + i * n, dOut.data() + i * SIDE, dq.data() + i * SIDE, dk.data() + i * SIDE, dv.data() + i * SIDE, dFade_ + i, dWrite_ + i);
        for (size_t t = 0; t < n; t++) {
          const size_t at = t * all + i * SIDE, cellAt = t * cells + i;
          oneBack(c.q2 + at, c.sizeQ[cellAt], dq.data() + at, dM_ + t * three + i * SIDE);
          oneBack(c.k2 + at, c.sizeK[cellAt], dk.data() + at, dM_ + t * three + all + i * SIDE);
          std::memcpy(dM_ + t * three + 2 * all + i * SIDE, dv.data() + at, sizeof(float) * SIDE);
          dFade_[cellAt] *= layer.rate[i] * Model::between01(c.w[cellAt]);
          dWrite_[cellAt] *= c.write[cellAt] * (1 - c.write[cellAt]);
        }
      }
    });
    // back through the mixing of a word with the three before it
    Model::rows(crew_, many, [&](size_t t) { for (size_t i = t * three; i < (t + 1) * three; i++) dM_[i] *= c.slopeM[i]; });
    Model::rows(crew_, many, [&](size_t t) {
      float* to = dQ_ + t * three;
      for (size_t j = 0; j < REACH; j++) { const size_t from = t + (REACH - 1) - j; if (from >= n) continue; const float *d = dM_ + from * three, *w = layer.reach.data() + j * three; for (size_t i = 0; i < three; i += 8) _mm256_storeu_ps(to + i, _mm256_fmadd_ps(_mm256_loadu_ps(w + i), _mm256_loadu_ps(d + i), _mm256_loadu_ps(to + i))); }
    });
    float* const dA = lowest ? nullptr : dA_.get();
    back(l, Q, c.a, dQ_, many, dA);
    back(l, K, c.a, dK_, many, dA);
    if (dA) { multiply(crew_, layer.fade, dFade_, many, dA, true); multiply(crew_, layer.write, dWrite_, many, dA, true); }
  }
};

}  // namespace cubit
