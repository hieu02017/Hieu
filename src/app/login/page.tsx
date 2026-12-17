"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Heart, Lock, ShieldCheck, Loader2, UserPlus, LogIn } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/form-controls";
import { useToast } from "@/components/ui/toast";

export default function LoginPage() {
  const router = useRouter();
  const { notify } = useToast();

  const [checking, setChecking] = React.useState(true);
  const [initialized, setInitialized] = React.useState(true);

  const [username, setUsername] = React.useState("");
  const [displayName, setDisplayName] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data.user) {
          router.replace("/");
          return;
        }
        setInitialized(Boolean(data.initialized));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const endpoint = initialized ? "/api/auth/login" : "/api/auth/setup";
      const payload = initialized
        ? { username, password }
        : { username, displayName, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Xác thực thất bại.");
      }

      notify({
        type: "success",
        title: initialized
          ? `Xin chào ${data.user.displayName}`
          : "Đã khởi tạo tài khoản Admin thành công",
        description: "Đang chuyển vào bảng điều khiển...",
      });
      router.replace("/");
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Đã xảy ra lỗi.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAFAF9] px-4 py-12">
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-pink-50 border border-pink-200 shadow-sm">
          <Heart className="h-5 w-5 fill-pink-500 text-pink-500" />
        </div>
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-950">
            LOVELOCK Studio
          </h1>
          <p className="text-xs text-zinc-500">
            Quản lý Đăng bài Đa kênh &amp; Tiến độ Task
          </p>
        </div>
      </div>

      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            {initialized ? (
              <>
                <Lock className="h-4 w-4 text-zinc-600" />
                Đăng nhập hệ thống
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Khởi tạo tài khoản Admin đầu tiên
              </>
            )}
          </CardTitle>
          <CardDescription>
            {initialized
              ? "Sử dụng tài khoản và mật khẩu do Admin cấp để truy cập các Page được phân quyền."
              : "Chưa có tài khoản nào trong hệ thống. Tạo tài khoản Admin chính để khóa quyền truy cập và quản lý nhân viên."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {checking ? (
            <div className="flex items-center justify-center py-8 text-sm text-zinc-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Đang kiểm tra trạng thái đăng nhập...
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700"
                >
                  {errorMsg}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="auth-username">Tên đăng nhập (Username)</Label>
                <Input
                  id="auth-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={initialized ? "VD: admin hoặc linh.content" : "VD: admin"}
                  autoComplete="username"
                  required
                />
              </div>

              {!initialized && (
                <div className="space-y-1.5">
                  <Label htmlFor="auth-displayname">Tên hiển thị</Label>
                  <Input
                    id="auth-displayname"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="VD: Hiếu (Admin)"
                    required
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="auth-password">Mật khẩu</Label>
                <Input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={initialized ? "Nhập mật khẩu" : "Tối thiểu 6 ký tự"}
                  autoComplete={initialized ? "current-password" : "new-password"}
                  minLength={initialized ? 1 : 6}
                  required
                />
              </div>

              <Button
                id="auth-submit-btn"
                type="submit"
                className="w-full"
                disabled={submitting}
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : initialized ? (
                  <LogIn className="h-4 w-4" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                {initialized ? "Đăng nhập" : "Tạo tài khoản Admin & Vào hệ thống"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <p className="mt-6 text-center text-xs text-zinc-400">
        Mật khẩu được băm bảo mật bằng Scrypt · Phiên đăng nhập HttpOnly Cookie
      </p>
    </div>
  );
}
