// Reads a model file (GGUF, the usual format for open models): its settings, its words, and where its numbers lie.
// The file stays on the disk and is mapped, so the system keeps in memory what is used and two programs share one copy.
#pragma once
#include <fcntl.h>
#include <sys/mman.h>
#include <sys/stat.h>
#include <unistd.h>

#include <cstdint>
#include <cstring>
#include <stdexcept>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

namespace cubit {

enum class Kind : int { F32 = 0, F16 = 1, Q4 = 2, Q41 = 3, Q8 = 8, Q5K = 13, Q6K = 14 };
/**
 * Packed numbers share one scale, a 16-bit float, with the 31 beside them. In Q8 32 whole numbers from -127 to 127 follow it; in
 * Q4 32 half bytes from 0 to 15 that count from 8, the first 16 numbers in the lower halves. The other packed forms are only
 * read once, to be packed again (settle.h).
 */
inline constexpr int BLOCK = 32;
inline constexpr int blockBytes(Kind kind) { return kind == Kind::Q4 ? 18 : 34; }

struct Tensor {
  std::string name;
  Kind kind = Kind::F32;
  int64_t rows = 0, cols = 0;
  size_t at = 0;  // in the file
  const uint8_t* data = nullptr;
  std::vector<uint64_t> size;
  explicit operator bool() const { return data != nullptr; }
  bool packed() const { return kind == Kind::Q4 || kind == Kind::Q8; }
  /** In a form the engine multiplies with. */
  bool ours() const { return kind == Kind::F32 || kind == Kind::F16 || packed(); }
  size_t rowBytes() const {
    switch (kind) {
      case Kind::F32: return cols * 4;
      case Kind::F16: return cols * 2;
      case Kind::Q41: return cols / 32 * 20;
      case Kind::Q5K: return cols / 256 * 176;
      case Kind::Q6K: return cols / 256 * 210;
      default: return cols / BLOCK * blockBytes(kind);
    }
  }
  const uint8_t* row(int64_t r) const { return data + r * rowBytes(); }
  size_t bytes() const { return rows * rowBytes(); }
};

/** There is less of the file than it says of itself. */
struct Short : std::runtime_error { using std::runtime_error::runtime_error; };

class File {
 public:
  explicit File(const std::string& path) {
    const int fd = open(path.c_str(), O_RDONLY | O_CLOEXEC);
    if (fd < 0) throw std::runtime_error("the model file is not there: " + path);
    struct stat info {};
    fstat(fd, &info);
    size_ = info.st_size;
    base_ = size_ > 0 ? static_cast<uint8_t*>(mmap(nullptr, size_, PROT_READ, MAP_SHARED, fd, 0)) : nullptr;
    close(fd);
    if (!base_ || base_ == MAP_FAILED) throw std::runtime_error("the model file cannot be read");
    mapped_ = true;
    try { read(); } catch (...) { munmap(base_, size_); throw; }
    for (const Tensor& t : order_) if (t.at + t.bytes() > size_) { munmap(base_, size_); throw Short("the model file is not complete"); }
  }
  /** Only its beginning, up to where the tables start, while the rest is still on its way. */
  File(uint8_t* beginning, size_t size) : base_(beginning), size_(size) { read(); }
  ~File() { if (mapped_) munmap(base_, size_); }
  File(const File&) = delete;
  File& operator=(const File&) = delete;

  double number(const std::string& key, double otherwise) const { auto it = numbers_.find(key); return it == numbers_.end() ? otherwise : it->second; }
  std::string text(const std::string& key) const { auto it = texts_.find(key); return it == texts_.end() ? "" : std::string(it->second); }
  const std::vector<std::string_view>& texts(const std::string& key) const { static const std::vector<std::string_view> none; auto it = lists_.find(key); return it == lists_.end() ? none : it->second; }
  const std::vector<int32_t>& counts(const std::string& key) const { static const std::vector<int32_t> none; auto it = counts_.find(key); return it == counts_.end() ? none : it->second; }
  Tensor find(const std::string& name) const { auto it = tensors_.find(name); return it == tensors_.end() ? Tensor{} : it->second; }
  Tensor need(const std::string& name) const { Tensor t = find(name); if (!t) throw std::runtime_error("the model file has no " + name); return t; }
  const uint8_t* base() const { return base_; }
  size_t size() const { return size_; }
  /** Where the settings end and the list of tables starts, the tables in the order of the file, and what they are aligned to. */
  size_t settingsEnd() const { return settings_; }
  const std::vector<Tensor>& inOrder() const { return order_; }
  size_t step() const { return static_cast<size_t>(number("general.alignment", 32)); }

