import type { BrandVoice } from "@/db/schema";

/**
 * Core rules to strip "ChatGPT / LinkedIn Copywriter" tone from Vietnamese Threads posts
 * and force grounded, practical, human-sounding writing.
 */
export const VIETNAMESE_ANTI_AI_SLOP_RULES = `LUẬT CHỐNG VĂN PHONG AI & TĂNG TÍNH THỰC DỤNG (BẮT BUỘC TUÂN THỦ 100%):
1. TUYỆT ĐỐI KHÔNG VIẾT KIỂU COPYWRITER / BÀI PR / SÁCH SELF-HELP:
   - Cấm cấu trúc đối lập công thức kiểu AI: "Không phải A, mà là B", "Không chỉ A mà còn B", "Đừng chỉ A, hãy B", "Sự thật là...", "Thực tế phũ phàng là...".
   - Cấm mở đầu/kết thúc giáo điều: "Trong cuộc sống...", "Đôi khi chúng ta...", "Hãy nhớ rằng...", "Cuối cùng thì...", "Điều quan trọng nhất là...", "Và đó chính là...", "Bạn có đồng ý không? Hãy bình luận bên dưới nhé!".
   - Cấm từ sến/trừu tượng rỗng: "hành trình", "chữa lành", "giá trị cốt lõi", "thức tỉnh", "bước ngoặt", "chạm đến trái tim", "tư duy đột phá", "phiên bản tốt nhất của chính mình", "cánh cửa mới", "lan tỏa năng lượng" (trừ khi bài mẫu của tác giả thực sự dùng).
   - Cấm lạm dụng dấu gạch ngang dài "—", dấu chấm than "!", hoặc viết kiểu liệt kê 3 vế song song đều tăm tắp.
2. BẮT BUỘC THỰC DỤNG — NÓI THẲNG VÀO VIỆC THẬT:
   - Phải có ít nhất 1 chi tiết đời thực, tình huống cụ thể, hành vi quan sát được, con số hoặc cách làm áp dụng được ngay.
   - Cắt sạch câu rào đón mở bài và câu rút ra bài học thừa thãi ở cuối bài. Vào thẳng vấn đề ở dòng 1, hết ý thì dừng gọn — giống cách người thật gõ Threads trên điện thoại.
   - Mỗi câu chỉ mang 1 ý rõ ràng. Viết như đang nhắn tin hoặc nói chuyện thẳng thắn với người quen, không viết như bài luận.`;

export function buildBrandVoiceFewShotBlock(voice: BrandVoice | null): string {
  if (!voice) {
    return `GIỌNG VĂN MẶC ĐỊNH:
Viết như một người thật dùng Threads chia sẻ kinh nghiệm & quan sát thực tế: thẳng thắn, đời thường, không màu mè, không lên lớp, không kêu gọi tương tác gượng ép.`;
  }

  const samples = Array.isArray(voice.samplePosts)
    ? voice.samplePosts.map((s) => s.trim()).filter(Boolean).slice(0, 10)
    : [];

  const parts: string[] = [
    `NHẬP VAI ĐÚNG TÁC GIẢ CỦA HỒ SƠ BRAND VOICE "${voice.name}" (ƯU TIÊN SỐ 1 — QUAN TRỌNG HƠN MỌI QUY TẮC CHUNG):`,
    `- Nếu các bài thật dưới đây có viết tắt (VD: mng, nyc, ko, đc, rùi, nha, hen), có cười kiểu =)))) / :)))), có IN HOA tiêu đề, hoặc dùng emoji đặc trưng thì BẮT CHƯỚC Y HỆT ĐỘ TỰ NHIÊN ĐÓ — KHÔNG "làm lịch sự hóa" hay biến thành văn báo chí!`,
    voice.description ? `- Bản chất giọng văn: ${voice.description}` : "",
    voice.toneTags.length > 0
      ? `- Sắc thái & cách xưng hô: ${voice.toneTags.join(", ")}`
      : "",
    voice.vocabularyDos.length > 0
      ? `- Từ ngữ, cách xưng hô, cụm cửa miệng NÊN DÙNG: ${voice.vocabularyDos.join(", ")}`
      : "",
    voice.vocabularyDonts.length > 0
      ? `- TỪ CẤM (TUYỆT ĐỐI KHÔNG XUẤT HIỆN): ${voice.vocabularyDonts.join(", ")}`
      : "",
    voice.sentenceRhythm
      ? `- Nhịp câu, dấu câu & cách xuống dòng: ${voice.sentenceRhythm}`
      : "",
    voice.hookStyle
      ? `- Cách mở bài đúng gu tác giả: ${voice.hookStyle}`
      : "",
    `- Quy tắc Emoji: ${
      voice.emojiPolicy === "none"
        ? "TUYỆT ĐỐI KHÔNG dùng bất kỳ emoji nào."
        : voice.emojiPolicy === "minimal"
          ? "Tối đa 0-1 emoji nếu thật sự tự nhiên, ưu tiên không dùng."
          : "Dùng emoji tự nhiên đúng kiểu các bài mẫu, không rải đầu mỗi dòng."
    }`,
  ].filter(Boolean);

  if (samples.length > 0) {
    parts.push(
      `\n=== BÀI VIẾT THẬT CỦA TÁC GIẢ (NGUỒN CHUẨN SỐ 1 — BẮT CHƯỚC Y HỆT VĂN PHONG NÀY) ===\nHãy soi kỹ cách tác giả xưng hô, độ dài câu, cách ngắt dòng, mức độ thẳng thắn/đời thường và dấu câu trong các bài thật dưới đây. Bài bạn viết ra phải đọc giống hệt cùng 1 người viết, KHÔNG sao chép lại nội dung cũ nhưng giữ nguyên "chất giọng":\n${samples
        .map((s, idx) => `--- Bài thật #${idx + 1} ---\n${s}`)
        .join("\n\n")}\n=== HẾT BÀI MẪU ===`
    );
  }

  return parts.join("\n");
}
