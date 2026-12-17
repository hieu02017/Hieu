"use client";

import * as React from "react";
import {
  Share2,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Loader2,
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
import { Input, Label, Select } from "@/components/ui/form-controls";
import { useToast } from "@/components/ui/toast";
import { getPlatformMeta } from "@/lib/social/platforms";

interface SocialAccountDTO {
  id: string;
  platform: "facebook" | "instagram" | "tiktok";
  accountName: string;
  externalAccountId: string;
  tokenHint: string;
  status: string;
  lastError: string | null;
}

export function SocialChannelsCard({ isAdmin }: { isAdmin: boolean }) {
  const { notify } = useToast();
  const [accounts, setAccounts] = React.useState<SocialAccountDTO[]>([]);
  const [loading, setLoading] = React.useState(true);

  const [platform, setPlatform] = React.useState<
    "facebook" | "instagram" | "tiktok"
  >("facebook");
  const [accountName, setAccountName] = React.useState("");
  const [externalAccountId, setExternalAccountId] = React.useState("");
  const [accessToken, setAccessToken] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const loadAccounts = React.useCallback(async () => {
    const res = await fetch("/api/social/accounts", { cache: "no-store" });
    const data = await res.json();
    return (data.accounts ?? []) as SocialAccountDTO[];
  }, []);

  React.useEffect(() => {
    let active = true;
    loadAccounts()
      .then((list) => {
        if (active) setAccounts(list);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadAccounts]);

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/social/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform,
          accountName,
          externalAccountId,
          accessToken,
          verifyNow: Boolean(accessToken.trim()),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể lưu tài khoản.");
      setAccountName("");
      setExternalAccountId("");
      setAccessToken("");
      notify({
        type: data.account?.status === "error" ? "error" : "success",
        title:
          data.account?.status === "error"
            ? "Đã lưu nhưng Token báo lỗi xác thực"
            : `Đã lưu kênh ${getPlatformMeta(platform).label}`,
        description:
          data.account?.lastError ||
          (data.account?.status === "manual_only"
            ? "Đang ở chế độ lên lịch & đăng tay (có thể bổ sung Token API sau)."
            : "Đã xác thực Token với API chính thức và mã hóa AES-256-GCM."),
      });
      setAccounts(await loadAccounts());
    } catch (err) {
      notify({
        type: "error",
        title: "Lỗi cấu hình kênh",
        description: err instanceof Error ? err.message : "Thử lại sau.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (acc: SocialAccountDTO) => {
    const res = await fetch(`/api/social/accounts/${acc.id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      notify({ type: "error", title: "Không thể gỡ tài khoản." });
      return;
    }
    notify({ type: "info", title: `Đã gỡ ${acc.accountName}` });
    setAccounts(await loadAccounts());
  };

  return (
    <Card id="social-channels">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Share2 className="h-4 w-4 text-zinc-600" />
          Kênh Facebook Page / Instagram / TikTok (Page này)
        </CardTitle>
        <CardDescription>
          Gắn Access Token chính thức (mã hóa AES-256-GCM) để tự động đăng bài qua API, hoặc bỏ trống Token để quản lý lịch đăng tay &amp; dán link bài.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="h-16 animate-pulse rounded-lg bg-stone-100" />
        ) : accounts.length === 0 ? (
          <div className="rounded-lg border border-dashed border-stone-200 p-4 text-xs text-zinc-500">
            Chưa cấu hình kênh Facebook / Instagram / TikTok nào cho Page này. Bạn vẫn có thể lên lịch &amp; đánh dấu đã đăng tay bất kỳ lúc nào.
          </div>
        ) : (
          <div className="space-y-2">
            {accounts.map((acc) => {
              const pMeta = getPlatformMeta(acc.platform);
              return (
                <div
                  key={acc.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50/50 p-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${pMeta.badgeClass}`}
                      >
                        {pMeta.shortLabel}
                      </span>
                      <span className="font-semibold text-zinc-900">
                        {acc.accountName}
                      </span>
                      <span className="font-mono text-zinc-500">
                        ID: {acc.externalAccountId}
                      </span>
                      {acc.status === "connected" ? (
                        <Badge variant="success" className="gap-1">
                          <CheckCircle2 className="h-3 w-3" />
                          API Connected
                        </Badge>
                      ) : acc.status === "error" ? (
                        <Badge variant="danger" className="gap-1">
                          <AlertTriangle className="h-3 w-3" />
                          Token lỗi
                        </Badge>
                      ) : (
                        <Badge variant="secondary">Đăng tay</Badge>
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Token: <span className="font-mono">{acc.tokenHint}</span>
                      {acc.lastError ? ` · ${acc.lastError}` : ""}
                    </div>
                  </div>
                  {isAdmin && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleDelete(acc)}
                      className="text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {isAdmin && (
          <form
            onSubmit={handleAddAccount}
            className="space-y-3 rounded-xl border border-stone-200 bg-white p-3.5"
          >
            <div className="text-xs font-semibold text-zinc-800">
              Thêm / Cập nhật tài khoản Facebook, Instagram hoặc TikTok
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="social-platform-select">Nền tảng</Label>
                <Select
                  id="social-platform-select"
                  value={platform}
                  onChange={(e) =>
                    setPlatform(
                      e.target.value as "facebook" | "instagram" | "tiktok"
                    )
                  }
                >
                  <option value="facebook">Facebook Page (Graph API)</option>
                  <option value="instagram">Instagram Business (Graph API)</option>
                  <option value="tiktok">TikTok (Content Posting API)</option>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="social-name-input">Tên kênh / Page</Label>
                <Input
                  id="social-name-input"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder="VD: Tarot by Loveling FB"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="social-ext-id-input">
                  {platform === "facebook"
                    ? "Facebook Page ID"
                    : platform === "instagram"
                      ? "Instagram Business User ID"
                      : "TikTok Handle / Open ID"}
                </Label>
                <Input
                  id="social-ext-id-input"
                  value={externalAccountId}
                  onChange={(e) => setExternalAccountId(e.target.value)}
                  placeholder={
                    platform === "tiktok" ? "@tarot.loveling" : "102938475612345"
                  }
                  required
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="social-token-input">
                Official API Access Token (bỏ trống nếu chỉ muốn quản lý lịch đăng tay)
              </Label>
              <Input
                id="social-token-input"
                type="password"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder={
                  platform === "facebook"
                    ? "EAA... (Page Access Token có quyền pages_manage_posts)"
                    : platform === "instagram"
                      ? "EAA... (Access Token có quyền instagram_content_publish)"
                      : "act.... (TikTok OAuth Token có quyền video.publish)"
                }
                autoComplete="off"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-zinc-500">
                {platform === "facebook"
                  ? "Lấy Page ID & Page Access Token trong Meta Developers → Graph API Explorer (quyền pages_manage_posts)."
                  : platform === "instagram"
                    ? "Cần tài khoản Instagram Business/Creator liên kết với Facebook Page và quyền instagram_content_publish."
                    : "TikTok API cần duyệt ứng dụng trên developers.tiktok.com (quyền video.publish). Chưa duyệt cứ bỏ trống Token để dùng lịch đăng tay."}
              </p>
              <Button id="save-social-account-btn" type="submit" size="sm" disabled={saving}>
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Lưu kênh
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
