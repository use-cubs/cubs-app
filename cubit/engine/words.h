// Turns text into the numbers a model reads, and back. A model knows some hundred thousand pieces of words; text is cut at the
// places the model was taught to cut it, and the pieces are put together pair by pair, the most common pair first.
//
// What a person writes never becomes one of the model's own marks (such as the one that ends a turn): those are only ever put
// in by name, so nobody can write their way out of their own message.
#pragma once
#include <algorithm>
#include <array>

#include "file.h"
#include "unicode.h"

namespace cubit {

template <size_t N> inline bool within(const uint32_t (&ranges)[N][2], uint32_t c) {
  size_t low = 0, high = N;
  while (low < high) { const size_t mid = (low + high) / 2; if (c > ranges[mid][1]) low = mid + 1; else high = mid; }
  return low < N && c >= ranges[low][0];
}
inline bool isLetter(uint32_t c) { return c < 128 ? (c | 32) >= 'a' && (c | 32) <= 'z' : within(LETTERS, c); }
inline bool isDigit(uint32_t c) { return c < 128 ? c >= '0' && c <= '9' : within(DIGITS, c); }
inline bool isSpace(uint32_t c) { return c < 128 ? c == ' ' || (c >= 9 && c <= 13) : within(SPACES, c); }

/** One character of UTF-8 and how many bytes it takes. A broken byte counts as one character. */
inline uint32_t character(std::string_view s, size_t at, int& bytes) {
  const auto byte = [&](size_t i) -> uint32_t { return i < s.size() ? static_cast<uint8_t>(s[i]) : 0; };
  const auto more = [&](size_t i) { return (byte(i) & 0xC0) == 0x80; };
  const uint32_t c = byte(at);
  bytes = 1;
  if (c < 0x80) return c;
  if (c >= 0xC2 && c < 0xE0 && more(at + 1)) { bytes = 2; return (c & 31) << 6 | (byte(at + 1) & 63); }
  if (c >= 0xE0 && c < 0xF0 && more(at + 1) && more(at + 2)) { bytes = 3; return (c & 15) << 12 | (byte(at + 1) & 63) << 6 | (byte(at + 2) & 63); }
  if (c >= 0xF0 && c < 0xF5 && more(at + 1) && more(at + 2) && more(at + 3)) { bytes = 4; return (c & 7) << 18 | (byte(at + 1) & 63) << 12 | (byte(at + 2) & 63) << 6 | (byte(at + 3) & 63); }
  return 0xFFFD;
}

class Words {
 public:
  explicit Words(const File& file) {
    const auto& list = file.texts("tokenizer.ggml.tokens");
    const auto& kinds = file.counts("tokenizer.ggml.token_type");
    if (list.empty() || file.text("tokenizer.ggml.model") != "gpt2") throw std::runtime_error("the model file has words this engine does not read");
    if (file.text("tokenizer.ggml.pre") != "qwen35") throw std::runtime_error("the model file cuts words in a way this engine does not");
    // the file writes each byte as a character that can be seen
    std::array<int, 512> byteOf;
    byteOf.fill(-1);
    for (int b = 0, next = 256; b < 256; b++) byteOf[(b >= 33 && b <= 126) || (b >= 161 && b <= 172) || b >= 174 ? b : next++] = b;
    pieces_.resize(list.size());
    ids_.reserve(list.size() * 2);
    for (size_t i = 0; i < list.size(); i++) {
      const bool mark = i < kinds.size() && kinds[i] != 1;
      if (mark) { pieces_[i] = std::string(list[i]); marks_[pieces_[i]] = static_cast<int>(i); isMark_.push_back(true); continue; }
      isMark_.push_back(false);
      for (size_t at = 0; at < list[i].size();) { int n; const uint32_t c = character(list[i], at, n); if (c < 512 && byteOf[c] >= 0) pieces_[i] += static_cast<char>(byteOf[c]); else pieces_[i] += list[i].substr(at, n); at += n; }
      ids_.emplace(pieces_[i], static_cast<int>(i));
    }
    for (int b = 0; b < 256; b++) { auto it = ids_.find(std::string(1, static_cast<char>(b))); single_[b] = it == ids_.end() ? -1 : it->second; }
    const auto& merges = file.texts("tokenizer.ggml.merges");
    pairs_.reserve(merges.size() * 2);
    const auto raw = [&](std::string_view s) { std::string out; for (size_t at = 0; at < s.size();) { int n; const uint32_t c = character(s, at, n); if (c < 512 && byteOf[c] >= 0) out += static_cast<char>(byteOf[c]); else out += s.substr(at, n); at += n; } return out; };
    for (size_t i = 0; i < merges.size(); i++) {
      const size_t gap = merges[i].find(' ', 1);
      if (gap == std::string_view::npos) continue;
      const std::string a = raw(merges[i].substr(0, gap)), b = raw(merges[i].substr(gap + 1));
      const auto left = ids_.find(a), right = ids_.find(b), both = ids_.find(a + b);
      if (left != ids_.end() && right != ids_.end() && both != ids_.end()) pairs_.try_emplace(static_cast<uint64_t>(left->second) << 32 | static_cast<uint32_t>(right->second), static_cast<int>(i), both->second);
    }
  }

