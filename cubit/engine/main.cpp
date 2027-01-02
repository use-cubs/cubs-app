// cubit <model file> [threads] [conversations] [folder to keep in what it has read]
// cubit settle <model file as it was downloaded, or - for what comes in> <model file to write>
//
// One Cubit's head. It is spoken to over standard input and answers on standard output, and does nothing else: no network, no
// files but the ones it is told to read or write. The program beside it (server.mjs) does the rest.
//
// A message is a line `<bytes> <what> <id> <numbers...>` and then that many bytes of text. Parts of a text are divided by the
// characters 30 and 31, which Unicode keeps for that; the program beside it takes them out of what people write.
//
//   in   talk <id> <heat> <most> <of> <again> <words> <which>   s…␟…␞u…␞a…␞u…   answer this conversation (which: 0 what it
//                                                               knows, 1 what it is practising, 2 as it came). What the system
//                                                               text has before its ␟ is the same in many conversations; it is read
//                                                               once and kept. Alone, without a u, it is only read
//        stop <id>                                                             stop talking or practising
//        load <id>                                              path or none   what it knows
//        learn <id> <steps> <each> <holds> <weight> <rate> <rank> <layers> <pace> <seed> <done> <enough>
//                                                               l system␟question␟answer ␞ h …    lessons, and talk to be held to;
//                                                               f path                            start from that, not from what it knows
//        pace <id> <pace>                                       how much of one processor practising may use; 0 is rest
//        keep <id>                                              path           write down what it practised, also in the middle
//        off <id> <which>                                       system␟question␟answer      how far off it is
//   out  ready, word <id>, end <id> <why> <read> <known> <said> <ms> <ms>, step <id> <step> <steps> <off> <moved> <ms>,
//        done <id> <number>, trouble <id>
#include <condition_variable>
#include <csignal>
#include <cstdio>
#include <deque>
#include <iostream>
#include <list>
#include <mutex>
#include <numeric>
#include <sstream>

#include "learn.h"
#include "settle.h"
#include "words.h"

using namespace cubit;
using Time = std::chrono::steady_clock;
static double ms(Time::time_point since) { return std::chrono::duration<double, std::milli>(Time::now() - since).count(); }

struct Message { std::string what, text; long id = 0; std::vector<double> numbers; double number(size_t i, double otherwise) const { return i < numbers.size() ? numbers[i] : otherwise; } };

/** What comes in, read by a thread of its own so that a word to stop is heard at once. */
class Post {
 public:
  Post() : thread_([this] { read(); }) { thread_.detach(); }
  Message take() { std::unique_lock lock(mutex_); more_.wait(lock, [&] { return !list_.empty(); }); return pop(); }
  bool take(Message& m) { std::lock_guard lock(mutex_); if (list_.empty()) return false; m = pop(); return true; }
  /** Waits that long, or until somebody says something. */
  void wait(double milliseconds) { std::unique_lock lock(mutex_); more_.wait_for(lock, std::chrono::duration<double, std::milli>(milliseconds), [&] { return !list_.empty(); }); }
  bool stopped(long id) { std::lock_guard lock(mutex_); for (auto it = list_.begin(); it != list_.end(); ++it) if (it->what == "stop" && it->id == id) { list_.erase(it); return true; } return false; }
  bool waiting() { std::lock_guard lock(mutex_); return !list_.empty(); }

 private:
  std::mutex mutex_;
  std::condition_variable more_;
  std::deque<Message> list_;
  std::thread thread_;
  Message pop() { Message m = std::move(list_.front()); list_.pop_front(); return m; }
  void read() {
    for (std::string line; std::getline(std::cin, line);) {
      std::istringstream in(line);
      size_t bytes = 0;
      Message m;
      if (!(in >> bytes >> m.what >> m.id) || bytes > 64u << 20) break;
      for (double n; in >> n;) m.numbers.push_back(n);
      m.text.resize(bytes);
      if (bytes && !std::cin.read(m.text.data(), static_cast<std::streamsize>(bytes))) break;
      std::lock_guard lock(mutex_);
      list_.push_back(std::move(m));
      more_.notify_all();
    }
    std::_Exit(0);  // whoever it worked for is gone
  }
};
static void tell(const std::string& head, std::string_view text = "") { std::cout << text.size() << ' ' << head << '\n' << text << std::flush; }
static std::vector<std::string> split(const std::string& s, char by) { std::vector<std::string> out; size_t at = 0; for (;;) { const size_t end = s.find(by, at); out.push_back(s.substr(at, end - at)); if (end == std::string::npos) return out; at = end + 1; } }

