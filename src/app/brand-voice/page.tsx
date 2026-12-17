"use client";

import * as React from "react";
import {
  Mic2,
  Plus,
  Sparkles,
  Trash2,
  Star,
  Loader2,
  Save,
  X,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Input,
  Label,
  Select,
  Textarea,
} from "@/components/ui/form-controls";
import { useToast } from "@/components/ui/toast";

interface BrandVoiceDTO {
  id: string;
  name: string;
  description: string;
  toneTags: string[];
  vocabularyDos: string[];
  vocabularyDonts: string[];
  sentenceRhythm: string;
  hookStyle: string;
  emojiPolicy: string;
  samplePosts: string[];
  isDefault: boolean;
  updatedAt: string;
}

function splitCsv(val: string): string[] {
  return val
    .split(/[,\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function BrandVoicePage() {
  const { notify } = useToast();
  const [voices, setVoices] = React.useState<BrandVoiceDTO[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [showForm, setShowForm] = React.useState(false);

  // Form fields
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [toneInput, setToneInput] = React.useState("");
  const [dosInput, setDosInput] = React.useState("");
  const [dontsInput, setDontsInput] = React.useState("");
  const [sentenceRhythm, setSentenceRhythm] = React.useState("");
  const [hookStyle, setHookStyle] = React.useState("");
  const [emojiPolicy, setEmojiPolicy] = React.useState<
    "none" | "minimal" | "expressive"
  >("minimal");
  const [samplesInput, setSamplesInput] = React.useState("");
  const [isDefault, setIsDefault] = React.useState(false);

  const [saving, setSaving] = React.useState(false);
  const [analyzing, setAnalyzing] = React.useState(false);

  const fetchVoices = React.useCallback(async () => {
    const res = await fetch("/api/brand-voices", { cache: "no-store" });
    const data = await res.json();
    return (data.brandVoices ?? []) as BrandVoiceDTO[];
  }, []);

  React.useEffect(() => {
    let active = true;
    fetchVoices()
      .then((list) => {
        if (active) setVoices(list);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchVoices]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setDescription("");
    setToneInput("");
    setDosInput("");
    setDontsInput("");
    setSentenceRhythm("");
    setHookStyle("");
    setEmojiPolicy("minimal");
    setSamplesInput("");
    setIsDefault(voices.length === 0);
  };

  const openNew = () => {
    resetForm();
    setShowForm(true);
  };

  const openEdit = (v: BrandVoiceDTO) => {
    setEditingId(v.id);
    setName(v.name);
    setDescription(v.description);
    setToneInput(v.toneTags.join(", "));
    setDosInput(v.vocabularyDos.join(", "));
    setDontsInput(v.vocabularyDonts.join(", "));
    setSentenceRhythm(v.sentenceRhythm);
    setHookStyle(v.hookStyle);
    setEmojiPolicy(
      (v.emojiPolicy as "none" | "minimal" | "expressive") || "minimal"
    );
    setSamplesInput(v.samplePosts.join("\n---\n"));
    setIsDefault(v.isDefault);
    setShowForm(true);
  };

  const parseSamplePosts = React.useCallback((raw: string): string[] => {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    const byDivider = trimmed
      .split(/\n\s*---+\s*\n/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 10);
    if (byDivider.length > 1) return byDivider;
    const byDoubleBreak = trimmed
      .split(/\n{2,}/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 10);
    return byDoubleBreak.length > 0 ? byDoubleBreak : [trimmed];
  }, []);

  const parsedSampleCount = React.useMemo(
    () => parseSamplePosts(samplesInput).length,
    [parseSamplePosts, samplesInput]
  );

  const handleAnalyzeSamples = async () => {
    const samples = parseSamplePosts(samplesInput);
    if (samples.length === 0) {
      notify({
        type: "error",
        title: "Chưa có bài mẫu",
        description:
          "Hãy dán ít nhất 1 bài viết mẫu vào ô Bài viết mẫu tham chiếu trước khi phân tích.",
      });
      return;
    }
    setAnalyzing(true);
    try {
      const res = await fetch("/api/brand-voices/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ samplePosts: samples }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Phân tích thất bại.");
      }
      const p = data.profile ?? {};
      if (p.suggestedName && !name) setName(String(p.suggestedName));
      if (p.description) setDescription(String(p.description));
      if (Array.isArray(p.toneTags)) setToneInput(p.toneTags.join(", "));
      if (Array.isArray(p.vocabularyDos))
        setDosInput(p.vocabularyDos.join(", "));
      if (Array.isArray(p.vocabularyDonts))
        setDontsInput(p.vocabularyDonts.join(", "));
      if (p.sentenceRhythm) setSentenceRhythm(String(p.sentenceRhythm));
      if (p.hookStyle) setHookStyle(String(p.hookStyle));
      if (
        p.emojiPolicy === "none" ||
        p.emojiPolicy === "minimal" ||
        p.emojiPolicy === "expressive"
      ) {
        setEmojiPolicy(p.emojiPolicy);
      }
      notify({
        type: "success",
        title: `Đã trích xuất giọng văn từ ${samples.length} bài thật`,
        description: `Model: ${data.providerUsed}. Hãy bấm Lưu Brand Voice để áp dụng vào AI Writer.`,
      });
    } catch (err) {
      notify({
        type: "error",
        title: "Không thể chạy AI phân tích giọng văn",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name,
        description,
        toneTags: splitCsv(toneInput),
        vocabularyDos: splitCsv(dosInput),
        vocabularyDonts: splitCsv(dontsInput),
        sentenceRhythm,
        hookStyle,
        emojiPolicy,
        samplePosts: parseSamplePosts(samplesInput),
        isDefault,
      };
      const url = editingId
        ? `/api/brand-voices/${editingId}`
        : "/api/brand-voices";
      const method = editingId ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Lưu Brand Voice thất bại.");

      notify({
        type: "success",
        title: editingId ? "Đã cập nhật Brand Voice" : "Đã tạo Brand Voice mới",
        description: data.brandVoice.name,
      });
      setShowForm(false);
      resetForm();
      setVoices(await fetchVoices());
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi lưu Brand Voice",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setSaving(false);
    }
  };

  const setDefaultVoice = async (id: string) => {
    const res = await fetch(`/api/brand-voices/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isDefault: true }),
    });
    if (res.ok) {
      setVoices(await fetchVoices());
      notify({ type: "success", title: "Đã đặt làm Brand Voice mặc định" });
    }
  };

  const deleteVoice = async (id: string) => {
    const res = await fetch(`/api/brand-voices/${id}`, { method: "DELETE" });
    if (res.ok) {
      setVoices((prev) => prev.filter((v) => v.id !== id));
      notify({ type: "info", title: "Đã xóa Brand Voice" });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Brand Voice Library
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Xây dựng và tái sử dụng nhiều phong cách giọng thương hiệu để AI Writer viết tự nhiên, sắc nét và không bị rập khuôn.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="font-mono">
            {voices.length} hồ sơ
          </Badge>
          <Button id="new-brand-voice-btn" size="sm" onClick={openNew}>
            <Plus className="h-3.5 w-3.5" />
            Tạo Brand Voice
          </Button>
        </div>
      </div>

      {showForm && (
        <Card className="border-zinc-300">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>
                {editingId ? "Chỉnh sửa Brand Voice" : "Tạo hồ sơ Brand Voice mới"}
              </CardTitle>
              <CardDescription>
                Dán bài viết mẫu để AI tự trích xuất đặc trưng giọng văn, hoặc nhập thủ công.
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowForm(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="bv-samples">
                    Bài viết thật tham chiếu (ngăn cách bằng dòng --- hoặc dòng trống · Đã nhận diện:{" "}
                    <span className="font-mono font-semibold text-zinc-950">
                      {parsedSampleCount} bài
                    </span>
                    )
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAnalyzeSamples}
                    disabled={analyzing}
                  >
                    {analyzing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    Trích xuất giọng văn bằng AI
                  </Button>
                </div>
                <Textarea
                  id="bv-samples"
                  rows={4}
                  value={samplesInput}
                  onChange={(e) => setSamplesInput(e.target.value)}
                  placeholder="Dán 1–3 bài Threads bạn tâm đắc nhất để AI học nhịp điệu và cách dùng từ..."
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="bv-name">Tên Brand Voice</Label>
                  <Input
                    id="bv-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="VD: Gen Z Chiêm Tinh Sâu Sắc / Founder Thực Chiến"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bv-emoji">Chính sách Emoji</Label>
                  <Select
                    id="bv-emoji"
                    value={emojiPolicy}
                    onChange={(e) =>
                      setEmojiPolicy(
                        e.target.value as "none" | "minimal" | "expressive"
                      )
                    }
                  >
                    <option value="none">Không dùng emoji</option>
                    <option value="minimal">Tối giản (1–2 emoji tinh tế)</option>
                    <option value="expressive">Biểu cảm tự nhiên kiểu Gen Z</option>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bv-desc">Mô tả tổng quan</Label>
                <Input
                  id="bv-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="VD: Thẳng thắn, giàu quan sát đời thường, nói ít hiểu nhiều, không giáo điều."
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="bv-tones">Sắc thái (phân tách bằng dấu phẩy)</Label>
                  <Input
                    id="bv-tones"
                    value={toneInput}
                    onChange={(e) => setToneInput(e.target.value)}
                    placeholder="Sắc sảo, Gần gũi, Đời thường, Tự tin"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bv-dos">Từ ngữ / Cách xưng hô ưu tiên</Label>
                  <Input
                    id="bv-dos"
                    value={dosInput}
                    onChange={(e) => setDosInput(e.target.value)}
                    placeholder="mình - bạn, thực tế là, góc nhìn nhỏ"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bv-donts">Từ cấm / Chống văn mẫu AI</Label>
                  <Input
                    id="bv-donts"
                    value={dontsInput}
                    onChange={(e) => setDontsInput(e.target.value)}
                    placeholder="trong thời đại 4.0, hãy cùng khám phá"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="bv-rhythm">Nhịp câu &amp; bố cục</Label>
                  <Input
                    id="bv-rhythm"
                    value={sentenceRhythm}
                    onChange={(e) => setSentenceRhythm(e.target.value)}
                    placeholder="VD: Câu ngắn 1–2 dòng, ngắt đoạn thoáng, kết bằng câu gợi suy ngẫm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="bv-hook">Phong cách Hook mở đầu</Label>
                  <Input
                    id="bv-hook"
                    value={hookStyle}
                    onChange={(e) => setHookStyle(e.target.value)}
                    placeholder="VD: Đưa nhận định ngược chiều hoặc đánh trúng nỗi đau thầm kín"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-stone-100 pt-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-700">
                  <input
                    type="checkbox"
                    checked={isDefault}
                    onChange={(e) => setIsDefault(e.target.checked)}
                    className="h-4 w-4 rounded accent-zinc-900"
                  />
                  Đặt làm Brand Voice mặc định cho AI Writer
                </label>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setShowForm(false)}
                  >
                    Hủy
                  </Button>
                  <Button id="save-brand-voice-btn" type="submit" disabled={saving}>
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    Lưu Brand Voice
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-44 animate-pulse rounded-xl border border-stone-200 bg-white"
            />
          ))}
        </div>
      ) : voices.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center">
            <Mic2 className="mx-auto h-7 w-7 text-zinc-400" />
            <p className="mt-2 text-sm font-medium text-zinc-900">
              Chưa có hồ sơ Brand Voice nào
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-zinc-500">
              Tạo Brand Voice đầu tiên để định hình giọng điệu riêng, loại bỏ từ
              ngữ AI sáo rỗng và tái sử dụng trên toàn bộ bài viết.
            </p>
            <Button className="mt-4" size="sm" onClick={openNew}>
              <Plus className="h-3.5 w-3.5" />
              Tạo Brand Voice đầu tiên
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {voices.map((voice) => (
            <Card key={voice.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <CardTitle>{voice.name}</CardTitle>
                      {voice.isDefault && (
                        <Badge variant="default">Mặc định</Badge>
                      )}
                    </div>
                    {voice.description && (
                      <CardDescription className="mt-1">
                        {voice.description}
                      </CardDescription>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {!voice.isDefault && (
                      <Button
                        variant="ghost"
                        size="sm"
                        title="Đặt làm mặc định"
                        onClick={() => setDefaultVoice(voice.id)}
                      >
                        <Star className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEdit(voice)}
                    >
                      Sửa
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteVoice(voice.id)}
                      className="text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {voice.toneTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {voice.toneTags.map((t) => (
                      <Badge key={t} variant="secondary">
                        {t}
                      </Badge>
                    ))}
                  </div>
                )}
                <div className="space-y-1 text-zinc-600">
                  {voice.hookStyle && (
                    <p>
                      <strong className="text-zinc-800">Hook:</strong>{" "}
                      {voice.hookStyle}
                    </p>
                  )}
                  {voice.sentenceRhythm && (
                    <p>
                      <strong className="text-zinc-800">Nhịp câu:</strong>{" "}
                      {voice.sentenceRhythm}
                    </p>
                  )}
                  {voice.vocabularyDonts.length > 0 && (
                    <p>
                      <strong className="text-zinc-800">Tránh dùng:</strong>{" "}
                      {voice.vocabularyDonts.join(", ")}
                    </p>
                  )}
                  <p className="text-zinc-400">
                    Emoji: {voice.emojiPolicy} · {voice.samplePosts.length} bài mẫu
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