  int count() const { return static_cast<int>(pieces_.size()); }
  const std::string& piece(int id) const { return pieces_[id]; }
  bool isMark(int id) const { return isMark_[id]; }
  /** One of the model's own marks, by name; -1 when it has none of that name. */
  int mark(const std::string& name) const { auto it = marks_.find(name); return it == marks_.end() ? -1 : it->second; }

  std::vector<int> read(std::string_view text) const {
    std::vector<int> out;
    for (size_t at = 0; at < text.size();) { const size_t end = cut(text, at); join(text.substr(at, end - at), out); at = end; }
    return out;
  }

 private:
  std::vector<std::string> pieces_;
  std::vector<bool> isMark_;
  std::unordered_map<std::string, int> ids_, marks_;
  std::unordered_map<uint64_t, std::pair<int, int>> pairs_;
  std::array<int, 256> single_{};

  /** Where the piece of text that starts here ends. */
  size_t cut(std::string_view s, size_t at) const {
    int n;
    const uint32_t c = character(s, at, n);
    const auto peek = [&](size_t i) -> uint32_t { int ignored; return i < s.size() ? character(s, i, ignored) : 0; };
    const auto letters = [&](size_t i) { for (int k; i < s.size() && isLetter(character(s, i, k)); i += k) {} return i; };
    if (c == '\'') {
      const auto low = [&](size_t i) -> char { const char x = i < s.size() ? s[i] : 0; return x >= 'A' && x <= 'Z' ? x + 32 : x; };
      const char a = low(at + 1), b = low(at + 2);
      if (a == 's' || a == 't' || a == 'm' || a == 'd') return at + 2;
      if ((a == 'r' && b == 'e') || (a == 'v' && b == 'e') || (a == 'l' && b == 'l')) return at + 3;
    }
    if (isLetter(c)) return letters(at);
    if (isDigit(c)) return at + n;  // one at a time
    if (c != '\r' && c != '\n' && isLetter(peek(at + n))) return letters(at + n);
    const auto other = [&](uint32_t x) { return !isSpace(x) && !isLetter(x) && !isDigit(x); };
    size_t i = c == ' ' ? at + 1 : at;
    if (i < s.size() && other(peek(i))) {
      for (int k; i < s.size() && other(character(s, i, k)); i += k) {}
      while (i < s.size() && (s[i] == '\r' || s[i] == '\n')) i++;
      return i;
    }
    // only spaces are left: up to the last new line, or all but the space that belongs to the next word
    size_t end = at, line = 0, last = at;
    for (int k; end < s.size(); end += k) { const uint32_t x = character(s, end, k); if (!isSpace(x)) break; last = end; if (x == '\r' || x == '\n') line = end + 1; }
    if (line) return line;
    return end == s.size() || last == at ? std::max(end, at + n) : last;
  }

  void join(std::string_view piece, std::vector<int>& out) const {
    const std::string whole(piece);
    if (auto it = ids_.find(whole); it != ids_.end()) { out.push_back(it->second); return; }
    std::vector<int> parts;
    for (const char c : piece) if (single_[static_cast<uint8_t>(c)] >= 0) parts.push_back(single_[static_cast<uint8_t>(c)]);
    while (parts.size() > 1) {
      int best = INT32_MAX, id = -1, left = -1, right = -1;
      for (size_t i = 0; i + 1 < parts.size(); i++) {
        auto it = pairs_.find(static_cast<uint64_t>(parts[i]) << 32 | static_cast<uint32_t>(parts[i + 1]));
        if (it != pairs_.end() && it->second.first < best) { best = it->second.first; id = it->second.second; left = parts[i]; right = parts[i + 1]; }
      }
      if (id < 0) break;
      size_t to = 0;
      for (size_t i = 0; i < parts.size();) if (i + 1 < parts.size() && parts[i] == left && parts[i + 1] == right) { parts[to++] = id; i += 2; } else parts[to++] = parts[i++];
      parts.resize(to);
    }
    out.insert(out.end(), parts.begin(), parts.end());
  }
};

}  // namespace cubit