/* ── what it learned, as a file ── */
static void write(const Learned& l, const Model& model, const std::string& path) {
  const std::string half = path + ".new";
  FILE* f = fopen(half.c_str(), "wb");
  if (!f) throw std::runtime_error("what it learned could not be written down");
  fprintf(f, "CUBIT 1 %d %d %d %zu %g\n", model.shape.width, model.shape.layers, l.rank, l.layers.size(), static_cast<double>(l.scale));
  std::vector<uint16_t> small;
  const auto put = [&](const std::vector<float>& x) { small.assign((x.size() + 7) / 8 * 8, 0); toHalf(x.data(), small.data(), static_cast<int>(x.size())); fwrite(small.data(), 2, x.size(), f); };
  for (const auto& layer : l.layers) for (const auto& thin : layer) { put(thin.down); put(thin.up); }
  const bool ok = fflush(f) == 0 && !ferror(f) && fsync(fileno(f)) == 0;
  fclose(f);
  if (!ok || rename(half.c_str(), path.c_str()) != 0) { remove(half.c_str()); throw std::runtime_error("what it learned could not be written down"); }
}
static Learned open(const Model& model, const std::string& path) {
  FILE* f = fopen(path.c_str(), "rb");
  if (!f) throw std::runtime_error("what it learned is not there");
  int width = 0, deep = 0, rank = 0;
  size_t layers = 0;
  float scale = 0;
  Learned l;
  const auto wrong = [&] { fclose(f); throw std::runtime_error("that file does not belong to this model"); };
  if (fscanf(f, "CUBIT 1 %d %d %d %zu %g", &width, &deep, &rank, &layers, &scale) != 5 || fgetc(f) != '\n' || width != model.shape.width || deep != model.shape.layers || rank < 1 || rank > 64 || layers < 1 || layers > static_cast<size_t>(deep) || !(scale > 0 && scale < 100)) wrong();
  l = beginner(model, rank, deep - static_cast<int>(layers), scale);
  std::vector<uint8_t> small;
  const auto get = [&](std::vector<float>& x) { small.resize(x.size() * 2); if (fread(small.data(), 2, x.size(), f) != x.size()) wrong(); for (size_t i = 0; i < x.size(); i++) { x[i] = half(small.data() + 2 * i); if (!std::isfinite(x[i])) wrong(); } };
  for (auto& layer : l.layers) for (auto& thin : layer) { get(thin.down); get(thin.up); }
  if (fgetc(f) != EOF) wrong();
  fclose(f);
  return l;
}

/** A number that stands for exactly these bytes. */
static uint64_t print(const void* data, size_t n, uint64_t h = 0xcbf29ce484222325) { const auto* p = static_cast<const uint8_t*>(data); for (size_t i = 0; i < n; i++) h = (h ^ p[i]) * 0x100000001b3; return h; }
static uint64_t print(const Learned& l) { uint64_t h = 1; for (const auto& layer : l.layers) for (const auto& thin : layer) { h = print(thin.down.data(), thin.down.size() * 4, h); h = print(thin.up.data(), thin.up.size() * 4, h); } return l.rank ? h : 0; }

class Head {
 public:
  Head(const std::string& path, int threads, int conversations, std::string folder) : folder_(std::move(folder)), crew_(threads), model_(path), study_(path), words_(model_.file), scores_(model_.shape.words) {
    for (int i = 0; i < conversations; i++) talks_.emplace_back(model_.shape);
    start_ = words_.mark("<|im_start|>"); end_ = words_.mark("<|im_end|>"); think_ = words_.mark("<think>"); thought_ = words_.mark("</think>");
    if (start_ < 0 || end_ < 0 || think_ < 0 || thought_ < 0) throw std::runtime_error("the model has no marks for a conversation");
    model_.hasty = study_.hasty = true;
    study_.between = [this] { breathe(); };
    std::ostringstream s;
    s << "ready 0 " << model_.shape.layers << ' ' << model_.shape.width << ' ' << ROOM << ' ' << threads;
    tell(s.str());
  }
  void live() { for (;;) answer(post_.take()); }