 private:
  uint8_t* base_ = nullptr;
  bool mapped_ = false;
  size_t size_ = 0, at_ = 0, settings_ = 0;
  std::unordered_map<std::string, double> numbers_;
  std::unordered_map<std::string, std::string_view> texts_;
  std::unordered_map<std::string, std::vector<std::string_view>> lists_;
  std::unordered_map<std::string, std::vector<int32_t>> counts_;
  std::unordered_map<std::string, Tensor> tensors_;
  std::vector<Tensor> order_;

  template <class T> T take() { T v; if (size_ - at_ < sizeof v) throw Short("the model file ends too early"); std::memcpy(&v, base_ + at_, sizeof v); at_ += sizeof v; return v; }
  std::string_view word() { const uint64_t n = take<uint64_t>(); if (n > size_ - at_) throw Short("the model file ends too early"); std::string_view s(reinterpret_cast<char*>(base_ + at_), n); at_ += n; return s; }
  double numeric(uint32_t type) {
    switch (type) {
      case 0: return take<uint8_t>();
      case 1: return take<int8_t>();
      case 2: return take<uint16_t>();
      case 3: return take<int16_t>();
      case 4: return take<uint32_t>();
      case 5: return take<int32_t>();
      case 6: return take<float>();
      case 7: return take<uint8_t>();
      case 10: return static_cast<double>(take<uint64_t>());
      case 11: return static_cast<double>(take<int64_t>());
      case 12: return take<double>();
      default: throw std::runtime_error("the model file holds a setting of an unknown kind");
    }
  }
  void read() {
    if (take<uint32_t>() != 0x46554747) throw std::runtime_error("this is not a model file");
    if (const uint32_t version = take<uint32_t>(); version < 2 || version > 3) throw std::runtime_error("the model file is of another version");
    const uint64_t tensors = take<uint64_t>(), settings = take<uint64_t>();
    for (uint64_t i = 0; i < settings; i++) {
      const std::string key(word());
      const uint32_t type = take<uint32_t>();
      if (type == 8) texts_[key] = word();
      else if (type == 9) {
        const uint32_t of = take<uint32_t>();
        const uint64_t n = take<uint64_t>();
        if (of == 8) { auto& list = lists_[key]; list.reserve(n); for (uint64_t k = 0; k < n; k++) list.push_back(word()); }
        else { auto& list = counts_[key]; list.reserve(n); for (uint64_t k = 0; k < n; k++) list.push_back(static_cast<int32_t>(numeric(of))); }
      } else numbers_[key] = numeric(type);
    }
    settings_ = at_;
    std::vector<std::pair<Tensor, uint64_t>> found;
    for (uint64_t i = 0; i < tensors; i++) {
      Tensor t;
      t.name = word();
      const uint32_t dims = take<uint32_t>();
      if (dims < 1 || dims > 4) throw std::runtime_error("the model file holds numbers of an unknown shape");
      t.rows = 1;
      for (uint32_t d = 0; d < dims; d++) { t.size.push_back(take<uint64_t>()); if (d == 0) t.cols = static_cast<int64_t>(t.size[0]); else t.rows *= static_cast<int64_t>(t.size[d]); }
      const uint32_t type = take<uint32_t>();
      const uint64_t offset = take<uint64_t>();
      if (type != 0 && type != 1 && type != 2 && type != 3 && type != 8 && type != 13 && type != 14) throw std::runtime_error("the model file holds " + t.name + " in a form this engine does not read");
      t.kind = static_cast<Kind>(type);
      if (type > 1 && t.cols % (type > 8 ? 256 : BLOCK)) throw std::runtime_error("the model file holds " + t.name + " in uneven blocks");
      found.emplace_back(t, offset);
    }
    const size_t start = (at_ + step() - 1) / step() * step();
    for (auto& [t, offset] : found) {
      t.at = start + offset;
      t.data = base_ + t.at;
      tensors_[t.name] = t;
      order_.push_back(t);
    }
  }
};

}  // namespace cubit
