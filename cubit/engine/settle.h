// Getting a downloaded model ready. Model files come packed in many forms; this engine multiplies with two of them (Q4 and Q8,
// file.h). `settle` writes a file with the same model in which every table in another form is packed in 8 bits, which loses
// next to nothing, and everything else is as it was. It reads from front to back and needs no more memory than a few rows, so the
// model can come straight from the network.
#pragma once
#include <unistd.h>

#include <algorithm>
#include <cstdio>
#include <memory>

#include "math.h"

namespace cubit {

/** One row of numbers in any form a model file may have. */
inline void unpackAny(const Tensor& t, int64_t r, float* out) {
  const uint8_t* p = t.row(r);
  const auto n = static_cast<int>(t.cols);
  if (t.kind == Kind::Q41) for (int b = 0; b < n / BLOCK; b++, p += 20, out += BLOCK) {
    const float scale = half(p), least = half(p + 2);
    for (int i = 0; i < 16; i++) { out[i] = scale * static_cast<float>(p[4 + i] & 15) + least; out[16 + i] = scale * static_cast<float>(p[4 + i] >> 4) + least; }
  } else if (t.kind == Kind::Q6K) for (int b = 0; b < n / 256; b++, p += 210) {
    // 4 low bits, 2 high bits, a whole number as scale for every 16, and one scale for those
    const float scale = half(p + 208);
    for (int h = 0; h < 2; h++, out += 128) {
      const uint8_t *low = p + 64 * h, *high = p + 128 + 32 * h;
      const auto* each = reinterpret_cast<const int8_t*>(p + 192 + 8 * h);
      for (int i = 0; i < 32; i++) for (int k = 0; k < 4; k++) {
        const int q = ((low[i + 32 * (k & 1)] >> (k & 2 ? 4 : 0) & 15) | ((high[i] >> (2 * k) & 3) << 4)) - 32;
        out[i + 32 * k] = scale * static_cast<float>(each[2 * k + i / 16]) * static_cast<float>(q);
      }
    }
  } else if (t.kind == Kind::Q5K) for (int b = 0; b < n / 256; b++, p += 176, out += 256) {
    // eight times 32, each with a scale and a least of 6 bits; 4 low bits, 1 high bit
    const float scale = half(p), least = half(p + 2);
    const uint8_t *s = p + 4, *high = p + 16, *low = p + 48;
    for (int k = 0; k < 8; k++) {
      const int a = k < 4 ? s[k] & 63 : (s[8 + k - 4] & 15) | (s[k - 4] >> 6) << 4, m = k < 4 ? s[4 + k] & 63 : (s[8 + k - 4] >> 4) | (s[4 + k - 4] >> 6) << 4;
      for (int i = 0; i < 32; i++) out[32 * k + i] = scale * static_cast<float>(a) * static_cast<float>((low[32 * (k / 2) + i] >> (k & 1 ? 4 : 0) & 15) + ((high[i] >> k & 1) << 4)) - least * static_cast<float>(m);
    }
  } else unpack(t, r, out);
}

/** A row in 8 bits. */
inline void pack(const float* x, int n, uint8_t* out) {
  for (int b = 0; b < n / BLOCK; b++, x += BLOCK, out += blockBytes(Kind::Q8)) {
    float most = 0;
    for (int i = 0; i < BLOCK; i++) most = std::max(most, std::fabs(x[i]));
    const uint16_t scale = _cvtss_sh(most / 127, 0);
    const float by = _cvtsh_ss(scale);
    std::memcpy(out, &scale, 2);
    for (int i = 0; i < BLOCK; i++) out[2 + i] = static_cast<uint8_t>(static_cast<int8_t>(by > 0 ? std::clamp(std::lround(x[i] / by), -127L, 127L) : 0));
  }
}

inline void settle(const std::string& from, const std::string& to) {
  FILE* in = from == "-" ? stdin : fopen(from.c_str(), "rb");
  if (!in) throw std::runtime_error("the model file is not there: " + from);
  // as much of the beginning as it takes to know all tables
  std::vector<uint8_t> beginning;
  std::unique_ptr<File> file;
  while (!file) {
    const size_t had = beginning.size(), want = had + (4 << 20);
    beginning.resize(want);
    beginning.resize(had + fread(beginning.data() + had, 1, want - had, in));
    try { file = std::make_unique<File>(beginning.data(), beginning.size()); } catch (const Short&) { if (beginning.size() < want) throw; }
  }
  size_t used = 0;
  const auto next = [&](uint8_t* p, size_t n) {
    const size_t here = used < beginning.size() ? std::min(n, beginning.size() - used) : 0;
    if (here) std::memcpy(p, beginning.data() + used, here);
    if (here < n && fread(p + here, 1, n - here, in) != n - here) throw Short("the model file is not complete");
    used += n;
  };
  const std::string part = to + ".new";
  FILE* out = fopen(part.c_str(), "wb");
  if (!out) throw std::runtime_error("the model could not be written down");
  try {
    size_t written = 0;
    const auto put = [&](const void* p, size_t n) { if (n && fwrite(p, 1, n, out) != n) throw std::runtime_error("there is not enough room for the model"); written += n; };
    const auto word = [&](auto v) { put(&v, sizeof v); };
    const size_t step = file->step();
    const auto even = [&](size_t n) { return (n + step - 1) / step * step; };
    const std::vector<uint8_t> none(step);
    put(file->base(), file->settingsEnd());
    std::vector<Tensor> after;
    uint64_t at = 0;
    for (const Tensor& t : file->inOrder()) {
      Tensor a = t;
      if (!t.ours()) a.kind = Kind::Q8;
      word(static_cast<uint64_t>(a.name.size()));
      put(a.name.data(), a.name.size());
      word(static_cast<uint32_t>(a.size.size()));
      for (const uint64_t n : a.size) word(n);
      word(static_cast<uint32_t>(a.kind));
      word(at);
      at += even(a.bytes());
      after.push_back(a);
    }
    put(none.data(), even(written) - written);
    std::vector<uint8_t> raw, packed;
    std::vector<float> row;
    for (size_t i = 0; i < after.size(); i++) {
      Tensor was = file->inOrder()[i];
      const Tensor& is = after[i];
      if (was.at < used && i > 0) throw std::runtime_error("the tables of the model file are not in order");
      if (i == 0) used = was.at;
      raw.resize(was.at - used);
      next(raw.data(), raw.size());
      const int64_t each = std::max<int64_t>(1, (256 << 10) / static_cast<int64_t>(was.rowBytes()));
      raw.resize(each * was.rowBytes());
      row.resize(was.cols);
      packed.resize(is.rowBytes());
      was.data = raw.data();
      for (int64_t r = 0; r < was.rows; r += each) {
        const int64_t many = std::min(each, was.rows - r);
        next(raw.data(), many * was.rowBytes());
        if (was.kind == is.kind) put(raw.data(), many * was.rowBytes());
        else for (int64_t k = 0; k < many; k++) { unpackAny(was, k, row.data()); pack(row.data(), static_cast<int>(was.cols), packed.data()); put(packed.data(), packed.size()); }
      }
      put(none.data(), even(is.bytes()) - is.bytes());
    }
    if (fflush(out) != 0 || fsync(fileno(out)) != 0) throw std::runtime_error("there is not enough room for the model");
  } catch (...) { fclose(out); remove(part.c_str()); throw; }
  if (fclose(out) != 0 || rename(part.c_str(), to.c_str()) != 0) { remove(part.c_str()); throw std::runtime_error("there is not enough room for the model"); }
}

}  // namespace cubit