 private:
  static constexpr int ROOM = 8192;
  /** One conversation that is remembered, with the places it can go back to. */
  struct Talk { explicit Talk(const Shape& s) : memory(s, ROOM) {} Memory memory; Memory::Place system, turn; std::vector<int> systemIds, turnIds; const void* with = nullptr; long version = 0; uint64_t used = 0; };
  std::string folder_;
  Crew crew_;
  Model model_, study_;  // the same file; two, so that it can talk in the middle of practising
  Words words_;
  Post post_;
  std::vector<float> scores_;
  std::list<Talk> talks_;
  Learned knows_, practises_;
  long version_ = 0, practiseVersion_ = 0;
  uint64_t print_ = 0;
  uint64_t clock_ = 0;
  int start_, end_, think_, thought_;
  std::mt19937 luck_{std::random_device{}()};
  // while it practises
  long learning_ = 0;
  double pace_ = 1;
  bool inside_ = false, halt_ = false;
  double spent_ = 0;
  struct Halt {};

  void put(std::vector<int>& ids, std::string_view text) const { const auto more = words_.read(text); ids.insert(ids.end(), more.begin(), more.end()); }
  void turn(std::vector<int>& ids, const char* who, std::string_view text) const { ids.push_back(start_); put(ids, std::string(who) + "\n"); put(ids, text); ids.push_back(end_); put(ids, "\n"); }
  void open(std::vector<int>& ids) const { ids.push_back(start_); put(ids, "assistant\n"); ids.push_back(think_); put(ids, "\n\n"); ids.push_back(thought_); put(ids, "\n\n"); }

  void answer(const Message& m) {
    try {
      if (m.what == "talk") talk(m);
      else if (m.what == "load") { knows_ = m.text.empty() ? Learned{} : ::open(model_, m.text); print_ = print(knows_); version_++; done(m); }
      else if (m.what == "learn") learn(m);
      else if (m.what == "keep") { if (!practises_.rank) throw std::runtime_error("there is nothing to write down"); write(practises_, model_, m.text); done(m); }
      else if (m.what == "off") { Lesson l = lesson(m.text); Learned none = beginner(study_, 1, study_.shape.layers - 1, 1); const Learned& with = which(static_cast<int>(m.number(0, 0))); Learned copy = with.rank ? with : none; l.lasting = l.front == 0; Student s(crew_, study_, copy, folder_); done(m, s.study(l, 0)); }
    } catch (const std::exception& e) { tell("trouble " + std::to_string(m.id), e.what()); }
  }
  static void done(const Message& m, double number = 0) { std::ostringstream s; s << "done " << m.id << ' ' << number; tell(s.str()); }
  const Learned& which(int i) const { static const Learned none; return i == 2 ? none : i == 1 && practises_.rank ? practises_ : knows_; }

  /* What stands in front of every conversation takes longest to read, and seldom changes. So where it ends is kept in a file, and
     read on from there after a new start, or when something was added to it. */
  struct Kept { char what[8] = {'C', 'U', 'B', 'I', 'T', 'R', 'D', '1'}; uint64_t model = 0, learned = 0, words = 0; };
  void remember(const Talk& t) const {
    if (folder_.empty()) return;
    const std::string path = folder_ + "/notebook", half = path + ".new";
    FILE* f = fopen(half.c_str(), "wb");
    if (!f) return;
    Kept k;
    k.model = model_.file.size(); k.learned = print_; k.words = t.memory.ids.size();
    const bool ok = fwrite(&k, sizeof k, 1, f) == 1 && t.memory.write(f);
    if (fclose(f) != 0 || !ok || rename(half.c_str(), path.c_str()) != 0) ::remove(half.c_str());
  }
  Talk* recall(const std::vector<int>& ids) {
    if (folder_.empty()) return nullptr;
    FILE* f = fopen((folder_ + "/notebook").c_str(), "rb");
    if (!f) return nullptr;
    Kept k;
    const Kept right;
    std::vector<int> words;
    Talk* t = nullptr;
    if (fread(&k, sizeof k, 1, f) == 1 && std::memcmp(k.what, right.what, sizeof k.what) == 0 && k.model == model_.file.size() && k.learned == print_ && k.words < ids.size()) {
      words.resize(k.words);
      if (fread(words.data(), sizeof(int), words.size(), f) == words.size() && std::equal(words.begin(), words.end(), ids.begin())) {
        t = oldest();
        t->systemIds = words; t->turnIds.clear(); t->version = version_ + 1;
        if (t->memory.read(f, std::move(words))) t->memory.keep(t->system); else { t->systemIds.clear(); t->version = 0; t = nullptr; }
      }
    }
    fclose(f);
    return t;
  }
  Talk* oldest() { return &*std::min_element(talks_.begin(), talks_.end(), [](const Talk& a, const Talk& b) { return a.used < b.used; }); }

