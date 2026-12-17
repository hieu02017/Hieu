import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authErrorResponse, requireAuth } from "@/lib/auth";
import {
  AINotConfiguredError,
  extractJsonObject,
  resolveActiveAIProvider,
} from "@/lib/ai/resolve-provider";

const analyzeSchema = z.object({
  samplePosts: z
    .array(z.string().trim().min(10))
    .min(1, "Vui lòng cung cấp ít nhất 1 bài viết mẫu"),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = analyzeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Cần ít nhất 1 bài mẫu có tối thiểu 10 ký tự." },
        { status: 400 }
      );
    }

    const { workspace } = await requireAuth();
    const ai = await resolveActiveAIProvider(workspace.id);

    const res = await ai.adapter.generate({
      systemPrompt: `Bạn là chuyên gia phân tích dấu vân tay ngôn ngữ (Forensic Writing Style Analyst) chuyên mổ xẻ văn phong thật của người viết trên mạng xã hội Việt Nam.

MỤC TIÊU: Trích xuất ĐẶC TRƯNG CỤ THỂ, ĐO ĐƯỢC từ các bài viết thật — TUYỆT ĐỐI KHÔNG dùng tính từ marketing sáo rỗng kiểu "sắc sảo, truyền cảm hứng, giàu cảm xúc, chuyên nghiệp".

Hãy quan sát thật kỹ:
1. Cách xưng hô chính xác trong bài (VD: "tôi - mọi người", "mình - bạn", "tui - mấy ông", hay không xưng hô).
2. Độ dài câu trung bình, cách ngắt dòng, viết hoa/viết thường, thói quen dùng dấu câu (có dùng dấu chấm hết câu không? có dùng "..." hay không?).
3. Các từ/cụm từ cửa miệng xuất hiện nguyên văn trong bài mẫu.
4. Mức độ thẳng thắn, thực dụng, bình dân hay chuyên môn; tác giả có hay đưa ví dụ thực tế / số liệu / trải nghiệm cá nhân không?
5. Cách mở đầu câu 1 và cách kết bài (kết cụt gọn, kết bằng 1 câu chốt thực tế, hay bỏ lửng?).
6. Những kiểu câu "mùi AI" hoàn toàn trái ngược với giọng tác giả để đưa vào danh sách từ cấm.

Trả về DUY NHẤT một JSON object hợp lệ:
{
  "suggestedName": "Tên gọi cụ thể mô tả đúng chất giọng (VD: Thẳng thắn thực chiến kiểu đời thường)",
  "description": "Mô tả cụ thể 2 câu về cách tác giả nói chuyện, cách xưng hô và mức độ thực dụng — không dùng từ hoa mỹ",
  "toneTags": ["cách xưng hô cụ thể", "mức độ thẳng/mềm", "độ thực dụng", "nhịp cảm xúc"],
  "vocabularyDos": ["trích 5-8 từ/cụm từ/cách xưng hô CÓ THẬT trong bài mẫu"],
  "vocabularyDonts": ["Không phải... mà là...", "hành trình", "chữa lành", "hãy nhớ rằng", "trong cuộc sống", "dấu gạch ngang dài —", "câu hỏi kêu gọi comment cuối bài"],
  "sentenceRhythm": "Mô tả chính xác số chữ/câu, cách xuống dòng, thói quen dùng dấu chấm/phẩy/viết thường từ bài mẫu",
  "hookStyle": "Mô tả đúng cách tác giả mở câu đầu tiên trong bài mẫu (không bịa kiểu hook marketing)",
  "emojiPolicy": "none | minimal | expressive"
}`,
      userPrompt: `Phân tích kỹ ${parsed.data.samplePosts.length} bài viết thật dưới đây của tác giả:\n\n${parsed.data.samplePosts
        .map((p, i) => `--- Bài thật #${i + 1} ---\n${p}`)
        .join("\n\n")}`,
      temperature: 0.25,
      jsonMode: ai.provider !== "anthropic",
    });

    const profile = extractJsonObject<Record<string, unknown>>(res.content);
    return NextResponse.json({
      profile,
      providerUsed: `${ai.provider}/${ai.model}`,
    });
  } catch (error) {
    const authRes = authErrorResponse(error);
    if (authRes) return authRes;
    if (error instanceof AINotConfiguredError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: 412 }
      );
    }
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể phân tích giọng thương hiệu.",
      },
      { status: 500 }
    );
  }
}