  void talk(const Message& m) {
    const Taste taste{static_cast<float>(m.number(0, 0.7)), static_cast<float>(m.number(1, 0.8)), static_cast<float>(m.number(3, 1.05)), static_cast<int>(m.number(2, 20))};
    const int limit = std::clamp(static_cast<int>(m.number(4, 300)), 1, 2000), kind = static_cast<int>(m.number(5, 0));
    const Learned& learned = which(kind);
    const long version = kind == 1 ? -practiseVersion_ : kind == 2 ? 0 : version_ + 1;
    // the conversation as the model reads it, and where its system text and its last turn end
    std::vector<int> ids;
    size_t system = 0, before = 0;
    const auto parts = split(m.text, 30);
    for (const auto& part : parts) {
      if (part.empty()) continue;
      const std::string_view text = std::string_view(part).substr(1);
      if (&part == &parts.back()) before = ids.size();
      if (part[0] == 's') {  // the place is before the end mark, so that a longer one goes on from here
        const size_t cut = std::min(text.find('\x1f'), text.size());
        ids.push_back(start_); put(ids, "system\n"); put(ids, text.substr(0, cut));
        system = ids.size();
        if (cut < text.size()) put(ids, text.substr(cut + 1));
        ids.push_back(end_); put(ids, "\n");
      } else if (part[0] == 'u') turn(ids, "user", text);
      else { open(ids); put(ids, text); ids.push_back(end_); put(ids, "\n"); }
    }
    const bool only = parts.size() == 1 && system > 0;
    if (only) ids.resize(system + 1);  // one more, for what comes after the place
    else open(ids);
    if (static_cast<int>(ids.size()) + 64 > ROOM) throw std::runtime_error("this conversation is too long");
    // go on from the longest beginning that was read before
    Talk* best = nullptr;
    int known = 0, from = 0;
    const auto begins = [&](const std::vector<int>& with) { return !with.empty() && with.size() < ids.size() && std::equal(with.begin(), with.end(), ids.begin()); };
    const auto holds = [&](const Talk& t, const std::vector<int>& with) { return t.memory.ids.size() >= with.size() && std::equal(with.begin(), with.end(), t.memory.ids.begin()); };
    for (auto& t : talks_) if (t.version == version) {
      if (begins(t.memory.ids) && static_cast<int>(t.memory.ids.size()) > known) { best = &t; known = t.memory.length(); from = 0; }
      if (begins(t.turnIds) && holds(t, t.turnIds) && static_cast<int>(t.turnIds.size()) > known) { best = &t; known = static_cast<int>(t.turnIds.size()); from = 1; }
      if (begins(t.systemIds) && holds(t, t.systemIds) && static_cast<int>(t.systemIds.size()) > known) { best = &t; known = static_cast<int>(t.systemIds.size()); from = 2; }
    }
    if (!best && kind == 0 && system > 64 && (best = recall(ids))) { known = best->memory.length(); from = 2; }
    if (!best) best = oldest();  // somebody else's conversation is not written over while there is an older one
    Talk& t = *best;
    t.used = ++clock_;
    if (known == 0) { t.memory.clear(); t.systemIds.clear(); t.turnIds.clear(); t.version = version; }
    else if (from == 1) t.memory.back(t.turn);
    else if (from == 2) t.memory.back(t.system);
    const auto began = Time::now();
    const auto read = [&](size_t to) { const size_t at = t.memory.ids.size(); if (to > at) model_.next(crew_, t.memory, &learned, ids.data() + at, static_cast<int>(to - at), to == ids.size() ? scores_.data() : nullptr); };
    if (system > t.memory.ids.size()) { read(system); t.memory.keep(t.system); t.systemIds = t.memory.ids; if (kind == 0 && system > 64) remember(t); }
    if (only) { std::ostringstream s; s << "end " << m.id << " read " << system << ' ' << known << " 0 " << static_cast<long>(ms(began)) << " 0 0"; tell(s.str()); return; }
    if (before > t.memory.ids.size()) { read(before); t.memory.keep(t.turn); t.turnIds = t.memory.ids; }
    read(ids.size());
    const double reading = ms(began);
    const auto wrote = Time::now();
    std::string rest;
    const char* why = "length";
    std::vector<int> recent;
    int said = 0, chosen = 0;
    double off = 0;
    for (; said < limit && t.memory.length() + 1 < ROOM; said++) {
      const int id = choose(scores_.data(), model_.shape.words, taste, luck_, recent);
      off += surprise(scores_.data(), model_.shape.words, id);
      chosen++;
      if (words_.isMark(id)) { why = "end"; break; }
      recent.push_back(id);
      if (recent.size() > 64) recent.erase(recent.begin());
      rest += words_.piece(id);
      if (const size_t whole = complete(rest)) { tell("word " + std::to_string(m.id), std::string_view(rest).substr(0, whole)); rest.erase(0, whole); }
      if (post_.stopped(m.id)) { why = "stop"; break; }
      model_.next(crew_, t.memory, &learned, &id, 1, scores_.data());
    }
    std::ostringstream s;
    s << "end " << m.id << ' ' << why << ' ' << ids.size() << ' ' << known << ' ' << said << ' ' << static_cast<long>(reading) << ' ' << static_cast<long>(ms(wrote)) << ' ' << off / std::max(1, chosen);
    tell(s.str());
  }
  /** How much of the text ends with a whole character. */
  static size_t complete(const std::string& s) {
    size_t i = s.size();
    for (int back = 0; back < 4 && i > 0; back++) {
      const auto c = static_cast<uint8_t>(s[--i]);
      if (c < 0x80) return s.size();
      if (c >= 0xC0) return static_cast<size_t>(c >= 0xF0 ? 4 : c >= 0xE0 ? 3 : 2) <= s.size() - i ? s.size() : i;
    }
    return s.size();
  }

  Lesson lesson(const std::string& text) const {
    const auto f = split(text, 31);
    if (f.size() != 3) throw std::runtime_error("that lesson could not be read");
    Lesson l;
    if (!f[0].empty()) turn(l.ids, "system", f[0]);
    l.front = static_cast<int>(l.ids.size());
    turn(l.ids, "user", f[1]);
    open(l.ids);
    l.answer = static_cast<int>(l.ids.size());
    put(l.ids, f[2]);
    l.ids.push_back(end_);
    return l;
  }

  void learn(const Message& m) {
    const int steps = std::clamp(static_cast<int>(m.number(0, 20)), 1, 5000), each = std::clamp(static_cast<int>(m.number(1, 4)), 1, 32), holds = std::clamp(static_cast<int>(m.number(2, 4)), 0, 32);
    const float weight = static_cast<float>(m.number(3, 10)), rate = static_cast<float>(m.number(4, 1e-3));
    const int rank = std::clamp(static_cast<int>(m.number(5, 8)), 1, 64), layers = std::clamp(static_cast<int>(m.number(6, 8)), 1, study_.shape.layers);
    pace_ = m.number(7, 1);
    std::mt19937 luck(static_cast<uint32_t>(m.number(8, 1)));
    const int first = std::clamp(static_cast<int>(m.number(9, 0)), 0, steps - 1);
    const float enough = static_cast<float>(m.number(10, 0));  // how far off a whole round may be on average to stop before the last step
    std::vector<Lesson> lessons, talk;
    Learned begun;
    for (const auto& part : split(m.text, 30)) if (!part.empty()) { if (part[0] == 'f') begun = ::open(study_, part.substr(1)); else { auto& list = part[0] == 'h' ? talk : lessons; list.push_back(lesson(part.substr(1))); list.back().lasting = part[0] == 'h'; } }
    if (lessons.empty()) throw std::runtime_error("there is nothing to practise");
    const auto fits = [&](const Learned& l) { return l.rank == rank && static_cast<int>(l.layers.size()) == layers; };
    practises_ = fits(begun) ? begun : fits(knows_) ? knows_ : beginner(study_, rank, study_.shape.layers - layers, 16.0f / static_cast<float>(rank));
    practiseVersion_++;
    Student student(crew_, study_, practises_, folder_);
    std::vector<size_t> order, orderTalk;
    const auto pick = [&](std::vector<size_t>& from, size_t n) { if (from.empty()) { for (size_t k = 0; k < n; k++) from.push_back(k); std::shuffle(from.begin(), from.end(), luck); } const size_t i = from.back(); from.pop_back(); return i; };
    learning_ = m.id;
    halt_ = false;
    spent_ = processor();
    const auto began = Time::now();
    const size_t round = (lessons.size() + each - 1) / each;
    std::deque<float> last;
    try {
      for (int s = first; s < steps; s++) {
        float off = 0, moved = 0;
        for (int i = 0; i < each; i++) off += student.study(lessons[pick(order, lessons.size())], 1 / static_cast<float>(each)) / static_cast<float>(each);
        for (int i = 0; i < holds && !talk.empty(); i++) moved += student.hold(talk[pick(orderTalk, talk.size())], weight / static_cast<float>(holds)) / static_cast<float>(holds);
        const float warm = std::min(1.0f, static_cast<float>(s - first + 1) / 4.0f), cool = 0.1f + 0.45f * (1 + std::cos(3.14159f * static_cast<float>(s) / static_cast<float>(steps)));
        student.step(rate * warm * cool);
        practiseVersion_++;
        std::ostringstream t;
        t << "step " << m.id << ' ' << s + 1 << ' ' << steps << ' ' << off << ' ' << moved << ' ' << static_cast<long>(ms(began));
        tell(t.str());
        last.push_back(off);
        if (last.size() > round) last.pop_front();
        if (last.size() == round && std::accumulate(last.begin(), last.end(), 0.0f) < enough * static_cast<float>(round)) break;
      }
    } catch (const Halt&) { learning_ = 0; practises_ = Learned{}; tell("trouble " + std::to_string(m.id), "stopped"); return; }
    learning_ = 0;
    done(m);
  }

  static double processor() { timespec t; clock_gettime(CLOCK_PROCESS_CPUTIME_ID, &t); return static_cast<double>(t.tv_sec) * 1000 + static_cast<double>(t.tv_nsec) * 1e-6; }
  /** Between two layers of practising: somebody who speaks is answered first, and a gentle pace is kept. */
  void breathe() {
    if (!learning_ || inside_) return;
    inside_ = true;
    const double used = processor() - spent_;
    const auto began = Time::now();
    for (;;) {
      if (post_.stopped(learning_)) halt_ = true;
      Message m;
      if (!halt_ && post_.take(m)) {
        if (m.what == "talk" || m.what == "keep") answer(m);
        else if (m.what == "pace") { if (m.id == learning_) pace_ = m.number(0, 1); }
        else if (m.what != "stop") tell("trouble " + std::to_string(m.id), "it is practising");
        else if (m.id == learning_) halt_ = true;
        continue;
      }
      const double left = pace_ <= 0 ? 60000 : pace_ >= crew_.size() ? 0 : used / pace_ - used / crew_.size() - ms(began);
      if (halt_ || left <= 0) break;
      post_.wait(std::min(left, 1000.0));
    }
    spent_ = processor();
    inside_ = false;
    if (halt_) throw Halt{};
  }
};

int main(int argc, char** argv) {
  if (!__builtin_cpu_supports("avx2") || !__builtin_cpu_supports("fma") || !__builtin_cpu_supports("f16c")) { tell("trouble 0", "this computer's processor is too old for it"); return 2; }
  if (argc < 2) { fprintf(stderr, "cubit <model file> [threads] [conversations]\n"); return 2; }
  signal(SIGPIPE, SIG_DFL);
  try {
    if (argc == 4 && std::string(argv[1]) == "settle") { settle(argv[2], argv[3]); return 0; }
    Head head(argv[1], argc > 2 ? std::max(1, atoi(argv[2])) : static_cast<int>(std::max(1u, std::thread::hardware_concurrency())), argc > 3 ? std::clamp(atoi(argv[3]), 1, 16) : 2, argc > 4 ? argv[4] : "");
    head.live();
  } catch (const std::exception& e) { tell("trouble 0", e.what()); return 1; }
}
